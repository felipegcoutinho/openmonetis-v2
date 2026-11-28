import {
  DebtError,
  type DebtPaymentMethod,
  type DebtStatus,
  planDebtUndo,
} from "@openmonetis/domain/debts";
import { dateOnlyToSafeInstant, formatDateInBrazil } from "@openmonetis/shared/date-time";
import type { DebtEntryOutput, DebtOutput } from "@openmonetis/validators/debts";
import { ApiClientError } from "@/lib/api-client";

export const debtStatusLabels: Record<DebtStatus, string> = {
  open: "Em aberto",
  renegotiated: "Renegociada",
  paid: "Quitada",
};

export const debtPaymentMethodLabels: Record<DebtPaymentMethod, string> = {
  pix: "Pix",
  boleto: "Boleto",
  bank_transfer: "Transferência bancária",
  debit_card: "Cartão de débito",
  cash: "Dinheiro",
};

export const debtFilters = [
  { value: "active", label: "Em aberto" },
  { value: "paid", label: "Quitadas" },
  { value: "all", label: "Todas" },
] as const;
export type DebtFilter = (typeof debtFilters)[number]["value"];

export function filterDebts(debts: DebtOutput[], filter: DebtFilter) {
  if (filter === "all") return debts;
  return debts.filter((debt) => (filter === "paid") === (debt.status === "paid"));
}

export function formatDebtDate(date: string) {
  return formatDateInBrazil(dateOnlyToSafeInstant(date), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** One line under the balance: how late it is or when the agreement asks next. */
export function describeDebtSituation(debt: DebtOutput) {
  if (debt.status === "paid") return "Dívida quitada.";
  if (debt.status === "renegotiated") {
    const overdue = debt.overdueInstallmentCount;
    if (overdue > 0)
      return overdue === 1 ? "1 parcela atrasada." : `${overdue} parcelas atrasadas.`;
    return debt.nextInstallment
      ? `Próxima parcela em ${formatDebtDate(debt.nextInstallment.dueDate)}.`
      : "Acordo sem parcelas em aberto.";
  }
  if (debt.daysOverdue === 0) return `Vence em ${formatDebtDate(debt.originalDueDate)}.`;
  return debt.daysOverdue === 1 ? "Vencida há 1 dia." : `Vencida há ${debt.daysOverdue} dias.`;
}

/** Whether the debt needs attention: overdue without an agreement, or late installments. */
export function isDebtLate(debt: DebtOutput) {
  return debt.status === "renegotiated"
    ? debt.overdueInstallmentCount > 0
    : debt.status === "open" && debt.daysOverdue > 0;
}

export function countPaidInstallments(debt: DebtOutput) {
  return debt.agreement?.installments.filter((installment) => installment.isPaid).length ?? 0;
}

export function describeDebtEntry(entry: DebtEntryOutput) {
  switch (entry.kind) {
    case "balanceUpdate":
      return entry.amount > 0 ? "Juros e correções" : "Desconto do credor";
    case "agreement":
      return entry.amount > 0 ? "Acréscimo do acordo" : "Desconto do acordo";
    case "payment":
      return entry.installmentNumber !== null
        ? `Parcela ${entry.installmentNumber} paga`
        : "Pagamento";
  }
}

/** What "Desfazer último registro" removes, or null when there is nothing to undo. */
export function describeDebtUndo(debt: DebtOutput) {
  let plan: ReturnType<typeof planDebtUndo<DebtEntryOutput>>;
  try {
    plan = planDebtUndo(debt.entries, debt.agreement !== null);
  } catch (error) {
    if (error instanceof DebtError) return null;
    throw error;
  }
  if (plan.endsAgreement) return "O acordo será desfeito e a dívida volta a ficar em aberto.";
  const entry = plan.entry;
  if (!entry) return null;
  const date = formatDebtDate(entry.date);
  if (entry.kind === "payment") {
    const what =
      entry.installmentNumber !== null
        ? `O pagamento da parcela ${entry.installmentNumber}, de ${date},`
        : `O pagamento de ${date}`;
    return entry.accountName
      ? `${what} será removido, junto com a saída da conta ${entry.accountName}.`
      : `${what} será removido, junto com a saída da conta.`;
  }
  return `A atualização de saldo de ${date} será removida. Nenhuma conta é alterada.`;
}

const debtErrorMessages: Record<string, string> = {
  validation_error: "Revise os campos e tente novamente.",
  debt_not_found: "A dívida não foi encontrada. Atualize a página.",
  account_not_found: "Escolha uma conta ativa.",
  debt_category_invalid: "Escolha uma categoria de despesa.",
  debt_payment_category_required: "Escolha a categoria do pagamento.",
  debt_invalid_amount: "Informe um valor maior que zero, com até duas casas decimais.",
  debt_date_future: "Use hoje ou uma data anterior.",
  debt_already_paid: "Esta dívida já está quitada.",
  debt_has_agreement: "Esta dívida tem um acordo. Pague as parcelas do acordo.",
  debt_without_agreement: "Esta dívida não tem acordo.",
  debt_balance_unchanged: "O saldo informado é igual ao atual.",
  debt_payment_exceeds_balance: "O pagamento é maior que o saldo da dívida.",
  debt_invalid_agreement: "Revise o total e a quantidade de parcelas do acordo.",
  debt_installment_not_found: "A parcela não foi encontrada. Atualize a página.",
  debt_installment_already_paid: "Esta parcela já foi paga.",
  debt_nothing_to_undo: "Não há registro para desfazer.",
};

export function getDebtErrorMessage(error: unknown) {
  return (
    (error instanceof ApiClientError && error.code ? debtErrorMessages[error.code] : undefined) ??
    "Não foi possível salvar. Tente novamente."
  );
}
