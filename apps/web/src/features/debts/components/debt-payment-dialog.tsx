import { type DebtPaymentMethod, debtPaymentMethods } from "@openmonetis/domain/debts";
import { getCurrentDateInBrazil, getCurrentPeriodInBrazil } from "@openmonetis/shared/date-time";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import {
  DebtInstallmentPaymentInputSchema,
  type DebtOutput,
  DebtPaymentInputSchema,
} from "@openmonetis/validators/debts";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { Image } from "@unpic/react";
import { useId, useState } from "react";
import { FieldError } from "@/components/forms/field-error";
import { MobileDatePicker as DatePicker } from "@/components/forms/mobile-date-picker";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { MoneyValue } from "@/components/money-value";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { accountsQueryOptions } from "@/features/accounts/accounts.queries";
import { ExpenseCategorySelect } from "@/features/categories/components/expense-category-select";
import { paymentMethodIcons } from "@/features/transactions/transactions.presentation";
import { showInvalidFormToast } from "@/lib/form-feedback";
import { toast } from "@/lib/toast";
import { usePayDebtInstallmentMutation, usePayDebtMutation } from "../debts.mutations";
import {
  debtPaymentMethodLabels,
  formatDebtDate,
  getDebtErrorMessage,
} from "../debts.presentation";

type DebtInstallment = NonNullable<DebtOutput["nextInstallment"]>;

