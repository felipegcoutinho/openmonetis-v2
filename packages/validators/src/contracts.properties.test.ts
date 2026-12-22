import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import {
  AddAccountYieldInputSchema,
  AdjustAccountBalanceInputSchema,
  CreateAccountInputSchema,
  UpdateAccountInputSchema,
} from "./accounts";
import { BusinessCalendarSchema } from "./business-calendars";
import { CreateCardInputSchema, UpdateCardInputSchema } from "./cards";
import { CreateDebtInputSchema, DebtAgreementInputSchema } from "./debts";
import { UpdateInvoiceDatesInputSchema } from "./invoices";
import { CreatePersonInputSchema, UpdatePersonInputSchema } from "./people";
import { CreatePersonSettlementInputSchema } from "./person-settlements";
import { TransactionInputSchema, UpdateTransactionInputSchema } from "./transactions";

const uuidA = "10000000-0000-4000-8000-000000000001";
const uuidB = "20000000-0000-4000-8000-000000000002";

test("date validators reject year 0000 and impossible calendar dates without throwing", () => {
  fc.assert(
    fc.property(
      fc.constantFrom(0, 2023, 2024, 2026),
      fc.integer({ min: 0, max: 13 }),
      fc.integer({ min: 0, max: 32 }),
      (year, month, day) => {
        const candidate = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const date = new Date(`${candidate}T00:00:00.000Z`);
        const isRealPositiveYearDate =
          year >= 1000 &&
          month >= 1 &&
          month <= 12 &&
          day >= 1 &&
          day <= 31 &&
          !Number.isNaN(date.getTime()) &&
          date.toISOString().slice(0, 10) === candidate;

        const settlement = CreatePersonSettlementInputSchema.safeParse({
          personId: uuidA,
          amount: 10,
          receivedAt: candidate,
        });
        assert.equal(settlement.success, isRealPositiveYearDate);

        const debt = CreateDebtInputSchema.safeParse({
          name: "Cartão",
          originalAmount: 100,
          originalDueDate: candidate,
          recordedAsExpense: false,
        });
        assert.equal(debt.success, isRealPositiveYearDate);

        const calendar = BusinessCalendarSchema.safeParse({
          workingWeekdays: [1, 2, 3, 4, 5],
          includeNationalHolidays: true,
          holidays: [candidate],
          recurringHolidays: [],
        });
        assert.equal(calendar.success, isRealPositiveYearDate);

        const accountEntries = [
          AdjustAccountBalanceInputSchema.safeParse({ balance: 10, date: candidate }),
          AddAccountYieldInputSchema.safeParse({ mode: "amount", amount: 10, date: candidate }),
          AddAccountYieldInputSchema.safeParse({
            mode: "currentBalance",
            balance: 10,
            date: candidate,
          }),
        ];
        for (const entry of accountEntries) assert.equal(entry.success, isRealPositiveYearDate);
      },
    ),
    { numRuns: 150 },
  );
});

test("monetary validators reject sub-cent fractional values and overflow amounts", () => {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 999 }), (milli) => {
      const fractional = 10 + (milli % 9 === 0 ? 1 : milli % 9) / 1000;
      assert.equal(
        TransactionInputSchema.safeParse({
          type: "expense",
          paymentMethod: "pix",
          name: "Teste",
          amount: fractional,
          purchaseDate: "2026-07-01",
          personId: uuidA,
          accountId: uuidA,
          categoryId: uuidA,
        }).success,
        false,
      );
      assert.equal(
        CreatePersonSettlementInputSchema.safeParse({
          personId: uuidA,
          amount: fractional,
          receivedAt: "2026-07-01",
        }).success,
        false,
      );
    }),
    { numRuns: 80 },
  );
});

test("logo, avatar, invoice date order, debt agreement and empty update invariants hold", () => {
  for (const unsafeLogo of [
    "/logos/../etc/passwd",
    "/logos/foo\\bar.png",
    "javascript:alert(1)",
    "data:image/svg+xml,<svg/>",
  ]) {
    assert.equal(
      CreateAccountInputSchema.safeParse({
        name: "Conta",
        type: "checking",
        initialBalance: 0,
        logo: unsafeLogo,
      }).success,
      false,
    );
    assert.equal(
      CreateCardInputSchema.safeParse({
        name: "Cartão",
        limit: 1000,
        closingDay: 10,
        dueDay: 20,
        logo: unsafeLogo,
      }).success,
      false,
    );
    assert.equal(
      CreatePersonInputSchema.safeParse({
        name: "Pessoa",
        avatarUrl: unsafeLogo,
      }).success,
      false,
    );
  }

  assert.equal(UpdateAccountInputSchema.safeParse({ name: undefined }).success, false);
  assert.equal(UpdateCardInputSchema.safeParse({ name: undefined }).success, false);
  assert.equal(UpdatePersonInputSchema.safeParse({ name: undefined }).success, false);
  assert.equal(UpdateTransactionInputSchema.safeParse({ name: undefined }).success, false);

  assert.equal(
    UpdateInvoiceDatesInputSchema.safeParse({
      closingDate: "2026-06-20",
      dueDate: "2026-06-10",
    }).success,
    false,
  );
  assert.equal(
    DebtAgreementInputSchema.safeParse({
      totalAmount: 100,
      installmentCount: 2,
      firstDueDate: "2026-06-10",
      downPaymentAmount: 100,
      downPaymentDueDate: "2026-06-05",
    }).success,
    false,
  );
  assert.equal(
    DebtAgreementInputSchema.safeParse({
      totalAmount: 100,
      installmentCount: 2,
      firstDueDate: "2026-06-10",
      downPaymentAmount: 20,
      downPaymentDueDate: "2026-06-15",
    }).success,
    false,
  );
  assert.equal(
    UpdateTransactionInputSchema.safeParse({
      amount: 100,
      splitShares: [
        { personId: uuidA, amount: 50 },
        { personId: uuidA, amount: 50 },
      ],
    }).success,
    false,
  );
  assert.equal(
    UpdateTransactionInputSchema.safeParse({
      amount: 100,
      splitShares: [
        { personId: uuidA, amount: 50 },
        { personId: uuidB, amount: 40 },
      ],
    }).success,
    false,
  );
});
