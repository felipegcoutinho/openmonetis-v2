import assert from "node:assert/strict";
import test from "node:test";
import {
  formatCompactDueDateLabel,
  formatDueDateLabel,
  formatRecordedPaymentDate,
} from "./payment-presentation";

const referenceNow = new Date("2026-12-02T15:00:00.000Z");

test("formatDueDateLabel formats full relative due dates in PT-BR", () => {
  assert.equal(formatDueDateLabel("2026-12-02", referenceNow), "Vence hoje");
  assert.equal(formatDueDateLabel("2026-12-03", referenceNow), "Vence amanhã");
  assert.equal(formatDueDateLabel("2026-12-14", referenceNow), "Vence em 12 dias");
  assert.equal(formatDueDateLabel("2026-12-01", referenceNow), "Venceu ontem");
  assert.equal(formatDueDateLabel("2026-11-27", referenceNow), "Venceu há 5 dias");
});

test("formatCompactDueDateLabel formats compact relative due dates for dense widgets", () => {
  assert.equal(formatCompactDueDateLabel("2026-12-02", referenceNow), "Hoje");
  assert.equal(formatCompactDueDateLabel("2026-12-03", referenceNow), "Amanhã");
  assert.equal(formatCompactDueDateLabel("2026-12-14", referenceNow), "Em 12d");
  assert.equal(formatCompactDueDateLabel("2026-12-01", referenceNow), "Ontem");
  assert.equal(formatCompactDueDateLabel("2026-11-27", referenceNow), "Há 5d");
});

test("formatRecordedPaymentDate formats relative today/yesterday and compact dates otherwise", () => {
  assert.equal(formatRecordedPaymentDate("2026-12-02", referenceNow), "Pago hoje");
  assert.equal(formatRecordedPaymentDate("2026-12-01", referenceNow), "Pago ontem");
  assert.equal(formatRecordedPaymentDate("2026-11-30", referenceNow), "Pago em 30 Nov 2026");
  assert.equal(formatRecordedPaymentDate("2026-12-06", referenceNow), "Pago em 6 Dez 2026");
  assert.equal(formatRecordedPaymentDate("2026-05-15", referenceNow), "Pago em 15 Mai 2026");
});
