import type { ImportRowType } from "@openmonetis/domain/transactions";
import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { transactionTypeLabels } from "../transactions.presentation";
import { transactionTypeIconStyles, transactionTypeIcons } from "./transaction-type-badge";

const accountRowTypes = ["expense", "income", "transfer"] as const satisfies ImportRowType[];
const cardRowTypes = ["expense", "income"] as const satisfies ImportRowType[];

/** Type of one imported row; transfers only exist between accounts, never on a card statement. */
export function RowTypeSelect({
  allowTransfer,
  disabled,
  onChange,
  value,
}: {
  allowTransfer: boolean;
  disabled: boolean;
  onChange: (type: ImportRowType) => void;
  value: ImportRowType;
}) {
  return (
    <Select
      disabled={disabled}
      onValueChange={(next) => onChange(next as ImportRowType)}
      value={value}
    >
      <SelectTrigger aria-label="Tipo do lançamento" className="h-8 w-full">
        <SelectValue>
          <TypeOption type={value} />
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {(allowTransfer ? accountRowTypes : cardRowTypes).map((type) => (
          <SelectItem key={type} value={type}>
            <TypeOption type={type} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function TypeOption({ type }: { type: ImportRowType }) {
  const Icon = transactionTypeIcons[type];
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Icon aria-hidden="true" className={cn("size-4 shrink-0", transactionTypeIconStyles[type])} />
      <span className="truncate">{transactionTypeLabels[type]}</span>
    </span>
  );
}
