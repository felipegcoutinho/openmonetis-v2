import type { CategoryOutput } from "@openmonetis/validators/categories";
import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getUserExpenseCategoryOptions } from "../categories.presentation";
import { CategoryIcon } from "../category-icons";

function CategoryOption({ icon, label }: { icon: string | null; label: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <CategoryIcon className="size-4 shrink-0 text-muted-foreground" name={icon} />
      <span className="truncate">{label}</span>
    </span>
  );
}

/** Picks one of the user's expense categories; system categories belong to generated flows. */
export function ExpenseCategorySelect({
  categories,
  disabled,
  id,
  invalid = false,
  onChange,
  value,
}: {
  categories: CategoryOutput[];
  disabled?: boolean;
  id: string;
  invalid?: boolean;
  onChange: (value: string) => void;
  value: string;
}) {
  const options = getUserExpenseCategoryOptions(categories);
  return (
    <Select
      disabled={disabled}
      items={options.map((option) => ({
        value: option.id,
        label: <CategoryOption icon={option.icon} label={option.label} />,
      }))}
      value={value}
      onValueChange={(next) => next && onChange(next)}
    >
      <SelectTrigger aria-invalid={invalid} className="w-full" id={id}>
        <SelectValue placeholder="Selecione a categoria" />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            <CategoryOption icon={option.icon} label={option.label} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
