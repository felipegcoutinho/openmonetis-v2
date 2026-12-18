import assert from "node:assert/strict";
import test from "node:test";
import {
  assertInboxItemTransition,
  assertInboxItemUnlink,
  hasUnsafeInboxBatchCaptureText,
  type InboxSuggestedConfirmationCandidate,
  InboxTransitionError,
  planInboxSuggestedConfirmations,
  resolveUniqueInboxSourceMatch,
} from "./inbox";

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

test("resolveUniqueInboxSourceMatch distinguishes unique matches from ties", () => {
  const nubankCard = { id: "card-1", name: "Nubank", logo: null };
  const interBlack = { id: "card-2", name: "Inter Black", logo: null };
  const interGold = { id: "card-3", name: "Inter Gold", logo: null };
  const itauAccount = { id: "acc-1", name: "Itaú", logo: null };
  const nubankAccount = { id: "acc-2", name: "Nubank", logo: null };

  assert.deepEqual(resolveUniqueInboxSourceMatch("Nubank", [nubankCard], [itauAccount]), {
    status: "unique",
    source: { id: "card-1", kind: "card", name: "Nubank", logo: null },
  });
  assert.deepEqual(resolveUniqueInboxSourceMatch("Nubank", [nubankCard], [nubankAccount]), {
    status: "ambiguous",
  });
  assert.deepEqual(resolveUniqueInboxSourceMatch("Inter", [interBlack, interGold], []), {
    status: "ambiguous",
  });
  assert.deepEqual(resolveUniqueInboxSourceMatch("Desconhecido", [nubankCard], [itauAccount]), {
    status: "none",
  });
});

test("hasUnsafeInboxBatchCaptureText flags refunds, incoming transfers, and installments", () => {
  assert.equal(
    hasUnsafeInboxBatchCaptureText("Estorno", "Compra estornada no valor de R$ 50,00"),
    true,
  );
  assert.equal(
    hasUnsafeInboxBatchCaptureText("Pix recebido", "Você recebeu um Pix de R$ 100,00"),
    true,
  );
  assert.equal(hasUnsafeInboxBatchCaptureText("Compra", "Compra aprovada em 3x de R$ 40,00"), true);
  for (const text of [
    "Compra aprovada 3x R$ 40,00 LOJA",
    "Compra aprovada 3x R$40,00 LOJA",
    "Compra aprovada 12 x de R$ 40,00 LOJA",
    "Compra de R$ 480,00 12x sem juros",
    "Compra de R$ 480,00 12x s/ juros",
    "Compra de R$ 480,00 12x LOJA",
  ]) {
    assert.equal(hasUnsafeInboxBatchCaptureText("Compra", text), true, text);
  }
  for (const text of ["Compra 1x R$ 40,00 LOJA", "Compra de R$ 40,00 em Oficina 4x4"]) {
    assert.equal(hasUnsafeInboxBatchCaptureText("Compra", text), false, text);
  }
  assert.equal(
    hasUnsafeInboxBatchCaptureText("Compra aprovada", "Compra no crédito R$ 40,00 em Drogaria X"),
    false,
  );
});

function makeCandidate(
  overrides: Partial<InboxSuggestedConfirmationCandidate> = {},
): InboxSuggestedConfirmationCandidate {
  return {
    id: "item-1",
    sourceAppName: "Nubank",
    originalTitle: "Compra aprovada",
    originalText: "Compra no crédito R$ 28,90 em Uber",
    parsedName: "Uber *Trip",
    parsedAmount: 28.9,
    purchaseDate: "2026-12-10",
    suggestion: {
      categoryId: "cat-1",
      personId: null,
      appliedRules: [{ id: "rule-1", name: "Transporte", fields: ["categoryId"] }],
    },
    hasExistingMatch: false,
    invoicePeriod: "2026-12",
    ...overrides,
  };
}

