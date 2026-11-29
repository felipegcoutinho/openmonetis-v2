import { readFileSync } from "node:fs";
import { db, notificationStates } from "@openmonetis/db";
import {
  getReleaseNotificationKey,
  isPrereleaseVersion,
  isSemanticVersion,
} from "@openmonetis/domain/releases";
import { and, eq } from "drizzle-orm";
import type {
  PublishedRelease,
  ReleaseCatalogEntry,
  ReleasesRepository,
} from "../services/releases.service";
import { parseChangelog } from "./releases-changelog";
import { parseGitHubReleasesPayload, parseLatestRedirectLocation } from "./releases-github";

const apiPackageUrl = new URL("../../package.json", import.meta.url);
const repositorySlug = getRepositorySlug(process.env.RELEASE_REPOSITORY);
const releasesUrl = `https://github.com/${repositorySlug}/releases`;
const releasesApiUrl = `https://api.github.com/repos/${repositorySlug}/releases?per_page=20`;
const currentVersion = readCurrentVersion();
let catalogCache: ReleaseCatalogEntry[] | null = null;
let publishedReleaseCache: { expiresAt: number; value: PublishedRelease | null } | undefined;

export const releasesRepository: ReleasesRepository = {
  currentVersion,
  releasesUrl,

  async listCatalog() {
    catalogCache ??= parseChangelog(readChangelog());
    return catalogCache;
  },

  async findLatestPublished() {
    const now = Date.now();
    if (publishedReleaseCache && publishedReleaseCache.expiresAt > now) {
      return publishedReleaseCache.value;
    }

    const result = await fetchLatestPublishedRelease();
    publishedReleaseCache = {
      expiresAt: now + (result.value && !result.degraded ? 6 * 60 * 60 * 1_000 : 15 * 60 * 1_000),
      value: result.value,
    };
    return result.value;
  },

  async hasSeen(userId, version) {
    const [state] = await db
      .select({ readAt: notificationStates.readAt })
      .from(notificationStates)
      .where(
        and(
          eq(notificationStates.userId, userId),
          eq(notificationStates.notificationKey, getReleaseNotificationKey(version)),
        ),
      )
      .limit(1);

    return state?.readAt !== null && state?.readAt !== undefined;
  },

  async markSeen(userId, version, seenAt) {
    const notificationKey = getReleaseNotificationKey(version);
    await db
      .insert(notificationStates)
      .values({
        userId,
        notificationKey,
        fingerprint: version,
        readAt: new Date(seenAt),
        archivedAt: null,
      })
      .onConflictDoUpdate({
        target: [notificationStates.userId, notificationStates.notificationKey],
        set: {
          fingerprint: version,
          readAt: new Date(seenAt),
          archivedAt: null,
          updatedAt: new Date(),
        },
      });
  },
};

function readCurrentVersion() {
  const packageContents = readFileSync(apiPackageUrl, "utf8");
  const packageVersion = (JSON.parse(packageContents) as { version?: unknown }).version;
  if (typeof packageVersion !== "string" || !isSemanticVersion(packageVersion)) {
    throw new Error("The API package version must be a valid semantic version");
  }
  return packageVersion;
}

function readChangelog() {
  const changelogUrl = new URL("../../../../CHANGELOG.md", import.meta.url);
  return readFileSync(changelogUrl, "utf8");
}

async function fetchLatestPublishedRelease(): Promise<{
  value: PublishedRelease | null;
  degraded: boolean;
}> {
  if (isPrereleaseVersion(currentVersion)) {
    const channelRelease = await fetchLatestChannelRelease();
    if (channelRelease) return { value: channelRelease, degraded: false };
    return { value: await fetchLatestStableRelease(), degraded: true };
  }

  const stableRelease = await fetchLatestStableRelease();
  return { value: stableRelease, degraded: stableRelease === null };
}

async function fetchLatestChannelRelease(): Promise<PublishedRelease | null> {
  try {
    const response = await fetch(releasesApiUrl, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "openmonetis",
      },
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) return null;

    const payload: unknown = await response.json();
    return parseGitHubReleasesPayload(payload, releasesUrl, true);
  } catch {
    return null;
  }
}

async function fetchLatestStableRelease(): Promise<PublishedRelease | null> {
  try {
    const response = await fetch(`${releasesUrl}/latest`, {
      redirect: "manual",
      signal: AbortSignal.timeout(3_000),
    });

    return parseLatestRedirectLocation(
      response.headers.get("location"),
      releasesUrl,
      repositorySlug,
    );
  } catch {
    return null;
  }
}

function getRepositorySlug(value: string | undefined) {
  const fallback = "felipegcoutinho/openmonetis-v2";
  if (!value) return fallback;
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value) ? value : fallback;
}

export const applicationVersion = currentVersion;
