export const releaseSectionTypes = [
  "added",
  "changed",
  "deprecated",
  "removed",
  "fixed",
  "security",
] as const;

export type ReleaseSectionType = (typeof releaseSectionTypes)[number];

export const releaseChannels = ["stable", "beta"] as const;

export type ReleaseChannel = (typeof releaseChannels)[number];

const semanticVersionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-beta\.([1-9]\d*))?$/;

export type ReleaseChannelCandidate = {
  version: string;
};

export function isSemanticVersion(value: string): boolean {
  return semanticVersionPattern.test(value);
}

export function isPrereleaseVersion(value: string): boolean {
  return semanticVersionPattern.exec(value)?.[4] !== undefined;
}

export function getReleaseChannel(version: string): ReleaseChannel {
  if (!isSemanticVersion(version)) throw new Error("Invalid semantic version");
  return isPrereleaseVersion(version) ? "beta" : "stable";
}

export function compareSemanticVersions(first: string, second: string): number {
  const firstParts = parseSemanticVersion(first);
  const secondParts = parseSemanticVersion(second);

  for (let index = 0; index < 3; index += 1) {
    const left = firstParts.core[index] as bigint;
    const right = secondParts.core[index] as bigint;
    if (left !== right) return left > right ? 1 : -1;
  }

  if (firstParts.beta === secondParts.beta) return 0;
  if (firstParts.beta === null) return 1;
  if (secondParts.beta === null) return -1;

  return firstParts.beta > secondParts.beta ? 1 : -1;
}

export function selectLatestPublishedRelease<T extends ReleaseChannelCandidate>(
  releases: readonly T[],
  options: { channel: ReleaseChannel },
): T | null {
  let latest: T | null = null;

  for (const release of releases) {
    if (!isSemanticVersion(release.version)) continue;
    if (getReleaseChannel(release.version) !== options.channel) continue;
    if (!latest || compareSemanticVersions(release.version, latest.version) > 0) {
      latest = release;
    }
  }

  return latest;
}

export function isUpdateAvailable(currentVersion: string, latestVersion: string | null): boolean {
  if (!latestVersion || !isSemanticVersion(latestVersion)) return false;
  if (getReleaseChannel(currentVersion) !== getReleaseChannel(latestVersion)) return false;
  return compareSemanticVersions(latestVersion, currentVersion) > 0;
}

export function getReleaseNotificationKey(version: string): string {
  if (!isSemanticVersion(version)) throw new Error("Invalid semantic version");
  return `release:${version}`;
}

function parseSemanticVersion(version: string): {
  core: [bigint, bigint, bigint];
  beta: bigint | null;
} {
  const match = semanticVersionPattern.exec(version);
  if (!match) throw new Error("Invalid semantic version");

  return {
    core: [BigInt(match[1]), BigInt(match[2]), BigInt(match[3])],
    beta: match[4] ? BigInt(match[4]) : null,
  };
}
