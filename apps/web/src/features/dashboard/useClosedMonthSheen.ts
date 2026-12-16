import { useEffect, useState } from "react";

const STORAGE_KEY = "openmonetis:closed-month-sheen";

/**
 * The month-result card shines once for each month that closed in the black, the first time this
 * browser shows it; later visits keep only the static label. Returns whether to shine now.
 */
export function useClosedMonthSheen(period: string, isClosedInTheBlack: boolean) {
  const [shinePeriod, setShinePeriod] = useState<string | null>(null);

  useEffect(() => {
    if (!isClosedInTheBlack) return;
    try {
      const shown = new Set<string>(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]"));
      if (shown.has(period)) return;
      shown.add(period);
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...shown].slice(-24)));
    } catch {
      // Storage may be full or blocked; the shine is a nicety, never worth an error.
      return;
    }
    setShinePeriod(period);
  }, [isClosedInTheBlack, period]);

  return shinePeriod === period;
}
