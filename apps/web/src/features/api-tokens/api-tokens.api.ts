import type {
  ApiTokenOutput,
  CreateApiTokenInput,
  CreatedApiTokenOutput,
} from "@openmonetis/validators/api-tokens";
import { requestApi } from "@/lib/api-client";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return requestApi<T>(path, init, { errorMessage: "api_token_request_failed" });
}

export function getApiTokens() {
  return request<ApiTokenOutput[]>("/api-tokens");
}

export function createApiToken(input: CreateApiTokenInput) {
  return request<CreatedApiTokenOutput>("/api-tokens", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function rotateApiToken(id: string) {
  return request<CreatedApiTokenOutput>(`/api-tokens/${id}/rotate`, { method: "POST" });
}

export function revokeApiToken(id: string) {
  return request<{ id: string }>(`/api-tokens/${id}`, { method: "DELETE" });
}
