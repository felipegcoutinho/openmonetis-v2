import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { ImportTransactionsInputSchema } from "./transactions";

function importInput(
  destinationType: "account" | "card",
  rowPaymentMethod?: "pix" | "debit_card" | "credit_card",
) {
  return {
    sourceFingerprint: "a".repeat(64),
    destinationType,
    destinationId: randomUUID(),
    paymentMethod: destinationType === "card" ? "credit_card" : "pix",
    invoicePeriod: destinationType === "card" ? "2026-10" : null,
    rows: [
      {
        externalId: "row-1",
        purchaseDate: "2026-09-01",
        amount: 10,
        name: "Mercado",
        type: "expense",
        personId: randomUUID(),
        categoryId: randomUUID(),
        ...(rowPaymentMethod ? { paymentMethod: rowPaymentMethod } : {}),
      },
    ],
  };
}

test("import rows may override the batch payment method within the destination rules", () => {
  assert.equal(ImportTransactionsInputSchema.safeParse(importInput("account")).success, true);
  assert.equal(
    ImportTransactionsInputSchema.safeParse(importInput("account", "debit_card")).success,
    true,
  );
  assert.equal(
    ImportTransactionsInputSchema.safeParse(importInput("card", "credit_card")).success,
    true,
  );

  for (const [destinationType, paymentMethod] of [
    ["account", "credit_card"],
    ["card", "pix"],
  ] as const) {
    const result = ImportTransactionsInputSchema.safeParse(
      importInput(destinationType, paymentMethod),
    );
    assert.equal(result.success, false);
    assert.deepEqual(result.error?.issues[0]?.path, ["rows", 0, "paymentMethod"]);
  }
});

test("an imported transfer row names its direction and another account, never a category", () => {
  const base = importInput("account");
  const transferRow = {
    externalId: "row-2",
    purchaseDate: "2026-09-02",
    amount: 300,
    name: "TED reserva",
    type: "transfer",
    personId: randomUUID(),
    transferDirection: "outgoing",
    transferAccountId: randomUUID(),
  };
  const parse = (row: Record<string, unknown>, input: Record<string, unknown> = base) =>
    ImportTransactionsInputSchema.safeParse({ ...input, rows: [row] });

  assert.equal(parse(transferRow).success, true);
  assert.equal(parse({ ...transferRow, paymentMethod: "bank_transfer" }).success, true);
  assert.equal(parse({ ...transferRow, transferDirection: "incoming" }).success, true);

  const refused: Array<[string, Record<string, unknown>, Record<string, unknown>?]> = [
    ["on a card", transferRow, importInput("card")],
    ["without a direction", { ...transferRow, transferDirection: undefined }],
    ["without the other account", { ...transferRow, transferAccountId: undefined }],
    ["to the destination itself", { ...transferRow, transferAccountId: base.destinationId }],
    ["without a person", { ...transferRow, personId: undefined }],
    ["with a category", { ...transferRow, categoryId: randomUUID() }],
    ["paid by pix", { ...transferRow, paymentMethod: "pix" }],
    [
      "reconciled",
      { ...transferRow, resolution: "reconcile", reconcileTransactionId: randomUUID() },
    ],
  ];
  for (const [reason, row, input] of refused)
    assert.equal(parse(row, input).success, false, `a transfer row ${reason} is refused`);

  const { rows } = base;
  for (const extra of [{ transferDirection: "outgoing" }, { transferAccountId: randomUUID() }])
    assert.equal(
      parse({ ...rows[0], ...extra }).success,
      false,
      "only transfer rows carry transfer fields",
    );
});
