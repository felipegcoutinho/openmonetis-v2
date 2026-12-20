import type { McpClientOutput, McpConnectionOutput } from "@openmonetis/validators/mcp-connections";
import { ApiClientError } from "../../lib/api-client";

const expiredRequestMessage = "O pedido expirou. Volte ao aplicativo e conecte de novo.";

export function getMcpClientLabel({ clientName }: Pick<McpClientOutput, "clientName">) {
  return clientName ?? "Aplicativo sem nome";
}

export function getMcpClientOrigin({
  isLocalClient,
  redirectHost,
}: Pick<McpClientOutput, "isLocalClient" | "redirectHost">) {
  return isLocalClient ? `Neste computador (${redirectHost})` : redirectHost;
}

/** Shows every address the client registered, since its name and their order are its own choice. */
export function getMcpConnectionOrigins({
  redirectTargets,
}: Pick<McpConnectionOutput, "redirectTargets">) {
  return redirectTargets.map(getMcpClientOrigin).join(", ");
}

export function getMcpClientErrorMessage(error: unknown) {
  if (error instanceof ApiClientError && error.status === 401) {
    return "Sua sessão terminou. Volte ao aplicativo e conecte de novo.";
  }
  if (error instanceof ApiClientError && (error.status === 400 || error.status === 404)) {
    return expiredRequestMessage;
  }
  return "Não foi possível carregar o pedido. Tente novamente.";
}

export function getMcpConsentErrorMessage(error: unknown) {
  if (error instanceof ApiClientError && error.status && error.status < 500) {
    return error.status === 429
      ? "Muitas tentativas. Aguarde um pouco e tente novamente."
      : expiredRequestMessage;
  }
  return "Não foi possível responder ao pedido. Tente novamente.";
}
