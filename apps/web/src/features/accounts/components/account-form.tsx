import type {
  AccountOutput,
  CreateAccountInput,
  ReplaceAccountInput,
} from "@openmonetis/validators/accounts";
import {
  CreateAccountInputSchema,
  ReplaceAccountInputSchema,
} from "@openmonetis/validators/accounts";
import { useForm } from "@tanstack/react-form";
import { useId, useState } from "react";
import { FieldError } from "@/components/forms/field-error";
import { FormActions } from "@/components/forms/form-actions";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { LogoPicker } from "@/components/logo-picker";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { showInvalidFormToast } from "@/lib/form-feedback";
import { logoCatalog } from "@/lib/logo-catalog";
import { toast } from "@/lib/toast";
import { accountTypeOptions, getLogoDisplayName } from "../accounts.presentation";

export type AccountSubmission =
  | { account: null; onSubmit: (input: CreateAccountInput) => Promise<void> }
  | { account: AccountOutput; onSubmit: (input: ReplaceAccountInput) => Promise<void> };

type AccountFormProps = AccountSubmission & { onCancel: () => void };

type FormValues = {
  name: string;
  type: CreateAccountInput["type"];
  logo: string | null;
  note: string;
  excludeFromBalance: boolean;
  allowNegativeBalance: boolean;
  isArchived: boolean;
};

function getInitialValues(account?: AccountOutput | null): FormValues {
  return {
    name: account?.name ?? "",
    type: account?.type ?? "checking",
    logo: account?.logo ?? null,
    note: account?.note ?? "",
    excludeFromBalance: account?.excludeFromBalance ?? false,
    allowNegativeBalance: account?.allowNegativeBalance ?? false,
    isArchived: account?.isArchived ?? false,
  };
}

function validationMessage(result: { success: boolean }, message: string) {
  return result.success ? undefined : message;
}

