import type { BudgetRuleReportOutput } from "@openmonetis/validators/budget-rule";
import { ChartLegendMarker } from "@/components/chart-legend-marker";
import { InfoTip } from "@/components/info-tip";
import { MoneyValue } from "@/components/money-value";
import { usePrivacyMode } from "@/components/privacy-provider";
import { progressTickMaskStyle } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  budgetBucketMeta,
  formatBudgetRuleCount,
  formatBudgetRulePercentage,
} from "../budget-rule.presentation";

/**
 * Overview strip with a proportional 100% composition bar and key totals
 * (income base, classified, unclassified expenses, and unallocated balance / deficit).
 */
export function BudgetRuleSummaryStrip({ report }: { report: BudgetRuleReportOutput }) {
  const { isPrivacyModeEnabled } = usePrivacyMode();
  const needs = report.buckets.find((b) => b.bucket === "needs");
  const wants = report.buckets.find((b) => b.bucket === "wants");
  const savings = report.buckets.find((b) => b.bucket === "savings");

  const segments = [
    {
      key: "needs",
      label: budgetBucketMeta.needs.label,
      amount: needs?.actualAmount ?? 0,
      percentage: needs?.actualPercentage ?? 0,
      color: budgetBucketMeta.needs.colorToken,
    },
    {
      key: "wants",
      label: budgetBucketMeta.wants.label,
      amount: wants?.actualAmount ?? 0,
      percentage: wants?.actualPercentage ?? 0,
      color: budgetBucketMeta.wants.colorToken,
    },
    {
      key: "savings",
      label: budgetBucketMeta.savings.label,
      amount: savings?.actualAmount ?? 0,
      percentage: savings?.actualPercentage ?? 0,
      color: budgetBucketMeta.savings.colorToken,
    },
    {
      key: "unclassified",
      label: "Não classificados",
      amount: report.unclassifiedAmount,
      percentage: report.unclassifiedPercentage ?? 0,
      color: "var(--muted-foreground)",
    },
  ].filter((segment) => segment.amount > 0);

  const totalOutflow =
    (needs?.actualAmount ?? 0) +
    (wants?.actualAmount ?? 0) +
    (savings?.actualAmount ?? 0) +
    report.unclassifiedAmount;
  const barBase = Math.max(report.incomeAmount, totalOutflow, 1);

  const breakdownItems = [
    {
      key: "classified",
      label: "Classificados",
      infoLabel: "O que entra em classificados",
      infoBody:
        "Soma de todos os lançamentos e transferências marcados como Essenciais, Desejos ou Poupança no mês.",
      amount: report.classifiedAmount,
      valueClassName: undefined,
      caption:
        report.incomeAmount > 0
          ? `${formatBudgetRulePercentage((report.classifiedAmount / report.incomeAmount) * 100)} da receita`
          : "Sem receita no período",
    },
    {
      key: "unclassified",
      label: "Sem marcação",
      infoLabel: "O que são despesas sem marcação",
      infoBody:
        "Despesas do mês que ainda não receberam classificação na regra 50/30/20. Transferências sem marcação não entram aqui.",
      amount: report.unclassifiedAmount,
      valueClassName: report.unclassifiedCount > 0 ? "text-foreground" : "text-muted-foreground",
      caption:
        report.unclassifiedCount > 0
          ? `${formatBudgetRuleCount(report.unclassifiedCount)} · ${formatBudgetRulePercentage(report.unclassifiedPercentage)}`
          : "Todas as despesas classificadas",
    },
    {
      key: "unallocated",
      label: report.unallocatedBalanceAmount < 0 ? "Déficit no período" : "Saldo não alocado",
      infoLabel: "O que é o saldo não alocado",
      infoBody:
        "Receita do mês menos gastos e lançamentos marcados como Poupança. Esse valor fica separado e só conta em Poupança quando você marcar um aporte ou transferência.",
      amount: report.unallocatedBalanceAmount,
      valueClassName: report.unallocatedBalanceAmount < 0 ? "text-destructive" : undefined,
      caption:
        report.unallocatedBalanceAmount < 0
          ? "Saídas acima da receita do mês"
          : report.unallocatedBalancePercentage !== null
            ? `${formatBudgetRulePercentage(report.unallocatedBalancePercentage)} ainda livre`
            : "Sem receita para comparar",
    },
  ];

  return (
    <section
      aria-label="Resumo da composição da receita"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl border bg-card p-4 sm:p-5"
    >
      <div className="grid min-w-0 gap-3">
        <div className="grid min-w-0 gap-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground text-xs">
              <span>Receita base (100%)</span>
              <InfoTip label="Como a receita base é calculada">
                Total de receitas líquidas do período selecionado. Todas as metas em R$ e
                percentuais são calculados sobre este valor.
              </InfoTip>
            </span>
            <span className="hidden text-muted-foreground text-xs sm:inline">
              Base dos percentuais do mês
            </span>
          </div>
          <MoneyValue
            amount={report.incomeAmount}
            className="kpi-value font-semibold text-2xl tabular-nums tracking-tight sm:text-3xl"
          />
        </div>

        {!isPrivacyModeEnabled && (report.incomeAmount > 0 || totalOutflow > 0) ? (
          <div className="grid min-w-0 gap-2">
            <div
              aria-label="Barra proporcional da distribuição 50/30/20"
              className="flex h-2.5 w-full overflow-hidden bg-muted-foreground/12 dark:bg-muted-foreground/18"
              role="img"
              style={progressTickMaskStyle}
            >
              {segments.map((segment) => {
                const width = Math.max(0.5, (segment.amount / barBase) * 100);
                return (
                  <div
                    className="h-full transition-[width] duration-300 ease-out motion-reduce:transition-none"
                    key={segment.key}
                    style={{
                      width: `${width}%`,
                      backgroundColor: segment.color,
                      opacity: segment.key === "unclassified" ? 0.45 : 1,
                    }}
                    title={`${segment.label}: ${formatBudgetRulePercentage(segment.percentage)}`}
                  />
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-muted-foreground text-xs">
              {segments.map((segment) => (
                <span className="inline-flex items-center gap-1.5" key={segment.key}>
                  <ChartLegendMarker
                    className={segment.key === "unclassified" ? "opacity-45" : undefined}
                    color={segment.color}
                  />
                  <span>{segment.label}</span>
                  <span className="font-medium text-foreground/80 tabular-nums">
                    {formatBudgetRulePercentage(segment.percentage)}
                  </span>
                </span>
              ))}
              {report.unallocatedBalanceAmount > 0 &&
              report.unallocatedBalancePercentage !== null ? (
                <span className="inline-flex items-center gap-1.5">
                  <ChartLegendMarker className="opacity-25" color="var(--muted-foreground)" />
                  <span>Livre</span>
                  <span className="font-medium text-foreground/80 tabular-nums">
                    {formatBudgetRulePercentage(report.unallocatedBalancePercentage)}
                  </span>
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <dl className="grid min-w-0 divide-y rounded-xl border border-border/80 bg-muted/25 md:grid-cols-3 md:divide-x md:divide-y-0">
        {breakdownItems.map((item) => (
          <div
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-3.5 py-3 md:grid-cols-1 md:content-start md:gap-1 md:px-4 md:py-3.5"
            key={item.key}
          >
            <dt className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs">
              <span className="truncate font-medium text-foreground/85">{item.label}</span>
              <InfoTip label={item.infoLabel}>{item.infoBody}</InfoTip>
            </dt>
            <dd
              className={cn(
                "row-span-2 shrink-0 justify-self-end font-semibold text-base tabular-nums tracking-tight md:row-span-1 md:justify-self-start md:text-lg",
                item.valueClassName,
              )}
            >
              <MoneyValue amount={item.amount} />
            </dd>
            <dd className="min-w-0 text-muted-foreground text-xs leading-snug tabular-nums">
              {item.caption}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
