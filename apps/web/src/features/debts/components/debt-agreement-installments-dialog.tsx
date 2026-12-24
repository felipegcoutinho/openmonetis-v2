import {
  redistributePendingDebtInstallments,
  summarizeDebtAgreementSchedule,
} from "@openmonetis/domain/debts";
import {
  type DebtOutput,
  UpdateDebtAgreementInstallmentsInputSchema,
} from "@openmonetis/validators/debts";
import { useForm } from "@tanstack/react-form";
import { Scale } from "lucide-react";
import { useId, useState } from "react";
import { MobileDatePicker as DatePicker } from "@/components/forms/mobile-date-picker";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { MoneyValue } from "@/components/money-value";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { showInvalidFormToast } from "@/lib/form-feedback";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useUpdateDebtAgreementInstallmentsMutation } from "../debts.mutations";
import {
  formatDebtDate,
  formatDebtInstallmentLabel,
  getDebtErrorMessage,
} from "../debts.presentation";

type EditableInstallment = {
  number: number;
  isDownPayment: boolean;
  amount: string;
  dueDate: string;
  isPaid: boolean;
};

export function DebtAgreementInstallmentsDialog({
  debt,
  onOpenChange,
  open,
}: {
  debt: DebtOutput;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const agreement = debt.agreement;
  const id = useId();
  const mutation = useUpdateDebtAgreementInstallmentsMutation();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [editedNumbers, setEditedNumbers] = useState<number[]>([]);
  const [lastEditedNumber, setLastEditedNumber] = useState<number | null>(null);

  const form = useForm({
    defaultValues: {
      installments: (agreement?.installments ?? []).map(
        (item): EditableInstallment => ({
          number: item.number,
          isDownPayment: item.isDownPayment,
          amount: String(item.amount),
          dueDate: item.dueDate,
          isPaid: item.isPaid,
        }),
      ),
    },
    onSubmitInvalid: showInvalidFormToast,
    onSubmit: async ({ value }) => {
      if (!agreement) return;
      setSubmitError(null);
      const pending = value.installments
        .filter((item) => !item.isPaid)
        .map((item) => ({
          number: item.number,
          amount: Number(item.amount),
          dueDate: item.dueDate,
        }));
      const parsed = UpdateDebtAgreementInstallmentsInputSchema.safeParse({
        installments: pending,
      });
      if (!parsed.success) return showInvalidFormToast();
      try {
        await mutation.mutateAsync({ id: debt.id, input: parsed.data });
        toast.success("Parcelas do acordo atualizadas");
        onOpenChange(false);
      } catch (error) {
        setSubmitError(getDebtErrorMessage(error));
      }
    },
  });

  if (!agreement) return null;

  function markEdited(number: number) {
    setLastEditedNumber(number);
    setEditedNumbers((current) => (current.includes(number) ? current : [...current, number]));
  }

  function distributeDifference(items: EditableInstallment[]) {
    if (!agreement) return;
    const paidNumbers = items.filter((item) => item.isPaid).map((item) => item.number);
    const schedule = items.map((item) => ({
      number: item.number,
      amount: Number(item.amount),
      dueDate: item.dueDate,
    }));
    const preferredLocked = new Set([...paidNumbers, ...editedNumbers]);
    const fallbackLocked = new Set([
      ...paidNumbers,
      ...(lastEditedNumber !== null ? [lastEditedNumber] : []),
    ]);
    const redistributed =
      redistributePendingDebtInstallments(schedule, agreement.totalAmount, preferredLocked) ??
      redistributePendingDebtInstallments(schedule, agreement.totalAmount, fallbackLocked);
    if (!redistributed) {
      toast.error("Não foi possível distribuir a diferença", {
        description: "Cada parcela em aberto precisa ficar com pelo menos R$ 0,01.",
      });
      return;
    }
    form.setFieldValue(
      "installments",
      items.map((item, index) => ({
        ...item,
        amount: String(redistributed[index]?.amount ?? item.amount),
      })),
    );
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent guarded className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Editar parcelas do acordo</DialogTitle>
          <DialogDescription>
            {debt.name} · ajuste valores e vencimentos das parcelas em aberto mantendo o total de{" "}
            <MoneyValue amount={agreement.totalAmount} />.
          </DialogDescription>
        </DialogHeader>
        <form
          data-mobile-page-form
          className="grid gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Subscribe
            selector={(state) => ({
              isDirty: !state.isDefaultValue,
              isSubmitting: state.isSubmitting,
            })}
          >
            {(state) => <MobileFormState {...state} />}
          </form.Subscribe>

          <form.Field name="installments">
            {(field) => {
              const items = field.state.value;
              const summary = summarizeDebtAgreementSchedule(
                items.map((item) => ({ amount: Number(item.amount) })),
                agreement.totalAmount,
              );
              const hasInvalidRow = items.some(
                (item) =>
                  !item.isPaid &&
                  (!item.dueDate ||
                    !Number.isFinite(Number(item.amount)) ||
                    Number(item.amount) <= 0),
              );
              const unpaidCount = items.filter((item) => !item.isPaid).length;

              return (
                <>
                  <ul className="max-h-96 divide-y overflow-y-auto rounded-xl border">
                    {items.map((item, index) => (
                      <li
                        className={cn(
                          "grid gap-3 px-3.5 py-3",
                          item.isPaid ? "bg-success/5" : item.isDownPayment && "bg-brand/5",
                        )}
                        key={item.number}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "font-medium text-sm tabular-nums",
                              item.isPaid
                                ? "text-success"
                                : item.isDownPayment
                                  ? "text-brand-strong"
                                  : "text-foreground",
                            )}
                          >
                            {formatDebtInstallmentLabel(item, agreement.installmentCount)}
                          </span>
                          {item.isPaid ? (
                            <Badge className="bg-success/10 text-success" variant="secondary">
                              Paga
                            </Badge>
                          ) : null}
                        </div>
                        {item.isPaid ? (
                          <div className="flex items-center justify-between text-muted-foreground text-sm">
                            <span>Vencimento: {formatDebtDate(item.dueDate)}</span>
                            <MoneyValue amount={Number(item.amount)} />
                          </div>
                        ) : (
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="grid gap-1.5">
                              <Label htmlFor={`${id}-due-${item.number}`}>Vencimento</Label>
                              <DatePicker
                                id={`${id}-due-${item.number}`}
                                onChange={(nextDate) => {
                                  const next = [...items];
                                  next[index] = { ...item, dueDate: nextDate };
                                  field.handleChange(next);
                                }}
                                value={item.dueDate}
                              />
                            </div>
                            <div className="grid gap-1.5">
                              <Label htmlFor={`${id}-amount-${item.number}`}>Valor</Label>
                              <CurrencyInput
                                id={`${id}-amount-${item.number}`}
                                onValueChange={(nextAmount) => {
                                  markEdited(item.number);
                                  const next = [...items];
                                  next[index] = { ...item, amount: nextAmount };
                                  field.handleChange(next);
                                }}
                                value={item.amount}
                              />
                            </div>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm">
                    <div className="grid gap-0.5">
                      <p>
                        Soma:{" "}
                        <MoneyValue
                          amount={summary.totalAmount}
                          className={cn(
                            "font-medium",
                            summary.matchesTarget ? "text-success" : "text-destructive",
                          )}
                        />{" "}
                        <span className="text-muted-foreground">
                          de <MoneyValue amount={agreement.totalAmount} />
                        </span>
                      </p>
                      {summary.matchesTarget ? (
                        <p className="text-muted-foreground text-xs">
                          A soma bate exatamente com o total do acordo.
                        </p>
                      ) : (
                        <p className="text-destructive text-xs">
                          Diferença de{" "}
                          <MoneyValue amount={summary.differenceAmount} showPositiveSign />
                        </p>
                      )}
                    </div>
                    {!summary.matchesTarget && unpaidCount >= 2 ? (
                      <Button
                        onClick={() => distributeDifference(items)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <Scale aria-hidden="true" className="size-3.5" />
                        Distribuir diferença
                      </Button>
                    ) : null}
                  </div>

                  {submitError ? (
                    <p className="text-destructive text-sm" role="alert">
                      {submitError}
                    </p>
                  ) : null}

                  <form.Subscribe selector={(state) => state.isSubmitting}>
                    {(submitting) => (
                      <div data-mobile-form-actions className="grid grid-cols-2 gap-2">
                        <Button
                          data-mobile-cancel
                          disabled={submitting}
                          onClick={() => onOpenChange(false)}
                          type="button"
                          variant="outline"
                        >
                          Cancelar
                        </Button>
                        <Button
                          disabled={submitting || !summary.matchesTarget || hasInvalidRow}
                          type="submit"
                        >
                          {submitting ? "Salvando…" : "Salvar parcelas"}
                        </Button>
                      </div>
                    )}
                  </form.Subscribe>
                </>
              );
            }}
          </form.Field>
        </form>
      </DialogContent>
    </Dialog>
  );
}
