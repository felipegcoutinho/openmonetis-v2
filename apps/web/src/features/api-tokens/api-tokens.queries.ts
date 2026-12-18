import { queryOptions } from "@tanstack/react-query";
import { getApiTokens } from "./api-tokens.api";

export const apiTokenKeys = { all: ["api-tokens"] as const };

export function apiTokensQueryOptions() {
  return queryOptions({ queryKey: apiTokenKeys.all, queryFn: getApiTokens });
}
