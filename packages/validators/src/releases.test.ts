import assert from "node:assert/strict";
import test from "node:test";
import { ReleaseOutputSchema, SemanticVersionSchema } from "./releases";

test("release contracts accept stable and beta semantic versions and require isPrerelease", () => {
  for (const version of ["0.21.0", "0.22.0-beta.1", "1.10.2-beta.12"]) {
    assert.equal(SemanticVersionSchema.safeParse(version).success, true);
  }

  for (const version of [
    "v0.22.0",
    "0.22.0-beta",
    "0.22.0-beta.0",
    "0.22.0-beta.01",
    "0.22.0-rc.1",
  ]) {
    assert.equal(SemanticVersionSchema.safeParse(version).success, false);
  }

  assert.equal(
    ReleaseOutputSchema.safeParse({
      version: "0.22.0-beta.1",
      date: "2026-12-05",
      summary: "Prévia beta.",
      isCurrent: true,
      isPrerelease: true,
      sections: [],
      upgradeNotes: [],
    }).success,
    true,
  );

  assert.equal(
    ReleaseOutputSchema.safeParse({
      version: "0.22.0-beta.1",
      date: "2026-12-05",
      summary: "Prévia beta.",
      isCurrent: true,
      sections: [],
    }).success,
    false,
  );
});
