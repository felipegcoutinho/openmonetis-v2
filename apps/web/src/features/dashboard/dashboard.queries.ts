import { queryOptions } from "@tanstack/react-query";
import {
  getDashboardAttention,
  getDashboardCategoryBreakdown,
  getDashboardSnapshot,
  getDashboardWidgetPreferences,
} from "./dashboard.api";

export const dashboardKeys = {
  all: ["dashboard"] as const,
  snapshot: (period: string) => [...dashboardKeys.all, "snapshot", period] as const,
  metrics: (period: string) => [...dashboardKeys.all, "metrics", period] as const,
  accounts: (period: string) => [...dashboardKeys.all, "accounts", period] as const,
  paymentStatus: (period: string) => [...dashboardKeys.all, "payment-status", period] as const,
  expenseDistribution: (period: string) =>
    [...dashboardKeys.all, "expense-distribution", period] as const,
  categoryBreakdown: (period: string) =>
    [...dashboardKeys.all, "category-breakdown", period] as const,
  peopleExpenses: (period: string) => [...dashboardKeys.all, "people-expenses", period] as const,
  preferences: () => [...dashboardKeys.all, "preferences"] as const,
  attentionAll: () => [...dashboardKeys.all, "attention"] as const,
  attention: (period: string) => [...dashboardKeys.attentionAll(), period] as const,
};

export function dashboardAttentionQueryOptions(period: string) {
  return queryOptions({
    queryKey: dashboardKeys.attention(period),
    queryFn: () => getDashboardAttention(period),
  });
}

export function dashboardMetricsQueryOptions(period: string) {
  return queryOptions({
    queryKey: dashboardKeys.snapshot(period),
    queryFn: () => getDashboardSnapshot(period),
    select: (snapshot) => snapshot.metrics,
  });
}

export function dashboardAccountsQueryOptions(period: string) {
  return queryOptions({
    queryKey: dashboardKeys.snapshot(period),
    queryFn: () => getDashboardSnapshot(period),
    select: (snapshot) => snapshot.accounts,
  });
}

export function dashboardPaymentStatusQueryOptions(period: string) {
  return queryOptions({
    queryKey: dashboardKeys.snapshot(period),
    queryFn: () => getDashboardSnapshot(period),
    select: (snapshot) => snapshot.paymentStatus,
  });
}

export function dashboardExpenseDistributionQueryOptions(period: string) {
  return queryOptions({
    queryKey: dashboardKeys.snapshot(period),
    queryFn: () => getDashboardSnapshot(period),
    select: (snapshot) => snapshot.expenseDistribution,
  });
}

export function dashboardCategoryBreakdownQueryOptions(period: string) {
  return queryOptions({
    queryKey: dashboardKeys.snapshot(period),
    queryFn: () => getDashboardSnapshot(period),
    select: (snapshot) => snapshot.categoryBreakdown,
  });
}

/** Loads only the category totals, for pages that do not need the whole dashboard snapshot. */
export function categoryMonthBreakdownQueryOptions(period: string) {
  return queryOptions({
    queryKey: dashboardKeys.categoryBreakdown(period),
    queryFn: () => getDashboardCategoryBreakdown(period),
  });
}

export function dashboardPeopleExpensesQueryOptions(period: string) {
  return queryOptions({
    queryKey: dashboardKeys.snapshot(period),
    queryFn: () => getDashboardSnapshot(period),
    select: (snapshot) => snapshot.peopleExpenses,
  });
}

export function dashboardWidgetPreferencesQueryOptions() {
  return queryOptions({
    queryKey: dashboardKeys.preferences(),
    queryFn: getDashboardWidgetPreferences,
  });
}
