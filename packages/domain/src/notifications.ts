import {
  type AttentionPriority,
  type AttentionSeverity,
  attentionSeverities,
  compareAttentionPriority,
  getBudgetAttentionAmount,
  getBudgetAttentionSeverity,
  getDueAttentionSeverity,
  resolveAttentionDueStatus,
} from "./attention";

export const notificationLookbackMonths = 2;
export const notificationLookaheadMonths = 1;

export const notificationSeverities = attentionSeverities;
export type NotificationSeverity = AttentionSeverity;

export type NotificationState = {
  notificationKey: string;
  fingerprint: string;
  readAt: string | null;
  archivedAt: string | null;
};

type NotificationBase = {
  notificationKey: string;
  fingerprint: string;
  severity: NotificationSeverity;
  canArchive: boolean;
  isRead: boolean;
  isArchived: boolean;
  readAt: string | null;
  archivedAt: string | null;
};

export type BillNotification = NotificationBase & {
  kind: "bill";
  billId: string;
  name: string;
  categoryIcon: string | null;
  amount: number;
  dueDate: string;
  period: string;
  status: "overdue" | "dueSoon";
};

export type InvoiceNotification = NotificationBase & {
  kind: "invoice";
  cardId: string;
  cardName: string;
  cardLogo: string | null;
  remainingAmount: number;
  dueDate: string;
  period: string;
  status: "overdue" | "dueSoon";
};

export type BudgetNotification = NotificationBase & {
  kind: "budget";
  budgetId: string;
  categoryName: string;
  categoryIcon: string | null;
  budgetAmount: number;
  committedAmount: number;
  exceededAmount: number;
  usagePercentage: number;
  period: string;
  status: "warning" | "reached" | "exceeded";
};

export type InboxNotification = NotificationBase & {
  kind: "inbox";
  pendingCount: number;
  latestItemAt: string;
};

export type ExternalExpensesNotification = NotificationBase & {
  kind: "externalExpenses";
  pendingCount: number;
  totalAmount: number;
  counterpartCount: number;
  latestCounterpartName: string;
  period: string;
  latestUpdatedAt: string;
  action: "import";
};

export type TaskNotification = NotificationBase & {
  kind: "task";
  noteId: string;
  title: string;
  dueDate: string;
  status: "overdue" | "dueSoon";
};

export type Notification =
  | BillNotification
  | InvoiceNotification
  | BudgetNotification
  | InboxNotification
  | ExternalExpensesNotification
  | TaskNotification;

export type NotificationSources = {
  bills: Array<{
    id: string;
    name: string;
    categoryIcon: string | null;
    amount: number;
    dueDate: string;
    period: string;
    isSettled: boolean;
  }>;
  invoices: Array<{
    cardId: string;
    cardName: string;
    logo: string | null;
    remainingAmount: number;
    dueDate: string;
    period: string;
    status: "open" | "closed" | "overdue" | "paid";
  }>;
  budgets: Array<{
    id: string;
    categoryName: string;
    categoryIcon: string | null;
    amount: number;
    committedAmount: number;
    exceededAmount: number;
    usagePercentage: number;
    period: string;
    status: "onTrack" | "warning" | "reached" | "exceeded";
  }>;
  inbox: {
    pendingCount: number;
    latestItemAt: string | null;
  };
  externalExpenses: {
    pendingCount: number;
    totalAmount: number;
    counterpartCount: number;
    latestCounterpartName: string | null;
    latestUpdatedAt: string | null;
    latestPeriod: string | null;
  };
  tasks: Array<{
    id: string;
    title: string;
    dueDate: string;
    updatedAt: string;
  }>;
};

