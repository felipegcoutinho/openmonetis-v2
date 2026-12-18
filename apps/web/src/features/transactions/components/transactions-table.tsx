import { CircleDollarSign } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TooltipProvider } from "@/components/ui/tooltip";
import { groupTransactionRows } from "../transactions.presentation";
import { useTransactionSelection } from "../useTransactionSelection";
import { TransactionBulkActionDock } from "./transaction-bulk-action-dock";
import { TransactionRow } from "./transaction-row";
import { TransactionsPagination } from "./transactions-pagination";
import { TransactionsSortableHead } from "./transactions-sortable-head";
import type { TransactionsTableProps } from "./transactions-table.types";

export function TransactionsTable({
  accountStatement = false,
  adminPersonId,
  selectionMode = false,
  transactions,
  pendingTransactionId,
  pendingSettlementKey,
  onEdit,
  onView,
  onDelete,
  onCopy,
  onAnticipate,
  onUndoAnticipation,
  onRefund,
  onSettle,
  onSettleRecurringOccurrence,
  onRecurringAction,
  currentPage,
  pageCount,
  pageSize,
  period,
  sort,
  onSortChange,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: TransactionsTableProps) {
  const rows = groupTransactionRows(transactions);
  // Selection follows the rendered order so Shift+click ranges match what the user sees.
  const selection = useTransactionSelection(rows.map((row) => row.transaction));

  return (
    <TooltipProvider>
      <div className="grid gap-3">
        <Card className="py-2">
          <CardContent className="px-2 sm:px-4">
            {transactions.length ? (
              <>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {selectionMode ? (
                          <TableHead className="font-mono w-10">
                            <Checkbox
                              aria-label="Selecionar lançamentos operacionais desta página"
                              checked={selection.allSelectableSelected}
                              disabled={!selection.selectableCount}
                              onCheckedChange={selection.setAllSelectableSelected}
                            />
                          </TableHead>
                        ) : null}
                        <TransactionsSortableHead
                          label="Descrição"
                          ascending="name"
                          descending="nameDesc"
                          firstSort="name"
                          onSortChange={onSortChange}
                          sort={sort}
                        />
                        <TransactionsSortableHead
                          align="end"
                          label="Valor"
                          ascending="amountAsc"
                          descending="amount"
                          firstSort="amount"
                          onSortChange={onSortChange}
                          sort={sort}
                        />
                        <TableHead className="font-mono pl-5">Condição</TableHead>
                        <TableHead className="font-mono">Forma</TableHead>
                        <TableHead className="font-mono">Conta/Cartão</TableHead>
                        <TableHead className="font-mono">Situação</TableHead>
                        <TableHead className="font-mono w-14 text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map(({ transaction, splitConnector }) => (
                        <TransactionRow
                          accountStatement={accountStatement}
                          adminPersonId={adminPersonId}
                          key={transaction.id}
                          selectionMode={selectionMode}
                          selected={selection.isSelected(transaction.id)}
                          selectable={selection.isSelectable(transaction)}
                          splitConnector={splitConnector}
                          onEdit={onEdit}
                          onView={onView}
                          onDelete={onDelete}
                          onCopy={onCopy}
                          onAnticipate={onAnticipate}
                          onUndoAnticipation={onUndoAnticipation}
                          onRefund={onRefund}
                          onRecurringAction={onRecurringAction}
                          onSettle={onSettle}
                          onSettleRecurringOccurrence={onSettleRecurringOccurrence}
                          onSelectionChange={(selected, extendRange) =>
                            selection.setSelected(transaction.id, selected, extendRange)
                          }
                          pending={
                            pendingTransactionId !== null &&
                            pendingTransactionId === transaction.recordId
                          }
                          period={period}
                          settlementPending={
                            pendingSettlementKey !== null &&
                            pendingSettlementKey ===
                              (transaction.recordId ??
                                (transaction.recurringRuleId
                                  ? `${transaction.recurringRuleId}:${transaction.purchaseDate}`
                                  : null))
                          }
                          transaction={transaction}
                        />
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <TransactionsPagination
                  totalItems={totalItems}
                  currentPage={currentPage}
                  pageCount={pageCount}
                  pageSize={pageSize}
                  onPageChange={onPageChange}
                  onPageSizeChange={onPageSizeChange}
                />
              </>
            ) : (
              <div className="grid place-items-center px-4 py-14 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-brand/10 text-brand-strong">
                  <CircleDollarSign className="size-6" />
                </span>
                <h2 className="mt-4 font-semibold">Nenhum lançamento encontrado</h2>
                <p className="mt-1 max-w-sm text-muted-foreground text-sm">
                  Ajuste os filtros ou cadastre um novo lançamento para visualizar aqui.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
        <TransactionBulkActionDock
          onClear={selection.clear}
          summary={selection.summary}
          transactions={selection.selectedTransactions}
        />
      </div>
    </TooltipProvider>
  );
}
