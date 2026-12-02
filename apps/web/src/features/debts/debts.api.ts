import type {
  CreateDebtInput,
  DebtAgreementInput,
  DebtBalanceUpdateInput,
  DebtInstallmentPaymentInput,
  DebtOutput,
  DebtPaymentInput,
  DebtsOutput,
  UpdateDebtAgreementInstallmentsInput,
  UpdateDebtInput,
} from "@openmonetis/validators/debts";
import { requestApiWithResponseMessage as request } from "@/lib/api-client";

function post<T>(path: string, input?: unknown) {
  return request<T>(path, {
    method: "POST",
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  });
}

export function getDebts() {
  return request<DebtsOutput>("/debts");
}

export function createDebt(input: CreateDebtInput) {
  return post<DebtOutput>("/debts", input);
}

export function updateDebt(id: string, input: UpdateDebtInput) {
  return request<DebtOutput>(`/debts/${id}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function deleteDebt(id: string) {
  return request<{ id: string }>(`/debts/${id}`, { method: "DELETE" });
}

export function updateDebtBalance(id: string, input: DebtBalanceUpdateInput) {
  return post<DebtOutput>(`/debts/${id}/balance-updates`, input);
}

export function payDebt(id: string, input: DebtPaymentInput) {
  return post<DebtOutput>(`/debts/${id}/payments`, input);
}

export function renegotiateDebt(id: string, input: DebtAgreementInput) {
  return post<DebtOutput>(`/debts/${id}/agreement`, input);
}

export function updateDebtAgreementInstallments(
  id: string,
  input: UpdateDebtAgreementInstallmentsInput,
) {
  return request<DebtOutput>(`/debts/${id}/agreement/installments`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function payDebtInstallment(
  id: string,
  installmentNumber: number,
  input: DebtInstallmentPaymentInput,
) {
  return post<DebtOutput>(
    `/debts/${id}/agreement/installments/${installmentNumber}/payment`,
    input,
  );
}

export function undoDebtChange(id: string) {
  return post<DebtOutput>(`/debts/${id}/undo`);
}
