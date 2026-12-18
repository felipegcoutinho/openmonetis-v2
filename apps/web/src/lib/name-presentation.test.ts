import assert from "node:assert/strict";
import test from "node:test";
import { getInitials } from "./name-presentation";

test("initials keep the first letter of up to two names", () => {
  assert.equal(getInitials("  ana  lima souza "), "AL");
  assert.equal(getInitials(""), "");
});

test("initials keep a leading emoji whole", () => {
  assert.equal(getInitials("😀 Ana"), "😀A");
});
