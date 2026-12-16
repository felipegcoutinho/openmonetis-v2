import assert from "node:assert/strict";
import test from "node:test";
import type { DashboardWidgetPreferences } from "@openmonetis/domain/dashboard";
import {
  computeDashboardSectionLayout,
  formatMetricChangePercent,
  hideDashboardWidget,
  isMonthClosedInTheBlack,
  moveDashboardWidget,
  showDashboardWidget,
} from "./dashboard.presentation";

const preferences: DashboardWidgetPreferences = {
  hidden: [],
  order: ["attention", "accounts", "invoices", "bills", "budgets"],
};

test("moving a widget down lands after the target and up lands before it", () => {
  assert.deepEqual(moveDashboardWidget(preferences, "accounts", "bills").order, [
    "attention",
    "invoices",
    "bills",
    "accounts",
    "budgets",
  ]);
  assert.deepEqual(moveDashboardWidget(preferences, "bills", "accounts").order, [
    "attention",
    "bills",
    "accounts",
    "invoices",
    "budgets",
  ]);
});

test("moving onto itself or an unknown widget keeps the order", () => {
  assert.equal(moveDashboardWidget(preferences, "bills", "bills"), preferences);
  assert.equal(moveDashboardWidget(preferences, "bills", "notes"), preferences);
});

test("an added widget appears after the last visible widget of its section", () => {
  const withHiddenAccounts = hideDashboardWidget(preferences, "accounts");

  assert.deepEqual(
    showDashboardWidget(withHiddenAccounts, "accounts", ["accounts", "invoices", "bills"]),
    { hidden: [], order: ["attention", "invoices", "bills", "accounts", "budgets"] },
  );
});

test("an added widget keeps its position when its section has nothing visible", () => {
  const allHidden: DashboardWidgetPreferences = { ...preferences, hidden: ["invoices", "bills"] };

  assert.deepEqual(showDashboardWidget(allHidden, "bills", ["invoices", "bills"]), {
    hidden: ["invoices"],
    order: preferences.order,
  });
});

test("hiding or showing twice keeps the preferences", () => {
  const hidden = hideDashboardWidget(preferences, "bills");

  assert.equal(hideDashboardWidget(hidden, "bills"), hidden);
  assert.equal(showDashboardWidget(preferences, "bills", ["bills"]), preferences);
});

test("metric change percent shows the sign only when there is a change", () => {
  assert.equal(formatMetricChangePercent(6), "+6%");
  assert.equal(formatMetricChangePercent(-12), "-12%");
  assert.equal(formatMetricChangePercent(0), "0%");
});

test("computeDashboardSectionLayout eliminates trailing gaps for regular widget counts", () => {
  const regular = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `w${i + 1}` }));
  const xl = (items: Array<{ id: string; wide?: boolean }>) => {
    const layout = computeDashboardSectionLayout(items);
    return items.map((item) => layout.get(item.id)?.xlSpan);
  };
  const md = (items: Array<{ id: string; wide?: boolean }>) => {
    const layout = computeDashboardSectionLayout(items);
    return items.map((item) => layout.get(item.id)?.mdSpan);
  };

  assert.deepEqual(xl(regular(1)), [6]);
  assert.deepEqual(xl(regular(2)), [3, 3]);
  assert.deepEqual(xl(regular(3)), [2, 2, 2]);
  assert.deepEqual(xl(regular(4)), [3, 3, 3, 3]);
  assert.deepEqual(xl(regular(5)), [2, 2, 2, 3, 3]);
  assert.deepEqual(xl(regular(6)), [2, 2, 2, 2, 2, 2]);
  assert.deepEqual(xl(regular(7)), [2, 2, 2, 3, 3, 3, 3]);
  assert.deepEqual(xl(regular(8)), [2, 2, 2, 2, 2, 2, 3, 3]);

  assert.deepEqual(md(regular(1)), [2]);
  assert.deepEqual(md(regular(3)), [1, 1, 2]);
  assert.deepEqual(md(regular(4)), [1, 1, 1, 1]);
});

test("computeDashboardSectionLayout handles wide widgets without leaving empty slots", () => {
  const xl = (items: Array<{ id: string; wide?: boolean }>) => {
    const layout = computeDashboardSectionLayout(items);
    return items.map((item) => layout.get(item.id)?.xlSpan);
  };
  const md = (items: Array<{ id: string; wide?: boolean }>) => {
    const layout = computeDashboardSectionLayout(items);
    return items.map((item) => layout.get(item.id)?.mdSpan);
  };

  const analysis8 = [
    { id: "chart", wide: true },
    ...Array.from({ length: 7 }, (_, i) => ({ id: `r${i}` })),
  ];
  assert.deepEqual(xl(analysis8), [4, 2, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(md(analysis8), [2, 1, 1, 1, 1, 1, 1, 2]);

  const analysis7 = analysis8.slice(0, 7);
  assert.deepEqual(xl(analysis7), [4, 2, 2, 2, 2, 3, 3]);

  const analysis6 = analysis8.slice(0, 6);
  assert.deepEqual(xl(analysis6), [4, 2, 3, 3, 3, 3]);

  assert.deepEqual(xl([{ id: "chart", wide: true }]), [6]);
  assert.deepEqual(
    xl([{ id: "a" }, { id: "b" }, { id: "chart", wide: true }, { id: "c" }]),
    [3, 3, 4, 2],
  );
});

test("only a closed month with a positive result counts as closed in the black", () => {
  assert.equal(isMonthClosedInTheBlack("2026-11", 350.5, "2026-12"), true);
  assert.equal(isMonthClosedInTheBlack("2026-11", 0, "2026-12"), false);
  assert.equal(isMonthClosedInTheBlack("2026-11", -20, "2026-12"), false);
  assert.equal(isMonthClosedInTheBlack("2026-12", 350.5, "2026-12"), false);
});
