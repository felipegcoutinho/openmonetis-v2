import type {
  RecurringOccurrenceActionInput,
  TransactionActionScope,
  TransactionOutput,
  TransactionSort,
} from "@openmonetis/validators/transactions";

/** What is still to come, listed apart from the paginated transactions. */
export type UpcomingTransactions = {
  transactions: TransactionOutput[];
  total: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export type TransactionsTableProps = {
  upcoming: UpcomingTransactions;
  accountStatement?: boolean;
  adminPersonId: string | null;
  selectionMode?: boolean;
  transactions: TransactionOutput[];
  pendingTransactionId: string | null;
  pendingSettlementKey: string | null;
  onEdit: (transaction: TransactionOutput) => void;
  onView: (transaction: TransactionOutput) => void;
  onDelete: (transaction: TransactionOutput, scope?: TransactionActionScope) => void;
  onCopy: (transaction: TransactionOutput) => void;
  onAnticipate: (transaction: TransactionOutput) => void;
  onUndoAnticipation: (transaction: TransactionOutput) => void;
  onRefund: (transaction: TransactionOutput) => void;
  onSettle: (ids: string[], isSettled: boolean) => void;
  onSettleRecurringOccurrence: (
    recurringRuleId: string,
    purchaseDate: string,
    isSettled: boolean,
  ) => void;
  onRecurringAction: (
    id: string,
    action: RecurringOccurrenceActionInput["action"],
    occurrenceDate: string,
  ) => Promise<void> | void;
  currentPage: number;
  pageCount: number;
  pageSize: number;
  period: string;
  sort?: TransactionSort;
  onSortChange: (sort: TransactionSort) => void;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
};

export type TransactionRowProps = {
  accountStatement: boolean;
  adminPersonId: string | null;
  selectionMode: boolean;
  selected: boolean;
  selectable: boolean;
  splitConnector: "start" | "middle" | "end" | null;
  transaction: TransactionOutput;
  pending: boolean;
  period: string;
  settlementPending: boolean;
  onEdit: (transaction: TransactionOutput) => void;
  onView: (transaction: TransactionOutput) => void;
  onDelete: (transaction: TransactionOutput, scope?: TransactionActionScope) => void;
  onCopy: (transaction: TransactionOutput) => void;
  onAnticipate: (transaction: TransactionOutput) => void;
  onUndoAnticipation: (transaction: TransactionOutput) => void;
  onRefund: (transaction: TransactionOutput) => void;
  onRecurringAction: (
    id: string,
    action: RecurringOccurrenceActionInput["action"],
    occurrenceDate: string,
  ) => Promise<void> | void;
  onSettle: (ids: string[], isSettled: boolean) => void;
  onSettleRecurringOccurrence: (
    recurringRuleId: string,
    purchaseDate: string,
    isSettled: boolean,
  ) => void;
  onSelectionChange: (selected: boolean, extendRange: boolean) => void;
};
