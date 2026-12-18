import type { TransactionSort } from "@openmonetis/validators/transactions";
import type { TransactionCreateType } from "./transactions-screen.types";

export const createTransactionLabels: Record<TransactionCreateType, string> = {
  income: "Nova receita",
  expense: "Nova despesa",
  transfer: "Nova transferência",
};

export const defaultCreateTypes: readonly TransactionCreateType[] = [
  "income",
  "expense",
  "transfer",
];

export const transactionSortLabels: Record<TransactionSort, string> = {
  recent: "Mais recentes",
  oldest: "Mais antigos",
  dueDate: "Vencimento",
  amount: "Maior valor",
  amountAsc: "Menor valor",
  name: "Descrição A–Z",
  nameDesc: "Descrição Z–A",
};
