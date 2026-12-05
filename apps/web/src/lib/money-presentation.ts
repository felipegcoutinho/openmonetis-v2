function normalizeMoneyNumber(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Object.is(value, -0) || Math.abs(value) < 0.0005 ? 0 : value;
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    normalizeMoneyNumber(value),
  );
}

export function parseCurrencyInput(value: string) {
  const compactValue = value.replace(/[^\d,.-]/g, "");
  if (!compactValue) return 0;
  let normalized: string;
  if (compactValue.includes(",")) {
    normalized = compactValue.replace(/\./g, "").replace(",", ".");
  } else if (/^[+-]?\d{1,3}(?:\.\d{3})+$/.test(compactValue)) {
    normalized = compactValue.replace(/\./g, "");
  } else {
    normalized = compactValue;
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

const chartAxisNumberFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** Short currency label for chart axes, such as "R$ 1,5 mil". */
export function formatChartAxisAmount(value: number) {
  const normalized = normalizeMoneyNumber(value);
  return Math.abs(normalized) >= 1000
    ? `R$ ${chartAxisNumberFormatter.format(normalized / 1000)} mil`
    : `R$ ${chartAxisNumberFormatter.format(normalized)}`;
}
