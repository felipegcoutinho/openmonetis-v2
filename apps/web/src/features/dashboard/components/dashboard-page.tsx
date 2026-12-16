import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { MonthNavigation } from "@/components/month-navigation";
import { AppShell } from "@/components/navigation/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { accountsQueryOptions } from "@/features/accounts/accounts.queries";
import { useIsMobile } from "@/hooks/useIsMobile";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { dashboardMetricsQueryOptions } from "../dashboard.queries";
import { DashboardAttentionWidget } from "./dashboard-attention-widget";
import {
  DashboardMetrics,
  DashboardMetricsError,
  DashboardMetricsSkeleton,
} from "./dashboard-metrics";
import { DashboardMobileOverview } from "./dashboard-mobile-overview";
import { DashboardQuickActions } from "./dashboard-quick-actions";
import { DashboardRestoreDefaultButton } from "./dashboard-restore-default-button";
import { DashboardWelcome } from "./dashboard-welcome";
import { DashboardWidgetGrid } from "./dashboard-widget-grid";

export function DashboardPage({
  onPeriodChange,
  period,
}: {
  onPeriodChange: (period: string) => void;
  period: string;
}) {
  const session = authClient.useSession();
  const accountsQuery = useQuery(accountsQueryOptions());
  // Until the first account exists every indicator is zero, so onboarding replaces them.
  const hasNoAccounts = accountsQuery.data?.length === 0;
  const metricsQuery = useQuery({
    ...dashboardMetricsQueryOptions(period),
    enabled: !hasNoAccounts,
    // The previous month's figures stay (dimmed) while the next loads, so they can roll into the
    // new values instead of flashing through a skeleton.
    placeholderData: keepPreviousData,
  });
  const isMobile = useIsMobile();

  return (
    <ProtectedRoute>
      <AppShell className="relative isolate">
        <div aria-hidden="true" className="dashboard-atmosphere" />
        <div className="app-page project-container relative z-10">
          <div className="dashboard-hero-header flex items-center justify-between gap-3 md:hidden">
            <div className="min-w-0 flex-1">
              <DashboardWelcome compactName name={session.data?.user.name} />
            </div>
            <DashboardRestoreDefaultButton className="text-(--dashboard-hero-muted) hover:text-(--dashboard-hero-fg)" />
          </div>

          <div className="dashboard-hero-header hidden gap-6 md:flex lg:flex-row lg:items-center lg:justify-between">
            <DashboardWelcome name={session.data?.user.name} />
            <div className="w-full min-w-0 lg:w-auto">
              <DashboardQuickActions collapsible period={period} />
            </div>
          </div>

          {hasNoAccounts ? <DashboardFirstAccountCard /> : null}
          <MonthNavigation onPeriodChange={onPeriodChange} period={period} />

          {metricsQuery.isLoading ? <DashboardMetricsSkeleton /> : null}
          {metricsQuery.isError && !hasNoAccounts ? (
            <DashboardMetricsError onRetry={() => void metricsQuery.refetch()} />
          ) : null}
          {metricsQuery.data && !metricsQuery.isError && !hasNoAccounts ? (
            <div
              aria-busy={metricsQuery.isFetching}
              className={cn(
                "grid gap-2 transition-opacity duration-200",
                metricsQuery.isPlaceholderData && "opacity-60",
              )}
            >
              <DashboardMetrics metrics={metricsQuery.data} />
            </div>
          ) : null}

          {isMobile === true ? <DashboardQuickActions period={period} /> : null}

          {isMobile === true ? <DashboardMobileOverview period={period} /> : null}
          {isMobile === false ? <DashboardAttentionWidget period={period} variant="band" /> : null}
          {isMobile === false ? <DashboardWidgetGrid period={period} /> : null}
          {/* Layout settings live with the widgets, away from the create-transaction actions. */}
          {isMobile === false ? (
            <div className="flex justify-end">
              <DashboardRestoreDefaultButton labeled />
            </div>
          ) : null}
          {isMobile === null ? <DashboardLayoutPlaceholder /> : null}
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}

function DashboardFirstAccountCard() {
  return (
    <Card className="grid gap-3 p-5">
      <h2 className="font-semibold">Comece cadastrando sua primeira conta</h2>
      <p className="text-muted-foreground text-sm">
        Depois, informe o saldo que você já tem e registre suas receitas e despesas.
      </p>
      <Button asChild className="w-fit">
        <Link to="/accounts">Cadastrar primeira conta</Link>
      </Button>
    </Card>
  );
}

/** Reserves the space of the layout chosen after hydration, so the page does not jump. */
function DashboardLayoutPlaceholder() {
  return (
    <div aria-hidden="true" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <Skeleton className="h-28 rounded-card md:col-span-2 xl:col-span-3" />
      <Skeleton className="h-80 rounded-card" />
      <Skeleton className="h-80 rounded-card max-md:hidden" />
      <Skeleton className="h-80 rounded-card max-xl:hidden" />
    </div>
  );
}
