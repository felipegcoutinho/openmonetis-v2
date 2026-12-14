import type { GetBudgetRuleReportQuery } from "@openmonetis/validators/budget-rule";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, RotateCcw, Scale, SlidersHorizontal } from "lucide-react";
import { useRef, useState } from "react";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { MonthNavigation } from "@/components/month-navigation";
import { AppShell } from "@/components/navigation/app-shell";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsMobile } from "@/hooks/useIsMobile";
import { cn } from "@/lib/utils";
import { formatBudgetRuleRuleTitle } from "../budget-rule.presentation";
import { budgetRuleReportQueryOptions } from "../budget-rule.queries";
import { BudgetRuleGuideCard } from "./budget-rule-guide-card";
import { BudgetRuleHistoryChart } from "./budget-rule-history-chart";
import { type BudgetRuleItemFilter, BudgetRuleItemsPanel } from "./budget-rule-items-panel";
import { BudgetRulePillarCards } from "./budget-rule-pillar-cards";
import { BudgetRuleSettingsDialog } from "./budget-rule-settings-dialog";
import { BudgetRuleSummaryStrip } from "./budget-rule-summary-strip";

export type BudgetRuleFilters = {
  period: string;
  mode: GetBudgetRuleReportQuery["mode"];
};

export function BudgetRulePage({
  filters,
  onChange,
}: {
  filters: BudgetRuleFilters;
  onChange: (next: BudgetRuleFilters) => void;
}) {
  const reportQuery = useQuery(budgetRuleReportQueryOptions(filters));
  const isMobile = useIsMobile();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [itemFilter, setItemFilter] = useState<BudgetRuleItemFilter>("unclassified");
  const itemsPanelRef = useRef<HTMLElement | null>(null);

  const report = reportQuery.data;
  const ruleLabel = report ? formatBudgetRuleRuleTitle(report.targets) : "50/30/20";

  function handleSelectBucket(bucket: "needs" | "wants" | "savings") {
    const nextFilter = itemFilter === bucket ? "all" : bucket;
    setItemFilter(nextFilter);
    if (nextFilter !== "all") {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const behavior = reduceMotion ? "auto" : "smooth";
      itemsPanelRef.current?.scrollIntoView({ behavior, block: "nearest" });
      window.requestAnimationFrame(() => {
        itemsPanelRef.current
          ?.querySelector<HTMLElement>('[data-slot="tabs-trigger"][data-active]')
          ?.scrollIntoView({ behavior, block: "nearest", inline: "nearest" });
      });
    }
  }

  return (
    <ProtectedRoute>
      <AppShell>
        <section className="app-page project-container min-w-0">
          <PageHeader
            actions={
              <Button
                disabled={!report}
                onClick={() => setSettingsOpen(true)}
                type="button"
                variant="outline"
              >
                <SlidersHorizontal aria-hidden="true" className="size-4" />
                <span>
                  Personalizar (<span className="tabular-nums">{ruleLabel}</span>)
                </span>
              </Button>
            }
            breadcrumbs={[
              { label: "Visão geral", href: "/dashboard" },
              { label: "Finanças" },
              { label: `Regra ${ruleLabel}` },
            ]}
            description="Acompanhe o equilíbrio da sua receita entre Essenciais, Desejos e Poupança."
            icon={<Scale aria-hidden="true" className="size-5" />}
            title={`Regra ${ruleLabel}`}
          />

          <MonthNavigation
            onPeriodChange={(period) => onChange({ ...filters, period })}
            period={filters.period}
          />

          <section
            aria-label="Filtros da regra 50/30/20"
            className="flex min-w-0 flex-col gap-2.5 rounded-2xl border bg-card p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2 sm:px-4 sm:py-3"
          >
            <Tabs
              className="w-full sm:w-auto"
              onValueChange={(value) => {
                if (value === "actual" || value === "forecast") {
                  onChange({ ...filters, mode: value });
                }
              }}
              value={filters.mode}
            >
              <TabsList
                aria-label="Composição dos valores"
                className="grid w-full grid-cols-2 sm:inline-flex sm:w-fit"
              >
                <TabsTrigger value="actual">Lançados</TabsTrigger>
                <TabsTrigger value="forecast">Com previsões</TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <p
                aria-live="polite"
                className="min-w-0 flex-1 text-pretty text-muted-foreground text-xs leading-snug"
              >
                {filters.mode === "actual"
                  ? "Considera apenas suas receitas, despesas e transferências já lançadas no mês."
                  : "Inclui suas recorrências previstas e parcelas pendentes de dívidas."}
              </p>

              {filters.mode !== "actual" ? (
                <Button
                  className="w-fit shrink-0 self-start sm:self-auto"
                  onClick={() => onChange({ ...filters, mode: "actual" })}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <RotateCcw aria-hidden="true" className="size-3.5" />
                  Limpar filtros
                </Button>
              ) : null}
            </div>
          </section>

          {reportQuery.isLoading ? (
            <div
              aria-label="Carregando regra 50/30/20"
              className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4"
              role="status"
            >
              <Skeleton className="h-32 w-full rounded-2xl" />
              <div className="grid gap-4 md:grid-cols-3">
                <Skeleton className="h-60 rounded-2xl" />
                <Skeleton className="h-60 rounded-2xl" />
                <Skeleton className="h-60 rounded-2xl" />
              </div>
              <Skeleton className="h-72 w-full rounded-2xl" />
            </div>
          ) : null}

          {reportQuery.isError ? (
            <div className="grid place-items-center gap-3 rounded-2xl border bg-card p-10 text-center">
              <p className="font-medium text-sm">
                Não foi possível carregar o cálculo da regra 50/30/20.
              </p>
              <Button
                onClick={() => void reportQuery.refetch()}
                size="sm"
                type="button"
                variant="outline"
              >
                <RefreshCw aria-hidden="true" className="size-4" />
                Tentar novamente
              </Button>
            </div>
          ) : null}

          {report && !reportQuery.isError ? (
            <div
              aria-busy={reportQuery.isFetching}
              className={cn(
                "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 transition-opacity duration-150 sm:gap-5 motion-reduce:transition-none",
                reportQuery.isFetching && "opacity-70",
              )}
            >
              <BudgetRuleGuideCard
                defaultOpen={report.classifiedAmount === 0 && isMobile === false}
                targets={report.targets}
              />

              <BudgetRuleSummaryStrip report={report} />

              <BudgetRulePillarCards
                activeFilter={itemFilter}
                buckets={report.buckets}
                onSelectBucket={handleSelectBucket}
              />

              <BudgetRuleItemsPanel
                activeFilter={itemFilter}
                items={report.items}
                onFilterChange={setItemFilter}
                panelRef={itemsPanelRef}
              />

              <BudgetRuleHistoryChart
                activePeriod={filters.period}
                history={report.history}
                onSelectPeriod={(period) => onChange({ ...filters, period })}
              />

              <BudgetRuleSettingsDialog
                onOpenChange={setSettingsOpen}
                open={settingsOpen}
                targets={report.targets}
              />
            </div>
          ) : null}
        </section>
      </AppShell>
    </ProtectedRoute>
  );
}