export function AccountForm(props: AccountFormProps) {
  const { account, onCancel } = props;
  const idPrefix = useId();
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const isEditing = Boolean(account);
  const form = useForm({
    defaultValues: getInitialValues(account),
    onSubmitInvalid: showInvalidFormToast,
    onSubmit: async ({ value }) => {
      setSubmissionError(null);

      const baseInput = {
        name: value.name.trim(),
        type: value.type,
        logo: value.logo || null,
        note: value.note.trim() || null,
        excludeFromBalance: value.excludeFromBalance,
        allowNegativeBalance: value.allowNegativeBalance,
      };
      const submit = getAccountSubmit(props, baseInput, value.isArchived);

      if (!submit) {
        showInvalidFormToast();
        return;
      }

      try {
        await submit();
        toast.success(isEditing ? "Conta atualizada" : "Conta criada", {
          description: `${value.name.trim()} foi salva com sucesso.`,
        });
      } catch {
        const message = "Não foi possível salvar.";
        setSubmissionError(message);
        toast.error(message);
      }
    },
  });

  const fieldId = (name: string) => `${idPrefix}-${name}`;

  return (
    <form
      data-mobile-page-form
      className="grid gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void form.handleSubmit();
      }}
    >
      <form.Subscribe
        selector={(state) => ({ isDirty: !state.isDefaultValue, isSubmitting: state.isSubmitting })}
      >
        {(state) => <MobileFormState {...state} />}
      </form.Subscribe>
      <form.Field name="logo">
        {(field) => (
          <LogoPicker
            allowEmpty
            dialogTitle="Selecionar instituição"
            label="Instituição"
            onChange={(logo) => {
              const name = form.getFieldValue("name");
              const shouldUpdateName =
                !name.trim() || name === getLogoDisplayName(field.state.value);
              field.handleChange(logo);
              if (shouldUpdateName) form.setFieldValue("name", getLogoDisplayName(logo));
            }}
            options={logoCatalog}
            searchPlaceholder="Buscar banco, carteira ou corretora"
            value={field.state.value}
          />
        )}
      </form.Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <form.Field
          name="name"
          validators={{
            onBlur: ({ value }) =>
              validationMessage(
                CreateAccountInputSchema.shape.name.safeParse(value),
                "Informe o nome.",
              ),
          }}
        >
          {(field) => (
            <div className="grid gap-1.5">
              <Label htmlFor={fieldId(field.name)}>Nome</Label>
              <Input
                aria-invalid={!field.state.meta.isValid}
                id={fieldId(field.name)}
                maxLength={120}
                name={field.name}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                placeholder="Ex.: Nubank"
                value={field.state.value}
              />
              <FieldError errors={field.state.meta.errors} />
            </div>
          )}
        </form.Field>

        <form.Field name="type">
          {(field) => (
            <div className="grid gap-1.5">
              <Label htmlFor={fieldId(field.name)}>Tipo de conta</Label>
              <Select
                onValueChange={(type) => {
                  if (type) field.handleChange(type);
                }}
                value={field.state.value}
              >
                <SelectTrigger className="w-full" id={fieldId(field.name)}>
                  <SelectValue placeholder="Selecione o tipo">
                    {accountTypeOptions.find((option) => option.value === field.state.value)?.label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {accountTypeOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError errors={field.state.meta.errors} />
            </div>
          )}
        </form.Field>

        {isEditing ? (
          <form.Field name="isArchived">
            {(field) => (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor={fieldId(field.name)}>Status</Label>
                <Select
                  onValueChange={(status) => field.handleChange(status === "inactive")}
                  value={field.state.value ? "inactive" : "active"}
                >
                  <SelectTrigger className="w-full" id={fieldId(field.name)}>
                    <SelectValue>
                      <AccountStatusOption archived={field.state.value} />
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">
                      <AccountStatusOption archived={false} />
                    </SelectItem>
                    <SelectItem value="inactive">
                      <AccountStatusOption archived />
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </form.Field>
        ) : null}

        <form.Field
          name="note"
          validators={{
            onBlur: ({ value }) =>
              validationMessage(
                CreateAccountInputSchema.shape.note.safeParse(value || null),
                "Anotação inválida.",
              ),
          }}
        >
          {(field) => (
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={fieldId(field.name)}>Anotação</Label>
              <Textarea
                aria-invalid={!field.state.meta.isValid}
                id={fieldId(field.name)}
                maxLength={1000}
                name={field.name}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                placeholder="Informações adicionais sobre a conta"
                value={field.state.value}
              />
              <FieldError errors={field.state.meta.errors} />
            </div>
          )}
        </form.Field>
      </div>

      <div className="grid gap-3">
        <form.Field name="excludeFromBalance">
          {(field) => (
            <div className="flex items-center gap-2">
              <Checkbox
                checked={field.state.value}
                id={fieldId(field.name)}
                name={field.name}
                onBlur={field.handleBlur}
                onCheckedChange={(checked) => field.handleChange(checked === true)}
              />
              <Label
                className="cursor-pointer font-normal leading-tight"
                htmlFor={fieldId(field.name)}
              >
                Desconsiderar do saldo total (útil para contas de investimento ou reserva)
              </Label>
            </div>
          )}
        </form.Field>
        <form.Field name="allowNegativeBalance">
          {(field) => (
            <div className="flex items-start gap-2">
              <Checkbox
                aria-describedby={`${fieldId(field.name)}-description`}
                checked={field.state.value}
                id={fieldId(field.name)}
                name={field.name}
                onBlur={field.handleBlur}
                onCheckedChange={(checked) => field.handleChange(checked === true)}
              />
              <div className="grid gap-0.5">
                <Label
                  className="cursor-pointer font-normal leading-tight"
                  htmlFor={fieldId(field.name)}
                >
                  Permitir saldo negativo
                </Label>
                <p
                  className="text-muted-foreground text-xs"
                  id={`${fieldId(field.name)}-description`}
                >
                  Transferências podem deixar esta conta negativa, como no cheque especial.
                </p>
              </div>
            </div>
          )}
        </form.Field>
      </div>

      {submissionError ? (
        <p className="text-destructive text-sm" role="alert">
          {submissionError}
        </p>
      ) : null}

      <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
        {([canSubmit, isSubmitting]) => (
          <FormActions
            busy={isSubmitting}
            onCancel={onCancel}
            submitAriaDisabled={!canSubmit}
            submitLabel={isEditing ? "Atualizar" : "Salvar conta"}
          />
        )}
      </form.Subscribe>
    </form>
  );
}

function AccountStatusOption({ archived }: { archived: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${archived ? "bg-muted-foreground" : "bg-emerald-500"}`}
      />
      {archived ? "Inativa" : "Ativa"}
    </span>
  );
}

function getAccountSubmit(
  submission: AccountSubmission,
  baseInput: Omit<CreateAccountInput, "isArchived">,
  isArchived: boolean,
): (() => Promise<void>) | null {
  if (submission.account) {
    const result = ReplaceAccountInputSchema.safeParse({ ...baseInput, isArchived });
    return result.success ? () => submission.onSubmit(result.data) : null;
  }
  const result = CreateAccountInputSchema.safeParse(baseInput);
  return result.success ? () => submission.onSubmit(result.data) : null;
}
