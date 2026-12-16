import assert from "node:assert/strict";
import test from "node:test";
import {
  createDefaultUserPreferences,
  normalizeUserPreferences,
  type UserPreferencesRecord,
} from "./preferences";

const stored: UserPreferencesRecord = {
  theme: "dark",
  lightPalette: "github",
  darkPalette: "nord",
  dashboardAtmosphere: false,
  amoledDark: true,
  dashboardQuickActionsExpanded: false,
  hideValuesOnStart: true,
  defaultPaymentMethod: "pix",
  defaultAccountId: "account",
  defaultCardId: "card",
  notificationDueSoonDays: 7,
  transactionsPageSize: 50,
  mobileShortcut: "inbox",
  startPage: "transactions",
};

test("missing preferences fall back to the defaults", () => {
  const defaults = createDefaultUserPreferences();

  assert.deepEqual(normalizeUserPreferences(), defaults);
  assert.deepEqual(normalizeUserPreferences(null), defaults);
  assert.deepEqual(normalizeUserPreferences({}), defaults);
  assert.equal(defaults.theme, "system");
  assert.equal(defaults.dashboardAtmosphere, true);
  assert.equal(defaults.amoledDark, false);
  assert.equal(defaults.dashboardQuickActionsExpanded, true);
  assert.equal(defaults.defaultPaymentMethod, "credit_card");
  assert.equal(defaults.notificationDueSoonDays, 5);
  assert.equal(defaults.transactionsPageSize, 30);
});

test("valid stored preferences are kept as they are", () => {
  assert.deepEqual(normalizeUserPreferences(stored), stored);
});

test("each unknown stored value falls back to its own default, keeping the valid ones", () => {
  const defaults = createDefaultUserPreferences();
  const result = normalizeUserPreferences({
    ...stored,
    theme: "sepia",
    lightPalette: "gruvbox",
    darkPalette: "unknown",
    defaultPaymentMethod: "check",
    notificationDueSoonDays: 2,
    transactionsPageSize: 100,
    mobileShortcut: "dashboard",
    startPage: "settings",
  });

  assert.deepEqual(result, {
    ...defaults,
    dashboardAtmosphere: false,
    amoledDark: true,
    dashboardQuickActionsExpanded: false,
    hideValuesOnStart: true,
    defaultAccountId: "account",
    defaultCardId: "card",
  });
});

test("palettes only exist in their own mode", () => {
  const result = normalizeUserPreferences({ lightPalette: "nord", darkPalette: "githubDimmed" });

  assert.equal(result.lightPalette, "openmonetis", "nord is a dark-only palette");
  assert.equal(result.darkPalette, "githubDimmed");
});
