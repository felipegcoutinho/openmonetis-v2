import { getCurrentDateInBrazil } from "@openmonetis/shared/date-time";
import { DebtBalanceUpdateInputSchema, type DebtOutput } from "@openmonetis/validators/debts";
import { useForm } from "@tanstack/react-form";
import { useId, useState } from "react";
import { FieldError } from "@/components/forms/field-error";
import { MobileDatePicker as DatePicker } from "@/components/forms/mobile-date-picker";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { MoneyValue } from "@/components/money-value";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { showInvalidFormToast } from "@/lib/form-feedback";
import { toast } from "@/lib/toast";
import { useUpdateDebtBalanceMutation } from "../debts.mutations";
import { getDebtErrorMessage } from "../debts.presentation";

export function DebtBalanceDialog({
  debt,
  onOpenChange,
  open,
}: {
  debt: DebtOutput;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const id = useId();
  const today = getCurrentDateInBrazil();
  const mutation = useUpdateDebtBalanceMutation();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm({
    defaultValues: { balance: "", date: today },
    onSubmitInvalid: showInvalidFormToast,
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      const parsed = DebtBalanceUpdateInputSchema.safeParse({
        balance: Number(value.balance),
        date: value.date,
      });
      if (!parsed.success) return showInvalidFormToast();
      try {
        await mutation.mutateAsync({ id: debt.id, input: parsed.data });
        toast.success("Saldo atualizado");
        onOpenChange(false);
      } catch (error) {
        setSubmitError(getDebtErrorMessage(error));
      }
    },
  });

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent guarded>
        <DialogHeader>
          <DialogTitle>Atualizar saldo</DialogTitle>
          <DialogDescription>
            {debt.name} · hoje em <MoneyValue amount={debt.balance} />. Informe o valor que o credor
            cobra agora; a diferença fica no histórico.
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
          <div className="grid gap-4 sm:grid-cols-2">
            <form.Field
              name="balance"
              validators={{
                onSubmit: ({ value }) =>
                  Number(value) <= 0
                    ? "Informe um valor maior que zero."
                    : Number(value) === debt.balance
                      ? "O valor é igual ao saldo atual."
                      : undefined,
              }}
            >
              {(field) => (
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-balance`}>Valor cobrado</Label>
                  <CurrencyInput
                    aria-invalid={field.state.meta.errors.length > 0}
                    autoFocus
                    id={`${id}-balance`}
                    onBlur={field.handleBlur}
                    onValueChange={field.handleChange}
                    placeholder="R$ 0,00"
                    value={field.state.value}
                  />
                  <FieldError errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>
            <form.Field
              name="date"
              validators={{
                onSubmit: ({ value }) =>
                  !value
                    ? "Informe a data."
                    : value > today
                      ? "Use hoje ou uma data anterior."
                      : undefined,
              }}
            >
              {(field) => (
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-date`}>Data</Label>
                  <DatePicker
                    aria-invalid={field.state.meta.errors.length > 0}
                    id={`${id}-date`}
                    max={today}
                    onChange={field.handleChange}
                    value={field.state.value}
                  />
                  <FieldError errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>
          </div>
          <p className="text-muted-foreground text-xs">
            Um valor menor que o saldo registra um desconto do credor. Nenhuma conta é alterada.
          </p>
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
                <Button disabled={submitting} type="submit">
                  {submitting ? "Salvando…" : "Atualizar"}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </DialogContent>
    </Dialog>
  );
}
