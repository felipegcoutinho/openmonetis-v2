import {
  compareDashboardMetric,
  type DashboardMetricComparison,
} from "@openmonetis/domain/dashboard";
import type { DashboardMetricsOutput } from "@openmonetis/validators/dashboard";
import { Link } from "@tanstack/react-router";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CircleHelp,
  type LucideIcon,
  Minus,
  RefreshCw,
  Scale,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { InfoTip } from "@/components/info-tip";
import { MoneyValue } from "@/components/money-value";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  formatMetricChangePercent,
  formatProjectedMetricHelp,
  isMonthClosedInTheBlack,
} from "../dashboard.presentation";
import { useAdminPersonSlug } from "../useAdminPersonSlug";
import { useClosedMonthSheen } from "../useClosedMonthSheen";

type MetricKey = "balance" | "expenses" | "income" | "projected";

const cards: Array<{
  description: string;
  help: string;
  icon: LucideIcon;
  iconClassName: string;
  invertTrend: boolean;
  key: MetricKey;
  label: string;
  transactionType?: "expense" | "income";
}> = [
  {
    key: "income",
    label: "Suas receitas",
    description: "Entradas do mês, com previstas",
    help: "Soma das receitas atribuídas a você em contas consideradas no saldo, incluindo recorrências previstas do mês.",
    icon: ArrowDownLeft,
    iconClassName: "text-success",
    invertTrend: false,
    transactionType: "income",
  },
  {
    key: "expenses",
    label: "Suas despesas",
    description: "Saídas do mês, com previstas",
    help: "Soma das despesas atribuídas a você em contas consideradas no saldo, incluindo recorrências previstas do mês.",
    icon: ArrowUpRight,
    iconClassName: "text-destructive",
    invertTrend: true,
    transactionType: "expense",
  },
  {
    key: "balance",
    label: "Resultado do mês",
    description: "Receitas menos despesas",
    help: "Receitas menos despesas atribuídas a você no mês selecionado, incluindo recorrências previstas. Transferências entre suas contas não entram nesta conta.",
    icon: Scale,
    iconClassName: "text-muted-foreground",
    invertTrend: false,
  },
  {
    key: "projected",
    label: "Saldo previsto",
    description: "Previsão para o fim do mês",
    help: "",
    icon: CalendarClock,
    iconClassName: "text-info",
    invertTrend: false,
  },
];

