import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import { aiChatTitleMaximumLength, deriveAiChatTitle } from "./ai-chats";
import { createCategoryAliases } from "./ai-data-sharing";
import { attachmentMimeTypes, getAttachmentKind, normalizeAttachmentFileName } from "./attachments";
import { areValidInvoiceDates, calculateCardInvoiceSummary, getInvoiceDates } from "./cards";
import {
  calculateDashboardCategoryBreakdown,
  calculateDashboardExpenseDistribution,
  calculateDashboardPaymentStatus,
} from "./dashboard";
import {
  createEstablishmentInitials,
  normalizeLogoDomain,
  parseLogoDomainQuery,
} from "./establishments";
import { calculateFinancialDistribution } from "./financial-distribution";
import { calculateInvoicePersonBalances, calculateInvoiceTotalAmount } from "./invoices";
import { fromCents, toCents } from "./money";
import { calculatePersonFinancialSummary } from "./people";

function hasLoneSurrogate(value: string) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

test("getInvoiceDates always produces closingDate strictly before dueDate across rules and leap years", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 2020, max: 2032 }),
      fc.integer({ min: 1, max: 12 }),
      fc.integer({ min: 1, max: 31 }),
      fc.integer({ min: 1, max: 31 }),
      fc.constantFrom("fixedDay" as const, "daysBeforeDue" as const),
      fc.constantFrom("calendarDays" as const, "weekdays" as const),
      fc.boolean(),
      (year, month, dueDay, closingOrDays, ruleType, mode, closingDayPurchasesNextInvoice) => {
        const period = `${year}-${String(month).padStart(2, "0")}`;
        const closingRule =
          ruleType === "fixedDay"
            ? {
                type: "fixedDay" as const,
                closingDay: closingOrDays,
                closingDayPurchasesNextInvoice,
              }
            : {
                type: "daysBeforeDue" as const,
                days: Math.min(closingOrDays, 20),
                mode,
                closingDayPurchasesNextInvoice,
              };
        const dates = getInvoiceDates({ period, closingDay: closingOrDays, closingRule, dueDay });
        assert.equal(areValidInvoiceDates(dates), true);
      },
    ),
    { numRuns: 200 },
  );
});

test("invoice totals reconcile multi-person balances with card summary under cross-person refunds", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 100_000 }),
      fc.integer({ min: 1, max: 100_000 }),
      (expenseCents, refundCents) => {
        const movements = [
          {
            personId: "p1",
            personName: "Alice",
            personAvatarUrl: null,
            personRole: "admin" as const,
            amount: -fromCents(expenseCents),
          },
          {
            personId: "p2",
            personName: "Bruno",
            personAvatarUrl: null,
            personRole: "external" as const,
            amount: fromCents(refundCents),
          },
        ];
        const people = calculateInvoicePersonBalances(movements, []);
        const summary = calculateCardInvoiceSummary({
          period: "2026-06",
          limit: 5000,
          closingDay: 10,
          dueDay: 20,
          today: "2026-06-15",
          paymentStatus: "pending",
          movements: movements.map((item) => ({ period: "2026-06", amount: item.amount })),
          paidPeriods: [],
        });
        assert.equal(calculateInvoiceTotalAmount(people, summary.amount), summary.amount);
      },
    ),
    { numRuns: 100 },
  );
});

