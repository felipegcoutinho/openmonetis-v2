import assert from "node:assert/strict";
import test from "node:test";
import { parseGitHubReleasesPayload, parseLatestRedirectLocation } from "./releases-github";

const slug = "felipegcoutinho/openmonetis-v2";
const releasesUrl = `https://github.com/${slug}/releases`;

test("parseLatestRedirectLocation accepts only stable tags from the expected GitHub repo", () => {
  assert.deepEqual(parseLatestRedirectLocation(`${releasesUrl}/tag/v0.22.0`, releasesUrl, slug), {
    version: "0.22.0",
    url: `${releasesUrl}/tag/v0.22.0`,
  });
  assert.equal(
    parseLatestRedirectLocation(`${releasesUrl}/tag/v0.22.0-beta.1`, releasesUrl, slug),
    null,
  );
  assert.equal(
    parseLatestRedirectLocation(
      "https://evil.example/felipegcoutinho/openmonetis-v2/releases/tag/v0.22.0",
      releasesUrl,
      slug,
    ),
    null,
  );
  assert.equal(parseLatestRedirectLocation(null, releasesUrl, slug), null);
});

test("parseGitHubReleasesPayload isolates beta and stable channels", () => {
  const payload = [
    { tag_name: "v0.23.0-beta.1", draft: true },
    { tag_name: "v0.22.0-beta.2", draft: false },
    { tag_name: "v0.22.0-beta.10", draft: false },
    { tag_name: "v0.21.0", draft: false },
    { tag_name: "v0.22.0-rc.1", draft: false },
  ];

  assert.deepEqual(parseGitHubReleasesPayload(payload, releasesUrl, "beta"), {
    version: "0.22.0-beta.10",
    url: `${releasesUrl}/tag/v0.22.0-beta.10`,
  });
  assert.deepEqual(parseGitHubReleasesPayload(payload, releasesUrl, "stable"), {
    version: "0.21.0",
    url: `${releasesUrl}/tag/v0.21.0`,
  });

  const withStablePromotion = [...payload, { tag_name: "v0.22.0", draft: false }];
  assert.deepEqual(parseGitHubReleasesPayload(withStablePromotion, releasesUrl, "beta"), {
    version: "0.22.0-beta.10",
    url: `${releasesUrl}/tag/v0.22.0-beta.10`,
  });
  assert.deepEqual(parseGitHubReleasesPayload(withStablePromotion, releasesUrl, "stable"), {
    version: "0.22.0",
    url: `${releasesUrl}/tag/v0.22.0`,
  });

  const flaggedPrerelease = [
    { tag_name: "v0.22.0", draft: false, prerelease: true },
    { tag_name: "v0.21.0", draft: false, prerelease: false },
  ];
  assert.deepEqual(parseGitHubReleasesPayload(flaggedPrerelease, releasesUrl, "stable"), {
    version: "0.21.0",
    url: `${releasesUrl}/tag/v0.21.0`,
  });
  assert.equal(parseGitHubReleasesPayload(flaggedPrerelease, releasesUrl, "beta"), null);

  assert.equal(parseGitHubReleasesPayload({ invalid: true }, releasesUrl, "beta"), null);
});
