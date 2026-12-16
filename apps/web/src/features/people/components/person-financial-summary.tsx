import type { PersonFinancialSummaryOutput } from "@openmonetis/validators/people";
import {
  Banknote,
  Barcode,
  ChartNoAxesCombined,
  CreditCard,
  Landmark,
  QrCode,
  ReceiptText,
  Ticket,
} from "lucide-react";
import { Bar, BarChart, type BarShapeProps, CartesianGrid, XAxis } from "recharts";
import { GlossyBar, stackSegmentCorners } from "@/components/chart-glossy-bar";
import { ChartLegendMarker } from "@/components/chart-legend-marker";
import { MoneyValue } from "@/components/money-value";
import { usePrivacyMode } from "@/components/privacy-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { type ChartConfig, ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Progress } from "@/components/ui/progress";
import { formatPeriod } from "@/lib/period-presentation";
import { cn } from "@/lib/utils";
import {
  buildPersonHistoryChartData,
  formatPersonHistoryPeriod,
  isTopPersonHistorySegment,
  type PersonHistoryChartRow,
  personPaymentMethodChartColors,
  personPaymentMethodLabels,
} from "../people.presentation";

const compactCurrencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});

type PersonFinancialSummaryProps = {
  data?: PersonFinancialSummaryOutput;
  isError: boolean;
  isLoading: boolean;
};

export function PersonFinancialSummary({ data, isError, isLoading }: PersonFinancialSummaryProps) {
  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-8 text-muted-foreground text-sm">
          Carregando resumo financeiro…
        </CardContent>
      </Card>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="py-8 text-destructive text-sm" role="alert">
          Não foi possível carregar o resumo financeiro.
        </CardContent>
      </Card>
    );
  }

  return (
    <section className="grid gap-6 xl:grid-cols-2">
      <MonthlyTotalsCard data={data} />
      <HistoryCard data={data} />
    </section>
  );
}

function MonthlyTotalsCard({ data }: { data: PersonFinancialSummaryOutput }) {
  return (
    <Card>
      <CardHeader className="gap-1">
        <CardTitle className="flex items-center gap-2 text-lg">
          <ReceiptText aria-hidden="true" className="size-4 text-brand-strong" />
          Totais do mês
        </CardTitle>
        <p className="text-muted-foreground text-xs">{formatPeriod(data.period)}</p>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-5">
        <div>
          <p className="font-mono text-muted-foreground text-xs">Total de despesas</p>
          <p className="mt-1 font-medium text-2xl">
            <MoneyValue amount={data.totalExpenses} />
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[...data.paymentMethods]
            .sort((first, second) => second.amount - first.amount)
            .map((item) => (
              <div
                className="grid min-w-0 gap-2 overflow-hidden rounded-lg border p-3"
                key={item.paymentMethod}
              >
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <span className="flex min-w-0 items-center gap-2 text-muted-foreground text-xs">
                    <PaymentMethodIcon method={item.paymentMethod} />
                    <span className="block truncate">
                      {personPaymentMethodLabels[item.paymentMethod]}
                    </span>
                  </span>
                  <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
                    {item.percentage}%
                  </span>
                </div>
                <p className="font-semibold text-sm">
                  <MoneyValue amount={item.amount} />
                </p>
                <Progress
                  aria-label={`${item.percentage}% das despesas`}
                  className="min-w-0 max-w-full"
                  value={item.percentage}
                />
              </div>
            ))}
        </div>
      </CardContent>
    </Card>
  );
}

