import assert from "node:assert/strict";
import test from "node:test";
import {
  assertSettingsConfirmation,
  InvalidSettingsConfirmationError,
  settingsConfirmation,
} from "./settings";

test("a dangerous settings action requires its exact confirmation word", () => {
  assert.doesNotThrow(() => assertSettingsConfirmation("reset", settingsConfirmation.reset));
  assert.doesNotThrow(() => assertSettingsConfirmation("delete", settingsConfirmation.delete));

  for (const [action, confirmation] of [
    ["reset", "zerar"],
    ["reset", " ZERAR"],
    ["reset", "EXCLUIR"],
    ["delete", "ZERAR"],
    ["delete", ""],
  ] as const) {
    assert.throws(
      () => assertSettingsConfirmation(action, confirmation),
      (error: unknown) =>
        error instanceof InvalidSettingsConfirmationError && error.action === action,
    );
  }
});
