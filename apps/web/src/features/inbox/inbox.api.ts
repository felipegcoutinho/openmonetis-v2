import type { InboxClearableStatus } from "@openmonetis/domain/inbox";
import type {
  ClearInboxItemsOutput,
  ConfirmSuggestedInboxItemsOutput,
  DiscardInboxItemsOutput,
  InboxItemOutput,
  InboxItemSummaryOutput,
  InboxMatchesOutput,
  InboxMatchStatusOutput,
  InboxPageOutput,
  InboxSnapshotOutput,
  InboxSuggestedConfirmationsOutput,
} from "@openmonetis/validators/inbox";
import type { TransactionInput, TransactionOutput } from "@openmonetis/validators/transactions";
import { requestApi } from "@/lib/api-client";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  return requestApi<T>(path, init, { errorMessage: "inbox_request_failed" });
}

export function getInboxItems(search: {
  status: "pending" | "processed" | "discarded";
  sourceAppName?: string;
  notificationDate?: string;
  ruleId?: string;
  page: number;
  pageSize?: number;
}) {
  const params = new URLSearchParams({
    status: search.status,
    page: String(search.page),
    pageSize: String(search.pageSize ?? 20),
  });
  if (search.sourceAppName) params.set("sourceAppName", search.sourceAppName);
  if (search.notificationDate) params.set("notificationDate", search.notificationDate);
  if (search.ruleId) params.set("ruleId", search.ruleId);
  return request<InboxPageOutput>(`/inbox?${params.toString()}`);
}

export function getInboxSnapshot(limit = 4) {
  return request<InboxSnapshotOutput>(`/inbox/snapshot?limit=${limit}`);
}

export function getInboxItem(id: string) {
  return request<InboxItemOutput>(`/inbox/${id}`);
}

export function discardInboxItem(id: string) {
  return request<InboxItemSummaryOutput>(`/inbox/${id}/discard`, { method: "POST" });
}

export function discardInboxItems(ids: string[]) {
  return request<DiscardInboxItemsOutput>("/inbox/discard", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
}

export function restoreInboxItem(id: string) {
  return request<InboxItemSummaryOutput>(`/inbox/${id}/restore`, { method: "POST" });
}

export function confirmInboxItem(id: string, data: TransactionInput) {
  return request<TransactionOutput>(`/inbox/${id}/confirm`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function getInboxSuggestedConfirmations(search: {
  sourceAppName?: string;
  notificationDate?: string;
  ruleId?: string;
}) {
  const params = new URLSearchParams();
  if (search.sourceAppName) params.set("sourceAppName", search.sourceAppName);
  if (search.notificationDate) params.set("notificationDate", search.notificationDate);
  if (search.ruleId) params.set("ruleId", search.ruleId);
  const query = params.toString();
  return request<InboxSuggestedConfirmationsOutput>(
    query ? `/inbox/suggested-confirmations?${query}` : "/inbox/suggested-confirmations",
  );
}

export function confirmSuggestedInboxItems(ids: string[], idempotencyKey?: string) {
  return request<ConfirmSuggestedInboxItemsOutput>("/inbox/confirm-suggested", {
    method: "POST",
    headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    body: JSON.stringify({ ids }),
  });
}

export function getInboxMatchStatuses(ids: string[]) {
  const params = new URLSearchParams({ ids: ids.join(",") });
  return request<InboxMatchStatusOutput>(`/inbox/matches?${params.toString()}`);
}

export function getInboxItemMatches(id: string) {
  return request<InboxMatchesOutput>(`/inbox/${id}/matches`);
}

export function reconcileInboxItem({ id, transactionId }: { id: string; transactionId: string }) {
  return request<InboxItemSummaryOutput>(`/inbox/${id}/process`, {
    method: "POST",
    body: JSON.stringify({ transactionId }),
  });
}

export function unlinkInboxItem(id: string) {
  return request<InboxItemSummaryOutput>(`/inbox/${id}/unlink`, { method: "POST" });
}

export function deleteInboxItem(id: string) {
  return request<{ id: string }>(`/inbox/${id}`, { method: "DELETE" });
}

export function clearInboxItems(status: InboxClearableStatus) {
  return request<ClearInboxItemsOutput>(`/inbox?status=${status}`, { method: "DELETE" });
}
