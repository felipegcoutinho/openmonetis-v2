import {
  createDefaultDashboardWidgetPreferences,
  type DashboardAttentionKind,
  type DashboardWidgetId,
  type DashboardWidgetPreferences,
} from "@openmonetis/domain/dashboard";
import {
  formatDateInBrazil,
  getCurrentHourInBrazil,
  getCurrentPeriodInBrazil,
  periodToSafeInstant,
} from "@openmonetis/shared/date-time";
import type { DashboardAttentionItemOutput } from "@openmonetis/validators/dashboard";

const metricChangePercentFormatter = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 0,
  signDisplay: "exceptZero",
  style: "percent",
});

export function getDashboardGreeting(date = new Date()) {
  const hour = getCurrentHourInBrazil(date);
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function formatDashboardDate(date = new Date()) {
  const formatted = formatDateInBrazil(date, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return `${formatted.charAt(0).toLocaleUpperCase("pt-BR")}${formatted.slice(1)}`;
}

export function formatMetricChangePercent(percent: number) {
  return metricChangePercentFormatter.format(percent / 100);
}

export function formatProjectedMetricHelp(period: string) {
  const formattedPeriod = formatDashboardPeriod(period).toLocaleLowerCase("pt-BR");

  return `Saldo das contas consideradas, incluindo somente entradas e saídas ainda pendentes até o fim de ${formattedPeriod}. Transferências para contas fora do saldo reduzem este valor, e resgates delas o aumentam.`;
}

export function getAccountBalanceShare(balance: number, totalMagnitude: number) {
  if (totalMagnitude <= 0) return 0;
  return Math.min(100, (Math.abs(balance) / totalMagnitude) * 100);
}

/** A percentage number with up to one decimal, without the "%" sign. */
export function formatDashboardPercentage(value: number) {
  const rounded = Math.round(value * 10) / 10;
  const normalized = !Number.isFinite(rounded) || rounded === 0 ? 0 : rounded;
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(normalized);
}

export function formatAccountBalanceShare(share: number) {
  return formatDashboardPercentage(share);
}

export function getPaymentStatusPercentage(confirmed: number, total: number) {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, (confirmed / total) * 100));
}

export function formatDashboardPeriod(period: string, compact = false) {
  const match = /^([1-9]\d{3})-(0[1-9]|1[0-2])$/.exec(period);
  if (!match) return period;

  const formatted = formatDateInBrazil(periodToSafeInstant(period), {
    month: compact ? "short" : "long",
    ...(compact ? {} : { year: "numeric" }),
  });

  const normalized = formatted.replace(".", "");
  return compact
    ? normalized.toLocaleLowerCase("pt-BR")
    : `${normalized.charAt(0).toLocaleUpperCase("pt-BR")}${normalized.slice(1)}`;
}

