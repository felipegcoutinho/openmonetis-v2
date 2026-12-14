import { queryOptions } from "@tanstack/react-query";
import { getMobilePairingStatus, getMobileSessions } from "./mobile-pairing.api";

export const mobilePairingKeys = {
  all: ["mobile-pairing"] as const,
  sessions: ["mobile-pairing", "sessions"] as const,
  status: (id: string) => ["mobile-pairing", "status", id] as const,
};

export function mobileSessionsQueryOptions() {
  return queryOptions({
    queryKey: mobilePairingKeys.sessions,
    queryFn: getMobileSessions,
  });
}

export function mobilePairingStatusQueryOptions(id: string) {
  return queryOptions({
    queryKey: mobilePairingKeys.status(id),
    queryFn: () => getMobilePairingStatus(id),
  });
}
