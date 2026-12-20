import { useMutation, useQueryClient } from "@tanstack/react-query";
import { answerMcpConsent, revokeMcpConnection } from "./mcp-connections.api";
import { mcpConnectionKeys } from "./mcp-connections.queries";

export function useAnswerMcpConsentMutation() {
  return useMutation({ mutationFn: answerMcpConsent });
}

export function useRevokeMcpConnectionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeMcpConnection,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mcpConnectionKeys.all }),
  });
}
