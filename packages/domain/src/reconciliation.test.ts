import assert from "node:assert/strict";
import test from "node:test";
import {
  assignReconciliationMatches,
  getDescriptionSimilarity,
  getReconciliationReferences,
  getReconciliationWindow,
  isImportReconcilable,
  isInboxReconcilable,
  type ReconciliationCandidate,
  rankReconciliationCandidates,
} from "./reconciliation";

function candidate(overrides: Partial<ReconciliationCandidate> = {}): ReconciliationCandidate {
  return {
    id: "a",
    name: "Supermercado Central",
    amount: -189.9,
    purchaseDate: "2026-09-10",
    isSettled: false,
    settledAmount: null,
    settledDate: null,
    ...overrides,
  };
}

test("settled transactions are recognised by expected and effective values", () => {
  assert.deepEqual(getReconciliationReferences(candidate()), {
    amountsCents: [18990],
    dates: ["2026-09-10"],
  });
  assert.deepEqual(
    getReconciliationReferences(
      candidate({ isSettled: true, settledAmount: 195.3, settledDate: "2026-09-12" }),
    ),
    { amountsCents: [18990, 19530], dates: ["2026-09-10", "2026-09-12"] },
  );
  assert.deepEqual(
    getReconciliationReferences(candidate({ settledAmount: 195.3, settledDate: "2026-09-12" })),
    { amountsCents: [18990], dates: ["2026-09-10"] },
    "values of an undone settlement are ignored",
  );
});

test("a past purchase registered as paid today still matches its purchase date", () => {
  const result = rankReconciliationCandidates(
    { amount: 38.5, date: "2026-11-13", description: "99App" },
    [
      candidate({
        id: "ride",
        amount: -38.5,
        purchaseDate: "2026-11-13",
        isSettled: true,
        settledDate: "2026-11-24",
      }),
    ],
  );
  assert.deepEqual(
    result.matches.map((match) => [match.candidate.id, match.referenceDate, match.dayDistance]),
    [["ride", "2026-11-13", 0]],
  );
});

test("a boleto paid with interest matches the amount that moved on the payment date", () => {
  const result = rankReconciliationCandidates(
    { amount: 103.5, date: "2026-09-12", description: null },
    [
      candidate({
        amount: -100,
        purchaseDate: "2026-09-01",
        isSettled: true,
        settledAmount: 103.5,
        settledDate: "2026-09-12",
      }),
    ],
  );
  assert.equal(result.matches[0]?.referenceDate, "2026-09-12");
});

test("only exact amounts in cents within the date tolerance are candidates", () => {
  const result = rankReconciliationCandidates(
    { amount: 189.9, date: "2026-09-12", description: "SUPERMERCADO CENTRAL" },
    [
      candidate({ id: "same" }),
      candidate({ id: "cent-off", amount: -189.91 }),
      candidate({ id: "too-far", purchaseDate: "2026-09-16" }),
    ],
  );
  assert.deepEqual(
    result.matches.map((match) => [match.candidate.id, match.dayDistance]),
    [["same", 2]],
  );
  assert.equal(result.status, "single");

  const floatingPoint = rankReconciliationCandidates(
    { amount: 0.3, date: "2026-09-10", description: null },
    [candidate({ amount: -(0.1 + 0.2) })],
  );
  assert.equal(floatingPoint.matches.length, 1, "binary floating point noise is not a mismatch");
});

test("a clear leader is single while close candidates stay for the user to choose", () => {
  const target = { amount: 12, date: "2026-09-10", description: "Padaria Pão Quente" };
  const clear = rankReconciliationCandidates(target, [
    candidate({ id: "bakery", name: "Padaria pao quente", amount: 12 }),
    candidate({ id: "other", name: "Uber", amount: 12, purchaseDate: "2026-09-13" }),
  ]);
  assert.equal(clear.status, "single");
  assert.equal(clear.matches[0]?.candidate.id, "bakery");

  const tied = rankReconciliationCandidates(target, [
    candidate({ id: "coffee-1", name: "Café", amount: 12 }),
    candidate({ id: "coffee-2", name: "Café", amount: 12 }),
  ]);
  assert.equal(tied.status, "multiple");
  assert.equal(rankReconciliationCandidates(target, []).status, "none");
});

test("identical batch rows are assigned to different transactions, best pairs first", () => {
  const assignments = assignReconciliationMatches(
    [
      { key: 1, target: { amount: 5, date: "2026-09-01", description: "Café" } },
      { key: 2, target: { amount: 5, date: "2026-09-01", description: "Café" } },
      { key: 3, target: { amount: 5, date: "2026-09-01", description: "Café" } },
    ],
    [
      candidate({ id: "x", name: "Café", amount: -5, purchaseDate: "2026-09-01" }),
      candidate({ id: "y", name: "Café", amount: -5, purchaseDate: "2026-09-02" }),
    ],
  );
  assert.equal(assignments.get(1)?.suggestedCandidateId, "x");
  assert.equal(assignments.get(1)?.status, "single");
  assert.equal(assignments.get(2)?.suggestedCandidateId, "y");
  assert.equal(assignments.get(3)?.suggestedCandidateId, null);
  assert.equal(assignments.get(3)?.status, "none");
});

