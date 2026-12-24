import { getCurrentDateInBrazil } from "@openmonetis/shared/date-time";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import {
  CreateDebtInputSchema,
  type DebtOutput,
  UpdateDebtInputSchema,
} from "@openmonetis/validators/debts";
import { useForm } from "@tanstack/react-form";
import { useId, useState } from "react";
import { FieldError } from "@/components/forms/field-error";
import { MobileDatePicker as DatePicker } from "@/components/forms/mobile-date-picker";
import { MobileFormContent as DialogContent } from "@/components/forms/mobile-form-content";
import { MobileFormDialog as Dialog } from "@/components/forms/mobile-form-dialog";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ExpenseCategorySelect } from "@/features/categories/components/expense-category-select";
import { showInvalidFormToast } from "@/lib/form-feedback";
import { toast } from "@/lib/toast";
import { useCreateDebtMutation, useUpdateDebtMutation } from "../debts.mutations";
import { getDebtErrorMessage } from "../debts.presentation";

const recordedOptions = [
  {
    value: "no",
    label: "Ainda não está registrada",
    description: "Um acordo, multa ou cobrança antiga. Os pagamentos contam como despesa.",
  },
  {
    value: "yes",
    label: "Já está registrada como despesa",
    description:
      "Uma fatura de cartão não paga, com as compras já lançadas. Os pagamentos só saem da conta, sem contar de novo.",
  },
] as const;

