import assert from "node:assert/strict";
import test from "node:test";
import { assertInboxItemTransition, assertInboxItemUnlink, InboxTransitionError } from "./inbox";

test("processed captures never return to pending through a regular transition", () => {
  assert.throws(() => assertInboxItemTransition("processed", "pending"), InboxTransitionError);
  assert.doesNotThrow(() => assertInboxItemTransition("pending", "processed"));
  assert.doesNotThrow(() => assertInboxItemTransition("discarded", "pending"));
});

test("only a capture reconciled with an existing transaction can be unlinked", () => {
  assert.doesNotThrow(() => assertInboxItemUnlink("processed", "reconciled"));
  for (const [status, resolution] of [
    ["processed", "created"],
    ["processed", null],
    ["pending", null],
    ["discarded", null],
  ] as const) {
    assert.throws(
      () => assertInboxItemUnlink(status, resolution),
      (error) =>
        error instanceof InboxTransitionError && error.code === "inbox_item_not_reconciled",
    );
  }
});