export function DashboardMetrics({ metrics }: { metrics: DashboardMetricsOutput }) {
  const primarySlug = useAdminPersonSlug();
  const projectedComparison = compareDashboardMetric(
    metrics.projected.current,
    metrics.projected.previous,
  );
  const isClosedInTheBlack = isMonthClosedInTheBlack(metrics.period, metrics.balance.current);
  const shouldShine = useClosedMonthSheen(metrics.period, isClosedInTheBlack);
  return (
    <section aria-labelledby="dashboard-metrics-title">
      <h2 className="sr-only" id="dashboard-metrics-title">
        Principais métricas financeiras
      </h2>
      <Card className="relative gap-0 overflow-hidden py-0 md:hidden">
        <div className="grid gap-4 bg-brand/8 py-5">
          <CardHeader className="gap-1 px-5">
            <CardTitle className="flex items-center gap-2 text-muted-foreground text-sm font-medium">
              <CalendarClock aria-hidden="true" className="size-4 shrink-0" />
              Saldo previsto
              <MetricHelp
                help={formatProjectedMetricHelp(metrics.period)}
                label="Como calculamos o saldo previsto"
              />
            </CardTitle>
            <CardDescription className="text-xs">Previsão para o fim do mês</CardDescription>
          </CardHeader>
          <CardContent className="px-5">
            <div className="grid gap-3">
              <MoneyValue
                amount={metrics.projected.current}
                className="kpi-value text-[2.5rem]"
                rolling
              />
              <MetricComparison
                subtle
                hasPreviousData={metrics.projected.hasPreviousData}
                invertTrend={false}
                previous={metrics.projected.previous}
                comparison={projectedComparison}
              />
            </div>
          </CardContent>
        </div>
        <CardContent className="border-t px-5 py-3">
          <div className="grid gap-1">
            <MobileMetric
              amount={metrics.income.current}
              href={
                primarySlug
                  ? { people: primarySlug, period: metrics.period, type: "income" as const }
                  : null
              }
              label="Receitas"
              valueClassName="text-success"
            />
            <MobileMetric
              amount={metrics.expenses.current}
              href={
                primarySlug
                  ? { people: primarySlug, period: metrics.period, type: "expense" as const }
                  : null
              }
              label="Despesas"
              valueClassName="text-destructive"
            />
            <MobileMetric amount={metrics.balance.current} label="Resultado" />
          </div>
        </CardContent>
      </Card>

      <div className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const metric = metrics[card.key];
          const comparison = compareDashboardMetric(metric.current, metric.previous);
          const help =
            card.key === "projected" ? formatProjectedMetricHelp(metrics.period) : card.help;
          const isResultInTheBlack = card.key === "balance" && isClosedInTheBlack;

          return (
            <StatCard
              action={
                card.transactionType && primarySlug ? (
                  <Link
                    aria-label={`Ver lançamentos de ${card.label.toLocaleLowerCase("pt-BR")}`}
                    className="group/metric-link relative -my-1 -mr-1.5 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-[color,background-color,scale] duration-150 ease-out after:absolute after:top-1/2 after:left-1/2 after:size-10 after:-translate-1/2 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.96] motion-reduce:transition-none"
                    search={{
                      period: metrics.period,
                      type: card.transactionType,
                      people: primarySlug,
                    }}
                    to="/transactions"
                  >
                    <ArrowRight
                      aria-hidden="true"
                      className="size-4 transition-transform duration-150 ease-out group-hover/metric-link:translate-x-0.5 group-focus-visible/metric-link:translate-x-0.5 motion-reduce:transition-none"
                    />
                  </Link>
                ) : null
              }
              caption={
                isResultInTheBlack ? (
                  <span className="font-medium text-success">Mês fechado no azul</span>
                ) : (
                  card.description
                )
              }
              className={isResultInTheBlack ? "relative" : undefined}
              icon={<card.icon className={card.iconClassName} />}
              key={card.key}
              label={
                <>
                  <span className="truncate">{card.label}</span>
                  <MetricHelp
                    help={help}
                    label={`Como calculamos ${card.label.toLocaleLowerCase("pt-BR")}`}
                  />
                </>
              }
              value={<MoneyValue amount={metric.current} rolling />}
            >
              <MetricComparison
                hasPreviousData={metric.hasPreviousData}
                invertTrend={card.invertTrend}
                previous={metric.previous}
                comparison={comparison}
              />
              {isResultInTheBlack && shouldShine ? (
                // One light sweep across the card, the first time this closed month is shown.
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 animate-[sheen-sweep_1.1s_cubic-bezier(0.77,0,0.175,1)_400ms_both] bg-linear-to-r from-transparent via-success/18 to-transparent motion-reduce:hidden"
                  key={metrics.period}
                />
              ) : null}
            </StatCard>
          );
        })}
      </div>
    </section>
  );
}

function MobileMetric({
  amount,
  href,
  label,
  valueClassName,
}: {
  amount: number;
  href?: { people: string; period: string; type: "expense" | "income" } | null;
  label: string;
  valueClassName?: string;
}) {
  const content = (
    <>
      <span className="text-muted-foreground text-xs">{label}</span>
      <MoneyValue amount={amount} className={cn("shrink-0 font-medium text-sm", valueClassName)} />
    </>
  );

  return href ? (
    <Link
      aria-label={`Ver lançamentos de ${label.toLocaleLowerCase("pt-BR")}`}
      className="flex min-h-11 min-w-0 items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      search={href}
      to="/transactions"
    >
      {content}
    </Link>
  ) : (
    <div className="flex min-h-11 min-w-0 items-center justify-between gap-3">{content}</div>
  );
}

