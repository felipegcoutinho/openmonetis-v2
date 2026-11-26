import type { ImportRowType, ImportTransferDirection } from "@openmonetis/domain/transactions";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import type { Dispatch, SetStateAction } from "react";
import { getCategoryLabel } from "../../categories/categories.presentation";
import type { ImportRowMatch, PreviewRow, ReviewRow } from "./transaction-import-screen.types";

export function getCommonRowValue(rows: ReviewRow[], selectValue: (row: ReviewRow) => string) {
  const firstValue = rows[0] ? selectValue(rows[0]) : "";
  return firstValue && rows.every((row) => selectValue(row) === firstValue) ? firstValue : "";
}

export function haveDifferentRowValues(rows: ReviewRow[], selectValue: (row: ReviewRow) => string) {
  return new Set(rows.map(selectValue)).size > 1;
}

export function updateRow(
  setRows: Dispatch<SetStateAction<ReviewRow[]>>,
  index: number,
  update: Partial<ReviewRow>,
) {
  setRows((current) =>
    current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...update } : row)),
  );
}

/**
 * Turns a row into another type. Fields that only made sense for the old type are cleared: a
 * transfer has no category nor payment method of its own, and a row whose type no longer matches
 * the statement cannot be the existing transaction found for it.
 */
export function changeRowType(
  row: ReviewRow,
  type: ImportRowType,
  categories: Pick<CategoryOutput, "id" | "type">[],
): ReviewRow {
  if (type === row.type) return row;
  const keepsCategory =
    type !== "transfer" &&
    categories.some((category) => category.id === row.categoryId && category.type === type);
  return {
    ...row,
    type,
    categoryId: keepsCategory ? row.categoryId : "",
    paymentMethod: type === "transfer" ? null : row.paymentMethod,
    transferAccountId: type === "transfer" ? row.transferAccountId : "",
    reconcileTransactionId: type === row.statementType ? row.reconcileTransactionId : null,
  };
}

/**
 * Applies what the search found to a row as read from the file: a clear match is proposed for
 * reconciliation and several close ones hold the row back for the user. A row whose type the user
 * changed is a new entry, and the match found for the file's type no longer applies to it.
 */
export function applyImportMatch(row: ReviewRow, match: ImportRowMatch | undefined): ReviewRow {
  if (!match || row.type !== row.statementType) return row;
  if (match.status === "single" && match.suggestedTransactionId)
    return { ...row, selected: true, reconcileTransactionId: match.suggestedTransactionId };
  return { ...row, selected: false, reconcileTransactionId: null };
}

/** Signed as the balance moves: expenses and outgoing transfers are negative. */
export function getRowSignedAmount(row: Pick<ReviewRow, "amount" | "type" | "statementType">) {
  const flow = row.type === "transfer" ? row.statementType : row.type;
  return flow === "expense" ? -row.amount : row.amount;
}

/** A debit on the statement leaves the destination account; a credit arrives in it. */
export function getImportTransferDirection(row: Pick<ReviewRow, "statementType">) {
  return (
    row.statementType === "expense" ? "outgoing" : "incoming"
  ) satisfies ImportTransferDirection;
}

/**
 * Keeps transfer rows valid when the import destination changes: a card cannot take part in a
 * transfer, and the other account cannot be the destination itself.
 */
export function fitRowToDestination(
  row: ReviewRow,
  destinationType: "account" | "card" | null,
  destinationId: string,
): ReviewRow {
  if (row.type !== "transfer") return row;
  if (destinationType !== "account")
    return { ...row, type: row.statementType, transferAccountId: "" };
  return row.transferAccountId === destinationId ? { ...row, transferAccountId: "" } : row;
}

export function findCategoryByImportedName(
  categories: CategoryOutput[],
  transaction: Pick<PreviewRow, "suggestedCategoryId" | "categoryName" | "type">,
) {
  if (transaction.suggestedCategoryId) return transaction.suggestedCategoryId;
  if (!transaction.categoryName) return "";
  const normalized = normalizeCategoryPath(transaction.categoryName);
  const candidates = categories.filter((category) => category.type === transaction.type);
  const matches = candidates.filter(
    (category) => normalizeCategoryPath(getCategoryLabel(category)) === normalized,
  );
  if (matches.length === 1) return matches[0]?.id ?? "";
  const byName = candidates.filter(
    (category) => normalizeCategoryPath(category.name) === normalized,
  );
  return byName.length === 1 ? (byName[0]?.id ?? "") : "";
}

export function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function normalizeCategoryPath(value: string) {
  return normalizeText(value).replace(/\s*[›>]\s*/g, ">");
}
