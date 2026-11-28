import { queryOptions } from "@tanstack/react-query";
import { getDebts } from "./debts.api";

export const debtKeys = { all: ["debts"] as const };

export function debtsQueryOptions() {
  return queryOptions({ queryKey: debtKeys.all, queryFn: getDebts });
}
