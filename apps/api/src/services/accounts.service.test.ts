import assert from "node:assert/strict";
import test from "node:test";
import type { ApiError } from "../utils/errors";
import type { AccountsRepository } from "./accounts.service";
import { createAccountsService } from "./accounts.service";

const userId = "10000000-0000-4000-8000-000000000001";
const accountId = "20000000-0000-4000-8000-000000000002";

const account = {
  id: accountId,
  userId,
  name: "Conta principal",
  type: "checking",
  logo: null,
  note: null,
  excludeFromBalance: false,
  allowNegativeBalance: false,
  isArchived: false,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
} as const;

function createRepository(overrides: Partial<AccountsRepository> = {}): AccountsRepository {
  return new Proxy(
    {
      listByUser: async () => [account],
      listSettledAccountPostingsThroughPeriod: async () => [],
      listAccountRecurringRulesThroughPeriod: async () => [],
      listRecurringOccurrenceStatesThroughPeriod: async () => [],
      ...overrides,
    },
    {
      get(target, property) {
        if (property in target) return target[property as keyof typeof target];
        return async () => {
          throw new Error(`Unexpected repository call: ${String(property)}`);
        };
      },
    },
  ) as AccountsRepository;
}

test("paid boleto affects the account in the payment month, not the due month", async () => {
  const service = createAccountsService(
    createRepository({
      listSettledAccountPostingsThroughPeriod: async () => [
        {
          accountId,
          period: "2026-09",
          paymentMethod: "boleto",
          boletoPaymentDate: "2026-08-31",
          amount: "-100.00",
        },
      ],
    }),
  );

  const [august, september] = await Promise.all([
    service.list(userId, "2026-08"),
    service.list(userId, "2026-09"),
  ]);

  assert.deepEqual(august[0]?.summary, {
    period: "2026-08",
    openingBalance: 0,
    income: 0,
    expenses: 100,
    netAmount: -100,
    balance: -100,
  });
  assert.deepEqual(september[0]?.summary, {
    period: "2026-09",
    openingBalance: -100,
    income: 0,
    expenses: 0,
    netAmount: 0,
    balance: -100,
  });
});

test("balance snapshot follows the account balance for boletos settled outside the due month", async () => {
  const service = createAccountsService(
    createRepository({
      findByIdForUser: async () => account,
      listSettledAccountPostingsThroughPeriod: async () => [
        {
          accountId,
          period: "2027-01",
          paymentMethod: "boleto",
          settledDate: "2026-12-20",
          amount: "500.00",
        },
        {
          accountId,
          period: "2026-11",
          paymentMethod: "boleto",
          settledDate: "2027-01-05",
          amount: "-30.00",
        },
      ],
    }),
  );

  for (const [period, balance] of [
    ["2026-11", 0],
    ["2026-12", 500],
    ["2027-01", 470],
  ] as const) {
    assert.equal((await service.get(accountId, userId, period)).summary.balance, balance);
    assert.deepEqual(await service.getBalanceSnapshot(accountId, userId, period), {
      displayed: balance,
      persisted: balance,
    });
  }
});

test("paid split boleto uses only the admin allocation returned by the repository", async () => {
  const service = createAccountsService(
    createRepository({
      listSettledAccountPostingsThroughPeriod: async () => [
        {
          accountId,
          period: "2026-09",
          paymentMethod: "boleto",
          boletoPaymentDate: "2026-09-07",
          amount: "-400.00",
        },
      ],
    }),
  );

  const result = await service.list(userId, "2026-09");

  assert.deepEqual(result[0]?.summary, {
    period: "2026-09",
    openingBalance: 0,
    income: 0,
    expenses: 400,
    netAmount: -400,
    balance: -400,
  });
});

test("early recurring boleto payment is posted before its occurrence due month", async () => {
  const recurringRuleId = "30000000-0000-4000-8000-000000000003";
  const recurringSeriesId = "30000000-0000-4000-8000-000000000004";
  const service = createAccountsService(
    createRepository({
      listAccountRecurringRulesThroughPeriod: async () => [
        {
          id: recurringRuleId,
          seriesId: recurringSeriesId,
          accountId,
          sourceAccountId: null,
          destinationAccountId: null,
          amount: "-250.00",
          type: "expense",
          paymentMethod: "boleto",
          anchorDate: "2026-09-01",
          startDate: "2026-09-01",
          endDate: null,
          dueDate: "2026-09-03",
          frequency: "monthly",
          isSettled: false,
        },
      ],
      listRecurringOccurrenceStatesThroughPeriod: async () => [
        {
          recurringSeriesId,
          purchaseDate: "2026-09-01",
          isSettled: true,
          accountId,
          boletoPaymentDate: "2026-08-29",
        },
      ],
    }),
  );

  const result = await service.list(userId, "2026-08");

  assert.deepEqual(result[0]?.summary, {
    period: "2026-08",
    openingBalance: 0,
    income: 0,
    expenses: 250,
    netAmount: -250,
    balance: -250,
  });
});

