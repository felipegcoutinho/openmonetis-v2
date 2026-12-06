import type { AccountOutput } from "@openmonetis/validators/accounts";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import type { PersonOutput } from "@openmonetis/validators/people";
import { ChevronDown } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { BudgetBucketBadge } from "@/features/budget-rule/components/budget-bucket-badge";
import type { useTransactionForm } from "../useTransactionForm";
import { TransactionAttachmentsField } from "./transaction-attachments-field";
import { TransactionBudgetBucketField } from "./transaction-budget-bucket-field";
import { FieldShell, FieldShellControl } from "./transaction-field-shell";
import type { TransactionFormProps } from "./transaction-form.types";
import {
  getTransactionFormErrorMessage,
  type TransactionFormValues,
} from "./transaction-form.validation";
import { TransactionTagsField } from "./transaction-tags-field";

export function TransactionAdvancedFields({
  accounts,
  categories,
  people,
  pendingFiles,
  setPendingFiles,
  isAdvancedOpen,
  setIsAdvancedOpen,
  form,
  transaction,
  onAttachmentBusyChange,
  mode,
  values,
  isSubmitting,
}: {
  accounts: AccountOutput[];
  categories: CategoryOutput[];
  people: PersonOutput[];
  pendingFiles: ReturnType<typeof useTransactionForm>["pendingFiles"];
  setPendingFiles: ReturnType<typeof useTransactionForm>["setPendingFiles"];
  isAdvancedOpen: ReturnType<typeof useTransactionForm>["isAdvancedOpen"];
  setIsAdvancedOpen: ReturnType<typeof useTransactionForm>["setIsAdvancedOpen"];
  form: ReturnType<typeof useTransactionForm>["form"];
  transaction: TransactionFormProps["transaction"];
  onAttachmentBusyChange: TransactionFormProps["onAttachmentBusyChange"];
  mode: "create" | "edit" | "copy";
  values: TransactionFormValues;
  isSubmitting: boolean;
}) {
  const adminPersonId = people.find((person) => person.role === "admin")?.id;
  const showBudgetRule =
    values.type !== "income" &&
    (values.type === "transfer" ||
      !adminPersonId ||
      values.personId === adminPersonId ||
      values.splitShares.some((share) => share.personId === adminPersonId));

  return (
    <details
      className="group"
      onToggle={(event) => setIsAdvancedOpen(event.currentTarget.open)}
      open={isAdvancedOpen}
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-muted-foreground text-sm transition-colors hover:text-foreground">
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 transition-transform group-open:rotate-180"
        />
        <span>
          {showBudgetRule
            ? "Regra 50/30/20, etiquetas, anotações e anexos"
            : "Etiquetas, anotações e anexos"}
        </span>
        {showBudgetRule && values.budgetBucket ? (
          <BudgetBucketBadge bucket={values.budgetBucket} compact />
        ) : null}
        {pendingFiles.length ? (
          <span className="rounded-full bg-brand/10 px-2 py-0.5 font-medium text-brand-strong text-xs">
            {pendingFiles.length} {pendingFiles.length === 1 ? "anexo" : "anexos"}
          </span>
        ) : null}
      </summary>

      <div className="mt-4 grid gap-4">
        <TransactionBudgetBucketField
          accounts={accounts}
          categories={categories}
          disabled={isSubmitting}
          form={form}
          people={people}
          values={values}
        />
        <TransactionTagsField form={form} disabled={isSubmitting} />
        <form.Field name="note">
          {(field) => (
            <FieldShell
              error={getTransactionFormErrorMessage("note", field.state.meta.errors)}
              label="Observação"
            >
              <FieldShellControl>
                <Textarea
                  aria-invalid={field.state.meta.errors.length > 0}
                  disabled={isSubmitting}
                  maxLength={1000}
                  onChange={(event) => field.handleChange(event.target.value)}
                  placeholder="Adicione observações sobre o lançamento"
                  rows={1}
                  value={field.state.value}
                />
              </FieldShellControl>
            </FieldShell>
          )}
        </form.Field>
        <TransactionAttachmentsField
          pendingFiles={pendingFiles}
          setPendingFiles={setPendingFiles}
          transaction={transaction}
          onAttachmentBusyChange={onAttachmentBusyChange}
          mode={mode}
          values={values}
          isSubmitting={isSubmitting}
          onAttachmentAdded={() => setIsAdvancedOpen(true)}
        />
      </div>
    </details>
  );
}
