import type { TransactionSort } from "@openmonetis/validators/transactions";
import { ArrowDown, ArrowUp } from "lucide-react";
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
  const DirectionIcon = isAscending ? ArrowUp : ArrowDown;

  return (
    <TableHead
      aria-sort={isAscending ? "ascending" : isDescending ? "descending" : "none"}
      className={cn("font-mono", align === "end" && "text-right")}
    >
      <Button
        aria-label={`Ordenar por ${label}`}
        className={cn(
          "gap-1 px-1.5 text-[length:inherit] uppercase",
          align === "end" ? "-mr-1.5" : "-ml-1.5",
          !isActive && "text-muted-foreground",
        )}
        onClick={() => onSortChange(isActive ? reversedSort : firstSort)}
        size="xs"
        type="button"
        variant="ghost"
      >
        {label}
        {isActive ? <DirectionIcon aria-hidden="true" className="size-3" /> : null}
      </Button>
    </TableHead>
  );
}
