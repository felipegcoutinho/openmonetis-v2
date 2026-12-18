import type { ApiTokenLifetimeInDays, ApiTokenPermission } from "@openmonetis/domain/api-tokens";
import { formatDateInBrazil } from "@openmonetis/shared/date-time";
import { ApiClientError } from "../../lib/api-client";

export const apiTokenPermissionLabels: Record<ApiTokenPermission, string> = {
  read: "Só leitura",
  readWrite: "Leitura e escrita",
};

export const apiTokenPermissionDescriptions: Record<ApiTokenPermission, string> = {
  read: "Consulta contas, lançamentos, cartões e relatórios.",
  readWrite: "Também cria e edita lançamentos e cadastros. Não apaga registros.",
};

export const apiTokenLifetimeLabels: Record<ApiTokenLifetimeInDays, string> = {
  30: "30 dias",
  90: "90 dias",
  365: "1 ano",
};

export function formatApiTokenDate(value: string) {
  return formatDateInBrazil(new Date(value), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
    .replaceAll(" de ", " ")
    .replace(".", "");
}

export function formatApiTokenLastUsed(value: string | null) {
  if (!value) return "Ainda não usado";
  return `Usado em ${formatApiTokenDate(value)}`;
}

export function formatApiBaseUrl(origin: string) {
  return `${origin}/api/v1`;
}

export function getCreateApiTokenErrorMessage(error: unknown) {
  if (error instanceof ApiClientError && error.code === "api_token_limit_reached") {
    return "Limite de tokens ativos atingido. Revogue um para criar outro.";
  }
  return "Não foi possível criar o token.";
}