function MetricComparison({
  comparison,
  subtle = false,
  hasPreviousData,
  invertTrend,
  previous,
}: {
  comparison: DashboardMetricComparison;
  subtle?: boolean;
  hasPreviousData: boolean;
  invertTrend: boolean;
  previous: number;
}) {
  const { change, trend } = comparison;
  const TrendIcon = trend === "up" ? TrendingUp : trend === "down" ? TrendingDown : Minus;
  const isPositive = invertTrend ? trend === "down" : trend === "up";
  const isNegative = invertTrend ? trend === "up" : trend === "down";
  const showDelta = change.kind === "percent" || change.value !== 0;

  if (subtle) {
    if (!hasPreviousData) {
      return (
        <div className="flex min-h-5 items-center text-muted-foreground text-xs">
          Sem dados do mês anterior
        </div>
      );
    }

    return (
      <div className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span>Mês anterior ·</span>
          <MoneyValue amount={previous} className="text-xs" />
        </span>
        {showDelta ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
            <TrendIcon aria-hidden="true" className="size-3.5 shrink-0" />
            {change.kind === "percent" ? (
              formatMetricChangePercent(change.value)
            ) : (
              <MoneyValue amount={change.value} className="text-xs" showPositiveSign />
            )}
          </span>
        ) : null}
      </div>
    );
  }

  if (!hasPreviousData) {
    return (
      <div className="mt-auto flex min-h-5 items-center text-2xs text-muted-foreground">
        Sem dados do mês anterior
      </div>
    );
  }

  return (
    <div className="mt-auto flex min-h-5 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-2xs text-muted-foreground">
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <span>Anterior:</span>
        <MoneyValue amount={previous} className="text-2xs" />
      </span>
      {showDelta ? (
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-medium tabular-nums",
            isPositive && "text-success",
            isNegative && "text-destructive",
          )}
        >
          <TrendIcon aria-hidden="true" className="size-3 shrink-0" />
          {change.kind === "percent" ? (
            formatMetricChangePercent(change.value)
          ) : (
            <MoneyValue amount={change.value} className="text-2xs" showPositiveSign />
          )}
        </span>
      ) : null}
    </div>
  );
}

export function DashboardMetricsSkeleton() {
  return (
    <div aria-label="Carregando métricas" role="status">
      <Card className="gap-0 py-0 md:hidden">
        <div className="grid gap-4 bg-brand/8 py-5">
          <CardHeader className="gap-1 px-5">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-36" />
          </CardHeader>
          <CardContent className="grid gap-3 px-5">
            <Skeleton className="h-8 w-36" />
            <Skeleton className="h-5 w-44" />
          </CardContent>
        </div>
        <CardContent className="grid gap-1 border-t px-5 py-3">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </CardContent>
      </Card>
      <div className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <Card className="gap-4 px-5 py-5" key={card.key}>
            <div className="grid gap-1">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-4 w-40" />
            </div>
            <div className="grid gap-3">
              <Skeleton className="h-8 w-36" />
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-12" />
              </div>
            </div>
          </Card>
        ))}
      </div>
      <span className="sr-only">Carregando métricas financeiras…</span>
    </div>
  );
}

export function DashboardMetricsError({ onRetry }: { onRetry: () => void }) {
  return (
    <Card className="grid min-h-48 place-items-center p-6 text-center">
      <div>
        <p className="text-balance font-medium">Não foi possível carregar as métricas</p>
        <p className="mt-1 text-pretty text-muted-foreground text-sm">
          Verifique sua conexão e tente novamente.
        </p>
        <Button className="mt-4" onClick={onRetry} size="sm" type="button" variant="outline">
          <RefreshCw aria-hidden="true" />
          Tentar novamente
        </Button>
      </div>
    </Card>
  );
}

function MetricHelp({ help, label }: { help: string; label: string }) {
  return (
    <InfoTip
      contentClassName="w-72"
      label={label}
      side="bottom"
      trigger={<CircleHelp aria-hidden="true" className="size-3.5" />}
    >
      {help}
    </InfoTip>
  );
}
