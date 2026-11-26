import type { AccountOutput } from "@openmonetis/validators/accounts";
import { useId } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useIsMobile } from "@/hooks/useIsMobile";
import type { useTransactionImportReview } from "../useTransactionImportReview";
import { TransactionImportReviewItem } from "./transaction-import-review-item";
import { TransactionImportReviewRow } from "./transaction-import-review-row";

import type { ImportRowMatch, Props } from "./transaction-import-screen.types";
import type { AccountPaymentMethod } from "./transaction-import-screen-options";

export function TransactionImportReviewTable({
  rows,
  setRows,
  selectableCategories,
  allAvailableSelected,
  defaultPaymentMethod,
  transferAccounts,
  matchesByRow,
  people,
}: {
  rows: ReturnType<typeof useTransactionImportReview>["rows"];
  setRows: ReturnType<typeof useTransactionImportReview>["setRows"];
  selectableCategories: ReturnType<typeof useTransactionImportReview>["selectableCategories"];
  allAvailableSelected: ReturnType<typeof useTransactionImportReview>["allAvailableSelected"];
  /** Payment method of rows without their own; null when the import goes to a card. */
  defaultPaymentMethod: AccountPaymentMethod | null;
  /** Accounts a row can transfer to or from; null when the destination is not an account. */
  transferAccounts: AccountOutput[] | null;
  matchesByRow: ReadonlyMap<string, ImportRowMatch>;
  people: Props["people"];
}) {
  const isMobile = useIsMobile();
  const selectAllId = useId();
  const selectAll = (checked: boolean) =>
    setRows((current) =>
      current.map((row) => (row.isDuplicate ? row : { ...row, selected: checked })),
    );
  return (
    <Card className="gap-0 border py-0" size="sm">
      <CardHeader className="border-b py-4">
        <CardTitle>Lançamentos do arquivo</CardTitle>
        <CardDescription>Selecione e revise os dados antes de importar.</CardDescription>
        <CardAction>
          <Badge variant="outline">{rows.length} lançamentos</Badge>
        </CardAction>
      </CardHeader>
      {isMobile ? (
        // Phones: one card per row and the page scrolls, instead of a 920px table in a box.
        <CardContent className="px-0">
          <label
            className="flex min-h-12 items-center gap-3 border-b px-4 font-medium text-sm"
            htmlFor={selectAllId}
          >
            <Checkbox checked={allAvailableSelected} id={selectAllId} onCheckedChange={selectAll} />
            Selecionar todos
          </label>
          <ul className="divide-y">
            {rows.map((row, index) => (
              <TransactionImportReviewItem
                key={row.rowKey}
                row={row}
                index={index}
                setRows={setRows}
                selectableCategories={selectableCategories}
                defaultPaymentMethod={defaultPaymentMethod}
                transferAccounts={transferAccounts}
                match={matchesByRow.get(row.rowKey)}
                people={people}
              />
            ))}
          </ul>
        </CardContent>
      ) : (
        <CardContent className="max-h-128 overflow-auto px-0">
          <Table className={defaultPaymentMethod ? "min-w-282" : "min-w-242"}>
            <TableHeader className="sticky top-0 z-10 bg-background">
              <TableRow>
                <TableHead className="font-mono w-10">
                  <Checkbox
                    aria-label="Selecionar todos"
                    checked={allAvailableSelected}
                    onCheckedChange={selectAll}
                  />
                </TableHead>
                <TableHead className="font-mono w-28">Data</TableHead>
                <TableHead className="font-mono">Descrição</TableHead>
                <TableHead className="font-mono w-56">Pessoa</TableHead>
                <TableHead className="font-mono w-48">
                  {rows.some((row) => row.type === "transfer") ? "Categoria ou conta" : "Categoria"}
                </TableHead>
                {defaultPaymentMethod ? (
                  <TableHead className="font-mono w-40">Forma de pagamento</TableHead>
                ) : null}
                <TableHead className="font-mono w-36">Tipo</TableHead>
                <TableHead className="font-mono w-32 text-right">Valor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, index) => (
                <TransactionImportReviewRow
                  key={row.rowKey}
                  row={row}
                  index={index}
                  setRows={setRows}
                  selectableCategories={selectableCategories}
                  defaultPaymentMethod={defaultPaymentMethod}
                  transferAccounts={transferAccounts}
                  match={matchesByRow.get(row.rowKey)}
                  people={people}
                />
              ))}
            </TableBody>
          </Table>
        </CardContent>
      )}
    </Card>
  );
}
