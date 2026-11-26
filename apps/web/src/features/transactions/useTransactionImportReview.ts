import { invoicePaymentCategoryName } from "@openmonetis/domain/categories";
import { getCurrentPeriodInBrazil } from "@openmonetis/shared/date-time";
import {
  ImportTransactionsInputSchema,
  type TransactionImportPreview,
} from "@openmonetis/validators/transactions";
import { useForm } from "@tanstack/react-form";

import { useRef, useState } from "react";
import {
  applyImportMatch,
  findCategoryByImportedName,
  fitRowToDestination,
  getCommonRowValue,
  getImportTransferDirection,
  haveDifferentRowValues,
} from "./components/transaction-import-review";
import type {
  ImportRowMatch,
  Props,
  ReviewRow,
} from "./components/transaction-import-screen.types";
import {
  type AccountPaymentMethod,
  acceptedExtensions,
} from "./components/transaction-import-screen-options";
import { getTransactionMutationErrorMessage } from "./transactions.presentation";

export function useTransactionImportReview({
  categories,
  people,
  onPreview,
  onMatch,
  onDownloadTemplate,
  onImport,
}: Props) {
  const matchRequestRef = useRef(0);
  const [matchesByRow, setMatchesByRow] = useState<ReadonlyMap<string, ImportRowMatch>>(new Map());
  const [isMatching, setIsMatching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const importCompletedRef = useRef(false);
  const [preview, setPreview] = useState<TransactionImportPreview | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const selectableCategories = categories.filter(
    (category) => !(category.isSystem && category.name === invoicePaymentCategoryName),
  );
  const form = useForm({
    defaultValues: {
      destination: "",
      paymentMethod: "pix" as AccountPaymentMethod | "credit_card",
      invoicePeriod: getCurrentPeriodInBrazil(),
    },
    onSubmit: async ({ value }) => {
      if (!preview) {
        setError("Selecione um arquivo para importar.");
        return;
      }
      const [destinationType, destinationId] = value.destination.split(":") as [
        "account" | "card",
        string,
      ];
      const parsed = ImportTransactionsInputSchema.safeParse({
        sourceFingerprint: preview.sourceFingerprint,
        destinationType,
        destinationId,
        paymentMethod: value.paymentMethod,
        invoicePeriod: destinationType === "card" ? value.invoicePeriod : null,
        rows: rows
          .filter((row) => row.selected)
          .map((row) =>
            row.type === "transfer"
              ? {
                  externalId: row.externalId,
                  purchaseDate: row.purchaseDate,
                  amount: row.amount,
                  name: row.name,
                  type: row.type,
                  resolution: "create" as const,
                  personId: row.personId,
                  transferDirection: getImportTransferDirection(row),
                  transferAccountId: row.transferAccountId || undefined,
                }
              : row.reconcileTransactionId
                ? {
                    externalId: row.externalId,
                    purchaseDate: row.purchaseDate,
                    amount: row.amount,
                    name: row.name,
                    type: row.type,
                    resolution: "reconcile" as const,
                    reconcileTransactionId: row.reconcileTransactionId,
                  }
                : {
                    externalId: row.externalId,
                    purchaseDate: row.purchaseDate,
                    amount: row.amount,
                    name: row.name,
                    type: row.type,
                    resolution: "create" as const,
                    personId: row.personId,
                    categoryId: row.categoryId,
                    ...(destinationType === "account" && row.paymentMethod
                      ? { paymentMethod: row.paymentMethod }
                      : {}),
                  },
          ),
      });
      if (!parsed.success) {
        setError(
          "Preencha a conta, a pessoa e a categoria (ou a conta da transferência) dos lançamentos selecionados.",
        );
        return;
      }
      setError(null);
      importCompletedRef.current = false;
      try {
        await onImport(parsed.data, () => {
          importCompletedRef.current = true;
        });
      } catch (error) {
        setError(getTransactionMutationErrorMessage(error));
      }
    },
  });

  const selectedRows = rows.filter((row) => row.selected);
  const incompleteRows = selectedRows.filter((row) =>
    row.type === "transfer"
      ? !row.personId || !row.transferAccountId
      : !row.reconcileTransactionId && (!row.personId || !row.categoryId),
  );
  const reconciledCount = selectedRows.filter((row) => row.reconcileTransactionId).length;
  const duplicateCount = rows.filter((row) => row.isDuplicate).length;
  const allAvailableSelected = rows.filter((row) => !row.isDuplicate).every((row) => row.selected);
  const selectedExpenseRows = selectedRows.filter((row) => row.type === "expense");
  const selectedIncomeRows = selectedRows.filter((row) => row.type === "income");
  const commonPersonId = getCommonRowValue(selectedRows, (row) => row.personId);
  const commonExpenseCategoryId = getCommonRowValue(selectedExpenseRows, (row) => row.categoryId);
  const commonIncomeCategoryId = getCommonRowValue(selectedIncomeRows, (row) => row.categoryId);
  const selectedPeopleDiffer = haveDifferentRowValues(selectedRows, (row) => row.personId);
  const selectedExpenseCategoriesDiffer = haveDifferentRowValues(
    selectedExpenseRows,
    (row) => row.categoryId,
  );
  const selectedIncomeCategoriesDiffer = haveDifferentRowValues(
    selectedIncomeRows,
    (row) => row.categoryId,
  );

  async function handleFile(file: File) {
    importCompletedRef.current = false;
    setError(null);
    const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
    if (!acceptedExtensions.includes(extension)) {
      setError("Formato não suportado. Use OFX, QFX ou XLSX.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("O arquivo deve ter no máximo 5 MB.");
      return;
    }
    try {
      const result = await onPreview(file);
      const defaultPersonId =
        people.find((person) => person.role === "admin")?.id ?? people[0]?.id ?? "";
      const destination = "";
      form.reset({
        destination,
        paymentMethod: result.isCreditCard ? "credit_card" : "pix",
        invoicePeriod: result.period?.to.slice(0, 7) ?? getCurrentPeriodInBrazil(),
      });
      setRows(
        result.transactions.map((transaction) => ({
          ...transaction,
          statementType: transaction.type,
          transferAccountId: "",
          rowKey: crypto.randomUUID(),
          selected: !transaction.isDuplicate,
          personId: defaultPersonId,
          categoryId: findCategoryByImportedName(categories, transaction),
          paymentMethod: null,
          reconcileTransactionId: null,
        })),
      );
      matchRequestRef.current += 1;
      setMatchesByRow(new Map());
      setPreview(result);
    } catch {
      setError("Não foi possível ler o arquivo. Verifique o formato e tente novamente.");
    }
  }

  /**
   * Looks for transactions of the chosen destination that rows may already be. A clear match is
   * proposed for reconciliation; when several are close the row waits, unselected, for the user.
   */
  async function refreshMatches(destination: string) {
    const request = ++matchRequestRef.current;
    setMatchesByRow(new Map());
    const [destinationType, destinationId] = destination.split(":") as ["account" | "card", string];
    setRows((current) =>
      current.map((row) => ({
        ...fitRowToDestination(row, destinationType ?? null, destinationId ?? ""),
        reconcileTransactionId: null,
      })),
    );
    const candidates = rows.filter((row) => !row.isDuplicate);
    if (!destinationId || !candidates.length) return;
    setIsMatching(true);
    try {
      const result = await onMatch({
        destinationType,
        destinationId,
        rows: candidates.map((row) => ({
          rowKey: row.rowKey,
          purchaseDate: row.purchaseDate,
          amount: row.amount,
          name: row.name,
          type: row.statementType,
        })),
      });
      if (request !== matchRequestRef.current) return;
      const matches = new Map(
        result.rows.filter((row) => row.candidates.length).map((row) => [row.rowKey, row]),
      );
      setMatchesByRow(matches);
      setRows((current) => current.map((row) => applyImportMatch(row, matches.get(row.rowKey))));
    } catch {
      if (request === matchRequestRef.current)
        setError("Não foi possível procurar lançamentos já registrados. Revise as linhas.");
    } finally {
      if (request === matchRequestRef.current) setIsMatching(false);
    }
  }

  function updateSelectedRows(update: (row: ReviewRow) => ReviewRow) {
    setRows((current) => current.map((row) => (row.selected ? update(row) : row)));
  }

  function resetUpload() {
    importCompletedRef.current = false;
    matchRequestRef.current += 1;
    setMatchesByRow(new Map());
    setIsMatching(false);
    setPreview(null);
    setRows([]);
    setError(null);
    form.reset();
  }

  async function downloadTemplate() {
    setError(null);
    try {
      const template = await onDownloadTemplate();
      const bytes = Uint8Array.from(atob(template.contentBase64), (character) =>
        character.charCodeAt(0),
      );
      const url = URL.createObjectURL(
        new Blob([bytes], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = template.fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Não foi possível baixar o modelo.");
    }
  }

  return {
    inputRef,
    importCompletedRef,
    preview,
    rows,
    setRows,
    error,
    dragging,
    setDragging,
    selectableCategories,
    form,
    selectedRows,
    incompleteRows,
    reconciledCount,
    duplicateCount,
    matchesByRow,
    isMatching,
    refreshMatches,
    allAvailableSelected,
    selectedExpenseRows,
    selectedIncomeRows,
    commonPersonId,
    commonExpenseCategoryId,
    commonIncomeCategoryId,
    selectedPeopleDiffer,
    selectedExpenseCategoriesDiffer,
    selectedIncomeCategoriesDiffer,
    handleFile,
    updateSelectedRows,
    resetUpload,
    downloadTemplate,
  };
}