export function buildNotifications(input: {
  today: string;
  dueSoonDays: number;
  sources: NotificationSources;
  states: NotificationState[];
}): Notification[] {
  const statesByKey = new Map(input.states.map((state) => [state.notificationKey, state]));
  const notifications: Notification[] = [];

  for (const bill of uniqueBy(input.sources.bills, (item) => item.id)) {
    if (bill.isSettled) continue;
    const status = resolveAttentionDueStatus({
      today: input.today,
      dueDate: bill.dueDate,
      dueSoonDays: input.dueSoonDays,
    });
    if (!status) continue;

    notifications.push(
      withState(
        {
          kind: "bill" as const,
          billId: bill.id,
          name: bill.name,
          categoryIcon: bill.categoryIcon,
          amount: bill.amount,
          dueDate: bill.dueDate,
          period: bill.period,
          status,
          severity: getDueAttentionSeverity(status),
          canArchive: true,
          notificationKey: `bill:${bill.id}`,
          fingerprint: [status, bill.dueDate].join(":"),
        },
        statesByKey,
      ),
    );
  }

  for (const invoice of uniqueBy(
    input.sources.invoices,
    (item) => `${item.cardId}:${item.period}`,
  )) {
    if (invoice.status === "paid" || invoice.remainingAmount <= 0) continue;
    const status = resolveAttentionDueStatus({
      today: input.today,
      dueDate: invoice.dueDate,
      dueSoonDays: input.dueSoonDays,
    });
    if (!status) continue;

    notifications.push(
      withState(
        {
          kind: "invoice" as const,
          cardId: invoice.cardId,
          cardName: invoice.cardName,
          cardLogo: invoice.logo,
          remainingAmount: invoice.remainingAmount,
          dueDate: invoice.dueDate,
          period: invoice.period,
          status,
          severity: getDueAttentionSeverity(status),
          canArchive: true,
          notificationKey: `invoice:${invoice.cardId}:${invoice.period}`,
          fingerprint: [status, invoice.dueDate].join(":"),
        },
        statesByKey,
      ),
    );
  }

  for (const budget of uniqueBy(input.sources.budgets, (item) => item.id)) {
    if (budget.status === "onTrack") continue;

    notifications.push(
      withState(
        {
          kind: "budget" as const,
          budgetId: budget.id,
          categoryName: budget.categoryName,
          categoryIcon: budget.categoryIcon,
          budgetAmount: budget.amount,
          committedAmount: budget.committedAmount,
          exceededAmount: budget.exceededAmount,
          usagePercentage: budget.usagePercentage,
          period: budget.period,
          status: budget.status,
          severity: getBudgetAttentionSeverity(budget.status),
          canArchive: true,
          notificationKey: `budget:${budget.id}`,
          fingerprint: budget.status,
        },
        statesByKey,
      ),
    );
  }

  if (input.sources.inbox.pendingCount > 0 && input.sources.inbox.latestItemAt) {
    notifications.push(
      withState(
        {
          kind: "inbox" as const,
          pendingCount: input.sources.inbox.pendingCount,
          latestItemAt: input.sources.inbox.latestItemAt,
          severity: "info",
          canArchive: true,
          notificationKey: "inbox:pending",
          fingerprint: input.sources.inbox.latestItemAt,
        },
        statesByKey,
      ),
    );
  }

  const externalExpenses = input.sources.externalExpenses;
  if (
    externalExpenses.pendingCount > 0 &&
    externalExpenses.counterpartCount > 0 &&
    externalExpenses.latestCounterpartName &&
    externalExpenses.latestUpdatedAt &&
    externalExpenses.latestPeriod
  ) {
    notifications.push(
      withState(
        {
          kind: "externalExpenses" as const,
          pendingCount: externalExpenses.pendingCount,
          totalAmount: externalExpenses.totalAmount,
          counterpartCount: externalExpenses.counterpartCount,
          latestCounterpartName: externalExpenses.latestCounterpartName,
          period: externalExpenses.latestPeriod,
          latestUpdatedAt: externalExpenses.latestUpdatedAt,
          action: "import" as const,
          severity: "warning",
          canArchive: false,
          notificationKey: "externalExpenses:pending",
          fingerprint: externalExpenses.latestUpdatedAt,
        },
        statesByKey,
      ),
    );
  }

  for (const task of uniqueBy(input.sources.tasks, (item) => item.id)) {
    const status = resolveAttentionDueStatus({
      today: input.today,
      dueDate: task.dueDate,
      dueSoonDays: input.dueSoonDays,
    });
    if (!status) continue;

    notifications.push(
      withState(
        {
          kind: "task" as const,
          noteId: task.id,
          title: task.title,
          dueDate: task.dueDate,
          status,
          severity: getDueAttentionSeverity(status),
          canArchive: true,
          notificationKey: `task:${task.id}`,
          fingerprint: [status, task.dueDate, task.updatedAt].join(":"),
        },
        statesByKey,
      ),
    );
  }

  return notifications.sort(compareNotifications);
}

export function updateNotificationState(
  current: NotificationState | null,
  input: { notificationKey: string; fingerprint: string; isRead?: boolean; isArchived?: boolean },
  now: string,
): NotificationState {
  const matchesCurrentFingerprint = current?.fingerprint === input.fingerprint;
  const wasRead = matchesCurrentFingerprint && current?.readAt !== null;
  const wasArchived = matchesCurrentFingerprint && current?.archivedAt !== null;
  const isArchived = input.isArchived ?? wasArchived;
  const isRead = isArchived || (input.isRead ?? wasRead);

  return {
    notificationKey: input.notificationKey,
    fingerprint: input.fingerprint,
    readAt: isRead ? (wasRead && current?.readAt ? current.readAt : now) : null,
    archivedAt: isArchived ? (wasArchived && current?.archivedAt ? current.archivedAt : now) : null,
  };
}

function withState<
  T extends Omit<NotificationBase, "isRead" | "isArchived" | "readAt" | "archivedAt">,
>(
  notification: T,
  statesByKey: Map<string, NotificationState>,
): T & Pick<NotificationBase, "isRead" | "isArchived" | "readAt" | "archivedAt"> {
  const state = statesByKey.get(notification.notificationKey);
  const current = state?.fingerprint === notification.fingerprint ? state : null;

  return {
    ...notification,
    isRead: Boolean(current?.readAt),
    isArchived: notification.canArchive && Boolean(current?.archivedAt),
    readAt: current?.readAt ?? null,
    archivedAt: notification.canArchive ? (current?.archivedAt ?? null) : null,
  };
}

function compareNotifications(left: Notification, right: Notification) {
  return (
    compareAttentionPriority(notificationPriority(left), notificationPriority(right)) ||
    left.notificationKey.localeCompare(right.notificationKey)
  );
}

function notificationPriority(notification: Notification): AttentionPriority {
  const { severity } = notification;
  if (notification.kind === "bill") {
    return { severity, dueDate: notification.dueDate, amount: notification.amount };
  }
  if (notification.kind === "invoice") {
    return { severity, dueDate: notification.dueDate, amount: notification.remainingAmount };
  }
  if (notification.kind === "task")
    return { severity, dueDate: notification.dueDate, amount: null };
  if (notification.kind === "budget") {
    return { severity, dueDate: null, amount: getBudgetAttentionAmount(notification) };
  }
  if (notification.kind === "externalExpenses") {
    return { severity, dueDate: null, amount: notification.totalAmount };
  }
  return { severity, dueDate: null, amount: null };
}

function uniqueBy<T>(items: T[], key: (item: T) => string) {
  const unique = new Map<string, T>();
  for (const item of items) unique.set(key(item), item);
  return [...unique.values()];
}
