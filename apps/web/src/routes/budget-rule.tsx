import { getCurrentPeriodInBrazil } from "@openmonetis/shared/date-time";
import { createFileRoute } from "@tanstack/react-router";
import {
  type BudgetRuleFilters,
  BudgetRulePage,
} from "@/features/budget-rule/components/budget-rule-page";

type BudgetRuleSearch = {
  period?: string;
  mode?: "actual" | "forecast";
};

function validateBudgetRuleSearch(search: Record<string, unknown>): BudgetRuleSearch {
  const period =
    typeof search.period === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(search.period)
      ? search.period
      : undefined;
  const mode = search.mode === "actual" || search.mode === "forecast" ? search.mode : undefined;
  return { period, mode };
}

export const Route = createFileRoute("/budget-rule")({
  head: () => ({ meta: [{ title: "Regra 50/30/20 · OpenMonetis" }] }),
  validateSearch: validateBudgetRuleSearch,
  component: BudgetRuleRoute,
});

function BudgetRuleRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const filters: BudgetRuleFilters = {
    period: search.period ?? getCurrentPeriodInBrazil(),
    mode: search.mode ?? "actual",
  };

  return (
    <BudgetRulePage
      filters={filters}
      onChange={(next) => {
        void navigate({
          replace: true,
          search: {
            period: next.period,
            mode: next.mode === "actual" ? undefined : next.mode,
          },
        });
      }}
    />
  );
}
