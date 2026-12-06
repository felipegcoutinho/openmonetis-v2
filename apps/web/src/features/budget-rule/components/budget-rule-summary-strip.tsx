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

  return (
    <section
      aria-label="Resumo da composição da receita"
      className="grid gap-4 rounded-2xl border bg-card p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-1">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground text-xs">
            <span>Receita base (100%)</span>
            <InfoTip label="Como a receita base é calculada">
              Total de receitas líquidas do período selecionado. Todas as metas em R$ e percentuais
              são calculados sobre este valor.
            </InfoTip>
          </span>
          <MoneyValue
            amount={report.incomeAmount}
            className="font-semibold text-xl tabular-nums tracking-tight"
          />
          <span className="text-muted-foreground text-xs">Base dos percentuais do mês</span>
        </div>

        <div className="grid gap-1">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground text-xs">
            <span>Classificados na regra</span>
            <InfoTip label="O que entra em classificados">
              Soma de todos os lançamentos e transferências marcados como Essenciais, Desejos ou
              Poupança no mês.
            </InfoTip>
          </span>
          <MoneyValue
            amount={report.classifiedAmount}
            className="font-semibold text-xl tabular-nums tracking-tight"
          />
          <span className="text-muted-foreground text-xs tabular-nums">
            {report.incomeAmount > 0
              ? `${formatBudgetRulePercentage((report.classifiedAmount / report.incomeAmount) * 100)} da receita`
              : "Sem receita no período"}
          </span>
        </div>

        <div className="grid gap-1">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground text-xs">
            <span>Despesas sem marcação</span>
            <InfoTip label="O que são despesas sem marcação">
              Despesas do mês que ainda não receberam classificação na regra 50/30/20.
              Transferências sem marcação não entram aqui.
            </InfoTip>
          </span>
          <MoneyValue
            amount={report.unclassifiedAmount}
            className={cn(
              "font-semibold text-xl tabular-nums tracking-tight",
              report.unclassifiedCount > 0 ? "text-foreground" : "text-muted-foreground",
            )}
          />
          <span className="text-muted-foreground text-xs tabular-nums">
            {report.unclassifiedCount > 0
              ? `${formatBudgetRuleCount(report.unclassifiedCount)} (${formatBudgetRulePercentage(report.unclassifiedPercentage)})`
              : "Todas as despesas classificadas"}
          </span>
        </div>

        <div className="grid gap-1">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground text-xs">
            <span>
              {report.unallocatedBalanceAmount < 0 ? "Déficit no período" : "Saldo não alocado"}
            </span>
            <InfoTip label="O que é o saldo não alocado">
              Receita do mês menos gastos e lançamentos marcados como Poupança. Esse valor fica
              separado e só conta em Poupança quando você marcar um aporte ou transferência.
            </InfoTip>
          </span>
          <MoneyValue
            amount={report.unallocatedBalanceAmount}
            className={cn(
              "font-semibold text-xl tabular-nums tracking-tight",
              report.unallocatedBalanceAmount < 0 && "text-destructive",
            )}
          />
          <span className="text-muted-foreground text-xs tabular-nums">
            {report.unallocatedBalanceAmount < 0
              ? "Saídas acima da receita do mês"
              : report.unallocatedBalancePercentage !== null
                ? `${formatBudgetRulePercentage(report.unallocatedBalancePercentage)} ainda livre`
                : "Sem receita para comparar"}
          </span>
        </div>
      </div>

      {!isPrivacyModeEnabled && (report.incomeAmount > 0 || totalOutflow > 0) ? (
        <div className="grid gap-2 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">Distribuição visual da receita</span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
              {segments.map((segment) => (
                <span className="inline-flex items-center gap-1.5" key={segment.key}>
                  <ChartLegendMarker
                    className={segment.key === "unclassified" ? "opacity-45" : undefined}
                    color={segment.color}
                  />
                  <span>{segment.label}</span>
                </span>
              ))}
              {report.unallocatedBalanceAmount > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  <ChartLegendMarker className="text-muted" />
                  <span>Livre</span>
                </span>
              ) : null}
            </div>
          </div>

          <div
            aria-label="Barra proporcional da distribuição 50/30/20"
            className="flex h-2 w-full overflow-hidden bg-muted-foreground/20"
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
        </div>
      ) : null}
    </section>
  );
}
