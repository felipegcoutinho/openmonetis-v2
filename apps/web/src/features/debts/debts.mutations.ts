import type {
  DebtAgreementInput,
  DebtBalanceUpdateInput,
  DebtInstallmentPaymentInput,
  DebtPaymentInput,
  UpdateDebtAgreementInstallmentsInput,
  UpdateDebtInput,
} from "@openmonetis/validators/debts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { refreshFinancialQueries } from "@/lib/financial-query-invalidation";
import {
  createDebt,
  deleteDebt,
  payDebt,
  payDebtInstallment,
  renegotiateDebt,
  undoDebtChange,
  updateDebt,
  updateDebtAgreementInstallments,
  updateDebtBalance,
} from "./debts.api";

// Payments move accounts and transactions, so every change refreshes the financial views.
function useDebtMutation<TInput, TOutput>(mutationFn: (input: TInput) => Promise<TOutput>) {
  const client = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => refreshFinancialQueries(client) });
}

export function useCreateDebtMutation() {
  return useDebtMutation(createDebt);
}

export function useUpdateDebtMutation() {
  return useDebtMutation(({ id, input }: { id: string; input: UpdateDebtInput }) =>
    updateDebt(id, input),
  );
}

export function useDeleteDebtMutation() {
  return useDebtMutation(deleteDebt);
}

export function useUpdateDebtBalanceMutation() {
  return useDebtMutation(({ id, input }: { id: string; input: DebtBalanceUpdateInput }) =>
    updateDebtBalance(id, input),
  );
}

export function usePayDebtMutation() {
  return useDebtMutation(({ id, input }: { id: string; input: DebtPaymentInput }) =>
    payDebt(id, input),
  );
}

export function useRenegotiateDebtMutation() {
  return useDebtMutation(({ id, input }: { id: string; input: DebtAgreementInput }) =>
    renegotiateDebt(id, input),
  );
}

export function useUpdateDebtAgreementInstallmentsMutation() {
  return useDebtMutation(
    ({ id, input }: { id: string; input: UpdateDebtAgreementInstallmentsInput }) =>
      updateDebtAgreementInstallments(id, input),
  );
}

export function usePayDebtInstallmentMutation() {
  return useDebtMutation(
    ({
      id,
      installmentNumber,
      input,
    }: {
      id: string;
      installmentNumber: number;
      input: DebtInstallmentPaymentInput;
    }) => payDebtInstallment(id, installmentNumber, input),
  );
}

export function useUndoDebtChangeMutation() {
  return useDebtMutation(undoDebtChange);
}
