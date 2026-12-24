import {
  maximumDebtAgreementInstallments,
  minimumDebtAgreementInstallments,
  previewDebtAgreementInstallments,
} from "@openmonetis/domain/debts";
import { DebtAgreementInputSchema, type DebtOutput } from "@openmonetis/validators/debts";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { showInvalidFormToast } from "@/lib/form-feedback";
import { toast } from "@/lib/toast";
import { useRenegotiateDebtMutation } from "../debts.mutations";
import { formatDebtDate, getDebtErrorMessage } from "../debts.presentation";

const previewLimit = 5;

function previewInstallments(
  totalAmount: string,
  installmentCount: string,
  firstDueDate: string,
  downPaymentAmount: string,
  downPaymentDueDate: string,
) {
  if (!firstDueDate) return null;
  const parsedDownPayment = downPaymentAmount.trim() ? Number(downPaymentAmount) : undefined;
  return previewDebtAgreementInstallments({
    totalAmount: Number(totalAmount),
    installmentCount: Number(installmentCount),
    firstDueDate,
    ...(parsedDownPayment !== undefined ? { downPaymentAmount: parsedDownPayment } : {}),
    ...(parsedDownPayment !== undefined && downPaymentDueDate ? { downPaymentDueDate } : {}),
  });
}

