import type { BudgetRuleHistoryPointOutput } from "@openmonetis/validators/budget-rule";
import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";
import { ChartLegendMarker } from "@/components/chart-legend-marker";
import { usePrivacyMode } from "@/components/privacy-provider";
import { type ChartConfig, ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { formatChartAxisAmount } from "@/lib/money-presentation";
import { cn } from "@/lib/utils";
import {
  budgetBucketMeta,
  formatBudgetRulePercentage,
  formatBudgetRulePeriodLong,
  formatBudgetRulePeriodShort,
} from "../budget-rule.presentation";

const unclassifiedBarColor = "color-mix(in oklch, var(--muted-foreground) 35%, var(--card))";
const incomeReferenceColor = "color-mix(in oklch, var(--foreground) 72%, transparent)";

const chartConfig = {
  needs: { label: "Essenciais", color: budgetBucketMeta.needs.colorToken },
  wants: { label: "Desejos", color: budgetBucketMeta.wants.colorToken },
  savings: { label: "Poupança", color: budgetBucketMeta.savings.colorToken },
  unclassified: { label: "Sem marcação", color: unclassifiedBarColor },
  income: { label: "Receita (base 100%)", color: incomeReferenceColor },
} satisfies ChartConfig;

function DashedLineMarker({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block w-3.5 shrink-0 border-t-2 border-dashed"
      style={{ borderColor: color }}
    />
  );
}

type ChartRow = {
  period: string;
  label: string;
  income: number;
  needs: number;
  wants: number;
  savings: number;
  unclassified: number;
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

/**
 * Six-month evolution chart matching the Commitments visual rhythm (`maxBarSize={46}` + income line).
 * Clicking any bar jumps directly to that month.
 */
export function BudgetRuleHistoryChart({
  history,
  activePeriod,
  onSelectPeriod,
}: {
  history: BudgetRuleHistoryPointOutput[];
  activePeriod?: string;
  onSelectPeriod?: (period: string) => void;
}) {
  const { isPrivacyModeEnabled } = usePrivacyMode();
  const hasData = history.some(
    (point) =>
      point.incomeAmount > 0 ||
      point.needsAmount > 0 ||
      point.wantsAmount > 0 ||
      point.savingsAmount > 0 ||
      point.unclassifiedAmount > 0,
  );

  const data: ChartRow[] = history.map((point) => ({
    period: point.period,
    label: formatBudgetRulePeriodShort(point.period),
    income: point.incomeAmount,
    needs: point.needsAmount,
    wants: point.wantsAmount,
    savings: point.savingsAmount,
    unclassified: point.unclassifiedAmount,
  }));

  function handleBarClick(entry: unknown) {
    if (!onSelectPeriod || !entry || typeof entry !== "object") return;
    const payload =
      "payload" in entry && entry.payload && typeof entry.payload === "object"
        ? (entry.payload as Partial<ChartRow>)
        : (entry as Partial<ChartRow>);
    if (payload.period && payload.period !== activePeriod) {
      onSelectPeriod(payload.period);
    }
  }

  return (
    <section
      aria-label="Evolução dos últimos meses"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3.5 rounded-2xl border bg-card px-3 py-4 sm:gap-4 sm:p-5"
    >
      <div className="px-0.5 sm:px-0">
        <h2 className="font-semibold text-base text-balance">Evolução dos últimos meses</h2>
        <p className="text-pretty text-muted-foreground text-xs">
          Barras: distribuição entre os pilares. Linha: receita base do mês.
          {onSelectPeriod ? " Selecione um mês para abrir seus detalhes." : ""}
        </p>
      </div>

      {!hasData ? (
        <div className="grid h-56 place-items-center rounded-xl border border-dashed text-center text-muted-foreground text-sm">
          Ainda não há movimentações suficientes nos últimos meses para montar o histórico.
        </div>
      ) : (
        <div className="min-w-0">
          <ChartContainer
            aria-hidden={isPrivacyModeEnabled || undefined}
            className={cn(
              "h-60 w-full transition-[filter] sm:h-72 [&_.recharts-cartesian-axis-tick_text]:text-[11px] sm:[&_.recharts-cartesian-axis-tick_text]:text-xs",
              isPrivacyModeEnabled && "pointer-events-none blur-sm select-none",
            )}
            config={chartConfig}
          >
            <ComposedChart accessibilityLayer data={data} margin={{ left: 0, right: 4, top: 14 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                axisLine={false}
                dataKey="label"
                minTickGap={14}
                tick={{ fontSize: 11 }}
                tickLine={false}
                tickMargin={8}
              />
              <YAxis
                axisLine={false}
                tick={{ fontSize: 11 }}
                tickFormatter={(value) => formatChartAxisAmount(Number(value))}
                tickLine={false}
                width={72}
              />
              <ChartTooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]?.payload as ChartRow | undefined;
                  const point = history.find((entry) => entry.period === row?.period);
                  if (!row || !point) return null;
                  return (
                    <div className="grid min-w-56 gap-1.5 rounded-xl border bg-popover p-3 text-popover-foreground text-xs shadow-md">
                      <p className="font-semibold capitalize">
                        {formatBudgetRulePeriodLong(row.period)}
                      </p>
                      <div className="grid gap-1 tabular-nums">
                        <div className="flex items-center justify-between gap-4">
                          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <DashedLineMarker color={chartConfig.income.color} />
                            Receita
                          </span>
                          <span className="font-medium">{formatCurrency(point.incomeAmount)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <ChartLegendMarker color={chartConfig.needs.color} />
                            Essenciais
                          </span>
                          <span className="font-medium">
                            {formatCurrency(point.needsAmount)} (
                            {formatBudgetRulePercentage(point.needsPercentage)})
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <ChartLegendMarker color={chartConfig.wants.color} />
                            Desejos
                          </span>
                          <span className="font-medium">
                            {formatCurrency(point.wantsAmount)} (
                            {formatBudgetRulePercentage(point.wantsPercentage)})
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <ChartLegendMarker color={chartConfig.savings.color} />
                            Poupança
                          </span>
                          <span className="font-medium">
                            {formatCurrency(point.savingsAmount)} (
                            {formatBudgetRulePercentage(point.savingsPercentage)})
                          </span>
                        </div>
                        {point.unclassifiedAmount > 0 ? (
                          <div className="flex items-center justify-between gap-4 text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              <ChartLegendMarker color={chartConfig.unclassified.color} />
                              Sem marcação
                            </span>
                            <span>
                              {formatCurrency(point.unclassifiedAmount)} (
                              {formatBudgetRulePercentage(point.unclassifiedPercentage)})
                            </span>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                }}
                cursor={{ fill: "var(--muted)", opacity: 0.4 }}
              />
              <Bar
                className={onSelectPeriod ? "cursor-pointer" : undefined}
                dataKey="needs"
                fill="var(--color-needs)"
                maxBarSize={46}
                onClick={handleBarClick}
                stackId="rule"
              />
              <Bar
                className={onSelectPeriod ? "cursor-pointer" : undefined}
                dataKey="wants"
                fill="var(--color-wants)"
                maxBarSize={46}
                onClick={handleBarClick}
                stackId="rule"
              />
              <Bar
                className={onSelectPeriod ? "cursor-pointer" : undefined}
                dataKey="savings"
                fill="var(--color-savings)"
                maxBarSize={46}
                onClick={handleBarClick}
                stackId="rule"
              />
              <Bar
                className={onSelectPeriod ? "cursor-pointer" : undefined}
                dataKey="unclassified"
                fill="var(--color-unclassified)"
                maxBarSize={46}
                onClick={handleBarClick}
                radius={[4, 4, 0, 0]}
                stackId="rule"
              />
              <Line
                activeDot={{
                  r: 4,
                  fill: "var(--color-income)",
                  stroke: "var(--card)",
                  strokeWidth: 1.5,
                }}
                dataKey="income"
                dot={{
                  r: 2.5,
                  fill: "var(--card)",
                  stroke: "var(--color-income)",
                  strokeWidth: 2,
                }}
                stroke="var(--color-income)"
                strokeDasharray="5 4"
                strokeWidth={2}
                type="linear"
              />
            </ComposedChart>
          </ChartContainer>

          <div
            aria-hidden="true"
            className={cn(
              "mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-muted-foreground text-xs",
              isPrivacyModeEnabled && "blur-sm select-none",
            )}
          >
            {(["needs", "wants", "savings", "unclassified"] as const).map((key) => (
              <span className="flex items-center gap-1.5" key={key}>
                <ChartLegendMarker color={chartConfig[key].color} />
                {chartConfig[key].label}
              </span>
            ))}
            <span className="flex items-center gap-1.5">
              <DashedLineMarker color={chartConfig.income.color} />
              {chartConfig.income.label}
            </span>
          </div>
          {isPrivacyModeEnabled ? (
            <span className="sr-only">Gráfico oculto pelo modo privacidade.</span>
          ) : null}
        </div>
      )}
    </section>
  );
}
