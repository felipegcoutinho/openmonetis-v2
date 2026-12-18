import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createApiToken, revokeApiToken, rotateApiToken } from "./api-tokens.api";
import { apiTokenKeys } from "./api-tokens.queries";

export function useCreateApiTokenMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createApiToken,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: apiTokenKeys.all }),
  });
}

export function useRevokeApiTokenMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeApiToken,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: apiTokenKeys.all }),
  });
}

export function useRotateApiTokenMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: rotateApiToken,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: apiTokenKeys.all }),
  });
}