export function DebtAgreementDialog({
  debt,
  onOpenChange,
  open,
}: {
  debt: DebtOutput;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const id = useId();
  const mutation = useRenegotiateDebtMutation();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm({
    defaultValues: {
      totalAmount: String(debt.balance),
      installmentCount: "3",
      firstDueDate: "",
      downPaymentAmount: "",
      downPaymentDueDate: "",
    },
    onSubmitInvalid: showInvalidFormToast,
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      const hasDownPayment = value.downPaymentAmount.trim().length > 0;
      const parsed = DebtAgreementInputSchema.safeParse({
        totalAmount: Number(value.totalAmount),
        installmentCount: Number(value.installmentCount),
        firstDueDate: value.firstDueDate,
        ...(hasDownPayment ? { downPaymentAmount: Number(value.downPaymentAmount) } : {}),
        ...(hasDownPayment && value.downPaymentDueDate
          ? { downPaymentDueDate: value.downPaymentDueDate }
          : {}),
      });
      if (!parsed.success) return showInvalidFormToast();
      try {
        await mutation.mutateAsync({ id: debt.id, input: parsed.data });
        toast.success("Acordo registrado");
        onOpenChange(false);
      } catch (error) {
        setSubmitError(getDebtErrorMessage(error));
      }
    },
  });

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent guarded className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Renegociar dívida</DialogTitle>
          <DialogDescription>
            {debt.name} · saldo de <MoneyValue amount={debt.balance} />. O total do acordo passa a
            ser o novo saldo e entra nos lançamentos e previsões mensais.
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
              name="totalAmount"
              validators={{
                onSubmit: ({ value }) =>
                  Number(value) > 0 ? undefined : "Informe o total do acordo.",
              }}
            >
              {(field) => (
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-total`}>Total do acordo</Label>
                  <CurrencyInput
                    aria-invalid={field.state.meta.errors.length > 0}
                    id={`${id}-total`}
                    onBlur={field.handleBlur}
                    onValueChange={field.handleChange}
                    value={field.state.value}
                  />
                  <FieldError errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>
            <form.Field
              name="installmentCount"
              validators={{
                onSubmit: ({ value }) => {
                  const count = Number(value);
                  return Number.isInteger(count) &&
                    count >= minimumDebtAgreementInstallments &&
                    count <= maximumDebtAgreementInstallments
                    ? undefined
                    : `Use de ${minimumDebtAgreementInstallments} a ${maximumDebtAgreementInstallments} parcelas.`;
                },
              }}
            >
              {(field) => (
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-count`}>Parcelas</Label>
                  <Input
                    aria-invalid={field.state.meta.errors.length > 0}
                    id={`${id}-count`}
                    inputMode="numeric"
                    max={maximumDebtAgreementInstallments}
                    min={minimumDebtAgreementInstallments}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    type="number"
                    value={field.state.value}
                  />
                  <FieldError errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>
          </div>
          <form.Subscribe
            selector={(state) => ({
              totalAmount: Number(state.values.totalAmount),
              firstDueDate: state.values.firstDueDate,
              hasDownPayment: state.values.downPaymentAmount.trim().length > 0,
            })}
          >
            {({ totalAmount, firstDueDate, hasDownPayment }) => (
              <div className="grid gap-4 sm:grid-cols-2">
                <form.Field
                  name="firstDueDate"
                  validators={{
                    onSubmit: ({ value }) =>
                      value ? undefined : "Informe o vencimento da 1ª parcela.",
                  }}
                >
                  {(field) => (
                    <div className="grid gap-1.5">
                      <Label htmlFor={`${id}-first`}>Vencimento da 1ª parcela</Label>
                      <DatePicker
                        aria-invalid={field.state.meta.errors.length > 0}
                        id={`${id}-first`}
                        onChange={field.handleChange}
                        value={field.state.value}
                      />
                      <FieldError errors={field.state.meta.errors} />
                    </div>
                  )}
                </form.Field>
                <form.Field
                  name="downPaymentAmount"
                  validators={{
                    onSubmit: ({ value }) => {
                      if (!value.trim()) return undefined;
                      const amount = Number(value);
                      if (!(amount > 0)) return "Informe uma entrada maior que zero.";
                      if (totalAmount > 0 && amount >= totalAmount) {
                        return "A entrada precisa ser menor que o total.";
                      }
                      return undefined;
                    },
                  }}
                >
                  {(field) => (
                    <div className="grid gap-1.5">
                      <Label htmlFor={`${id}-down-payment`}>
                        Valor de entrada{" "}
                        <span className="font-normal text-muted-foreground">(opcional)</span>
                      </Label>
                      <CurrencyInput
                        aria-invalid={field.state.meta.errors.length > 0}
                        id={`${id}-down-payment`}
                        onBlur={field.handleBlur}
                        onValueChange={field.handleChange}
                        placeholder="Sem entrada"
                        value={field.state.value}
                      />
                      <FieldError errors={field.state.meta.errors} />
                    </div>
                  )}
                </form.Field>
                {hasDownPayment ? (
                  <form.Field
                    name="downPaymentDueDate"
                    validators={{
                      onSubmit: ({ value }) =>
                        value && firstDueDate && value > firstDueDate
                          ? "A entrada deve vencer até a data da 1ª parcela."
                          : undefined,
                    }}
                  >
                    {(field) => (
                      <div className="grid gap-1.5 sm:col-span-2">
                        <Label htmlFor={`${id}-down-payment-due`}>
                          Vencimento da entrada{" "}
                          <span className="font-normal text-muted-foreground">(opcional)</span>
                        </Label>
                        <DatePicker
                          aria-invalid={field.state.meta.errors.length > 0}
                          id={`${id}-down-payment-due`}
                          max={firstDueDate || undefined}
                          onChange={field.handleChange}
                          placeholder="Mesma data da 1ª parcela"
                          value={field.state.value}
                        />
                        <FieldError errors={field.state.meta.errors} />
                      </div>
                    )}
                  </form.Field>
                ) : null}
              </div>
            )}
          </form.Subscribe>
          <form.Subscribe
            selector={(state) =>
              [
                state.values.totalAmount,
                state.values.installmentCount,
                state.values.firstDueDate,
                state.values.downPaymentAmount,
                state.values.downPaymentDueDate,
              ] as const
            }
          >
            {([
              totalAmount,
              installmentCount,
              firstDueDate,
              downPaymentAmount,
              downPaymentDueDate,
            ]) => {
              const installments = previewInstallments(
                totalAmount,
                installmentCount,
                firstDueDate,
                downPaymentAmount,
                downPaymentDueDate,
              );
              return installments ? (
                <section aria-label="Parcelas do acordo" className="grid gap-1.5">
                  <ul className="divide-y overflow-hidden rounded-xl border text-sm">
                    {installments.slice(0, previewLimit).map((installment) => (
                      <li
                        className={
                          installment.isDownPayment
                            ? "flex items-center justify-between gap-3 bg-brand/5 px-3.5 py-2.5"
                            : "flex items-center justify-between gap-3 px-3.5 py-2"
                        }
                        key={installment.number}
                      >
                        <span
                          className={
                            installment.isDownPayment
                              ? "font-medium text-brand-strong"
                              : "text-muted-foreground"
                          }
                        >
                          {installment.isDownPayment ? "Entrada" : `${installment.number}ª`} ·{" "}
                          {formatDebtDate(installment.dueDate)}
                        </span>
                        <MoneyValue
                          amount={installment.amount}
                          className={
                            installment.isDownPayment
                              ? "font-medium text-brand-strong"
                              : "font-medium"
                          }
                        />
                      </li>
                    ))}
                  </ul>
                  {installments.length > previewLimit ? (
                    <p className="text-muted-foreground text-xs">
                      e mais {installments.length - previewLimit} parcelas mensais.
                    </p>
                  ) : null}
                </section>
              ) : null;
            }}
          </form.Subscribe>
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
                  {submitting ? "Salvando…" : "Registrar acordo"}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </DialogContent>
    </Dialog>
  );
}
