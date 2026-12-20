import type {
  McpClientOutput,
  McpConnectionsOutput,
} from "@openmonetis/validators/mcp-connections";
import { ApiClientError, requestApi } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return requestApi<T>(path, init, { errorMessage: "mcp_connection_request_failed" });
}

export function getMcpConnections() {
  return request<McpConnectionsOutput>("/mcp-connections");
}

export function getMcpClient(clientId: string, redirectUri: string) {
  const query = new URLSearchParams({ redirectUri });
  return request<McpClientOutput>(
    `/mcp-connections/clients/${encodeURIComponent(clientId)}?${query}`,
  );
}

export function revokeMcpConnection(id: string) {
  return request<{ id: string }>(`/mcp-connections/${id}`, { method: "DELETE" });
}

/** The signed request goes along from the address; on success the browser returns to the client. */
export async function answerMcpConsent(accept: boolean) {
  const { error } = await authClient.oauth2.consent({ accept });
  if (error) throw new ApiClientError("mcp_consent_failed", error.code, error.status);
}
