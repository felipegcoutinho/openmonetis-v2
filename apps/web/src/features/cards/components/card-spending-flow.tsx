import type { CardOutput } from "@openmonetis/validators/cards";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, ChartNoAxesCombined, Minus } from "lucide-react";
import { useState } from "react";
import { Bar, ComposedChart, Line, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartLegendMarker } from "@/components/chart-legend-marker";
import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { MoneyValue } from "@/components/money-value";
import { usePrivacyMode } from "@/components/privacy-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PersonOption } from "@/features/people/components/person-option";
import { peopleQueryOptions } from "@/features/people/people.queries";
import { cn } from "@/lib/utils";
import {
  formatCardCycleClosing,
  formatCardCycleComparison,
  formatCardCycleDate,
  formatCardCycleRange,
  formatInvoiceDate,
  getCardCycleToday,
} from "../cards.presentation";
import { CardInvoiceHistoryChart } from "./card-invoice-history-chart";

const defaultChartConfig = {
  amount: { label: "No dia", color: "var(--brand)" },
  cumulativeAmount: { label: "Acumulado", color: "var(--brand-strong)" },
  previousCumulativeAmount: { label: "Fatura anterior", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

const personChartConfig = {
  amount: { label: "No dia", color: "var(--chart-2)" },
  cumulativeAmount: { label: "Acumulado", color: "var(--chart-2)" },
  previousCumulativeAmount: { label: "Fatura anterior", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

const comparisonTrendStyles = {
  above: { icon: ArrowUpRight, className: "text-warning" },
  below: { icon: ArrowDownRight, className: "text-success" },
  equal: { icon: Minus, className: "text-muted-foreground" },
} as const;

type SpendingView = "cycle" | "history";
type CardCycle = CardOutput["cycleSpending"];
type CardCycleComparison = NonNullable<CardCycle["comparison"]>;

const ALL_PEOPLE = "all";

export function CardSpendingFlow({
  cardId,
  cycle,
  onPeriodChange,
  period,
}: {
  cardId: string;
  cycle: CardOutput["cycleSpending"];
  onPeriodChange: (period: string) => void;
  period: string;
}) {
  const [activeView, setActiveView] = useState<SpendingView>("cycle");

  return (
    <Card className="gap-0 border py-0 shadow-none">
      <Tabs
        className="gap-0"
        onValueChange={(value) => setActiveView(value as SpendingView)}
        value={activeView}
      >
        <CardHeader className="gap-2 border-b pt-4 pb-0!">
          <CardTitle className="flex items-center gap-2 text-base">
            <ChartNoAxesCombined aria-hidden="true" className="size-4 text-muted-foreground" />
            Gastos do cartão
          </CardTitle>
          {/* Line tabs rest on the header border, so the active underline replaces it. */}
          <TabsList
            aria-label="Visualização dos gastos do cartão"
            className="-mb-px"
            variant="line"
          >
            <TabsTrigger value="cycle">Por dia</TabsTrigger>
            <TabsTrigger value="history">Por fatura</TabsTrigger>
          </TabsList>
        </CardHeader>
        <TabsContent value="cycle">
          <CardCycleSpending cycle={cycle} />
        </TabsContent>
        <TabsContent value="history">
          {activeView === "history" ? (
            <CardInvoiceHistoryChart
              cardId={cardId}
              onPeriodChange={onPeriodChange}
              period={period}
            />
          ) : null}
        </TabsContent>
      </Tabs>
    </Card>
  );
}

function CardCycleSpending({ cycle }: { cycle: CardCycle }) {
  const { isPrivacyModeEnabled } = usePrivacyMode();
  const peopleQuery = useQuery(peopleQueryOptions());
  const [selectedPersonId, setSelectedPersonId] = useState(ALL_PEOPLE);
  const peopleOptions = (peopleQuery.data ?? []).flatMap((person) => {
    const share = cycle.peopleComparisons.find((entry) => entry.personId === person.id);
    return share ? [{ person, share }] : [];
  });
  const showPersonSelector = peopleOptions.length > 1;
  // A person without movements in the viewed invoice (or a single-person cycle) falls back to all.
  const selected = showPersonSelector
    ? peopleOptions.find((option) => option.person.id === selectedPersonId)
    : undefined;
  const activeCycle = selected ? selected.share : cycle;
  const activeComparison = activeCycle.comparison;
  const activeChartConfig = selected ? personChartConfig : defaultChartConfig;
  const hasSpending =
    activeCycle.openingAmount !== 0 || activeCycle.daily.some((entry) => entry.amount !== 0);
  const today = getCardCycleToday(cycle.startDate, cycle.endDate);
  // The running total stops at today: future days of an open cycle have no spending yet.
  const chartData = activeCycle.daily.map((entry) => ({
    ...entry,
    cumulativeAmount: today && entry.date > today ? null : entry.cumulativeAmount,
  }));

  return (
    // `grid-cols-1` holds the column to the card's width: an automatic track grew to the chart's
    // first measured width and pushed the figures and the legend past the card's edge.
    <CardContent className="grid grid-cols-1 gap-5 py-5">
      {/*
       * The headline and its comparison read as one block. The supporting figures follow as
       * label-value rows on phones, and as compact label-over-value pairs on wider screens, where a
       * row would stretch the label and value apart; only large screens fit them beside the headline.
       */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-x-8">
        <div className="grid min-w-0 gap-1">
          <p className="text-muted-foreground text-xs">
            {formatCardCycleRange(cycle.startDate, cycle.endDate)}
            <span aria-hidden="true"> · </span>
            {formatCardCycleClosing(cycle.endDate)}
          </p>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <MoneyValue amount={activeCycle.totalAmount} className="kpi-value text-3xl" />
            {selected && cycle.totalAmount > 0 ? (
              <span className="text-muted-foreground text-xs">
                de <MoneyValue amount={cycle.totalAmount} className="font-medium text-foreground" />{" "}
                na fatura
              </span>
            ) : null}
          </div>
          {activeComparison || selected || showPersonSelector ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {activeComparison ? (
                <CardCycleComparisonLine comparison={activeComparison} />
              ) : selected ? (
                <p className="text-pretty text-muted-foreground text-xs leading-relaxed">
                  <Minus
                    aria-hidden="true"
                    className="me-1 inline size-3.5 -translate-y-px align-middle"
                  />
                  Sem gastos na fatura anterior para comparar
                </p>
              ) : null}
              {showPersonSelector ? (
                <Select
                  onValueChange={(value) => setSelectedPersonId(value ?? ALL_PEOPLE)}
                  value={selected?.person.id ?? ALL_PEOPLE}
                >
                  <SelectTrigger
                    aria-label="Pessoa da comparação"
                    className={cn(
                      "-my-1.5 -ms-2 gap-1.5 border-transparent bg-transparent pr-1.5 pl-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground",
                      selected && "border-border/70 bg-muted/60 text-foreground",
                    )}
                    size="sm"
                  >
                    <SelectValue>
                      <span className="max-w-48 min-w-0">
                        <PersonOption person={selected?.person} placeholder="Todas as pessoas" />
                      </span>
                    </SelectValue>
                  </SelectTrigger>
                  {/* The list sizes to its own content, since the trigger is only as wide as its label. */}
                  <SelectContent
                    align="start"
                    alignItemWithTrigger={false}
                    className="w-auto min-w-56"
                  >
                    <SelectItem value={ALL_PEOPLE}>Todas as pessoas</SelectItem>
                    {peopleOptions.map(({ person }) => (
                      <SelectItem key={person.id} value={person.id}>
                        <PersonOption person={person} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </div>
          ) : null}
        </div>
        {activeCycle.peakDay || activeCycle.openingAmount !== 0 ? (
          <dl className="grid gap-1.5 border-t pt-3 text-xs sm:flex sm:gap-8 lg:border-t-0 lg:pt-0">
            {activeCycle.peakDay ? (
              <div className="flex items-baseline justify-between gap-4 sm:grid sm:gap-0.5 lg:justify-items-end">
                <dt className="text-muted-foreground">
                  Maior gasto · {formatInvoiceDate(activeCycle.peakDay.date)}
                </dt>
                <dd>
                  <MoneyValue
                    amount={activeCycle.peakDay.amount}
                    className="font-medium tabular-nums sm:text-sm"
                  />
                </dd>
              </div>
            ) : null}
            {activeCycle.openingAmount !== 0 ? (
              <div className="flex items-baseline justify-between gap-4 sm:grid sm:gap-0.5 lg:justify-items-end">
                <dt className="text-muted-foreground">Parcelas e outras datas</dt>
                <dd>
                  <MoneyValue
                    amount={activeCycle.openingAmount}
                    className="font-medium tabular-nums sm:text-sm"
                  />
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </div>

      {hasSpending ? (
        <div className="min-w-0">
          <ChartContainer
            aria-label={
              selected
                ? `Gastos diários de ${selected.person.name} no ciclo de ${formatCardCycleDate(cycle.startDate)} a ${formatCardCycleDate(cycle.endDate)}`
                : `Gastos diários do ciclo de ${formatCardCycleDate(cycle.startDate)} a ${formatCardCycleDate(cycle.endDate)}`
            }
            className={cn(
              "h-52 w-full transition-[filter] sm:h-60",
              isPrivacyModeEnabled && "pointer-events-none blur-sm select-none",
            )}
            config={activeChartConfig}
          >
            <ComposedChart
              accessibilityLayer
              data={chartData}
              margin={{ left: 8, right: 8, top: 16 }}
            >
              {/* Each series gets its own scale so small days stay visible under the running total. */}
              <YAxis hide yAxisId="daily" />
              <YAxis hide yAxisId="cumulative" />
              <ReferenceLine stroke="var(--border)" y={0} yAxisId="daily" />
              {today ? (
                <ReferenceLine
                  label={{
                    fill: "var(--muted-foreground)",
                    fontSize: 11,
                    position: "insideTopRight",
                    value: "Hoje",
                  }}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="3 3"
                  strokeOpacity={0.6}
                  x={today}
                  yAxisId="cumulative"
                />
              ) : null}
              <XAxis
                axisLine={false}
                dataKey="date"
                minTickGap={24}
                tickFormatter={(value) => formatInvoiceDate(String(value))}
                tickLine={false}
                tickMargin={8}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(value) => formatCardCycleDate(String(value))}
                    formatter={(value, name) => (
                      <div className="flex min-w-44 items-center justify-between gap-5">
                        <span className="text-muted-foreground">
                          {activeChartConfig[name as keyof typeof activeChartConfig]?.label}
                        </span>
                        <MoneyValue amount={Number(value)} className="font-medium" />
                      </div>
                    )}
                  />
                }
              />
              <Bar
                dataKey="amount"
                fill="var(--color-amount)"
                fillOpacity={selected ? 0.9 : 0.7}
                maxBarSize={24}
                radius={[2, 2, 0, 0]}
                yAxisId="daily"
              />
              {activeComparison ? (
                <Line
                  activeDot={false}
                  dataKey="previousCumulativeAmount"
                  dot={false}
                  stroke="var(--color-previousCumulativeAmount)"
                  strokeDasharray="4 4"
                  strokeOpacity={0.7}
                  strokeWidth={1.5}
                  type="stepAfter"
                  yAxisId="cumulative"
                />
              ) : null}
              <Line
                activeDot={{ r: 5 }}
                dataKey="cumulativeAmount"
                dot={false}
                stroke="var(--color-cumulativeAmount)"
                strokeWidth={selected ? 2.5 : 2}
                type="stepAfter"
                yAxisId="cumulative"
              />
            </ComposedChart>
          </ChartContainer>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 font-mono text-muted-foreground text-xs">
            <span className="flex items-center gap-1.5">
              {selected ? (
                <ChartLegendMarker color="var(--chart-2)" />
              ) : (
                <ChartLegendMarker className="text-brand/70" />
              )}
              No dia
            </span>
            <span className="flex items-center gap-1.5">
              {selected ? (
                <ChartLegendMarker color="var(--chart-2)" variant="line" />
              ) : (
                <ChartLegendMarker className="text-brand-strong" variant="line" />
              )}
              Acumulado
            </span>
            {activeComparison ? (
              <span className="flex items-center gap-1.5">
                <ChartLegendMarker className="text-muted-foreground" variant="dashed" />
                Fatura anterior
              </span>
            ) : null}
          </div>
          {isPrivacyModeEnabled ? (
            <span className="sr-only">Gráfico oculto pelo modo privacidade.</span>
          ) : null}
        </div>
      ) : (
        <div className="grid min-h-40 place-items-center text-center text-muted-foreground text-sm">
          {selected
            ? `Nenhum lançamento registrado para ${selected.person.name} neste ciclo.`
            : "Nenhum lançamento registrado neste ciclo."}
        </div>
      )}
    </CardContent>
  );
}

function CardCycleComparisonLine({ comparison }: { comparison: CardCycleComparison }) {
  const { icon: TrendIcon, className } = comparisonTrendStyles[comparison.trend];
  const label = formatCardCycleComparison(comparison);

  // One sentence that wraps as text, so no line starts with a stray separator.
  return (
    <p className="text-pretty text-muted-foreground text-xs leading-relaxed">
      <TrendIcon
        aria-hidden="true"
        className={cn("me-1 inline size-3.5 -translate-y-px align-middle", className)}
      />
      {comparison.trend === "equal" ? null : (
        <>
          <MoneyValue
            amount={comparison.differenceAmount}
            className={cn("font-medium", className)}
          />{" "}
        </>
      )}
      {label}{" "}
      <span className="whitespace-nowrap">
        (<MoneyValue amount={comparison.previousAmount} />)
      </span>
    </p>
  );
}
