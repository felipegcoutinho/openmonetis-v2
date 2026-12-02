import {
  formatCompactDueDateLabel,
  formatDueDateLabel,
  formatRecordedPaymentDate,
} from "@/lib/payment-presentation";

export function billDueLabel(value: string) {
  return formatDueDateLabel(value);
}

export function billCompactDueLabel(value: string) {
  return formatCompactDueDateLabel(value);
}

export function billPaidLabel(date: string) {
  return formatRecordedPaymentDate(date);
}
