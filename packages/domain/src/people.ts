import {
  calculateExpenseImpact,
  type PaymentMethod,
  settlesCountedSpending,
  type TransactionOrigin,
  type TransactionType,
} from "./transactions";

export type AuthenticatedUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  providerAvatarUrl?: string | null;
};

export type AdminPersonDraft = {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  providerAvatarUrl: string | null;
  note: null;
  role: "admin";
  status: "active";
};

export const defaultAdminPersonAvatarUrl = "/avatars/default_icon.png";

type CreateAdminPersonDraftOptions = {
  avatarUrl?: string | null;
};

export class PersonStatusRuleError extends Error {
  readonly code = "admin_person_must_be_active";

  constructor() {
    super("The admin person must remain active");
    this.name = "PersonStatusRuleError";
  }
}

export function assertPersonStatusAllowed(
  role: "admin" | "external",
  status: "active" | "inactive",
) {
  if (role === "admin" && status === "inactive") throw new PersonStatusRuleError();
}

export function createAdminPersonDraft(
  user: AuthenticatedUser,
  options: CreateAdminPersonDraftOptions = {},
): AdminPersonDraft {
  return {
    userId: user.id,
    name: user.name.trim() || "Administrador",
    email: user.email,
    avatarUrl: options.avatarUrl?.trim() || defaultAdminPersonAvatarUrl,
    providerAvatarUrl: user.providerAvatarUrl?.trim() || null,
    note: null,
    role: "admin",
    status: "active",
  };
}

export type ExternalPersonDraft = {
  userId: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  providerAvatarUrl: null;
  note: string | null;
  role: "external";
  status: "active" | "inactive";
};

export function createExternalPersonDraft(
  input: Omit<ExternalPersonDraft, "providerAvatarUrl" | "role">,
): ExternalPersonDraft {
  return {
    ...input,
    name: input.name.trim(),
    email: input.email?.trim() || null,
    avatarUrl: input.avatarUrl?.trim() || null,
    providerAvatarUrl: null,
    note: input.note?.trim() || null,
    role: "external",
  };
}

export type PersonFinancialEntry = {
  amount: number;
  origin: TransactionOrigin;
  paymentMethod: PaymentMethod;
  period: string;
  type: TransactionType;
};

export const personPaymentMethods = [
  "credit_card",
  "debit_card",
  "pix",
  "cash",
  "boleto",
  "benefits",
  "bank_transfer",
] as const;

// Invoice payments settle purchases already counted on the card; balance adjustments are not spending.
function isExcludedFromPersonExpenses(entry: Pick<PersonFinancialEntry, "origin">) {
  return settlesCountedSpending(entry.origin) || entry.origin === "accountBalanceAdjustment";
}

function createPaymentMethodTotals() {
  return new Map<PersonFinancialEntry["paymentMethod"], number>(
    personPaymentMethods.map((method) => [method, 0]),
  );
}

function resolvePaymentMethodAmountsCents(
  rawTotals: Map<PersonFinancialEntry["paymentMethod"], number>,
  totalExpensesCents: number,
) {
  if (totalExpensesCents <= 0) {
    return new Map<PersonFinancialEntry["paymentMethod"], number>(
      personPaymentMethods.map((method) => [method, 0]),
    );
  }

  const positiveEntries = personPaymentMethods.map((method) => ({
    method,
    cents: Math.max(0, rawTotals.get(method) ?? 0),
  }));
  const positiveTotalCents = positiveEntries.reduce((sum, item) => sum + item.cents, 0);
  if (positiveTotalCents <= totalExpensesCents) {
    return new Map(positiveEntries.map((item) => [item.method, item.cents]));
  }

  // When a net refund in one payment method reduces another method's spending, allocate the net
  // month total proportionally across positive methods so parts conserve the total and stay <= 100%.
  const withShares = positiveEntries.map((item, index) => {
    const numerator = item.cents * totalExpensesCents;
    return {
      method: item.method,
      index,
      base: Math.floor(numerator / positiveTotalCents),
      remainder: numerator % positiveTotalCents,
    };
  });
  let remaining = totalExpensesCents - withShares.reduce((sum, item) => sum + item.base, 0);
  const byRemainder = [...withShares].sort(
    (left, right) => right.remainder - left.remainder || left.index - right.index,
  );
  for (const item of byRemainder) {
    if (remaining <= 0) break;
    item.base += 1;
    remaining -= 1;
  }
  return new Map(withShares.map((item) => [item.method, item.base]));
}

export function calculatePersonFinancialSummary(
  entries: PersonFinancialEntry[],
  periods: string[],
  selectedPeriod: string,
) {
  const expensesByPeriod = new Map(periods.map((period) => [period, 0]));
  const paymentMethodsByPeriod = new Map(
    periods.map((period) => [period, createPaymentMethodTotals()]),
  );
  for (const entry of entries) {
    if (isExcludedFromPersonExpenses(entry)) continue;
    const amount = Math.round(calculateExpenseImpact(entry) * 100);
    if (amount === 0 || !expensesByPeriod.has(entry.period)) continue;
    expensesByPeriod.set(entry.period, (expensesByPeriod.get(entry.period) as number) + amount);

    const periodPaymentMethods = paymentMethodsByPeriod.get(entry.period);
    if (periodPaymentMethods?.has(entry.paymentMethod)) {
      periodPaymentMethods.set(
        entry.paymentMethod,
        (periodPaymentMethods.get(entry.paymentMethod) as number) + amount,
      );
    }
  }

  const totalExpensesCents = Math.max(0, expensesByPeriod.get(selectedPeriod) ?? 0);
  const selectedPaymentMethodTotals = resolvePaymentMethodAmountsCents(
    paymentMethodsByPeriod.get(selectedPeriod) ?? createPaymentMethodTotals(),
    totalExpensesCents,
  );
  const highestHistoryCents = Math.max(0, ...expensesByPeriod.values());

  return {
    period: selectedPeriod,
    totalExpenses: totalExpensesCents / 100,
    history: periods.map((period) => {
      const expensesCents = Math.max(0, expensesByPeriod.get(period) as number);
      const periodPaymentMethodTotals = resolvePaymentMethodAmountsCents(
        paymentMethodsByPeriod.get(period) ?? createPaymentMethodTotals(),
        expensesCents,
      );
      return {
        period,
        expenses: expensesCents / 100,
        percentage:
          highestHistoryCents > 0 ? Math.round((expensesCents / highestHistoryCents) * 100) : 0,
        paymentMethods: personPaymentMethods.map((paymentMethod) => ({
          paymentMethod,
          amount: (periodPaymentMethodTotals.get(paymentMethod) as number) / 100,
        })),
      };
    }),
    paymentMethods: personPaymentMethods.map((paymentMethod) => {
      const amountCents = selectedPaymentMethodTotals.get(paymentMethod) as number;
      return {
        paymentMethod,
        amount: amountCents / 100,
        percentage:
          totalExpensesCents > 0 ? Math.round((amountCents / totalExpensesCents) * 1_000) / 10 : 0,
      };
    }),
  };
}
