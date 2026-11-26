import type { ImportRowType } from "@openmonetis/domain/transactions";
import type { AccountOutput } from "@openmonetis/validators/accounts";
import { Badge } from "@/components/ui/badge";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/money-presentation";
import { cn } from "@/lib/utils";
import { paymentMethodLabels } from "../transactions.presentation";
import type { useTransactionImportReview } from "../useTransactionImportReview";
import { RowCategorySelect } from "./transaction-import-category-select";
import { RowPaymentMethodSelect } from "./transaction-import-payment-method-select";
import { RowSelect } from "./transaction-import-person-select";
import { RowResolutionSelect } from "./transaction-import-resolution-select";
import {
  changeRowType,
  getImportTransferDirection,
  getRowSignedAmount,
  updateRow,
} from "./transaction-import-review";
import type { ImportRowMatch, Props, ReviewRow } from "./transaction-import-screen.types";
import { type AccountPaymentMethod, formatDate } from "./transaction-import-screen-options";
import { RowTransferAccountSelect } from "./transaction-import-transfer-account-select";
import { RowTypeSelect } from "./transaction-import-type-select";

export function TransactionImportReviewRow({
  row,
  index,
  setRows,
  selectableCategories,
  defaultPaymentMethod,
  transferAccounts,
  match,
  people,
}: {
  row: ReviewRow;
  index: number;
  setRows: ReturnType<typeof useTransactionImportReview>["setRows"];
  selectableCategories: ReturnType<typeof useTransactionImportReview>["selectableCategories"];
  defaultPaymentMethod: AccountPaymentMethod | null;
  /** Accounts a row can transfer to or from; null when the destination is not an account. */
  transferAccounts: AccountOutput[] | null;
  match: ImportRowMatch | undefined;
  people: Props["people"];
}) {
  const reconciling = Boolean(row.reconcileTransactionId);
  const isTransfer = row.type === "transfer";
  // A match belongs to the row as read from the file; once its type changes it is a new entry.
  const visibleMatch = row.type === row.statementType ? match : undefined;
  const setType = (type: ImportRowType) =>
    setRows((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? changeRowType(item, type, selectableCategories) : item,
      ),
    );
  return (
    <TableRow className={cn(!row.selected && "opacity-55")} key={row.rowKey}>
      <TableCell>
        <Checkbox
          aria-label={`Selecionar ${row.name}`}
          checked={row.selected}
          disabled={row.isDuplicate}
          onCheckedChange={(checked) =>
            setRows((current) =>
              current.map((item, itemIndex) =>
                itemIndex === index ? { ...item, selected: checked } : item,
              ),
            )
          }
        />
      </TableCell>
      <TableCell className="text-muted-foreground">{formatDate(row.purchaseDate)}</TableCell>
      <TableCell>
        <div className="grid min-w-48 gap-1">
          {/* The badge keeps its size beside the name; a long name is truncated instead. */}
          <div className="flex min-w-0 items-center gap-2">
            <Input
              aria-label={`Descrição do lançamento ${index + 1}`}
              className="h-8 min-w-0 flex-1 truncate border-transparent bg-transparent shadow-none focus-visible:border-input"
              disabled={!row.selected}
              onChange={(event) => updateRow(setRows, index, { name: event.target.value })}
              title={row.name}
              value={row.name}
            />
            {row.isDuplicate ? (
              <Badge className="shrink-0" variant="outline">
                Já importado
              </Badge>
            ) : null}
          </div>
          {visibleMatch ? (
            <div className="grid max-w-80 gap-1">
              <ImportRowMatchBadge match={visibleMatch} reconciling={reconciling} />
              <RowResolutionSelect
                disabled={!row.selected}
                match={visibleMatch}
                onChange={(reconcileTransactionId) =>
                  updateRow(setRows, index, { reconcileTransactionId })
                }
                settlesPending={defaultPaymentMethod !== null}
                value={row.reconcileTransactionId}
              />
            </div>
          ) : null}
        </div>
      </TableCell>
      <TableCell>
        <RowSelect
          disabled={!row.selected || reconciling}
          onChange={(personId) => updateRow(setRows, index, { personId })}
          people={people}
          value={row.personId}
        />
      </TableCell>
      <TableCell>
        {isTransfer ? (
          <RowTransferAccountSelect
            accounts={transferAccounts ?? []}
            direction={getImportTransferDirection(row)}
            disabled={!row.selected}
            onChange={(transferAccountId) => updateRow(setRows, index, { transferAccountId })}
            value={row.transferAccountId}
          />
        ) : (
          <RowCategorySelect
            categories={selectableCategories.filter((category) => category.type === row.type)}
            disabled={!row.selected || reconciling}
            onChange={(categoryId) => updateRow(setRows, index, { categoryId })}
            value={row.categoryId}
          />
        )}
      </TableCell>
      {defaultPaymentMethod ? (
        <TableCell>
          {isTransfer ? (
            <span className="px-2.5 text-muted-foreground text-sm">
              {paymentMethodLabels.bank_transfer}
            </span>
          ) : (
            <RowPaymentMethodSelect
              disabled={!row.selected || reconciling}
              onChange={(paymentMethod) => updateRow(setRows, index, { paymentMethod })}
              value={row.paymentMethod ?? defaultPaymentMethod}
            />
          )}
        </TableCell>
      ) : null}
      <TableCell>
        <RowTypeSelect
          allowTransfer={transferAccounts !== null}
          disabled={!row.selected || reconciling}
          onChange={setType}
          value={row.type}
        />
      </TableCell>
      <TableCell
        className={cn(
          "text-right font-medium tabular-nums",
          row.type === "income" && "text-success",
        )}
      >
        {formatCurrency(getRowSignedAmount(row))}
      </TableCell>
    </TableRow>
  );
}

/** Tells why a row was proposed for reconciliation or held back for the user to decide. */
export function ImportRowMatchBadge({
  match,
  reconciling,
}: {
  match: ImportRowMatch;
  reconciling: boolean;
}) {
  if (reconciling) return <Badge variant="secondary">Já registrado</Badge>;
  return (
    <Badge variant="outline">
      {match.status === "multiple" ? "Possível duplicata: escolha" : "Possível duplicata"}
    </Badge>
  );
}