test("a candidate reserved by a better row is not offered to another row", () => {
  const assignments = assignReconciliationMatches(
    [
      { key: "far", target: { amount: 50, date: "2026-09-04", description: "Farmácia" } },
      { key: "near", target: { amount: 50, date: "2026-09-01", description: "Farmácia" } },
    ],
    [candidate({ id: "pharmacy", name: "Farmácia", amount: -50, purchaseDate: "2026-09-01" })],
  );
  assert.equal(assignments.get("near")?.suggestedCandidateId, "pharmacy");
  assert.equal(assignments.get("far")?.suggestedCandidateId, null);
  assert.deepEqual(assignments.get("far")?.matches, []);
});

test("description similarity ignores accents, case and punctuation", () => {
  assert.equal(getDescriptionSimilarity("PIX - João Silva", "pix joao silva"), 1);
  assert.equal(getDescriptionSimilarity(null, "anything"), 0);
  assert.ok(getDescriptionSimilarity("Uber trip", "Uber eats") < 1);
});

test("the date tolerance is bounded", () => {
  const target = { amount: 1, date: "2026-09-01", description: null };
  assert.throws(() => rankReconciliationCandidates(target, [], { toleranceDays: -1 }), RangeError);
  assert.throws(() => rankReconciliationCandidates(target, [], { toleranceDays: 16 }), RangeError);
  assert.throws(() => rankReconciliationCandidates(target, [], { toleranceDays: 1.5 }), RangeError);
});

test("the window covers every date of a batch plus the tolerance, across months", () => {
  assert.deepEqual(getReconciliationWindow(["2026-03-01"]), {
    from: "2026-02-26",
    to: "2026-03-04",
  });
  assert.deepEqual(getReconciliationWindow(["2026-12-30", "2026-12-02", "2026-12-15"]), {
    from: "2026-11-29",
    to: "2027-01-02",
  });
  assert.deepEqual(getReconciliationWindow(["2026-05-10"], { toleranceDays: 0 }), {
    from: "2026-05-10",
    to: "2026-05-10",
  });
  assert.throws(() => getReconciliationWindow([]), RangeError);
  assert.throws(() => getReconciliationWindow(["2026-05-10"], { toleranceDays: 16 }), RangeError);
});

test("a statement row may only be a transaction of the same direction the bank shows", () => {
  assert.equal(isImportReconcilable({ origin: "regular", amount: -10 }, "expense"), true);
  assert.equal(isImportReconcilable({ origin: "regular", amount: 10 }, "expense"), false);
  assert.equal(isImportReconcilable({ origin: "refund", amount: 10 }, "income"), true);
  assert.equal(isImportReconcilable({ origin: "invoicePayment", amount: -10 }, "expense"), true);
  assert.equal(
    isImportReconcilable({ origin: "accountBalanceAdjustment", amount: -10 }, "expense"),
    false,
  );
  assert.equal(isImportReconcilable({ origin: "personSettlement", amount: 10 }, "income"), false);
});

test("a capture may be a payment or the outgoing leg of a transfer, never an adjustment", () => {
  assert.equal(isInboxReconcilable({ origin: "regular", type: "expense", amount: -5 }), true);
  assert.equal(isInboxReconcilable({ origin: "regular", type: "income", amount: 5 }), true);
  assert.equal(
    isInboxReconcilable({ origin: "invoicePayment", type: "expense", amount: -5 }),
    true,
  );
  assert.equal(isInboxReconcilable({ origin: "regular", type: "transfer", amount: -5 }), true);
  assert.equal(isInboxReconcilable({ origin: "regular", type: "transfer", amount: 5 }), false);
  assert.equal(isInboxReconcilable({ origin: "refund", type: "income", amount: 5 }), false);
  assert.equal(
    isInboxReconcilable({ origin: "accountBalanceAdjustment", type: "expense", amount: -5 }),
    false,
  );
});

test("a bill settled with separate interest and fines is known by the total the bank debited", () => {
  const paidLate = candidate({
    amount: -200,
    isSettled: true,
    settledAmount: 200,
    settledDate: "2026-11-22",
    lateChargeAmount: 15,
  });
  assert.deepEqual(getReconciliationReferences(paidLate).amountsCents, [20000, 21500]);
  const pending = candidate({ amount: -200, lateChargeAmount: 15 });
  assert.deepEqual(getReconciliationReferences(pending).amountsCents, [20000]);
  const ranked = rankReconciliationCandidates(
    { amount: 215, date: "2026-11-22", description: "PAG BOLETO SUPERMERCADO CENTRAL" },
    [paidLate],
  );
  assert.equal(ranked.status, "single");
});
