import type {
  CreatedMobilePairingCodeOutput,
  CreateMobilePairingCodeInput,
  MobilePairingStatusOutput,
  MobileSessionOutput,
} from "@openmonetis/validators/mobile-pairing";
import { requestApi } from "@/lib/api-client";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return requestApi<T>(path, init, { errorMessage: "mobile_pairing_request_failed" });
}

export function getMobileSessions() {
  return request<MobileSessionOutput[]>("/mobile-pairing/sessions");
}

export function createMobilePairingCode(input: CreateMobilePairingCodeInput) {
  return request<CreatedMobilePairingCodeOutput>("/mobile-pairing", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getMobilePairingStatus(id: string) {
  return request<MobilePairingStatusOutput>(`/mobile-pairing/${id}`);
}

export function revokeMobileSession(id: string) {
  return request<{ id: string }>(`/mobile-pairing/sessions/${id}`, { method: "DELETE" });
}
