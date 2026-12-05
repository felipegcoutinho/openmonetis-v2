import assert from "node:assert/strict";
import test from "node:test";
import type { PersonFinancialSummaryOutput } from "@openmonetis/validators/people";
import {
  buildPersonHistoryChartData,
  isTopPersonHistorySegment,
  personPaymentMethodChartOrder,
} from "./people.presentation";

function makeHistoryMonth(
  period: string,
  expenses: number,
  overrides: Partial<
    Record<PersonFinancialSummaryOutput["paymentMethods"][number]["paymentMethod"], number>
  > = {},
): PersonFinancialSummaryOutput["history"][number] {
  return {
    period,
    expenses,
    percentage: expenses > 0 ? 100 : 0,
    paymentMethods: personPaymentMethodChartOrder.map((paymentMethod) => ({
      paymentMethod,
      amount: overrides[paymentMethod] ?? 0,
    })),
  };
}

test("buildPersonHistoryChartData flattens monthly totals and lists only active payment methods in canonical order", () => {
  const { rows, activePaymentMethods } = buildPersonHistoryChartData([
    makeHistoryMonth("2026-07", 0),
    makeHistoryMonth("2026-08", 0),
    makeHistoryMonth("2026-09", 500, { credit_card: 500 }),
    makeHistoryMonth("2026-10", 400, { boleto: 150, pix: 250 }),
    makeHistoryMonth("2026-11", 600, { credit_card: 400, boleto: 200 }),
    makeHistoryMonth("2026-12", 700, { credit_card: 500, boleto: 200 }),
  ]);

  assert.deepEqual(activePaymentMethods, ["credit_card", "boleto", "pix"]);
  assert.equal(rows[3]?.boleto, 150);
  assert.equal(rows[3]?.pix, 250);
  assert.equal(rows[3]?.credit_card, 0);
  assert.equal(rows[3]?.expenses, 400);
});

test("isTopPersonHistorySegment marks only the highest non-zero segment in each stacked bar", () => {
  const { rows, activePaymentMethods } = buildPersonHistoryChartData([
    makeHistoryMonth("2026-07", 0),
    makeHistoryMonth("2026-08", 0),
    makeHistoryMonth("2026-09", 500, { credit_card: 500 }),
    makeHistoryMonth("2026-10", 400, { boleto: 150, pix: 250 }),
    makeHistoryMonth("2026-11", 600, { credit_card: 400, boleto: 200 }),
    makeHistoryMonth("2026-12", 0),
  ]);

  const [emptyRow, , creditOnlyRow, boletoAndPixRow, creditAndBoletoRow] = rows;
  assert.ok(emptyRow && creditOnlyRow && boletoAndPixRow && creditAndBoletoRow);

  // Empty month: no segment is top.
  assert.equal(isTopPersonHistorySegment(emptyRow, activePaymentMethods, 0), false);
  // Only credit_card present: index 0 is top.
  assert.equal(isTopPersonHistorySegment(creditOnlyRow, activePaymentMethods, 0), true);
  assert.equal(isTopPersonHistorySegment(creditOnlyRow, activePaymentMethods, 1), false);
  // boleto + pix present: pix (index 2) is top, boleto (index 1) is not.
  assert.equal(isTopPersonHistorySegment(boletoAndPixRow, activePaymentMethods, 1), false);
  assert.equal(isTopPersonHistorySegment(boletoAndPixRow, activePaymentMethods, 2), true);
  // credit_card + boleto present (pix is 0): boleto (index 1) is top.
  assert.equal(isTopPersonHistorySegment(creditAndBoletoRow, activePaymentMethods, 0), false);
  assert.equal(isTopPersonHistorySegment(creditAndBoletoRow, activePaymentMethods, 1), true);
  assert.equal(isTopPersonHistorySegment(creditAndBoletoRow, activePaymentMethods, 2), false);
});
