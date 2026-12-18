import type { TransactionSort } from "@openmonetis/validators/transactions";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type TransactionsSortableHeadProps = {
  label: string;
  align?: "start" | "end";
  ascending: TransactionSort;
  descending: TransactionSort;
  firstSort: TransactionSort;
  sort?: TransactionSort;
  onSortChange: (sort: TransactionSort) => void;
};

export function TransactionsSortableHead({
  label,
  align = "start",
  ascending,
  descending,
  firstSort,
  sort,
  onSortChange,
}: TransactionsSortableHeadProps) {
  const isAscending = sort === ascending;
  const isDescending = sort === descending;
  const isActive = isAscending || isDescending;
  const reversedSort = isAscending ? descending : ascending;
  const SortIcon = isAscending ? ArrowUp : isDescending ? ArrowDown : ArrowUpDown;

  return (
    <TableHead
      aria-sort={isAscending ? "ascending" : isDescending ? "descending" : "none"}
      className={cn("font-mono", align === "end" && "text-right")}
    >
      <Button
        aria-label={`Ordenar por ${label}`}
        className={cn(
          "gap-1 px-1.5 text-[length:inherit] uppercase",
          // The icon goes before an end-aligned label, which stays lined up with the values.
          align === "end" ? "-mr-1.5 flex-row-reverse" : "-ml-1.5",
          !isActive && "text-muted-foreground",
        )}
        onClick={() => onSortChange(isActive ? reversedSort : firstSort)}
        size="xs"
        type="button"
        variant="ghost"
      >
        {label}
        <SortIcon aria-hidden="true" className={cn("size-3", !isActive && "opacity-50")} />
      </Button>
    </TableHead>
  );
}