test("dashboard, person summary and financial distribution conserve cents and bound percentages under refunds", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 50_000 }),
      fc.integer({ min: 0, max: 50_000 }),
      fc.integer({ min: 1, max: 80_000 }),
      fc.boolean(),
      fc.boolean(),
      (expACents, expBCents, refundBCents, settledA, settledRefund) => {
        const period = "2026-06";
        const breakdown = calculateDashboardCategoryBreakdown(
          [
            ...(expACents > 0
              ? [
                  {
                    amount: -fromCents(expACents),
                    categoryId: "cat-a",
                    categoryIcon: null,
                    categoryName: "A",
                    excludeFromBalance: false,
                    origin: "regular" as const,
                    period,
                    personRole: "admin" as const,
                    type: "expense" as const,
                  },
                ]
              : []),
            ...(expBCents > 0
              ? [
                  {
                    amount: -fromCents(expBCents),
                    categoryId: "cat-b",
                    categoryIcon: null,
                    categoryName: "B",
                    excludeFromBalance: false,
                    origin: "regular" as const,
                    period,
                    personRole: "admin" as const,
                    type: "expense" as const,
                  },
                ]
              : []),
            {
              amount: fromCents(refundBCents),
              categoryId: "cat-b",
              categoryIcon: null,
              categoryName: "B",
              excludeFromBalance: false,
              origin: "refund",
              period,
              personRole: "admin",
              type: "income",
            },
          ],
          period,
          "2026-05",
        );
        assert.equal(
          breakdown.expenses.reduce((sum, item) => sum + toCents(item.amount), 0),
          toCents(breakdown.expensesTotal),
        );
        assert.ok(breakdown.expenses.every((item) => item.amount > 0 && item.percentage <= 100));
        const sumCents = (items: readonly { amount: number }[]) =>
          items.reduce((sum, item) => sum + toCents(item.amount), 0);
        assert.equal(
          sumCents(breakdown.expensesBeforeCredits) - sumCents(breakdown.expenseCredits),
          expACents + expBCents - refundBCents,
        );

        const distribution = calculateDashboardExpenseDistribution(
          [
            ...(expACents > 0
              ? [
                  {
                    amount: -fromCents(expACents),
                    condition: "single" as const,
                    excludeFromBalance: false,
                    origin: "regular" as const,
                    paymentMethod: "pix" as const,
                    period,
                    personRole: "admin" as const,
                    type: "expense" as const,
                  },
                ]
              : []),
            ...(expBCents > 0
              ? [
                  {
                    amount: -fromCents(expBCents),
                    condition: "installment" as const,
                    excludeFromBalance: false,
                    origin: "regular" as const,
                    paymentMethod: "credit_card" as const,
                    period,
                    personRole: "admin" as const,
                    type: "expense" as const,
                  },
                ]
              : []),
            {
              amount: fromCents(refundBCents),
              condition: "installment",
              excludeFromBalance: false,
              origin: "refund",
              paymentMethod: "credit_card",
              period,
              personRole: "admin",
              type: "income",
            },
          ],
          period,
        );
        assert.equal(
          distribution.paymentMethods.reduce((sum, item) => sum + toCents(item.amount), 0),
          toCents(distribution.totalAmount),
        );

        const paymentStatus = calculateDashboardPaymentStatus(
          [
            {
              adminAmount: -fromCents(expACents + expBCents),
              isSettled: settledA,
              excludeFromBalance: false,
              origin: "regular",
              period,
              type: "expense",
            },
            {
              adminAmount: fromCents(refundBCents),
              isSettled: settledRefund,
              excludeFromBalance: false,
              origin: "refund",
              period,
              type: "income",
            },
          ],
          period,
        );
        assert.equal(
          toCents(paymentStatus.expenses.total),
          Math.max(0, expACents + expBCents - refundBCents),
        );

        const personSummary = calculatePersonFinancialSummary(
          [
            ...(expACents > 0
              ? [
                  {
                    amount: -fromCents(expACents),
                    origin: "regular" as const,
                    paymentMethod: "pix" as const,
                    period,
                    type: "expense" as const,
                  },
                ]
              : []),
            {
              amount: fromCents(refundBCents),
              origin: "refund",
              paymentMethod: "credit_card",
              period,
              type: "income",
            },
          ],
          [period],
          period,
        );
        assert.equal(
          personSummary.paymentMethods.reduce((sum, item) => sum + toCents(item.amount), 0),
          toCents(personSummary.totalExpenses),
        );
        assert.ok(personSummary.paymentMethods.every((item) => item.percentage <= 100));

        const finDist = calculateFinancialDistribution({
          period,
          mode: "actual",
          today: "2026-06-30",
          categories: [
            { categoryId: "cat-a", name: "A", icon: null, type: "expense" },
            { categoryId: "cat-b", name: "B", icon: null, type: "expense" },
          ],
          actualEntries: [
            ...(expACents > 0
              ? [
                  {
                    categoryId: "cat-a",
                    amount: fromCents(expACents),
                    type: "expense" as const,
                    transactionType: "expense" as const,
                    origin: "regular" as const,
                    period,
                  },
                ]
              : []),
            {
              categoryId: "cat-b",
              amount: fromCents(refundBCents),
              type: "expense",
              transactionType: "income",
              origin: "refund",
              period,
            },
          ],
          recurringRules: [],
        });
        assert.ok(
          finDist.leadingExpensesPercentage === null ||
            (finDist.leadingExpensesPercentage >= 0 && finDist.leadingExpensesPercentage <= 100),
        );
      },
    ),
    { numRuns: 100 },
  );
});

test("AI privacy, UTF-16 safety, attachments whitelist and RFC-1035 domain normalization hold across adversarial inputs", () => {
  fc.assert(
    fc.property(
      fc.string({ minLength: 1, maxLength: 120 }),
      fc.constantFrom("😀", "🎉", "Café", "a", " "),
      fc.integer({ min: 1, max: 80 }),
      (text, token, labelLen) => {
        const title = deriveAiChatTitle(`${"a".repeat(75)}${token}${text}`);
        assert.ok(title.length <= aiChatTitleMaximumLength);
        assert.equal(hasLoneSurrogate(title), false);

        const initials = createEstablishmentInitials(`${token} ${text}`);
        assert.equal(hasLoneSurrogate(initials), false);

        const aliases = createCategoryAliases(false);
        const masked = aliases.name(null, "Cartão Secreto");
        assert.ok(masked !== null && !masked.includes("Cartão Secreto"));

        const normalized = normalizeLogoDomain(
          `https://https://${"a".repeat(labelLen)}.com/path\nrest`,
        );
        assert.equal(normalized.includes("/"), false);
        assert.equal(normalizeLogoDomain(normalized), normalized);
        const parsed = parseLogoDomainQuery(normalized);
        if (parsed !== null) {
          assert.ok(parsed.split(".").every((label) => label.length <= 63));
        }

        const safeName = normalizeAttachmentFileName(`\u202e${text}\u0085`);
        assert.equal(safeName.includes("\u202e"), false);
        assert.equal(safeName.includes("\u0085"), false);
      },
    ),
    { numRuns: 100 },
  );

  for (const disallowed of ["image/svg+xml", "image/gif", "text/html", "application/javascript"]) {
    assert.equal(getAttachmentKind(disallowed), null);
  }
  for (const allowed of attachmentMimeTypes) {
    assert.notEqual(getAttachmentKind(allowed), null);
  }
});
