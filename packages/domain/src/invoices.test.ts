import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateInvoicePersonBalances,
  calculateInvoiceTotalAmount,
  createInvoiceAdjustmentDraft,
  type InvoicePersonBalance,
  type InvoicePersonMovement,
  limitInvoicePersonRemaining,
  validateInvoicePaymentAllocations,
} from "./invoices";

function movement(
  personId: string,
  amount: number,
  overrides: Partial<InvoicePersonMovement> = {},
): InvoicePersonMovement {
  return {
    personId,
    personName: personId === "admin" ? "Admin" : `Pessoa ${personId}`,
    personAvatarUrl: null,
    personRole: personId === "admin" ? "admin" : "external",
    amount,
    ...overrides,
  };
}

function balance(personId: string, remainingAmount: number): InvoicePersonBalance {
  return {
    personId,
    personName: personId,
    personAvatarUrl: null,
    personRole: "external",
    amount: remainingAmount,
    paidAmount: 0,
    remainingAmount,
  };
}

test("invoice balances add each person's expenses in cents and subtract what they paid", () => {
  const balances = calculateInvoicePersonBalances(
    [
      movement("admin", -0.1),
      movement("admin", -0.2),
      movement("ana", -50),
      movement("ana", -25.5),
    ],
    [{ personId: "ana", amount: 30 }],
  );

  assert.deepEqual(
    balances.map(({ personId, amount, paidAmount, remainingAmount }) => ({
      personId,
      amount,
      paidAmount,
      remainingAmount,
    })),
    [
      { personId: "ana", amount: 75.5, paidAmount: 30, remainingAmount: 45.5 },
      { personId: "admin", amount: 0.3, paidAmount: 0, remainingAmount: 0.3 },
    ],
  );
});

test("invoice balances offset refunds and drop people who owe nothing", () => {
  const balances = calculateInvoicePersonBalances(
    [movement("admin", -40), movement("admin", 40), movement("ana", 15), movement("bia", -10)],
    [],
  );

  assert.deepEqual(
    balances.map((item) => item.personId),
    ["bia"],
  );
});

test("invoice balances cap the paid amount at what the person owes", () => {
  const [ana] = calculateInvoicePersonBalances(
    [movement("ana", -20)],
    [
      { personId: "ana", amount: 15 },
      { personId: "ana", amount: 15 },
    ],
  );

  assert.equal(ana?.paidAmount, 20);
  assert.equal(ana?.remainingAmount, 0);
});

test("invoice balances ignore payments from people without movements", () => {
  const balances = calculateInvoicePersonBalances(
    [movement("ana", -20)],
    [{ personId: "ghost", amount: 50 }],
  );

  assert.deepEqual(
    balances.map((item) => [item.personId, item.remainingAmount]),
    [["ana", 20]],
  );
});

test("invoice balances list the largest remaining amount first, then by name", () => {
  const balances = calculateInvoicePersonBalances(
    [
      movement("c", -10, { personName: "Carla" }),
      movement("b", -10, { personName: "Bruno" }),
      movement("a", -30, { personName: "Zeca" }),
    ],
    [],
  );

  assert.deepEqual(
    balances.map((item) => item.personName),
    ["Zeca", "Bruno", "Carla"],
  );
});

test("invoice balances keep the identity of the person's first movement", () => {
  const [person] = calculateInvoicePersonBalances(
    [
      movement("ana", -10, { personName: "Ana", personAvatarUrl: "ana.png" }),
      movement("ana", -10, { personName: "Outro nome", personAvatarUrl: null }),
    ],
    [],
  );

  assert.equal(person?.personName, "Ana");
  assert.equal(person?.personAvatarUrl, "ana.png");
  assert.equal(person?.personRole, "external");
});

test("a credit covers the admin first and then the others, never above what the invoice owes", () => {
  const admin = { ...balance("admin", 100), personRole: "admin" as const };
  const remaining = (invoiceRemaining: number) =>
    limitInvoicePersonRemaining([admin, balance("ana", 50)], invoiceRemaining).map((person) => [
      person.personId,
      person.remainingAmount,
    ]);

  assert.deepEqual(remaining(150), [
    ["admin", 100],
    ["ana", 50],
  ]);
  assert.deepEqual(remaining(109.99), [
    ["admin", 59.99],
    ["ana", 50],
  ]);
  assert.deepEqual(remaining(20), [
    ["ana", 20],
    ["admin", 0],
  ]);
  assert.deepEqual(remaining(0), [
    ["admin", 0],
    ["ana", 0],
  ]);
});

test("payment allocations total the amounts paid per person", () => {
  const result = validateInvoicePaymentAllocations(
    [balance("ana", 45.5), balance("bia", 10)],
    [
      { personId: "ana", amount: 45.5 },
      { personId: "bia", amount: 0.1 },
    ],
  );

  assert.deepEqual(result, { totalAmount: 45.6 });
});

test("payment allocations reject a person allocated twice", () => {
  assert.throws(
    () =>
      validateInvoicePaymentAllocations(
        [balance("ana", 50)],
        [
          { personId: "ana", amount: 10 },
          { personId: "ana", amount: 10 },
        ],
      ),
    { name: "RangeError", message: "duplicate_person" },
  );
});

test("payment allocations reject amounts above the balance, zero, negative or unknown people", () => {
  const balances = [balance("ana", 50)];
  for (const allocation of [
    { personId: "ana", amount: 50.01 },
    { personId: "ana", amount: 0 },
    { personId: "ana", amount: -5 },
    { personId: "ghost", amount: 1 },
  ]) {
    assert.throws(() => validateInvoicePaymentAllocations(balances, [allocation]), {
      name: "RangeError",
      message: "amount_exceeds_person_balance",
    });
  }
});

test("payment allocations require at least one amount", () => {
  assert.throws(() => validateInvoicePaymentAllocations([balance("ana", 50)], []), {
    name: "RangeError",
    message: "payment_amount_required",
  });
});

test("invoice adjustment drafts the expense that moves the total to the desired amount", () => {
  assert.deepEqual(createInvoiceAdjustmentDraft(100, 120.5), {
    amount: "-20.50",
    type: "expense",
  });
  assert.deepEqual(createInvoiceAdjustmentDraft(100, 80), { amount: "20.00", type: "expense" });
});

test("invoice adjustment is skipped when the totals already match in cents", () => {
  assert.equal(createInvoiceAdjustmentDraft(0.1 + 0.2, 0.3), null);
});

test("invoice total reconciles participant balances with the card summary under cross-person refunds", () => {
  const people = calculateInvoicePersonBalances(
    [movement("alice", -100), movement("bruno", 30)],
    [],
  );
  assert.equal(calculateInvoiceTotalAmount(people, 70), 70);
  assert.equal(calculateInvoiceTotalAmount(people, 0), 0);
});
