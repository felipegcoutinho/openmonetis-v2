import assert from "node:assert/strict";
import test from "node:test";
import {
  createRecurringExpensesService,
  type RecurringExpenseRuleRecord,
  type RecurringExpensesRepository,
} from "./recurring-expenses.service";

const userId = "10000000-0000-4000-8000-000000000001";

function recurringRule(id: string, amount: string): RecurringExpenseRuleRecord {
  return {
    id,
    userId,
    seriesId: `${id.slice(0, -1)}9`,
    anchorDate: new Date("2026-01-01T00:00:00.000Z"),
    personId: "20000000-0000-4000-8000-000000000002",
    type: "expense",
    paymentMethod: "pix",
    name: `Recorrência ${id}`,
    amount,
    adminAmount: amount,
    startDate: new Date("2026-01-01T00:00:00.000Z"),
    endDate: null,
    frequency: "monthly",
    accountId: "30000000-0000-4000-8000-000000000003",
    cardId: null,
    categoryId: "40000000-0000-4000-8000-000000000004",
    sourceAccountId: null,
    destinationAccountId: null,
    dueDate: null,
    isSettled: false,
    note: null,
    status: "active",
    personName: "Pessoa principal",
    personAvatarUrl: null,
    personRole: "admin",
    accountName: "Conta principal",
    accountLogo: null,
    categoryName: "Assinaturas",
    categoryIcon: "repeat",
    cardName: null,
    cardLogo: null,
    cardClosingDay: null,
    cardClosingRuleType: null,
    cardClosingOffsetDays: null,
    cardClosingOffsetMode: null,
    cardClosingDayPurchasesNextInvoice: null,
    cardDueDay: null,
    hasSplits: false,
  };
}

const rules = [
  recurringRule("50000000-0000-4000-8000-000000000005", "-0.10"),
  recurringRule("60000000-0000-4000-8000-000000000006", "-0.20"),
];

const repository: RecurringExpensesRepository = {
  findForUser: async () => null,
  listForPeriod: async () => rules,
  listOccurrenceStates: async () => [],
  listSplitPeople: async () => [],
  versionForUser: async () => false,
};

test("recurring projections preserve cent precision", async () => {
  const service = createRecurringExpensesService(repository, () => "2026-08-30");

  const report = await service.report("2026-08", userId);

  assert.equal(report.summary.projectedTotal, 0.3);
  assert.deepEqual(
    report.projections.map((projection) => projection.total),
    [0.3, 0.3, 0.3],
  );
  assert.ok(report.projections.every((projection) => Number.isInteger(projection.total * 100)));
});

test("versioned recurrence preserves its calendar anchor and settlement by series", async () => {
  const version = {
    ...recurringRule("50000000-0000-4000-8000-000000000005", "-100.00"),
    anchorDate: new Date("2026-01-31T00:00:00.000Z"),
    startDate: new Date("2026-02-28T00:00:00.000Z"),
  };
  const service = createRecurringExpensesService(
    {
      ...repository,
      listForPeriod: async () => [version],
      listOccurrenceStates: async () => [
        {
          recurringSeriesId: version.seriesId,
          purchaseDate: new Date("2026-03-31T00:00:00.000Z"),
          isSettled: true,
        },
      ],
    },
    () => "2026-03-01",
  );

  const result = await service.list("2026-03", userId);

  assert.equal(result.items[0]?.purchaseDate, "2026-03-31");
  assert.equal(result.items[0]?.isSettled, true);
});

async function synchronizedPeriodsAfterEdit(
  occurrenceDate: string,
  findFirstPeriod: () => Promise<string | null>,
) {
  const rule = {
    ...recurringRule("50000000-0000-4000-8000-000000000005", "-100.00"),
    anchorDate: new Date("1000-01-01T00:00:00.000Z"),
    startDate: new Date("1000-01-01T00:00:00.000Z"),
  };
  const synchronizedPeriods: string[] = [];
  const service = createRecurringExpensesService(
    {
      ...repository,
      findForUser: async () => ({
        ...rule,
        personRole: "admin",
        splits: [],
      }),
      versionForUser: async () => true,
    },
    () => "2026-09-22",
    {
      findFirstPeriod,
      synchronize: async (_ownerUserId, period) => {
        synchronizedPeriods.push(period);
      },
    },
  );

  await service.update("50000000-0000-4000-8000-000000000005", occurrenceDate, userId, {
    scope: "future",
    name: "Recorrência atualizada",
    amount: 100,
  });
  return synchronizedPeriods;
}

test("editing a past occurrence reconciles every affected external expense period", async () => {
  assert.deepEqual(await synchronizedPeriodsAfterEdit("2026-07-01", async () => "2026-01"), [
    "2026-07",
    "2026-08",
    "2026-09",
  ]);
});

test("editing a centuries-old occurrence only reconciles months since the first connection", async () => {
  assert.deepEqual(await synchronizedPeriodsAfterEdit("1000-01-01", async () => "2026-08"), [
    "2026-08",
    "2026-09",
  ]);
  assert.deepEqual(await synchronizedPeriodsAfterEdit("1000-01-01", async () => null), []);
});

test("a failure to find the first connection does not undo a saved edit", async (t) => {
  const logged = t.mock.method(console, "error", () => undefined);
  const periods = await synchronizedPeriodsAfterEdit("2026-07-01", async () => {
    throw new Error("Database unavailable");
  });
  assert.deepEqual(periods, []);
  assert.equal(logged.mock.callCount(), 1);
});
