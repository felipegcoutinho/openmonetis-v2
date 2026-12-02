import assert from "node:assert/strict";
import test from "node:test";
import {
  compareSemanticVersions,
  getReleaseChannel,
  getReleaseNotificationKey,
  isPrereleaseVersion,
  isSemanticVersion,
  isUpdateAvailable,
  selectLatestPublishedRelease,
} from "./releases";

test("semantic versions compare numerically, support beta pre-releases and reject malformed versions", () => {
  assert.equal(compareSemanticVersions("1.10.0", "1.2.0"), 1);
  assert.equal(compareSemanticVersions("1.2.0", "2.0.0"), -1);
  assert.equal(compareSemanticVersions("1.2.3", "1.2.3"), 0);
  assert.equal(compareSemanticVersions("1.2.3", "1.2.3-beta.1"), 1);
  assert.equal(compareSemanticVersions("1.2.3-beta.1", "1.2.3"), -1);
  assert.equal(compareSemanticVersions("1.2.3-beta.10", "1.2.3-beta.2"), 1);
  assert.equal(compareSemanticVersions("1.2.3-beta.2", "1.2.3-beta.2"), 0);
  assert.equal(compareSemanticVersions("1.2.3-beta.1", "1.2.2"), 1);
  assert.equal(getReleaseNotificationKey("1.2.3"), "release:1.2.3");
  assert.equal(getReleaseNotificationKey("1.2.3-beta.1"), "release:1.2.3-beta.1");
  assert.equal(getReleaseChannel("1.2.3"), "stable");
  assert.equal(getReleaseChannel("1.2.3-beta.1"), "beta");
  assert.equal(isPrereleaseVersion("1.2.3"), false);
  assert.equal(isPrereleaseVersion("1.2.3-beta.1"), true);
  assert.equal(isPrereleaseVersion("invalid"), false);

  for (const version of [
    "v1.2.3",
    "01.2.3",
    "1.2",
    "1.2.3-beta",
    "1.2.3-beta.0",
    "1.2.3-beta.01",
    "1.2.3-rc.1",
    "invalid",
  ]) {
    assert.equal(isSemanticVersion(version), false);
    assert.throws(() => compareSemanticVersions(version, "1.2.3"));
    assert.throws(() => getReleaseChannel(version));
    assert.throws(() => getReleaseNotificationKey(version));
  }
});

test("selectLatestPublishedRelease and isUpdateAvailable isolate stable and beta channels", () => {
  const candidates = [
    { version: "0.21.0", url: "https://example.test/v0.21.0" },
    { version: "0.22.0-beta.2", url: "https://example.test/v0.22.0-beta.2" },
    { version: "0.22.0-beta.10", url: "https://example.test/v0.22.0-beta.10" },
    { version: "invalid", url: "https://example.test/invalid" },
  ];

  assert.equal(selectLatestPublishedRelease(candidates, { channel: "stable" })?.version, "0.21.0");
  assert.equal(
    selectLatestPublishedRelease(candidates, { channel: "beta" })?.version,
    "0.22.0-beta.10",
  );

  const withStable = [
    ...candidates,
    { version: "0.22.0", url: "https://example.test/v0.22.0" },
    { version: "0.23.0", url: "https://example.test/v0.23.0" },
  ];
  assert.equal(selectLatestPublishedRelease(withStable, { channel: "stable" })?.version, "0.23.0");
  assert.equal(
    selectLatestPublishedRelease(withStable, { channel: "beta" })?.version,
    "0.22.0-beta.10",
  );
  assert.equal(
    selectLatestPublishedRelease([{ version: "0.22.0", url: "https://example.test/v0.22.0" }], {
      channel: "beta",
    }),
    null,
  );
  assert.equal(selectLatestPublishedRelease([], { channel: "beta" }), null);

  assert.equal(isUpdateAvailable("0.22.0-beta.1", "0.22.0-beta.2"), true);
  assert.equal(isUpdateAvailable("0.22.0-beta.1", "0.23.0-beta.1"), true);
  assert.equal(isUpdateAvailable("0.22.0-beta.1", "0.22.0-beta.1"), false);
  assert.equal(isUpdateAvailable("0.22.0-beta.1", "0.22.0"), false);
  assert.equal(isUpdateAvailable("0.22.0-beta.1", "0.23.0"), false);
  assert.equal(isUpdateAvailable("0.21.0", "0.22.0"), true);
  assert.equal(isUpdateAvailable("0.21.0", "0.22.0-beta.1"), false);
  assert.equal(isUpdateAvailable("0.21.0", null), false);
  assert.equal(isUpdateAvailable("0.21.0", "invalid"), false);
});
