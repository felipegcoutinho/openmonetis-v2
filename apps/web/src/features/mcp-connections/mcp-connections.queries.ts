import { queryOptions } from "@tanstack/react-query";
import { getMcpClient, getMcpConnections } from "./mcp-connections.api";

export const mcpConnectionKeys = {
  all: ["mcp-connections"] as const,
  client: (clientId: string, redirectUri: string) =>
    ["mcp-clients", clientId, redirectUri] as const,
};

export function mcpConnectionsQueryOptions() {
  return queryOptions({ queryKey: mcpConnectionKeys.all, queryFn: getMcpConnections });
}

export function mcpClientQueryOptions(clientId: string, redirectUri: string) {
  return queryOptions({
    queryKey: mcpConnectionKeys.client(clientId, redirectUri),
    queryFn: () => getMcpClient(clientId, redirectUri),
    retry: false,
  });
}
