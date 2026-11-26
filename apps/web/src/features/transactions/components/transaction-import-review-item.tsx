import type { ImportRowType } from "@openmonetis/domain/transactions";
import type { AccountOutput } from "@openmonetis/validators/accounts";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/money-presentation";
import { cn } from "@/lib/utils";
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
import { ImportRowMatchBadge } from "./transaction-import-review-row";
import type { ImportRowMatch, Props, ReviewRow } from "./transaction-import-screen.types";
import { type AccountPaymentMethod, formatDate } from "./transaction-import-screen-options";
import { RowTransferAccountSelect } from "./transaction-import-transfer-account-select";
import { RowTypeSelect } from "./transaction-import-type-select";
import { TransactionTypeBadge } from "./transaction-type-badge";

/** Phone layout of a review row: the same fields as the table, stacked in one card. */
export function TransactionImportReviewItem({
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
  const fieldId = `import-row-${row.rowKey}`;
  return (
    <li className={cn("grid gap-3 px-4 py-4", !row.selected && "opacity-60")}>
      <div className="flex items-start gap-3">
        <Checkbox
          aria-label={`Selecionar ${row.name}`}
          checked={row.selected}
          className="mt-1"
          disabled={row.isDuplicate}
          onCheckedChange={(checked) =>
            setRows((current) =>
              current.map((item, itemIndex) =>
                itemIndex === index ? { ...item, selected: checked } : item,
              ),
            )
          }
        />
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">{formatDate(row.purchaseDate)}</span>
            <span
              className={cn("font-medium tabular-nums", row.type === "income" && "text-success")}
            >
              {formatCurrency(getRowSignedAmount(row))}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <TransactionTypeBadge type={row.type} />
            {row.isDuplicate ? <Badge variant="outline">Já importado</Badge> : null}
            {visibleMatch ? (
              <ImportRowMatchBadge match={visibleMatch} reconciling={reconciling} />
            ) : null}
          </div>
        </div>
      </div>
      {visibleMatch ? (
        <div className="grid gap-1.5 [&_[data-slot=select-trigger]]:w-full">
          <span className="text-muted-foreground text-xs">Situação</span>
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
      <div className="grid gap-1.5">
        <label className="text-muted-foreground text-xs" htmlFor={`${fieldId}-name`}>
          Descrição
        </label>
        <Input
          className="truncate"
          disabled={!row.selected}
          enterKeyHint="done"
          id={`${fieldId}-name`}
          onChange={(event) => updateRow(setRows, index, { name: event.target.value })}
          title={row.name}
          value={row.name}
        />
      </div>
      <div className="grid grid-cols-2 gap-3 [&_[data-slot=select-trigger]]:w-full">
        <div className="grid min-w-0 gap-1.5">
          <span className="text-muted-foreground text-xs">Pessoa</span>
          <RowSelect
            disabled={!row.selected || reconciling}
            onChange={(personId) => updateRow(setRows, index, { personId })}
            people={people}
            value={row.personId}
          />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <span className="text-muted-foreground text-xs">Tipo</span>
          <RowTypeSelect
            allowTransfer={transferAccounts !== null}
            disabled={!row.selected || reconciling}
            onChange={setType}
            value={row.type}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 [&_[data-slot=select-trigger]]:w-full">
        {isTransfer ? (
          <div className="col-span-2 grid min-w-0 gap-1.5">
            <span className="text-muted-foreground text-xs">
              {getImportTransferDirection(row) === "outgoing"
                ? "Conta de destino"
                : "Conta de origem"}
            </span>
            <RowTransferAccountSelect
              accounts={transferAccounts ?? []}
              direction={getImportTransferDirection(row)}
              disabled={!row.selected}
              onChange={(transferAccountId) => updateRow(setRows, index, { transferAccountId })}
              value={row.transferAccountId}
            />
          </div>
        ) : (
          <>
            <div className={cn("grid min-w-0 gap-1.5", !defaultPaymentMethod && "col-span-2")}>
              <span className="text-muted-foreground text-xs">Categoria</span>
              <RowCategorySelect
                categories={selectableCategories.filter((category) => category.type === row.type)}
                disabled={!row.selected || reconciling}
                onChange={(categoryId) => updateRow(setRows, index, { categoryId })}
                value={row.categoryId}
              />
            </div>
            {defaultPaymentMethod ? (
              <div className="grid min-w-0 gap-1.5">
                <span className="text-muted-foreground text-xs">Forma de pagamento</span>
                <RowPaymentMethodSelect
                  disabled={!row.selected || reconciling}
                  onChange={(paymentMethod) => updateRow(setRows, index, { paymentMethod })}
                  value={row.paymentMethod ?? defaultPaymentMethod}
                />
              </div>
            ) : null}
          </>
        )}
      </div>
    </li>
  );
}
