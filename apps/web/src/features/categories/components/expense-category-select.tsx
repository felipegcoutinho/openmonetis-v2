import type { CategoryOutput } from "@openmonetis/validators/categories";
import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getUserExpenseCategoryOptions } from "../categories.presentation";
import { CategoryIcon } from "../category-icons";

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
    <Select disabled={disabled} value={value} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger aria-invalid={invalid} className="w-full" id={id}>
        <SelectValue placeholder="Selecione a categoria">
          {options.find((option) => option.id === value)?.label}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            <span className="flex min-w-0 items-center gap-2">
              <CategoryIcon className="size-4 shrink-0" name={option.icon} />
              <span className="truncate">{option.label}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
