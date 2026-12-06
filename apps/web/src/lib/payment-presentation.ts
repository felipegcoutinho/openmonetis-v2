import {
  dateOnlyToSafeInstant,
  differenceInCalendarDaysFromTodayInBrazil,
  formatDateToPartsInBrazil,
} from "@openmonetis/shared/date-time";

export function formatDueDateLabel(value: string, now?: Date) {
  const days = differenceInCalendarDaysFromTodayInBrazil(value, now);
  if (days === 0) return "Vence hoje";
  if (days === 1) return "Vence amanhã";
  if (days > 1) return `Vence em ${days} dias`;
  if (days === -1) return "Venceu ontem";
  return `Venceu há ${Math.abs(days)} dias`;
}

export function formatCompactDueDateLabel(value: string, now?: Date) {
  const days = differenceInCalendarDaysFromTodayInBrazil(value, now);
  if (days === 0) return "Hoje";
  if (days === 1) return "Amanhã";
  if (days > 1) return `Em ${days}d`;
  if (days === -1) return "Ontem";
  return `Há ${Math.abs(days)}d`;
}

export function formatRecordedPaymentDate(value: string, now?: Date) {
  const days = differenceInCalendarDaysFromTodayInBrazil(value, now);
  if (days === 0) return "Pago hoje";
  if (days === -1) return "Pago ontem";
  const parts = formatDateToPartsInBrazil(dateOnlyToSafeInstant(value), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  const month = (parts.find((part) => part.type === "month")?.value ?? "").replace(/\.$/, "");
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const capitalizedMonth = month.charAt(0).toLocaleUpperCase("pt-BR") + month.slice(1);
  return `Pago em ${day} ${capitalizedMonth} ${year}`;
}
