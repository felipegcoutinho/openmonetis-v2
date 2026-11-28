import { getAmountPaidWithLateCharge, getDaysPaidLate } from "@openmonetis/domain/settlements";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import { useId } from "react";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import { ExpenseCategorySelect } from "@/features/categories/components/expense-category-select";
import { formatCurrency } from "@/lib/money-presentation";
import { formatDaysPaidLate, getDefaultLateChargeCategoryId } from "../transactions.presentation";

/**
 * Interest and fines paid together with a bill. They are recorded by the API as their own
 * expense, so the bill keeps its amount and category.
 */
export function LateChargeFields({
  amount,
  billAmount,
  categories,
  categoryId,
  disabled,
  dueDate,
  onAmountChange,
  onCategoryChange,
  paidAt,
}: {
  amount: string;
  billAmount: string;
  categories: CategoryOutput[];
  categoryId: string;
  disabled?: boolean;
  dueDate: string | null;
  onAmountChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  paidAt: string;
}) {
  const id = useId();
  const selectedCategoryId = categoryId || getDefaultLateChargeCategoryId(categories);
  const charge = Number(amount);
  const daysLate = getDaysPaidLate(dueDate, paidAt);
  return (
    <div className="grid gap-3 rounded-lg border p-3">
      <div className="grid gap-2">
        <Label htmlFor={`${id}-amount`}>Juros e multa</Label>
        <CurrencyInput
          aria-describedby={`${id}-hint`}
          disabled={disabled}
          id={`${id}-amount`}
          value={amount}
          onValueChange={onAmountChange}
        />
        <p className="text-muted-foreground text-xs" id={`${id}-hint`}>
          {daysLate > 0 ? `${formatDaysPaidLate(daysLate)} ` : ""}
          Opcional. Ficam num lançamento separado, sem alterar o valor da conta.
        </p>
      </div>
      {charge > 0 ? (
        <>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-category`}>Categoria dos juros e multa</Label>
            <ExpenseCategorySelect
              categories={categories}
              disabled={disabled}
              id={`${id}-category`}
              invalid={!selectedCategoryId}
              onChange={onCategoryChange}
              value={selectedCategoryId}
            />
          </div>
          <p className="flex items-center justify-between gap-4 text-sm">
            <span className="text-muted-foreground">Total debitado</span>
            <span className="font-medium tabular-nums">
              {formatCurrency(getAmountPaidWithLateCharge(Number(billAmount) || 0, charge))}
            </span>
          </p>
        </>
      ) : null}
    </div>
  );
}