test("planInboxSuggestedConfirmations builds ready items for cards and accounts with partial rules", () => {
  const plan = planInboxSuggestedConfirmations({
    items: [
      makeCandidate({ id: "card-item", sourceAppName: "Nubank" }),
      makeCandidate({
        id: "account-item",
        sourceAppName: "Itaú",
        parsedName: "Padaria Central",
        parsedAmount: 19.5,
        suggestion: {
          categoryId: null,
          personId: "person-2",
          appliedRules: [{ id: "rule-2", name: "Pessoa B", fields: ["personId"] }],
        },
        invoicePeriod: null,
      }),
    ],
    cards: [
      {
        id: "card-1",
        name: "Nubank",
        logo: null,
        limitCents: 100_000,
        usedCents: 0,
        paidInvoicePeriods: new Set(),
      },
    ],
    accounts: [{ id: "acc-1", name: "Itaú", logo: null }],
    defaultPersonId: "person-admin",
  });

  assert.equal(plan.ready.length, 2);
  assert.equal(plan.skipped.length, 0);
  assert.deepEqual(plan.ready[0], {
    id: "card-item",
    name: "Uber *Trip",
    amount: 28.9,
    purchaseDate: "2026-12-10",
    source: { id: "card-1", kind: "card", name: "Nubank", logo: null },
    paymentMethod: "credit_card",
    cardId: "card-1",
    accountId: null,
    isSettled: null,
    categoryId: "cat-1",
    personId: "person-admin",
    usedDefaultPerson: true,
    appliedRules: [{ id: "rule-1", name: "Transporte", fields: ["categoryId"] }],
  });
  assert.deepEqual(plan.ready[1], {
    id: "account-item",
    name: "Padaria Central",
    amount: 19.5,
    purchaseDate: "2026-12-10",
    source: { id: "acc-1", kind: "account", name: "Itaú", logo: null },
    paymentMethod: "pix",
    cardId: null,
    accountId: "acc-1",
    isSettled: true,
    categoryId: null,
    personId: "person-2",
    usedDefaultPerson: false,
    appliedRules: [{ id: "rule-2", name: "Pessoa B", fields: ["personId"] }],
  });
});

test("planInboxSuggestedConfirmations skips duplicates in batch, paid invoices, and cumulative card limit overflow", () => {
  const plan = planInboxSuggestedConfirmations({
    items: [
      makeCandidate({ id: "dup-1", parsedAmount: 45, purchaseDate: "2026-12-10" }),
      makeCandidate({ id: "dup-2", parsedAmount: 45, purchaseDate: "2026-12-12" }),
      makeCandidate({ id: "paid", parsedAmount: 30, invoicePeriod: "2026-11" }),
      makeCandidate({ id: "limit-1", parsedAmount: 90, purchaseDate: "2026-12-01" }),
      makeCandidate({ id: "limit-2", parsedAmount: 90, purchaseDate: "2026-12-06" }),
      makeCandidate({ id: "limit-3", parsedAmount: 90, purchaseDate: "2026-12-11" }),
    ],
    cards: [
      {
        id: "card-1",
        name: "Nubank",
        logo: null,
        limitCents: 20_000,
        usedCents: 0,
        paidInvoicePeriods: new Set(["2026-11"]),
      },
    ],
    accounts: [],
    defaultPersonId: "person-admin",
  });

  assert.deepEqual(
    plan.ready.map((item) => item.id),
    ["limit-1", "limit-2"],
  );
  assert.deepEqual(plan.skipped, [
    { id: "dup-1", reason: "duplicate_in_batch" },
    { id: "dup-2", reason: "duplicate_in_batch" },
    { id: "paid", reason: "invoice_already_paid" },
    { id: "limit-3", reason: "card_limit_exceeded" },
  ]);
  assert.deepEqual(plan.skippedByReason, {
    duplicate_in_batch: 2,
    invoice_already_paid: 1,
    card_limit_exceeded: 1,
  });
});

test("planInboxSuggestedConfirmations skips missing fields, unmatched rules, existing matches, and unsafe text", () => {
  const plan = planInboxSuggestedConfirmations({
    items: [
      makeCandidate({ id: "no-name", parsedName: null }),
      makeCandidate({
        id: "no-rule",
        suggestion: { categoryId: null, personId: null, appliedRules: [] },
      }),
      makeCandidate({
        id: "refund",
        originalText: "Compra estornada R$ 28,90",
      }),
      makeCandidate({ id: "matched", hasExistingMatch: true }),
    ],
    cards: [
      {
        id: "card-1",
        name: "Nubank",
        logo: null,
        limitCents: 100_000,
        usedCents: 0,
        paidInvoicePeriods: new Set(),
      },
    ],
    accounts: [],
    defaultPersonId: "person-admin",
  });

  assert.equal(plan.ready.length, 0);
  assert.deepEqual(plan.skipped, [
    { id: "no-name", reason: "missing_required_fields" },
    { id: "no-rule", reason: "no_rule_applied" },
    { id: "refund", reason: "unsafe_capture_text" },
    { id: "matched", reason: "existing_match" },
  ]);
});
