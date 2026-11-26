import type { ImportRowType } from "@openmonetis/domain/transactions";
import type { AccountOutput } from "@openmonetis/validators/accounts";
import type { CardOutput } from "@openmonetis/validators/cards";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import type { PersonOutput } from "@openmonetis/validators/people";
import type {
  TransactionImportMatchesInput,
  TransactionImportMatchesOutput,
  TransactionImportPreview,
} from "@openmonetis/validators/transactions";
import type { AccountPaymentMethod } from "./transaction-import-screen-options";

export type PreviewRow = TransactionImportPreview["transactions"][number];

export type ReviewRow = Omit<PreviewRow, "type"> & {
  /** What the row becomes; a transfer moves the amount between the destination and another account. */
  type: ImportRowType;
  /** Direction read from the file: a debit or a credit on the statement. */
  statementType: PreviewRow["type"];
  /** Other account of a transfer row; empty until chosen. */
  transferAccountId: string;
  rowKey: string;
  selected: boolean;
  personId: string;
  categoryId: string;
  /** Chosen for this row only; null follows the payment method of the whole import. */
  paymentMethod: AccountPaymentMethod | null;
  /** Existing transaction this row is, instead of a new one; null imports it as new. */
  reconcileTransactionId: string | null;
};

export type ImportRowMatch = TransactionImportMatchesOutput["rows"][number];

export type Props = {
  accounts: AccountOutput[];
  cards: CardOutput[];
  categories: CategoryOutput[];
  people: PersonOutput[];
  isLoadingOptions: boolean;
  isDownloadingTemplate: boolean;
  isPreviewing: boolean;
  isImporting: boolean;
  onPreview: (file: File) => Promise<TransactionImportPreview>;
  onMatch: (input: TransactionImportMatchesInput) => Promise<TransactionImportMatchesOutput>;
  onDownloadTemplate: () => Promise<{ fileName: string; contentBase64: string }>;
  onImport: (
    input: import("@openmonetis/validators/transactions").ImportTransactionsInput,
    onImported: () => void,
  ) => Promise<void>;
};
