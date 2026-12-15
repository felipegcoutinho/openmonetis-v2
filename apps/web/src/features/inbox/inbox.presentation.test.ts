import assert from "node:assert/strict";
import test from "node:test";
import {
  formatInboxBatchConfirmSummary,
  formatInboxBatchSkipReasons,
  formatInboxMatchDayDistance,
  formatInboxTimestamp,
  getInboxMatchReference,
  getInboxMatchSourceLabel,
  getInboxMatchStatusLabel,
  getInboxPurchaseDate,
  getInboxReconcileErrorMessage,
  groupInboxItemsByDate,
  type InboxMatchCandidate,
} from "./inbox.presentation";

const baseItem = {
  id: "00000000-0000-4000-8000-000000000001",
  sourceAppName: "Banco Example",
  originalText: "Compra aprovada",
  parsedName: "Compra",
  parsedAmount: 10,
  status: "pending" as const,
  transactionId: null,
  resolution: null,
  processedAt: null,
  discardedAt: null,
  createdAt: "2026-08-18T03:05:00.000Z",
  updatedAt: "2026-08-18T03:05:00.000Z",
};

test("inbox purchases use the Sao Paulo calendar date around the UTC day boundary", () => {
  const simulations = [
    { timestamp: "2026-08-17T23:30:00.000Z", expectedDate: "2026-08-17" },
    { timestamp: "2026-08-18T00:30:00.000Z", expectedDate: "2026-08-17" },
    { timestamp: "2026-08-18T02:59:00.000Z", expectedDate: "2026-08-17" },
    { timestamp: "2026-08-18T03:01:00.000Z", expectedDate: "2026-08-18" },
  ];

  for (const simulation of simulations) {
    assert.equal(getInboxPurchaseDate(simulation.timestamp), simulation.expectedDate);
  }
});

test("inbox grouping and purchase defaults agree on the local purchase date", () => {
  const notificationTimestamp = "2026-08-18T00:30:00.000Z";
  const [group] = groupInboxItemsByDate(
    [{ ...baseItem, notificationTimestamp }],
    new Date("2026-08-18T12:00:00.000Z"),
  );

  assert.equal(group?.dateKey, "2026-08-17");
  assert.equal(getInboxPurchaseDate(notificationTimestamp), group?.dateKey);
});

test("inbox widget formats timestamps in Sao Paulo time", () => {
  const formatted = formatInboxTimestamp("2026-08-18T00:30:00.000Z");

  assert.match(formatted, /17/);
  assert.match(formatted, /21:30/);
  assert.doesNotMatch(formatted, /18/);
});

const candidate: InboxMatchCandidate = {
  transactionId: "00000000-0000-4000-8000-000000000009",
  name: "Boleto",
  type: "expense",
  paymentMethod: "boleto",
  amount: 100,
  purchaseDate: "2026-08-01",
  isSettled: true,
  settledAmount: 103.5,
  settledDate: "2026-08-05",
  accountName: "Conta corrente",
  cardName: null,
  referenceDate: "2026-08-05",
  dayDistance: 1,
};

test("matches show the values they were made on and where the transaction lives", () => {
  assert.deepEqual(getInboxMatchReference(candidate), { amount: 103.5, date: "2026-08-05" });
  assert.deepEqual(
    getInboxMatchReference({ ...candidate, isSettled: false, referenceDate: "2026-08-01" }),
    { amount: 100, date: "2026-08-01" },
  );
  assert.equal(getInboxMatchSourceLabel(candidate), "Conta · Conta corrente");
  assert.equal(getInboxMatchSourceLabel({ ...candidate, cardName: "Nubank" }), "Cartão · Nubank");
  assert.equal(formatInboxMatchDayDistance(0), "Mesmo dia");
  assert.equal(formatInboxMatchDayDistance(1), "1 dia de diferença");
  assert.equal(formatInboxMatchDayDistance(3), "3 dias de diferença");
});

test("reconciliation errors are short Portuguese messages, never API text", () => {
  assert.equal(
    getInboxReconcileErrorMessage({ code: "inbox_transaction_already_linked" }),
    "Esse lançamento já está vinculado a outra captura.",
  );
  assert.equal(
    getInboxReconcileErrorMessage({ code: "inbox_transaction_not_reconcilable" }),
    "Esse lançamento não pode ser vinculado a uma captura.",
  );
  assert.equal(
    getInboxReconcileErrorMessage(new Error("database detail")),
    "Não foi possível conciliar a captura.",
  );
});

test("the list badge says whether a pending capture may already be registered", () => {
  assert.equal(getInboxMatchStatusLabel(undefined), null);
  assert.equal(getInboxMatchStatusLabel({ status: "none", candidateCount: 0 }), null);
  assert.equal(
    getInboxMatchStatusLabel({ status: "single", candidateCount: 1 }),
    "Possível correspondência",
  );
  assert.equal(
    getInboxMatchStatusLabel({ status: "multiple", candidateCount: 3 }),
    "3 correspondências possíveis",
  );
});

test("batch confirmation skip reasons and summary messages are concise Portuguese text", () => {
  assert.deepEqual(
    formatInboxBatchSkipReasons({
      invoice_already_paid: 1,
      card_limit_exceeded: 3,
      ambiguous_source: 0,
    }),
    ["3 limite do cartão insuficiente", "1 fatura já paga"],
  );
  assert.equal(
    formatInboxBatchConfirmSummary({
      confirmed: [{ id: "1", transactionId: "t1", name: "Uber", amount: 20 }],
      failed: [],
      confirmedCount: 1,
      failedCount: 0,
    }),
    "1 captura confirmada",
  );
  assert.equal(
    formatInboxBatchConfirmSummary({
      confirmed: [{ id: "1", transactionId: "t1", name: "Uber", amount: 20 }],
      failed: [{ id: "2", reason: "CARD_LIMIT_EXCEEDED" }],
      confirmedCount: 1,
      failedCount: 1,
    }),
    "1 captura confirmada e 1 mantida na fila.",
  );
});
