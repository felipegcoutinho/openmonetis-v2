export function toCents(amount: number) {
  return Math.round(amount * 100);
}

export function fromCents(cents: number) {
  return cents / 100;
}

/** Rounds to cents half-away-from-zero in decimal space so values like 1.005 and 32.855 round as written. */
export function roundToTwoDecimals(value: number) {
  if (!Number.isFinite(value)) return value;
  const abs = Math.abs(value);
  if (abs < 1e-6) return 0;
  const sign = value < 0 ? -1 : 1;
  const scaled =
    abs < 1e15 ? Number(`${abs.toString().includes("e") ? abs.toFixed(10) : abs}e2`) : abs * 100;
  const rounded = Math.round(scaled) / 100;
  return rounded === 0 ? 0 : sign * rounded;
}
