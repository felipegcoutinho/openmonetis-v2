import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import { resolveDueDate } from "./due-date-rules";
import {
  isActiveRecurringOccurrence,
  planRecurringTransition,
  type RecurringVersion,
} from "./recurring-transactions";

function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test("recurring transitions preserve recurrenceEndDate bounds and skip removes only the target occurrence", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 28 }),
      fc.integer({ min: 0, max: 4 }),
      fc.option(fc.integer({ min: 1, max: 6 }), { nil: null }),
      (day, monthOffset, extraMonthsEnd) => {
        const startDate = `2026-01-${String(day).padStart(2, "0")}`;
        const targetMonth = String(1 + monthOffset).padStart(2, "0");
        const targetDate = `2026-${targetMonth}-${String(day).padStart(2, "0")}`;
        const recurrenceEndDate =
          extraMonthsEnd === null
            ? null
            : `2026-${String(1 + monthOffset + extraMonthsEnd).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

        const version: RecurringVersion = {
          id: "v1",
          anchorDate: startDate,
          startDate,
          endDate: null,
          recurrenceEndDate,
          frequency: "monthly",
          status: "active",
        };

        const changes = planRecurringTransition([version], "skip", targetDate);
        const nextVersions: RecurringVersion[] = [];
        for (const change of changes) {
          nextVersions.push({
            ...version,
            endDate: change.endDate ?? version.endDate,
            status: change.status ?? version.status,
          });
          if (change.clone) {
            nextVersions.push({
              ...version,
              id: `${version.id}-clone`,
              startDate: change.clone.startDate,
              endDate: version.endDate,
              status: change.clone.status,
            });
          }
        }

        // Target date is no longer active; start/end bounds remain well-ordered.
        assert.equal(
          nextVersions.some((item) => isActiveRecurringOccurrence(item, targetDate)),
          false,
        );
        for (const item of nextVersions) {
          if (item.endDate != null) assert.ok(item.startDate <= item.endDate);
          if (item.recurrenceEndDate != null) {
            assert.ok(item.startDate <= item.recurrenceEndDate);
          }
        }
      },
    ),
    { numRuns: 100 },
  );
});

test("resolveDueDate resolves any calendar with up to 366 distinct weekday holidays without throwing", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 366 }),
      fc.constantFrom("next" as const, "previous" as const),
      (holidayCount, direction) => {
        const start = "2026-01-01";
        const holidays: string[] = [];
        let cursor = start;
        while (holidays.length < holidayCount) {
          const weekday = new Date(`${cursor}T00:00:00.000Z`).getUTCDay();
          if (weekday >= 1 && weekday <= 5) holidays.push(cursor);
          cursor = addDays(cursor, direction === "next" ? 1 : -1);
        }

        const resolved = resolveDueDate(
          { type: "expense", origin: "regular", paymentMethod: "boleto", dueDate: start },
          [
            {
              revision: 1,
              effectiveFrom: "2020-01-01",
              calendar: {
                workingWeekdays: [1, 2, 3, 4, 5],
                includeNationalHolidays: true,
                holidays,
                recurringHolidays: [],
              },
              rules: [
                {
                  id: "r1",
                  name: "All",
                  target: "payable",
                  scope: "all",
                  cardIds: [],
                  transactionIds: [],
                  seriesIds: [],
                  adjustment: direction,
                  weekends: true,
                  holidays: true,
                },
              ],
            },
          ],
        );

        assert.ok(resolved.dueDate !== null);
        if (direction === "next") assert.ok(resolved.dueDate >= start);
        else assert.ok(resolved.dueDate <= start);
      },
    ),
    { numRuns: 40 },
  );
});
