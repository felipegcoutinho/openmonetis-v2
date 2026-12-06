import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CircleDashed, RefreshCw, Scale } from "lucide-react";
import { InfoTip } from "@/components/info-tip";
import { MoneyValue } from "@/components/money-value";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardWidget } from "@/features/dashboard/components/dashboard-widget";
import { DashboardWidgetEmptyState } from "@/features/dashboard/components/dashboard-widget-empty-state";
import { dashboardWidgetFooterNavigationLinkClassName } from "@/features/dashboard/components/dashboard-widget-footer-link";
import { cn } from "@/lib/utils";
import {
  budgetBucketMeta,
  formatBudgetRuleCount,
  formatBudgetRulePercentage,
  formatBudgetRuleRuleTitle,
  getBudgetBucketProgressWidth,
  getBudgetBucketStatusToneClassName,
} from "../budget-rule.presentation";
import { budgetRuleReportQueryOptions } from "../budget-rule.queries";
import { BudgetBucketIcon } from "./budget-bucket-badge";

/** Compact Dashboard widget summarizing the user's 50/30/20 rule progress for the month. */
export function BudgetRuleWidget({ period }: { period: string }) {
  const query = useQuery(
    budgetRuleReportQueryOptions({
      period,
      mode: "actual",
      historyMonths: 1,
    }),
  );
  const report = query.data;
  const ruleLabel = report ? formatBudgetRuleRuleTitle(report.targets) : "50/30/20";
  const isEmpty = report
    ? report.incomeAmount === 0 && report.classifiedAmount === 0 && report.unclassifiedAmount === 0
    : false;

  return (
    <DashboardWidget
      action={
        <InfoTip label="Como funciona a regra 50/30/20">
          <div className="grid gap-1.5">
            <p className="font-medium text-foreground">Regra {ruleLabel}</p>
            <p className="text-muted-foreground">
              Compara seus lançamentos marcados com a receita líquida do mês: Essenciais, Desejos e
              Poupança (apenas o que você marcar como Poupança).
            </p>
          </div>
        </InfoTip>
      }
      description="Equilíbrio entre Essenciais, Desejos e Poupança"
      footer={
        report ? (
          <Link
            className={dashboardWidgetFooterNavigationLinkClassName}
            search={{ period, mode: undefined }}
            to="/budget-rule"
          >
            Abrir regra {ruleLabel} <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        ) : undefined
      }
      icon={<Scale aria-hidden="true" />}
      title={`Regra ${ruleLabel}`}
    >
      {query.isLoading ? (
        <div
          aria-label="Carregando regra 50/30/20"
          className="grid flex-1 content-center gap-4"
          role="status"
        >
          <Skeleton className="h-3 w-full rounded-full" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      ) : null}

      {query.isError ? (
        <div className="grid flex-1 place-items-center text-center">
          <div>
            <p className="font-medium text-sm">Não foi possível carregar a regra 50/30/20</p>
            <Button
              className="mt-3"
              onClick={() => void query.refetch()}
              size="sm"
              type="button"
              variant="outline"
            >
              <RefreshCw aria-hidden="true" /> Tentar novamente
            </Button>
          </div>
        </div>
      ) : null}

      {report && !query.isError ? (
        isEmpty ? (
          <DashboardWidgetEmptyState
            description="Lance receitas e classifique suas despesas ou aportes para acompanhar a regra."
            icon={<Scale aria-hidden="true" />}
            title="Nenhuma movimentação no mês"
          />
        ) : (
          <div aria-busy={query.isFetching} className="flex flex-1 flex-col gap-4 pt-2">
            <div className="grid gap-3">
              {report.buckets.map((summary) => {
                const meta = budgetBucketMeta[summary.bucket];
                const width = getBudgetBucketProgressWidth(
                  summary.actualPercentage,
                  summary.targetPercentage,
                );
                const isOver = summary.bucket !== "savings" && summary.status === "overTarget";

                return (
                  <div className="grid gap-1.5" key={summary.bucket}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                        <span style={{ color: meta.colorToken }}>
                          <BudgetBucketIcon bucket={summary.bucket} className="size-3.5" />
                        </span>
                        <span className="truncate">{meta.label}</span>
                      </span>
                      <span className="shrink-0 text-xs tabular-nums">
                        <span
                          className={cn(
                            "font-semibold",
                            getBudgetBucketStatusToneClassName(summary.bucket, summary.status),
                          )}
                        >
                          {formatBudgetRulePercentage(summary.actualPercentage)}
                        </span>
                        <span className="text-muted-foreground">
                          {" "}
                          / {summary.targetPercentage}%
                        </span>
                      </span>
                    </div>
                    <Progress
                      aria-label={`${meta.label}: ${formatBudgetRulePercentage(summary.actualPercentage)} de ${summary.targetPercentage}%`}
                      indicatorClassName={isOver ? "bg-destructive" : meta.indicatorClassName}
                      trackClassName={cn(isOver && "bg-destructive/20")}
                      value={width}
                    />
                    <div className="flex items-baseline justify-between gap-2 text-muted-foreground text-xs tabular-nums">
                      <MoneyValue amount={summary.actualAmount} className="text-foreground/85" />
                      <span>
                        {meta.ruleDirection === "limit" ? "Ideal até" : "Meta"}{" "}
                        <MoneyValue amount={summary.targetAmount} />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-auto grid gap-1.5 border-t pt-3 text-xs">
              {report.unclassifiedCount > 0 ? (
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <CircleDashed aria-hidden="true" className="size-3.5 shrink-0" />
                    <span>Sem marcação</span>
                  </span>
                  <span className="font-medium text-foreground tabular-nums">
                    {formatBudgetRuleCount(report.unclassifiedCount)} ·{" "}
                    <MoneyValue amount={report.unclassifiedAmount} />
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-2 text-muted-foreground">
                <span>
                  {report.unallocatedBalanceAmount < 0 ? "Déficit do mês" : "Saldo não alocado"}
                </span>
                <MoneyValue
                  amount={report.unallocatedBalanceAmount}
                  className={cn(
                    "font-medium tabular-nums",
                    report.unallocatedBalanceAmount < 0 ? "text-destructive" : "text-foreground",
                  )}
                />
              </div>
            </div>
          </div>
        )
      ) : null}
    </DashboardWidget>
  );
}
