import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import {
  addMonthsToDate,
  addMonthsToPeriod,
  calculateRecurrenceEndDate,
  listRecurrenceDatesInPeriod,
  type RecurrenceFrequency,
} from "./transactions";

const monthsByFrequency = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
} satisfies Partial<Record<RecurrenceFrequency, number>>;

type MonthFrequency = keyof typeof monthsByFrequency;
const monthFrequencies = Object.keys(monthsByFrequency) as MonthFrequency[];

/** Walks from the anchor one occurrence at a time: slow, but obviously right. */
function walkFromAnchor(input: {
  anchorDate: string;
  startDate: string;
  frequency: MonthFrequency;
  period: string;
}) {
  const dates: string[] = [];
  for (let index = 0; ; index += 1) {
    const date = addMonthsToDate(input.anchorDate, monthsByFrequency[input.frequency] * index);
    if (date.slice(0, 7) > input.period) return dates;
    if (date >= input.startDate && date.startsWith(input.period)) dates.push(date);
  }
}

test("month-based recurrences find the same dates as walking from the anchor", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 730 }),
      fc.integer({ min: 0, max: 200 }),
      fc.integer({ min: -6, max: 120 }),
      fc.constantFrom(...monthFrequencies),
      (anchorOffset, startOffset, periodOffset, frequency) => {
        const anchorDate = new Date(Date.UTC(2024, 0, 1 + anchorOffset)).toISOString().slice(0, 10);
        const startDate = new Date(Date.UTC(2024, 0, 1 + anchorOffset + startOffset))
          .toISOString()
          .slice(0, 10);
        const period = addMonthsToPeriod(anchorDate.slice(0, 7), periodOffset);
        const input = { anchorDate, startDate, frequency, period };
        assert.deepEqual(listRecurrenceDatesInPeriod(input), walkFromAnchor(input));
      },
    ),
    { numRuns: 1_000 },
  );
});

test("a series that began centuries ago expands every month without freezing the process", () => {
  const startedAt = performance.now();
  let occurrences = 0;
  for (let period = "1000-01"; period <= "2026-12"; period = addMonthsToPeriod(period, 1)) {
    occurrences += listRecurrenceDatesInPeriod({
      startDate: "1000-01-31",
      frequency: "monthly",
      period,
    }).length;
  }
  assert.equal(occurrences, 1027 * 12);
  // Walking from the anchor for each month takes about 76 million steps instead of 12 thousand.
  assert.ok(performance.now() - startedAt < 2_000);
});

test("the end date of an edited old series counts from the first occurrence after the edit", () => {
  assert.equal(
    calculateRecurrenceEndDate({
      anchorDate: "1000-01-31",
      startDate: "2026-02-01",
      frequency: "monthly",
      occurrenceCount: 2,
    }),
    "2026-03-31",
  );
  assert.equal(
    calculateRecurrenceEndDate({
      anchorDate: "2026-01-05",
      startDate: "2026-01-20",
      frequency: "weekly",
      occurrenceCount: 2,
    }),
    "2026-02-02",
  );
});
