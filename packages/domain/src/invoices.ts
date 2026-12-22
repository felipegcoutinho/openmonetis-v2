import { fromCents, toCents } from "./money";
export type InvoicePersonMovement = {
  personId: string;
  personName: string;
  personAvatarUrl: string | null;
  personRole: "admin" | "external";
  amount: number;
};

export type InvoicePersonPayment = { personId: string; amount: number };

export type InvoicePersonBalance = {
  personId: string;
  personName: string;
  personAvatarUrl: string | null;
  personRole: "admin" | "external";
  amount: number;
  paidAmount: number;
  remainingAmount: number;
};

export type InvoiceAdjustmentDraft = {
  amount: string;
  type: "expense";
};

export function calculateInvoicePersonBalances(
  movements: InvoicePersonMovement[],
  payments: InvoicePersonPayment[],
): InvoicePersonBalance[] {
  const people = new Map<string, InvoicePersonBalance>();
  for (const movement of movements) {
    const current = people.get(movement.personId) ?? {
      personId: movement.personId,
      personName: movement.personName,
      personAvatarUrl: movement.personAvatarUrl,
      personRole: movement.personRole,
      amount: 0,
      paidAmount: 0,
      remainingAmount: 0,
    };
    current.amount -= toCents(movement.amount);
    people.set(movement.personId, current);
  }
  const paidByPerson = new Map<string, number>();
  for (const payment of payments) {
    paidByPerson.set(
      payment.personId,
      (paidByPerson.get(payment.personId) ?? 0) + toCents(payment.amount),
    );
  }
  return [...people.values()]
    .map((person) => {
      const amount = Math.max(0, person.amount);
      const paidAmount = Math.min(amount, paidByPerson.get(person.personId) ?? 0);
      return {
        ...person,
        amount: fromCents(amount),
        paidAmount: fromCents(paidAmount),
        remainingAmount: fromCents(amount - paidAmount),
      };
    })
    .filter((person) => person.amount > 0)
    .sort(compareInvoicePeople);
}

function compareInvoicePeople(a: InvoicePersonBalance, b: InvoicePersonBalance) {
  return b.remainingAmount - a.remainingAmount || a.personName.localeCompare(b.personName);
}

/**
 * Reconciles the invoice total with the card summary so a credit balance on one participant
 * cannot inflate the card's billable total above `calculateCardInvoiceSummary().amount`.
 */
export function calculateInvoiceTotalAmount(
  people: readonly Pick<InvoicePersonBalance, "amount">[],
  summaryAmount: number,
) {
  const peopleAmountCents = people.reduce((sum, item) => sum + toCents(item.amount), 0);
  const summaryCents = Math.max(0, toCents(summaryAmount));
  return fromCents(Math.min(peopleAmountCents, summaryCents));
}

/**
 * Keeps what people still owe within what is left of the invoice. A credit nobody owes against
 * covers the admin first, who settles with the others apart from the invoice.
 */
export function limitInvoicePersonRemaining(
  people: readonly InvoicePersonBalance[],
  invoiceRemainingAmount: number,
): InvoicePersonBalance[] {
  let surplusCents =
    people.reduce((sum, person) => sum + toCents(person.remainingAmount), 0) -
    Math.max(0, toCents(invoiceRemainingAmount));
  if (surplusCents <= 0) return [...people];

  const remainingByPerson = new Map<string, number>();
  const adminFirst = [
    ...people.filter((person) => person.personRole === "admin"),
    ...people.filter((person) => person.personRole !== "admin"),
  ];
  for (const person of adminFirst) {
    const remainingCents = toCents(person.remainingAmount);
    const coveredCents = Math.min(surplusCents, remainingCents);
    surplusCents -= coveredCents;
    remainingByPerson.set(person.personId, fromCents(remainingCents - coveredCents));
  }
  return people
    .map((person) => ({
      ...person,
      remainingAmount: remainingByPerson.get(person.personId) ?? 0,
    }))
    .sort(compareInvoicePeople);
}

export function validateInvoicePaymentAllocations(
  balances: InvoicePersonBalance[],
  allocations: InvoicePersonPayment[],
) {
  const remainingByPerson = new Map(
    balances.map((item) => [item.personId, toCents(item.remainingAmount)]),
  );
  const allocated = new Set<string>();
  let totalCents = 0;
  for (const allocation of allocations) {
    if (allocated.has(allocation.personId)) throw new RangeError("duplicate_person");
    allocated.add(allocation.personId);
    const amount = toCents(allocation.amount);
    if (amount <= 0 || amount > (remainingByPerson.get(allocation.personId) ?? 0)) {
      throw new RangeError("amount_exceeds_person_balance");
    }
    totalCents += amount;
  }
  if (!totalCents) throw new RangeError("payment_amount_required");
  return { totalAmount: fromCents(totalCents) };
}

export function createInvoiceAdjustmentDraft(
  currentAmount: number,
  desiredAmount: number,
): InvoiceAdjustmentDraft | null {
  const adjustmentCents = toCents(desiredAmount) - toCents(currentAmount);
  if (adjustmentCents === 0) return null;

  return {
    amount: fromCents(-adjustmentCents).toFixed(2),
    type: "expense",
  };
}
