import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createMobilePairingCode, revokeMobileSession } from "./mobile-pairing.api";
import { mobilePairingKeys } from "./mobile-pairing.queries";

export function useCreateMobilePairingCodeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createMobilePairingCode,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mobilePairingKeys.sessions }),
  });
}

export function useRevokeMobileSessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeMobileSession,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mobilePairingKeys.sessions }),
  });
}
