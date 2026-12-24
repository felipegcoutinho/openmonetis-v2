import { type DebtPaymentMethod, debtPaymentMethods } from "@openmonetis/domain/debts";
import { getCurrentDateInBrazil } from "@openmonetis/shared/date-time";
import {
  CreateBillPaymentInputSchema,
  type DashboardBill,
  type DashboardBillsOutput,
} from "@openmonetis/validators/bills";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { Image } from "@unpic/react";
import { useId, useState } from "react";
import { MobileDatePicker as DatePicker } from "@/components/forms/mobile-date-picker";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { PaymentSuccess } from "@/components/payment-success";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { categoriesQueryOptions } from "@/features/categories/categories.queries";
import { ExpenseCategorySelect } from "@/features/categories/components/expense-category-select";
import { debtPaymentMethodLabels, getDebtErrorMessage } from "@/features/debts/debts.presentation";
import { EstablishmentLogo } from "@/features/establishments/components/establishment-logo";
import { LateChargeFields } from "@/features/transactions/components/late-charge-fields";
import {
  getDefaultLateChargeCategoryId,
  getTransactionMutationErrorMessage,
  paymentMethodIcons,
} from "@/features/transactions/transactions.presentation";
import { formatCurrency } from "@/lib/money-presentation";
import { toast } from "@/lib/toast";
import { usePayBillMutation } from "../bills.mutations";
import { billDueLabel } from "../bills.presentation";

type BillAccount = DashboardBillsOutput["accounts"][number];