export function DebtPaymentDialog({
  categories,
  debt,
  installment,
  onOpenChange,
  open,
}: {
  categories: CategoryOutput[];
  debt: DebtOutput;
  /** Pays this agreement installment; without it the payment takes any amount. */
  installment: DebtInstallment | null;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const id = useId();
  const today = getCurrentDateInBrazil();
  const accountsQuery = useQuery(accountsQueryOptions(getCurrentPeriodInBrazil()));
  const accounts = (accountsQuery.data ?? []).filter((account) => !account.isArchived);
  const payMutation = usePayDebtMutation();
  const installmentMutation = usePayDebtInstallmentMutation();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm({
    defaultValues: {
      amount: String(debt.balance),
      date: today,
      accountId: "",
      paymentMethod: "pix" as DebtPaymentMethod,
      categoryId: debt.paymentCategoryId ?? "",
    },
    onSubmitInvalid: showInvalidFormToast,
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      const fields = {
        date: value.date,
        accountId: value.accountId || (accounts[0]?.id ?? ""),
        paymentMethod: value.paymentMethod,
        categoryId: debt.recordedAsExpense ? null : value.categoryId || null,
      };
      try {
        if (installment) {
          const parsed = DebtInstallmentPaymentInputSchema.safeParse(fields);
          if (!parsed.success) return showInvalidFormToast();
          await installmentMutation.mutateAsync({
            id: debt.id,
            installmentNumber: installment.number,
            input: parsed.data,
          });
          toast.success(
            installment.isDownPayment ? "Entrada paga" : `Parcela ${installment.number} paga`,
          );
        } else {
          const parsed = DebtPaymentInputSchema.safeParse({
            ...fields,
            amount: Number(value.amount),
          });
          if (!parsed.success) return showInvalidFormToast();
          await payMutation.mutateAsync({ id: debt.id, input: parsed.data });
          toast.success("Pagamento registrado");
        }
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
          <DialogTitle>
            {installment
              ? installment.isDownPayment
                ? "Pagar entrada"
                : `Pagar parcela ${installment.number} de ${debt.agreement?.installmentCount ?? installment.number}`
              : "Registrar pagamento"}
          </DialogTitle>
          <DialogDescription>
            {installment ? (
              <>
                {debt.name} · <MoneyValue amount={installment.amount} /> com vencimento em{" "}
                {formatDebtDate(installment.dueDate)}
              </>
            ) : (
              <>
                {debt.name} · saldo de <MoneyValue amount={debt.balance} />
              </>
            )}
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
          {installment ? null : (
            <form.Field
              name="amount"
              validators={{
                onSubmit: ({ value }) =>
                  Number(value) <= 0
                    ? "Informe um valor maior que zero."
                    : Number(value) > debt.balance
                      ? "O pagamento é maior que o saldo."
                      : undefined,
              }}
            >
              {(field) => (
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-amount`}>Valor pago</Label>
                  <CurrencyInput
                    aria-invalid={field.state.meta.errors.length > 0}
                    id={`${id}-amount`}
                    onBlur={field.handleBlur}
                    onValueChange={field.handleChange}
                    value={field.state.value}
                  />
                  <FieldError errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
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
                  <Label htmlFor={`${id}-date`}>Data do pagamento</Label>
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
            <form.Field name="paymentMethod">
              {(field) => (
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-method`}>Forma de pagamento</Label>
                  <Select
                    items={debtPaymentMethods.map((method) => ({
                      value: method,
                      label: <DebtPaymentMethodOption method={method} />,
                    }))}
                    onValueChange={(value) => value && field.handleChange(value)}
                    value={field.state.value}
                  >
                    <SelectTrigger className="w-full" id={`${id}-method`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {debtPaymentMethods.map((method) => (
                        <SelectItem key={method} value={method}>
                          <DebtPaymentMethodOption method={method} />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </form.Field>
          </div>
          <form.Field
            name="accountId"
            validators={{
              onSubmit: () => (accounts.length ? undefined : "Cadastre uma conta antes de pagar."),
            }}
          >
            {(field) => {
              const value = field.state.value || (accounts[0]?.id ?? "");
              return (
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-account`}>Conta de pagamento</Label>
                  <Select
                    disabled={accountsQuery.isLoading}
                    items={accounts.map((account) => ({
                      value: account.id,
                      label: <AccountOption logo={account.logo} name={account.name} />,
                    }))}
                    onValueChange={(next) => next && field.handleChange(next)}
                    value={value}
                  >
                    <SelectTrigger
                      aria-invalid={field.state.meta.errors.length > 0}
                      className="w-full"
                      id={`${id}-account`}
                    >
                      <SelectValue
                        placeholder={
                          accountsQuery.isLoading ? "Carregando…" : "Selecione uma conta"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {accounts.map((account) => (
                        <SelectItem key={account.id} value={account.id}>
                          <AccountOption logo={account.logo} name={account.name} />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={field.state.meta.errors} />
                </div>
              );
            }}
          </form.Field>
          {debt.recordedAsExpense ? (
            <p className="rounded-lg border bg-muted/40 px-3 py-2.5 text-muted-foreground text-sm">
              O gasto já está registrado. O pagamento só sai da conta e não conta de novo nos
              relatórios.
            </p>
          ) : (
            <form.Field
              name="categoryId"
              validators={{
                onSubmit: ({ value }) => (value ? undefined : "Escolha a categoria do pagamento."),
              }}
            >
              {(field) => (
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-category`}>Categoria</Label>
                  <ExpenseCategorySelect
                    categories={categories}
                    id={`${id}-category`}
                    invalid={field.state.meta.errors.length > 0}
                    onChange={field.handleChange}
                    value={field.state.value}
                  />
                  <FieldError errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>
          )}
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
                  {submitting ? "Salvando…" : "Pagar"}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DebtPaymentMethodOption({ method }: { method: DebtPaymentMethod }) {
  const Icon = paymentMethodIcons[method];
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{debtPaymentMethodLabels[method]}</span>
    </span>
  );
}

function AccountOption({ logo, name }: { logo: string | null; name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {logo ? (
        <Image
          alt=""
          className="size-5 rounded-full object-contain"
          height={20}
          layout="fixed"
          src={logo}
          width={20}
        />
      ) : (
        <span className="grid size-5 place-items-center rounded-full bg-muted font-medium text-2xs">
          {name.slice(0, 2).toLocaleUpperCase("pt-BR")}
        </span>
      )}
      <span className="truncate">{name}</span>
    </span>
  );
}
