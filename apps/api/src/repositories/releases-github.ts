import {
  isPrereleaseVersion,
  isSemanticVersion,
  type ReleaseChannel,
  selectLatestPublishedRelease,
} from "@openmonetis/domain/releases";
import type { PublishedRelease } from "../services/releases.service";

export function parseLatestRedirectLocation(
  location: string | null,
  releasesUrl: string,
  repositorySlug: string,
): PublishedRelease | null {
  if (!location) return null;

  try {
    const releaseUrl = new URL(location, releasesUrl);
    if (releaseUrl.hostname !== "github.com") return null;
    const expectedPathPrefix = `/${repositorySlug}/releases/tag/`.toLowerCase();
    if (!releaseUrl.pathname.toLowerCase().startsWith(expectedPathPrefix)) return null;
    const match = /\/releases\/tag\/v?([^/]+)$/.exec(releaseUrl.pathname);
    const version = match?.[1];
    if (!version || !isSemanticVersion(version) || isPrereleaseVersion(version)) return null;

    return {
      version,
      url: `${releasesUrl}/tag/v${version}`,
    };
  } catch {
    return null;
  }
}

export function parseGitHubReleasesPayload(
  payload: unknown,
  releasesUrl: string,
  channel: ReleaseChannel,
): PublishedRelease | null {
  if (!Array.isArray(payload)) return null;

  const candidates: PublishedRelease[] = [];

  for (const entry of payload) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as { draft?: unknown; prerelease?: unknown; tag_name?: unknown };
    if (
      record.draft === true ||
      (channel === "stable" && record.prerelease === true) ||
      typeof record.tag_name !== "string"
    ) {
      continue;
    }

    const version = record.tag_name.replace(/^v/, "");
    if (!isSemanticVersion(version)) continue;

    candidates.push({
      version,
      url: `${releasesUrl}/tag/v${version}`,
    });
  }

  return selectLatestPublishedRelease(candidates, { channel });
}