export function formatExpenseDistributionPercentage(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatDashboardTransactionCount(count: number) {
  return `${count} ${count === 1 ? "lançamento" : "lançamentos"}`;
}

/**
 * Moves a widget to the position of another one, its neighbour inside the same section. Moving
 * forward lands after the target and moving back lands before it, so swapping two neighbours
 * behaves the same either way.
 */
export function moveDashboardWidget(
  preferences: DashboardWidgetPreferences,
  widgetId: DashboardWidgetId,
  targetWidgetId: DashboardWidgetId,
): DashboardWidgetPreferences {
  const currentIndex = preferences.order.indexOf(widgetId);
  const targetIndex = preferences.order.indexOf(targetWidgetId);
  if (currentIndex < 0 || targetIndex < 0 || currentIndex === targetIndex) return preferences;

  const order = preferences.order.filter((id) => id !== widgetId);
  const insertionIndex = order.indexOf(targetWidgetId) + (currentIndex < targetIndex ? 1 : 0);
  order.splice(insertionIndex, 0, widgetId);
  return { ...preferences, order };
}

export function hideDashboardWidget(
  preferences: DashboardWidgetPreferences,
  widgetId: DashboardWidgetId,
): DashboardWidgetPreferences {
  if (preferences.hidden.includes(widgetId)) return preferences;
  return { ...preferences, hidden: [...preferences.hidden, widgetId] };
}

/**
 * Shows a hidden widget at the end of its section, right after the last visible widget of the
 * same section, so it appears where the person asked for it instead of its old position.
 */
export function showDashboardWidget(
  preferences: DashboardWidgetPreferences,
  widgetId: DashboardWidgetId,
  sectionWidgetIds: readonly DashboardWidgetId[],
): DashboardWidgetPreferences {
  if (!preferences.hidden.includes(widgetId)) return preferences;

  const hidden = preferences.hidden.filter((id) => id !== widgetId);
  const order = preferences.order.filter((id) => id !== widgetId);
  const lastVisibleIndex = order.reduce(
    (lastIndex, id, index) =>
      sectionWidgetIds.includes(id) && !hidden.includes(id) ? index : lastIndex,
    -1,
  );
  if (lastVisibleIndex < 0) return { ...preferences, hidden };

  order.splice(lastVisibleIndex + 1, 0, widgetId);
  return { hidden, order };
}

export function areDashboardWidgetPreferencesEqual(
  left: DashboardWidgetPreferences,
  right: DashboardWidgetPreferences,
) {
  return (
    left.order.length === right.order.length &&
    left.hidden.length === right.hidden.length &&
    left.order.every((widgetId, index) => widgetId === right.order[index]) &&
    left.hidden.every((widgetId) => right.hidden.includes(widgetId))
  );
}

const attentionKindLabels: Record<DashboardAttentionKind, string> = {
  invoice: "Fatura",
  bill: "Conta a pagar",
  task: "Tarefa",
  budget: "Orçamento",
  inbox: "Caixa de entrada",
};

const budgetStatusLabels = {
  warning: "Orçamento perto do limite",
  reached: "Orçamento no limite",
  exceeded: "Orçamento estourado",
} as const;

export function getAttentionKindLabel(item: DashboardAttentionItemOutput) {
  if (item.kind === "invoice" && item.daysUntilDue !== null && item.daysUntilDue < 0) {
    return "Fatura vencida";
  }
  if (item.kind === "bill" && item.daysUntilDue !== null && item.daysUntilDue < 0) {
    return "Conta vencida";
  }
  if (item.kind === "task" && item.daysUntilDue !== null && item.daysUntilDue < 0) {
    return "Tarefa atrasada";
  }
  if (item.kind === "budget" && item.budgetStatus) return budgetStatusLabels[item.budgetStatus];
  return attentionKindLabels[item.kind];
}

export function getAttentionTitle(item: DashboardAttentionItemOutput) {
  if (item.kind === "inbox") {
    return item.count === 1 ? "1 captura" : `${item.count ?? 0} capturas`;
  }
  return item.title ?? attentionKindLabels[item.kind];
}

export function formatAttentionDetail(item: DashboardAttentionItemOutput) {
  if (item.kind === "budget") {
    return item.usagePercentage === null
      ? "Acima do limite"
      : `${item.usagePercentage.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do limite`;
  }
  if (item.kind === "inbox") return "Aguardando revisão";
  const days = item.daysUntilDue;
  if (days === null) return "";
  if (days < -1) return `Venceu há ${Math.abs(days)} dias`;
  if (days === -1) return "Venceu ontem";
  if (days === 0) return "Vence hoje";
  if (days === 1) return "Vence amanhã";
  return `Vence em ${days} dias`;
}

export const attentionActionLabels: Record<DashboardAttentionKind, string> = {
  invoice: "Abrir fatura",
  bill: "Ver contas",
  task: "Ver anotações",
  budget: "Ver orçamento",
  inbox: "Revisar",
};

export function isDefaultDashboardWidgetPreferences(preferences: DashboardWidgetPreferences) {
  return areDashboardWidgetPreferencesEqual(preferences, createDefaultDashboardWidgetPreferences());
}

export type DashboardSlotLayout = {
  mdSpan: 1 | 2;
  xlSpan: 2 | 3 | 4 | 6;
};

/**
 * Computes responsive column spans (2-col on md, 6-col base on xl) so every row in a section
 * fills cleanly without trailing empty slots. Regular widgets default to 1/3 (2 of 6) and wide
 * widgets to 2/3 (4 of 6). When a final row would hold 1 orphan regular widget after a full
 * 3-regular row, those last 4 widgets rebalance into a 2x2 (3+3, 3+3) instead of stretching a
 * single narrow widget across 100% width.
 */
export function computeDashboardSectionLayout<T extends { id: string; wide?: boolean }>(
  items: readonly T[],
): Map<string, DashboardSlotLayout> {
  const mdSpans = new Map<string, 1 | 2>();
  const xlSpans = new Map<string, 2 | 3 | 4 | 6>();

  const mdRows: T[][] = [];
  for (const item of items) {
    if (item.wide) {
      mdRows.push([item]);
      continue;
    }
    const lastRow = mdRows.at(-1);
    if (lastRow && lastRow.length === 1 && !lastRow[0].wide) {
      lastRow.push(item);
    } else {
      mdRows.push([item]);
    }
  }
  for (const row of mdRows) {
    const span: 1 | 2 = row.length === 1 ? 2 : 1;
    for (const item of row) mdSpans.set(item.id, span);
  }

  const xlRows: Array<{ items: T[]; used: number }> = [];
  for (const item of items) {
    const base = item.wide ? 4 : 2;
    const lastRow = xlRows.at(-1);
    if (lastRow && lastRow.used + base <= 6) {
      lastRow.items.push(item);
      lastRow.used += base;
    } else {
      xlRows.push({ items: [item], used: base });
    }
  }

  const lastXlRow = xlRows.at(-1);
  const previousXlRow = xlRows.at(-2);
  if (
    lastXlRow &&
    previousXlRow &&
    lastXlRow.items.length === 1 &&
    !lastXlRow.items[0].wide &&
    previousXlRow.items.length === 3 &&
    previousXlRow.items.every((item) => !item.wide)
  ) {
    const moved = previousXlRow.items.pop();
    if (moved) {
      previousXlRow.used -= 2;
      lastXlRow.items.unshift(moved);
      lastXlRow.used += 2;
    }
  }

  for (const row of xlRows) {
    if (row.used === 6) {
      for (const item of row.items) xlSpans.set(item.id, item.wide ? 4 : 2);
    } else if (row.items.length === 1) {
      xlSpans.set(row.items[0].id, 6);
    } else {
      for (const item of row.items) xlSpans.set(item.id, 3);
    }
  }

  const result = new Map<string, DashboardSlotLayout>();
  for (const item of items) {
    result.set(item.id, {
      mdSpan: mdSpans.get(item.id) ?? 1,
      xlSpan: xlSpans.get(item.id) ?? (item.wide ? 4 : 2),
    });
  }
  return result;
}

/** A past month (already closed) whose income beat its expenses. */
export function isMonthClosedInTheBlack(
  period: string,
  balance: number,
  currentPeriod = getCurrentPeriodInBrazil(),
) {
  return period < currentPeriod && balance > 0;
}
