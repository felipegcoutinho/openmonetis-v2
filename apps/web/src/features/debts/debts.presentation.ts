import {
  DebtError,
  type DebtPaymentMethod,
  type DebtStatus,
  debtAgreementDownPaymentNumber,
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
      return overdue === 1 ? "1 pagamento em atraso." : `${overdue} pagamentos em atraso.`;
    if (!debt.nextInstallment) return "Acordo sem parcelas em aberto.";
    return debt.nextInstallment.isDownPayment
      ? `Entrada vence em ${formatDebtDate(debt.nextInstallment.dueDate)}.`
      : `Próxima parcela em ${formatDebtDate(debt.nextInstallment.dueDate)}.`;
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

export function getDebtStatusBadgeClassName(debt: DebtOutput) {
  if (debt.status === "paid") return "bg-success/10 text-success";
  if (isDebtLate(debt)) return "bg-destructive/10 text-destructive";
  if (debt.status === "renegotiated") return "bg-info/10 text-info";
  return "bg-warning/10 text-warning";
}

export function getDebtDeltaTextClassName(amount: number) {
  if (amount > 0) return "font-medium text-destructive";
  if (amount < 0) return "font-medium text-success";
  return "text-muted-foreground";
}

export function countPaidInstallments(debt: DebtOutput) {
  return debt.agreement?.installments.filter((installment) => installment.isPaid).length ?? 0;
}

export function formatDebtInstallmentLabel(
  installment: { number: number; isDownPayment: boolean },
  installmentCount?: number,
) {
  if (installment.isDownPayment) return "Entrada";
  return installmentCount
    ? `Parcela ${installment.number} de ${installmentCount}`
    : `Parcela ${installment.number}`;
}

export function describeDebtAgreementProgress(debt: DebtOutput) {
  const agreement = debt.agreement;
  if (!agreement) return { label: "", percentage: 0 };
  const downPayment = agreement.installments.find((item) => item.isDownPayment);
  const regularInstallments = agreement.installments.filter((item) => !item.isDownPayment);
  const paidRegular = regularInstallments.filter((item) => item.isPaid).length;
  const paidTotal = countPaidInstallments(debt);
  const totalPayments = agreement.installments.length;
  const percentage = totalPayments > 0 ? (paidTotal / totalPayments) * 100 : 0;
  if (!downPayment) {
    return {
      label: `${paidRegular} de ${agreement.installmentCount} parcelas pagas`,
      percentage,
    };
  }
  const downPaymentLabel = downPayment.isPaid ? "Entrada paga" : "Entrada pendente";
  return {
    label: `${downPaymentLabel} · ${paidRegular} de ${agreement.installmentCount} ${
      agreement.installmentCount === 1 ? "parcela paga" : "parcelas pagas"
    }`,
    percentage,
  };
}

export function describeDebtEntry(entry: DebtEntryOutput) {
  switch (entry.kind) {
    case "balanceUpdate":
      return entry.amount > 0 ? "Juros e correções" : "Desconto do credor";
    case "agreement":
      return entry.amount > 0 ? "Acréscimo do acordo" : "Desconto do acordo";
    case "payment":
      if (entry.installmentNumber === debtAgreementDownPaymentNumber) return "Entrada paga";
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
      entry.installmentNumber === debtAgreementDownPaymentNumber
        ? `O pagamento da entrada, de ${date},`
        : entry.installmentNumber !== null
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
  debt_invalid_down_payment: "Informe uma entrada menor que o total e compatível com as parcelas.",
  debt_agreement_total_mismatch: "A soma das parcelas precisa ser igual ao total do acordo.",
  debt_installment_not_found: "A parcela não foi encontrada. Atualize a página.",
  debt_installment_already_paid: "Esta parcela já foi paga.",
  debt_nothing_to_undo: "Não há registro para desfazer.",
};

export function getDebtErrorMessage(error: unknown) {
  return (
    (error instanceof ApiClientError && error.code && Object.hasOwn(debtErrorMessages, error.code)
      ? debtErrorMessages[error.code]
      : undefined) ?? "Não foi possível salvar. Tente novamente."
  );
}
