import { isSupportedPeriod } from "@openmonetis/domain/date-range";
import { getCurrentPeriodInBrazil, isCalendarPeriod } from "@openmonetis/shared/date-time";
import { createFileRoute } from "@tanstack/react-router";
import { BudgetsPage } from "@/features/budgets/components/budgets-page";

export const Route = createFileRoute("/_app/budgets")({
  head: () => ({ meta: [{ title: "Orçamentos · OpenMonetis" }] }),
  component: BudgetsRoute,
  validateSearch: validateBudgetsSearch,
});

function BudgetsRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const period = search.period ?? getCurrentPeriodInBrazil();

  return (
    <BudgetsPage
      onPeriodChange={(nextPeriod) =>
        navigate({
          replace: true,
          search: (previous) => ({ ...previous, period: nextPeriod }),
        })
      }
      period={period}
    />
  );
}

function validateBudgetsSearch(search: Record<string, unknown>) {
  return {
    period:
      isCalendarPeriod(search.period) && isSupportedPeriod(search.period)
        ? search.period
        : undefined,
  };
}
