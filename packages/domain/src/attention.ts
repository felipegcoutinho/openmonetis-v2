/**
 * Urgency rules shared by every surface that asks for the user's attention (the notification
 * center and the dashboard "Precisa de atenção" panel), so both always agree on what is due,
 * how urgent it is and in which order it appears.
 */

export const attentionSeverities = ["critical", "warning", "info"] as const;
export type AttentionSeverity = (typeof attentionSeverities)[number];

export type AttentionDueStatus = "overdue" | "dueSoon";

export type AttentionBudgetStatus = "onTrack" | "warning" | "reached" | "exceeded";

const attentionSeverityRank: Record<AttentionSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

const millisecondsPerDay = 86_400_000;

/** Calendar days from `today` until `dueDate`; negative when the date has already passed. */
export function getDaysUntilDue(today: string, dueDate: string) {
  return Math.round(
    (Date.parse(`${dueDate}T00:00:00.000Z`) - Date.parse(`${today}T00:00:00.000Z`)) /
      millisecondsPerDay,
  );
}

/** Last due date, inclusive, that still counts as due soon on `today`. */
export function getAttentionDueThroughDate(today: string, dueSoonDays: number) {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + dueSoonDays);
  return date.toISOString().slice(0, 10);
}

/** Whether an open obligation is overdue, due within the user's warning window or not urgent yet. */
export function resolveAttentionDueStatus(input: {
  today: string;
  dueDate: string;
  dueSoonDays: number;
}): AttentionDueStatus | null {
  const daysUntilDue = getDaysUntilDue(input.today, input.dueDate);
  if (daysUntilDue < 0) return "overdue";
  if (daysUntilDue <= input.dueSoonDays) return "dueSoon";
  return null;
}

/** Overdue obligations are urgent; those about to fall due only ask for attention. */
export function getDueAttentionSeverity(status: AttentionDueStatus): AttentionSeverity {
  return status === "overdue" ? "critical" : "warning";
}

/**
 * A budget over its limit asks for attention; one near or at its limit only informs. Budgets on
 * track never reach the user.
 */
export function getBudgetAttentionSeverity(
  status: Exclude<AttentionBudgetStatus, "onTrack">,
): AttentionSeverity {
  return status === "exceeded" ? "warning" : "info";
}

/** Amount highlighted for a budget alert: only the overage of an exceeded budget. */
export function getBudgetAttentionAmount(input: {
  status: AttentionBudgetStatus;
  exceededAmount: number;
}) {
  return input.status === "exceeded" ? input.exceededAmount : null;
}

export type AttentionPriority = {
  severity: AttentionSeverity;
  /** Items without a due date come after dated ones of the same severity. */
  dueDate: string | null;
  amount: number | null;
};

/** Most urgent first: severity, then the earliest due date, then the largest amount. */
export function compareAttentionPriority(left: AttentionPriority, right: AttentionPriority) {
  return (
    attentionSeverityRank[left.severity] - attentionSeverityRank[right.severity] ||
    compareDueDates(left.dueDate, right.dueDate) ||
    (right.amount ?? 0) - (left.amount ?? 0)
  );
}

function compareDueDates(left: string | null, right: string | null) {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left.localeCompare(right);
}