test("a balance read through the farthest month does not freeze the API", async () => {
  const service = createAccountsService(
    createRepository({
      // Rules saved before the date limit may still begin in the year 1000.
      listAccountRecurringRulesThroughPeriod: async () => [
        {
          id: "30000000-0000-4000-8000-000000000003",
          seriesId: "30000000-0000-4000-8000-000000000004",
          accountId,
          sourceAccountId: null,
          destinationAccountId: null,
          amount: "-250.00",
          type: "expense",
          paymentMethod: "pix",
          anchorDate: "1000-01-01",
          startDate: "1000-01-01",
          endDate: null,
          dueDate: null,
          frequency: "monthly",
          isSettled: false,
        },
      ],
    }),
  );

  const startedAt = performance.now();
  const result = await service.list(userId, "2100-12");
  assert.equal(result[0]?.summary.balance, 0);
  assert.ok(performance.now() - startedAt < 2_000);
});

test("balance adjustment uses the balance at the selected date", async () => {
  let insertedAmount = "";
  const service = createAccountsService(
    createRepository({
      findByIdForUser: async () => account,
      insertBalanceAdjustment: async (data) => {
        insertedAmount = data.amount;
      },
      listSettledAccountPostingsThroughPeriod: async () => [
        {
          accountId,
          period: "2026-09",
          postingDate: "2026-09-05",
          amount: "-100.00",
        },
        {
          accountId,
          period: "2026-09",
          postingDate: "2026-09-20",
          amount: "-200.00",
        },
      ],
    }),
    () => "2026-09-30",
  );

  const preview = await service.previewBalanceAdjustment(accountId, userId, {
    balance: -50,
    date: "2026-09-10",
  });
  assert.equal(preview.desiredBalance, -50);
  assert.equal(insertedAmount, "", "preview never writes an adjustment");
  assert.equal(preview.adjustmentAmount, -50 - preview.currentBalance);
  await service.adjustBalance(accountId, userId, { balance: -50, date: "2026-09-10" });

  assert.equal(insertedAmount, "50.00");
});

test("yield from the current balance uses the balance at the selected date", async () => {
  let insertedAmount = "";
  const service = createAccountsService(
    createRepository({
      findByIdForUser: async () => account,
      insertYield: async (data) => {
        insertedAmount = data.amount;
      },
      listSettledAccountPostingsThroughPeriod: async () => [
        { accountId, period: "2026-08", postingDate: "2026-08-05", amount: "1000.00" },
        { accountId, period: "2026-09", postingDate: "2026-09-15", amount: "-400.00" },
      ],
    }),
    () => "2026-09-30",
  );

  await service.addYield(accountId, userId, {
    mode: "currentBalance",
    balance: 1010,
    date: "2026-09-10",
  });

  assert.equal(insertedAmount, "10.00");
});

test("balance adjustments affect balance without becoming income or expenses", async () => {
  const service = createAccountsService(
    createRepository({
      listSettledAccountPostingsThroughPeriod: async () => [
        {
          accountId,
          period: "2026-09",
          postingDate: "2026-09-10",
          amount: "250.00",
          includeInSummary: false,
        },
      ],
    }),
  );

  const result = await service.list(userId, "2026-09");

  assert.deepEqual(result[0]?.summary, {
    period: "2026-09",
    openingBalance: 0,
    income: 0,
    expenses: 0,
    netAmount: 0,
    balance: 250,
  });
});

test("account cash flow uses owned postings and the boleto payment date", async () => {
  let requestedAccountId: string | undefined;
  const service = createAccountsService(
    createRepository({
      findByIdForUser: async () => account,
      listSettledAccountPostingsThroughPeriod: async (_userId, _period, id) => {
        requestedAccountId = id;
        return [
          {
            accountId,
            period: "2026-09",
            postingDate: "2026-08-29",
            paymentMethod: "boleto",
            boletoPaymentDate: "2026-08-29",
            amount: "-100.00",
          },
          {
            accountId,
            period: "2026-08",
            postingDate: "2026-08-30",
            amount: "250.00",
            includeInSummary: false,
          },
        ];
      },
    }),
  );

  const flow = await service.cashFlow(accountId, userId, "2026-08");
  assert.equal(requestedAccountId, accountId);
  assert.equal(flow.daily[28]?.expenses, 100);
  assert.equal(flow.daily[28]?.balance, -100);
  assert.equal(flow.daily[29]?.income, 0);
  assert.equal(flow.daily[29]?.balance, 150);
  assert.equal(flow.history.items.find((item) => item.period === "2026-08")?.balance, 150);
});

test("account cash flow rejects an account outside the user's ownership", async () => {
  const service = createAccountsService(createRepository({ findByIdForUser: async () => null }));

  await assert.rejects(
    service.cashFlow(accountId, userId, "2026-09"),
    (error: ApiError) => error.status === 404 && error.code === "account_not_found",
  );
});

test("balance adjustment rejects a future date", async () => {
  const service = createAccountsService(
    createRepository({ findByIdForUser: async () => account }),
    () => "2026-09-10",
  );

  await assert.rejects(
    service.adjustBalance(accountId, userId, { balance: 100, date: "2026-09-11" }),
    (error: ApiError) => error.code === "balance_adjustment_date_future" && error.status === 400,
  );
});

test("account deletion explains when a goal still links to the account", async () => {
  const service = createAccountsService(
    createRepository({ deleteInactiveForUser: async () => ({ status: "linked_goal" }) }),
  );

  await assert.rejects(
    service.remove(accountId, userId),
    (error: ApiError) => error.code === "account_has_linked_goal" && error.status === 409,
  );
});
