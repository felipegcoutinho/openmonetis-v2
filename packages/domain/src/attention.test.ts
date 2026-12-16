import assert from "node:assert/strict";
import test from "node:test";
import {
  compareAttentionPriority,
  getAttentionDueThroughDate,
  getBudgetAttentionAmount,
  getBudgetAttentionSeverity,
  getDaysUntilDue,
  getDueAttentionSeverity,
  resolveAttentionDueStatus,
} from "./attention";

const today = "2026-10-29";

test("the due-soon window ends the chosen number of days after today, across month ends", () => {
  assert.equal(getAttentionDueThroughDate(today, 7), "2026-11-05");
  assert.equal(getAttentionDueThroughDate(today, 5), "2026-11-03");
});

test("days until due are negative once the date has passed", () => {
  assert.equal(getDaysUntilDue(today, "2026-10-27"), -2);
  assert.equal(getDaysUntilDue(today, today), 0);
  assert.equal(getDaysUntilDue(today, "2026-11-04"), 6);
});

test("an obligation is overdue, due soon within the window, or not urgent yet", () => {
  const status = (dueDate: string, dueSoonDays: number) =>
    resolveAttentionDueStatus({ today, dueDate, dueSoonDays });

  assert.equal(status("2026-10-28", 5), "overdue");
  assert.equal(status(today, 1), "dueSoon");
  assert.equal(status("2026-11-03", 5), "dueSoon");
  assert.equal(status("2026-11-04", 5), null);
  assert.equal(status("2026-11-04", 7), "dueSoon");
});

test("overdue is urgent, due soon asks for attention", () => {
  assert.equal(getDueAttentionSeverity("overdue"), "critical");
  assert.equal(getDueAttentionSeverity("dueSoon"), "warning");
});

test("an exceeded budget asks for attention and highlights only its overage", () => {
  assert.equal(getBudgetAttentionSeverity("exceeded"), "warning");
  assert.equal(getBudgetAttentionSeverity("reached"), "info");
  assert.equal(getBudgetAttentionSeverity("warning"), "info");
  assert.equal(getBudgetAttentionAmount({ status: "exceeded", exceededAmount: 306.07 }), 306.07);
  assert.equal(getBudgetAttentionAmount({ status: "reached", exceededAmount: 0 }), null);
});

test("attention is ordered by severity, then earliest due date, then largest amount", () => {
  const items = [
    { id: "budget", severity: "warning" as const, dueDate: null, amount: 306.07 },
    { id: "inbox", severity: "info" as const, dueDate: null, amount: null },
    { id: "invoice", severity: "warning" as const, dueDate: "2026-11-04", amount: 1455.9 },
    { id: "overdue", severity: "critical" as const, dueDate: "2026-10-05", amount: 10 },
    { id: "light", severity: "warning" as const, dueDate: "2026-10-31", amount: 186.4 },
  ];
  assert.deepEqual(
    items.sort(compareAttentionPriority).map((item) => item.id),
    ["overdue", "light", "invoice", "budget", "inbox"],
  );
});
