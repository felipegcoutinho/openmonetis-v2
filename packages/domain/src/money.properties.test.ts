import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import {
  calculateInstallmentAnticipation,
  calculateInstallmentAnticipationUndo,
  resolveInstallmentAnticipationOffer,
} from "./installments";
import { fromCents, roundToTwoDecimals, toCents } from "./money";
import {
  allocateAmountByPercentages,
  allocateAmountProportionally,
  allocateRefundByResponsibility,
  calculateRefund,
  rebalanceTwoPercentageShares,
  splitAmountEqually,
} from "./transactions";

test("money rounding matches exact half-away-from-zero decimal arithmetic without negative zero", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: -10_000_000, max: 10_000_000 }),
      fc.integer({ min: 0, max: 9 }),
      (baseCents, extraDigit) => {
        const sign = baseCents < 0 ? -1 : 1;
        const absBase = Math.abs(baseCents);
        const raw = Number(
          `${sign < 0 ? "-" : ""}${Math.floor(absBase / 100)}.${String(absBase % 100).padStart(2, "0")}${extraDigit}`,
        );
        const rounded = roundToTwoDecimals(raw);
        assert.equal(Object.is(rounded, -0), false);
        const expectedAbsCents = absBase + (extraDigit >= 5 ? 1 : 0);
        const expected = expectedAbsCents === 0 ? 0 : (sign * expectedAbsCents) / 100;
        assert.equal(rounded, expected);
        assert.equal(fromCents(toCents(rounded)), rounded);
      },
    ),
    { numRuns: 200 },
  );
});

test("split and refund allocations conserve exact cents and satisfy Hamilton quota bounds", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 1_000_000 }),
      fc.array(fc.integer({ min: 0, max: 50_000 }), { minLength: 2, maxLength: 6 }),
      (refundCents, weights) => {
        const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
        if (totalWeight === 0) return;

        const shares = weights.map((weight, index) => ({
          personId: `p${index}`,
          amount: fromCents(weight),
        }));
        const allocated = allocateRefundByResponsibility(fromCents(refundCents), "admin", shares);
        const allocatedSum = allocated.reduce((sum, item) => sum + toCents(item.amount), 0);
        assert.equal(allocatedSum, refundCents);

        const byPerson = new Map(allocated.map((item) => [item.personId, toCents(item.amount)]));
        for (let index = 0; index < weights.length; index += 1) {
          const weight = weights[index] as number;
          const got = byPerson.get(`p${index}`) ?? 0;
          if (weight === 0) {
            assert.equal(got, 0);
          } else {
            const exact = (refundCents * weight) / totalWeight;
            assert.ok(Math.abs(got - exact) < 1);
          }
        }
      },
    ),
    { numRuns: 150 },
  );
});

test("equal, proportional and percentage splits always conserve cents and rebalance cleanly", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1_000, max: 1_000_000 }),
      fc.integer({ min: 1, max: 24 }),
      fc.array(fc.integer({ min: 10, max: 100 }), { minLength: 2, maxLength: 6 }),
      (totalCents, count, weights) => {
        const total = fromCents(totalCents);
        const equal = splitAmountEqually(total, count);
        assert.equal(
          equal.reduce((sum, value) => sum + toCents(value), 0),
          totalCents,
        );

        const proportional = allocateAmountProportionally(total, weights);
        assert.equal(
          proportional.reduce((sum, value) => sum + toCents(value), 0),
          totalCents,
        );

        const pctA = ((weights[0] as number) % 99) + 1;
        const [a, b] = rebalanceTwoPercentageShares(pctA);
        assert.equal(roundToTwoDecimals(a + b), 100);
        const byPct = allocateAmountByPercentages(total, [a, b]);
        assert.equal(
          byPct.reduce((sum, value) => sum + toCents(value), 0),
          totalCents,
        );
      },
    ),
    { numRuns: 150 },
  );
});

test("calculateRefund rejects non-positive or non-finite values and conserves remaining refundable cents", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 500_000 }),
      fc.integer({ min: 0, max: 500_000 }),
      fc.integer({ min: -10_000, max: 500_000 }),
      (originalCents, refundedCents, requestedCents) => {
        const alreadyRefunded = Math.min(refundedCents, originalCents);
        const available = originalCents - alreadyRefunded;
        if (requestedCents <= 0 || requestedCents > available) {
          assert.throws(() =>
            calculateRefund({
              originalAmount: fromCents(originalCents),
              previousRefunds: alreadyRefunded > 0 ? [fromCents(alreadyRefunded)] : [],
              refundAmount: fromCents(requestedCents),
            }),
          );
          return;
        }
        const result = calculateRefund({
          originalAmount: fromCents(originalCents),
          previousRefunds: alreadyRefunded > 0 ? [fromCents(alreadyRefunded)] : [],
          refundAmount: fromCents(requestedCents),
        });
        assert.equal(
          toCents(result.refundAmount) + toCents(result.remainingRefundableAmount),
          available,
        );
      },
    ),
    { numRuns: 150 },
  );
});

test("installment anticipation and partial undo conserve discount cents and never exceed person responsibility", () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.record({
          p1Cents: fc.integer({ min: 1, max: 50_000 }),
          p2Cents: fc.integer({ min: 1, max: 50_000 }),
        }),
        { minLength: 2, maxLength: 5 },
      ),
      fc.integer({ min: 0, max: 100 }),
      (rows, discountPercent) => {
        const items = rows.map((row, index) => ({
          id: `inst-${index}`,
          personId: "p1",
          amount: fromCents(row.p1Cents + row.p2Cents),
          splitShares: [
            { personId: "p1", amount: fromCents(row.p1Cents) },
            { personId: "p2", amount: fromCents(row.p2Cents) },
          ],
        }));
        const totalCents = rows.reduce((sum, row) => sum + row.p1Cents + row.p2Cents, 0);
        const discountCents = Math.floor((totalCents * discountPercent) / 100);
        const offer = resolveInstallmentAnticipationOffer({
          totalAmount: fromCents(totalCents),
          discount: fromCents(discountCents),
        });
        assert.equal(offer.exceedsTotal, false);
        assert.equal(toCents(offer.discount) + toCents(offer.finalAmount), totalCents);

        const calc = calculateInstallmentAnticipation(items, fromCents(discountCents));
        const allocSum = calc.discountAllocations.reduce(
          (sum, item) => sum + toCents(item.amount),
          0,
        );
        assert.equal(allocSum, discountCents);

        const p1Total = rows.reduce((sum, row) => sum + row.p1Cents, 0);
        const p2Total = rows.reduce((sum, row) => sum + row.p2Cents, 0);
        for (const allocation of calc.discountAllocations) {
          const cap = allocation.personId === "p1" ? p1Total : p2Total;
          assert.ok(toCents(allocation.amount) <= cap);
        }

        const undo = calculateInstallmentAnticipationUndo(
          items,
          [items[0]?.id as string],
          fromCents(discountCents),
        );
        assert.equal(
          toCents(undo.restoredDiscount) + toCents(undo.remainingDiscount),
          discountCents,
        );
        assert.equal(
          undo.remainingDiscountAllocations.reduce((sum, item) => sum + toCents(item.amount), 0),
          toCents(undo.remainingDiscount),
        );
      },
    ),
    { numRuns: 100 },
  );
});