export function BillPaymentDialog({
  accounts,
  bill,
  onOpenChange,
  open,
}: {
  accounts: DashboardBillsOutput["accounts"];
  bill: DashboardBill | null;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const id = useId();
  const payment = usePayBillMutation();
  const categories = useQuery({ ...categoriesQueryOptions(), enabled: open }).data ?? [];
  const [paymentCompleted, setPaymentCompleted] = useState(false);
  const isDebtBill = Boolean(bill?.debtId);
  const needsDebtCategory = Boolean(
    isDebtBill && !bill?.debtRecordedAsExpense && !bill?.categoryName,
  );
  const preferredAccount =
    accounts.find((account) => account.id === bill?.accountId) ?? accounts[0];
  const form = useForm({
    defaultValues: {
      accountId: preferredAccount?.id ?? "",
      paidAt: currentLocalDate(),
      amount: String(bill?.amount ?? ""),
      paymentMethod: "pix" as DebtPaymentMethod,
      categoryId: "",
      lateChargeAmount: "",
      lateChargeCategoryId: "",
    },
    onSubmit: async ({ value }) => {
      if (!bill) return;
      if (needsDebtCategory && !value.categoryId) {
        toast.error("Escolha a categoria do pagamento");
        return;
      }
      const {
        lateChargeAmount,
        lateChargeCategoryId,
        paymentMethod,
        categoryId,
        ...paymentValues
      } = value;
      const parsed = CreateBillPaymentInputSchema.safeParse({
        ...paymentValues,
        amount: isDebtBill ? bill.amount : Number(value.amount),
        billId: bill.id,
        ...(isDebtBill ? { paymentMethod } : {}),
        ...(needsDebtCategory ? { categoryId: categoryId || null } : {}),
        lateCharge:
          !isDebtBill && Number(lateChargeAmount) > 0
            ? {
                amount: Number(lateChargeAmount),
                categoryId: lateChargeCategoryId || getDefaultLateChargeCategoryId(categories),
              }
            : undefined,
      });
      if (!parsed.success) {
        toast.error("Revise os dados do pagamento", {
          description: "Informe uma conta, uma data válida e um valor maior que zero.",
        });
        return;
      }
      try {
        await payment.mutateAsync({ period: bill.period, input: parsed.data });
        setPaymentCompleted(true);
      } catch (error) {
        toast.error("Não foi possível registrar o pagamento", {
          description: isDebtBill
            ? getDebtErrorMessage(error)
            : getTransactionMutationErrorMessage(error),
        });
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (payment.isPending) return;
        if (!next) setPaymentCompleted(false);
        onOpenChange(next);
      }}
    >
      <DialogContent guarded mobileLayout="sheet" className="gap-4">
        {paymentCompleted ? (
          <PaymentSuccess
            celebrate
            description="O pagamento foi registrado. O lançamento aparece como pago no histórico."
            onClose={() => {
              setPaymentCompleted(false);
              onOpenChange(false);
            }}
            title="Pagamento registrado"
          />
        ) : (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3">
                {bill ? (
                  <EstablishmentLogo categoryIcon={bill.categoryIcon} name={bill.name} size={40} />
                ) : null}
                <div className="min-w-0">
                  <DialogTitle>Registrar pagamento</DialogTitle>
                  <DialogDescription className="mt-0.5">
                    {bill
                      ? `${bill.name}. Informe a conta e a data do pagamento já realizado.`
                      : "Informe os dados do pagamento já realizado."}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            {bill ? (
              <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/40 px-4 py-3">
                <div>
                  <p className="text-muted-foreground text-xs">Valor previsto</p>
                  <p className="mt-0.5 font-semibold text-lg">{formatCurrency(bill.amount)}</p>
                </div>
                <p className="text-right text-muted-foreground text-sm">
                  {billDueLabel(bill.dueDate)}
                </p>
              </div>
            ) : null}

            <form
              data-mobile-page-form
              className="grid gap-4"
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
              <form.Field name="accountId">
                {(field) => (
                  <div className="grid gap-2">
                    <Label htmlFor={`${id}-account`}>Conta de pagamento</Label>
                    <Select
                      disabled={payment.isPending}
                      items={accounts.map((account) => ({
                        value: account.id,
                        label: <AccountOption account={account} />,
                      }))}
                      value={field.state.value}
                      onValueChange={(value) => value && field.handleChange(value)}
                    >
                      <SelectTrigger
                        aria-invalid={accounts.length === 0}
                        className="w-full"
                        id={`${id}-account`}
                      >
                        <SelectValue placeholder="Selecione uma conta" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts.map((account) => (
                          <SelectItem key={account.id} value={account.id}>
                            <AccountOption account={account} />
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {accounts.length === 0 ? (
                      <p className="text-destructive text-xs" role="alert">
                        Cadastre uma conta antes de registrar o pagamento.
                      </p>
                    ) : null}
                  </div>
                )}
              </form.Field>

              {isDebtBill ? (
                <form.Field name="paymentMethod">
                  {(field) => (
                    <div className="grid gap-2">
                      <Label htmlFor={`${id}-method`}>Forma de pagamento</Label>
                      <Select
                        disabled={payment.isPending}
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
              ) : (
                <form.Field name="amount">
                  {(field) => (
                    <div className="grid gap-2">
                      <Label htmlFor={`${id}-amount`}>Valor da conta</Label>
                      <CurrencyInput
                        id={`${id}-amount`}
                        value={field.state.value}
                        onValueChange={field.handleChange}
                      />
                      {bill && bill.people.length > 1 ? (
                        <p className="text-muted-foreground text-xs">
                          Diferenças serão distribuídas proporcionalmente entre as pessoas.
                        </p>
                      ) : null}
                    </div>
                  )}
                </form.Field>
              )}
              {needsDebtCategory ? (
                <form.Field name="categoryId">
                  {(field) => (
                    <div className="grid gap-2">
                      <Label htmlFor={`${id}-category`}>Categoria</Label>
                      <ExpenseCategorySelect
                        categories={categories}
                        id={`${id}-category`}
                        invalid={!field.state.value}
                        onChange={field.handleChange}
                        value={field.state.value}
                      />
                    </div>
                  )}
                </form.Field>
              ) : null}
              <form.Field name="paidAt">
                {(field) => (
                  <div className="grid gap-2">
                    <Label htmlFor={`${id}-paid-at`}>Data do pagamento</Label>
                    <DatePicker
                      aria-invalid={field.state.value > currentLocalDate()}
                      disabled={payment.isPending}
                      id={`${id}-paid-at`}
                      onChange={field.handleChange}
                      value={field.state.value}
                      max={currentLocalDate()}
                    />
                    {field.state.value > currentLocalDate() ? (
                      <p className="text-destructive text-xs" role="alert">
                        A data não pode estar no futuro.
                      </p>
                    ) : null}
                  </div>
                )}
              </form.Field>

              {bill && !isDebtBill ? (
                <form.Subscribe
                  selector={(state) => ({
                    amount: state.values.amount,
                    paidAt: state.values.paidAt,
                  })}
                >
                  {(state) => (
                    <form.Field name="lateChargeAmount">
                      {(amountField) => (
                        <form.Field name="lateChargeCategoryId">
                          {(categoryField) => (
                            <LateChargeFields
                              amount={amountField.state.value}
                              billAmount={state.amount}
                              categories={categories}
                              categoryId={categoryField.state.value}
                              disabled={payment.isPending}
                              dueDate={bill.dueDate}
                              onAmountChange={amountField.handleChange}
                              onCategoryChange={categoryField.handleChange}
                              paidAt={state.paidAt}
                            />
                          )}
                        </form.Field>
                      )}
                    </form.Field>
                  )}
                </form.Subscribe>
              ) : null}

              <DialogFooter>
                <Button
                  data-mobile-cancel
                  disabled={payment.isPending}
                  onClick={() => onOpenChange(false)}
                  type="button"
                  variant="outline"
                >
                  Cancelar
                </Button>
                <form.Subscribe selector={(state) => state.values}>
                  {(values) => (
                    <Button
                      disabled={
                        payment.isPending ||
                        !bill ||
                        !values.accountId ||
                        !values.paidAt ||
                        values.paidAt > currentLocalDate()
                      }
                      type="submit"
                    >
                      {payment.isPending ? "Registrando…" : "Registrar pagamento"}
                    </Button>
                  )}
                </form.Subscribe>
              </DialogFooter>
            </form>
          </>
        )}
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

function AccountOption({ account }: { account: BillAccount }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {account.logo ? (
        <Image
          alt=""
          className="size-5 rounded-full object-contain"
          height={20}
          layout="fixed"
          src={account.logo}
          width={20}
        />
      ) : (
        <span className="grid size-5 place-items-center rounded-full bg-muted font-medium text-2xs">
          {account.name.slice(0, 2).toLocaleUpperCase("pt-BR")}
        </span>
      )}
      <span className="truncate">{account.name}</span>
    </span>
  );
}

function currentLocalDate() {
  return getCurrentDateInBrazil();
}
