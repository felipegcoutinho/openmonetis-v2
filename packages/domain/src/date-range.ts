/**
 * Dates and periods accepted from outside. Reads and synchronizations go through every month
 * between two dates, so the range must be finite and close to real financial data.
 */
export const minimumSupportedDate = "1900-01-01";
export const maximumSupportedDate = "2100-12-31";
export const minimumSupportedPeriod = minimumSupportedDate.slice(0, 7);
export const maximumSupportedPeriod = maximumSupportedDate.slice(0, 7);

/** Expects a valid YYYY-MM-DD date. */
export function isSupportedDate(date: string) {
  return date >= minimumSupportedDate && date <= maximumSupportedDate;
}

/** Expects a valid YYYY-MM period. */
export function isSupportedPeriod(period: string) {
  return period >= minimumSupportedPeriod && period <= maximumSupportedPeriod;
}

export function clampToSupportedPeriod(period: string) {
  if (period < minimumSupportedPeriod) return minimumSupportedPeriod;
  if (period > maximumSupportedPeriod) return maximumSupportedPeriod;
  return period;
}