function HistoryCard({ data }: { data: PersonFinancialSummaryOutput }) {
  const { isPrivacyModeEnabled } = usePrivacyMode();
  const { rows, activePaymentMethods } = buildPersonHistoryChartData(data.history);
  const historyChartConfig = Object.fromEntries(
    activePaymentMethods.map((method) => [
      method,
      {
        label: personPaymentMethodLabels[method],
        color: personPaymentMethodChartColors[method],
      },
    ]),
  ) satisfies ChartConfig;

  return (
    <Card className="h-full">
      <CardHeader className="gap-1">
        <CardTitle className="flex items-center gap-2 text-lg">
          <ChartNoAxesCombined aria-hidden="true" className="size-4 text-brand-strong" />
          Evolução (últimos 6 meses)
        </CardTitle>
        <p className="text-muted-foreground text-xs">
          Despesas mensais desta pessoa por forma de pagamento
        </p>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col px-2 sm:px-6">
        <ChartContainer
          aria-label="Evolução das despesas nos últimos seis meses por forma de pagamento"
          className={cn(
            "min-h-64 w-full flex-1 aspect-auto transition-[filter]",
            isPrivacyModeEnabled && "pointer-events-none blur-sm select-none",
          )}
          config={historyChartConfig}
        >
          <BarChart
            accessibilityLayer
            data={rows}
            margin={{ top: 28, right: 8, left: 8, bottom: 0 }}
          >
            <CartesianGrid vertical={false} />
            <XAxis
              axisLine={false}
              dataKey="period"
              tickFormatter={(value) => formatPersonHistoryPeriod(String(value))}
              tickLine={false}
              tickMargin={8}
            />
            <ChartTooltip
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as PersonHistoryChartRow | undefined;
                if (!active || !row) return null;
                const breakdown = activePaymentMethods.filter((method) => row[method] > 0);
                return (
                  <div className="grid min-w-48 gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
                    <p className="font-medium">{formatPeriod(row.period)}</p>
                    {breakdown.length > 0 ? (
                      <div className="grid gap-1">
                        {breakdown.map((method) => (
                          <div className="flex items-center justify-between gap-4" key={method}>
                            <span className="flex items-center gap-2 text-muted-foreground">
                              <ChartLegendMarker color={personPaymentMethodChartColors[method]} />
                              {personPaymentMethodLabels[method]}
                            </span>
                            <MoneyValue amount={row[method]} className="font-medium" />
                          </div>
                        ))}
                        {breakdown.length > 1 ? (
                          <div className="mt-0.5 flex items-center justify-between gap-4 border-t pt-1 font-medium">
                            <span>Total do mês</span>
                            <MoneyValue amount={row.expenses} />
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-muted-foreground">Despesas</span>
                        <MoneyValue amount={row.expenses} className="font-medium" />
                      </div>
                    )}
                  </div>
                );
              }}
              cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            />
            {activePaymentMethods.map((method, index) => (
              <Bar
                dataKey={method}
                fill={`var(--color-${method})`}
                key={method}
                shape={(props: BarShapeProps) => {
                  const row = props.payload as PersonHistoryChartRow;
                  const isTop = isTopPersonHistorySegment(row, activePaymentMethods, index);
                  const isBottom = activePaymentMethods
                    .slice(0, index)
                    .every((previousMethod) => row[previousMethod] <= 0);
                  const showTotalLabel =
                    isTop &&
                    row.expenses > 0 &&
                    typeof props.x === "number" &&
                    typeof props.y === "number" &&
                    typeof props.width === "number";

                  return (
                    <g>
                      <GlossyBar {...props} corners={stackSegmentCorners(isTop, isBottom)} />
                      {showTotalLabel ? (
                        <text
                          className="fill-muted-foreground text-2xs"
                          dominantBaseline="auto"
                          textAnchor="middle"
                          x={props.x + props.width / 2}
                          y={props.y - 6}
                        >
                          {compactCurrencyFormatter.format(row.expenses)}
                        </text>
                      ) : null}
                    </g>
                  );
                }}
                stackId="expenses"
              />
            ))}
          </BarChart>
        </ChartContainer>
        {activePaymentMethods.length > 0 ? (
          <div
            aria-hidden="true"
            className={cn(
              "mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-muted-foreground text-xs",
              isPrivacyModeEnabled && "blur-sm select-none",
            )}
          >
            {activePaymentMethods.map((method) => (
              <span className="flex items-center gap-1.5" key={method}>
                <ChartLegendMarker color={personPaymentMethodChartColors[method]} />
                {personPaymentMethodLabels[method]}
              </span>
            ))}
          </div>
        ) : null}
        {isPrivacyModeEnabled ? (
          <span className="sr-only">Gráfico oculto pelo modo privacidade.</span>
        ) : null}
      </CardContent>
    </Card>
  );
}

function PaymentMethodIcon({ method }: { method: string }) {
  const Icon =
    method === "pix"
      ? QrCode
      : method === "boleto"
        ? Barcode
        : method === "cash"
          ? Banknote
          : method === "benefits"
            ? Ticket
            : method === "bank_transfer"
              ? Landmark
              : CreditCard;
  return <Icon aria-hidden="true" className="size-3.5 shrink-0" />;
}