export function DebtDialog({
  categories,
  debt,
  onOpenChange,
  open,
}: {
  categories: CategoryOutput[];
  debt: DebtOutput | null;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const id = useId();
  const today = getCurrentDateInBrazil();
  const editing = debt !== null;
  const createMutation = useCreateDebtMutation();
  const updateMutation = useUpdateDebtMutation();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm({
    defaultValues: {
      name: debt?.name ?? "",
      originalAmount: "",
      originalDueDate: "",
      currentBalance: "",
      recorded: "no" as "no" | "yes",
      paymentCategoryId: debt?.paymentCategoryId ?? "",
      note: debt?.note ?? "",
    },
    onSubmitInvalid: showInvalidFormToast,
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      const note = value.note.trim() || null;
      const recordedAsExpense = editing ? debt.recordedAsExpense : value.recorded === "yes";
      const paymentCategoryId = recordedAsExpense ? null : value.paymentCategoryId || null;
      try {
        if (editing) {
          const parsed = UpdateDebtInputSchema.safeParse({
            name: value.name,
            note,
            paymentCategoryId,
          });
          if (!parsed.success) return showInvalidFormToast();
          await updateMutation.mutateAsync({ id: debt.id, input: parsed.data });
          toast.success("Dívida atualizada");
        } else {
          const parsed = CreateDebtInputSchema.safeParse({
            name: value.name,
            originalAmount: Number(value.originalAmount),
            originalDueDate: value.originalDueDate,
            currentBalance: value.currentBalance ? Number(value.currentBalance) : undefined,
            recordedAsExpense,
            paymentCategoryId,
            note,
          });
          if (!parsed.success) return showInvalidFormToast();
          await createMutation.mutateAsync(parsed.data);
          toast.success("Dívida cadastrada");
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
          <DialogTitle>{editing ? "Editar dívida" : "Nova dívida"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Valores mudam pelo histórico: atualize o saldo, registre pagamentos ou renegocie."
              : "Registre uma dívida vencida. Ela não altera o saldo das contas até ser paga."}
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
          <form.Field
            name="name"
            validators={{
              onSubmit: ({ value }) => (value.trim() ? undefined : "Informe o credor."),
            }}
          >
            {(field) => (
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-name`}>Credor ou descrição</Label>
                <Input
                  aria-invalid={field.state.meta.errors.length > 0}
                  autoFocus={!editing}
                  id={`${id}-name`}
                  maxLength={120}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  placeholder="Ex.: Loja Centro, acordo com o banco"
                  value={field.state.value}
                />
                <FieldError errors={field.state.meta.errors} />
              </div>
            )}
          </form.Field>
          {editing ? null : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <form.Field
                  name="originalAmount"
                  validators={{
                    onSubmit: ({ value }) =>
                      Number(value) > 0 ? undefined : "Informe o valor original.",
                  }}
                >
                  {(field) => (
                    <div className="grid gap-1.5">
                      <Label htmlFor={`${id}-original`}>Valor original</Label>
                      <CurrencyInput
                        aria-invalid={field.state.meta.errors.length > 0}
                        id={`${id}-original`}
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
                  name="originalDueDate"
                  validators={{
                    onSubmit: ({ value }) =>
                      !value
                        ? "Informe o vencimento."
                        : value > today
                          ? "Use hoje ou uma data anterior."
                          : undefined,
                  }}
                >
                  {(field) => (
                    <div className="grid gap-1.5">
                      <Label htmlFor={`${id}-due`}>Vencimento original</Label>
                      <DatePicker
                        aria-invalid={field.state.meta.errors.length > 0}
                        id={`${id}-due`}
                        max={today}
                        onChange={field.handleChange}
                        value={field.state.value}
                      />
                      <FieldError errors={field.state.meta.errors} />
                    </div>
                  )}
                </form.Field>
              </div>
              <form.Field name="currentBalance">
                {(field) => (
                  <div className="grid gap-1.5">
                    <Label htmlFor={`${id}-balance`}>
                      Valor cobrado hoje{" "}
                      <span className="font-normal text-muted-foreground">(opcional)</span>
                    </Label>
                    <CurrencyInput
                      aria-describedby={`${id}-balance-hint`}
                      id={`${id}-balance`}
                      onValueChange={field.handleChange}
                      placeholder="Igual ao valor original"
                      value={field.state.value}
                    />
                    <p className="text-muted-foreground text-xs" id={`${id}-balance-hint`}>
                      A diferença para o valor original fica registrada como juros e correções.
                    </p>
                  </div>
                )}
              </form.Field>
              <form.Field name="recorded">
                {(field) => (
                  <fieldset className="grid gap-2">
                    <legend className="mb-2 font-medium text-sm">
                      O gasto já está registrado no OpenMonetis?
                    </legend>
                    <RadioGroup
                      className="grid gap-2"
                      onValueChange={(value) => field.handleChange(value as "no" | "yes")}
                      value={field.state.value}
                    >
                      {recordedOptions.map((option) => (
                        <Label
                          className="flex items-start gap-3 rounded-lg border p-3 font-normal has-data-checked:border-primary"
                          htmlFor={`${id}-recorded-${option.value}`}
                          key={option.value}
                        >
                          <RadioGroupItem
                            className="mt-0.5"
                            id={`${id}-recorded-${option.value}`}
                            value={option.value}
                          />
                          <span className="grid gap-0.5">
                            <span className="font-medium">{option.label}</span>
                            <span className="text-muted-foreground text-xs">
                              {option.description}
                            </span>
                          </span>
                        </Label>
                      ))}
                    </RadioGroup>
                  </fieldset>
                )}
              </form.Field>
            </>
          )}
          <form.Subscribe selector={(state) => state.values.recorded}>
            {(recorded) =>
              (editing ? !debt.recordedAsExpense : recorded === "no") ? (
                <form.Field
                  name="paymentCategoryId"
                  validators={{
                    onSubmit: ({ value, fieldApi }) =>
                      value ||
                      (editing
                        ? debt.recordedAsExpense
                        : fieldApi.form.getFieldValue("recorded") === "yes")
                        ? undefined
                        : "Escolha a categoria dos pagamentos.",
                  }}
                >
                  {(field) => (
                    <div className="grid gap-1.5">
                      <Label htmlFor={`${id}-category`}>Categoria dos pagamentos</Label>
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
              ) : null
            }
          </form.Subscribe>
          <form.Field name="note">
            {(field) => (
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-note`}>
                  Observação <span className="font-normal text-muted-foreground">(opcional)</span>
                </Label>
                <Input
                  id={`${id}-note`}
                  maxLength={240}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  value={field.state.value}
                />
              </div>
            )}
          </form.Field>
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
                  {submitting ? "Salvando…" : editing ? "Salvar" : "Cadastrar"}
                </Button>
              </div>
            )}
          </form.Subscribe>
        </form>
      </DialogContent>
    </Dialog>
  );
}
