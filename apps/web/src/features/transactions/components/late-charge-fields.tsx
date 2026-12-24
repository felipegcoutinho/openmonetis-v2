import { getAmountPaidWithLateCharge, getDaysPaidLate } from "@openmonetis/domain/settlements";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import { useId } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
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
    <Accordion className="rounded-lg border" disabled={disabled}>
      <AccordionItem className="border-0" value="late-charge">
        <AccordionTrigger
          className="min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 hover:no-underline"
          type="button"
        >
          <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="block font-medium text-sm">Juros e multa</span>
              <span className="mt-0.5 block font-normal text-muted-foreground text-xs">
                {daysLate > 0 ? formatDaysPaidLate(daysLate) : "Opcional"}
              </span>
            </span>
            {charge > 0 ? (
              <span className="shrink-0 font-medium text-muted-foreground text-xs tabular-nums">
                + {formatCurrency(charge)}
              </span>
            ) : null}
          </span>
        </AccordionTrigger>
        <AccordionContent className="grid gap-3 border-t px-3 pt-3 pb-3 [&_p:not(:last-child)]:mb-0">
          <div className="grid gap-2">
            <Label htmlFor={`${id}-amount`}>Valor dos juros e multa</Label>
            <CurrencyInput
              aria-describedby={`${id}-hint`}
              disabled={disabled}
              id={`${id}-amount`}
              value={amount}
              onValueChange={onAmountChange}
            />
            <p className="text-muted-foreground text-xs" id={`${id}-hint`}>
              Ficam num lançamento separado, sem alterar o valor da conta.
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
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
