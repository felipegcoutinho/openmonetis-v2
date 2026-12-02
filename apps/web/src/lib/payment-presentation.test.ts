import assert from "node:assert/strict";
import test from "node:test";
import { formatCompactDueDateLabel, formatDueDateLabel } from "./payment-presentation";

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
