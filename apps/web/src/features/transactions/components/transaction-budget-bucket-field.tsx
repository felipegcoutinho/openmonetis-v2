import { suggestBudgetBucket } from "@openmonetis/domain/budget-rule";
import type { AccountOutput } from "@openmonetis/validators/accounts";
import type { CategoryOutput } from "@openmonetis/validators/categories";
import type { PersonOutput } from "@openmonetis/validators/people";
import { InfoTip } from "@/components/info-tip";
import { BudgetBucketSelector } from "@/features/budget-rule/components/budget-bucket-selector";
import type { useTransactionForm } from "../useTransactionForm";
import { FieldShell } from "./transaction-field-shell";
import {
  getTransactionFormErrorMessage,
  type TransactionFormValues,
} from "./transaction-form.validation";

export function TransactionBudgetBucketField({
  form,
  values,
  categories,
  accounts,
  people,
  disabled,
}: {
  form: ReturnType<typeof useTransactionForm>["form"];
  values: TransactionFormValues;
  categories: CategoryOutput[];
  accounts: AccountOutput[];
  people: PersonOutput[];
  disabled: boolean;
}) {
  if (values.type === "income") return null;

  const adminPersonId = people.find((person) => person.role === "admin")?.id;
  const includesAdmin =
    values.type === "transfer" ||
    !adminPersonId ||
    (values.splitShares.length > 0
      ? values.splitShares.some((share) => share.personId === adminPersonId)
      : values.personId === adminPersonId);
  if (!includesAdmin) return null;

  const selectedCategory = categories.find((category) => category.id === values.categoryId);
  const parentCategory = selectedCategory?.parentId
    ? categories.find((category) => category.id === selectedCategory.parentId)
    : undefined;
  const destinationAccount = accounts.find((account) => account.id === values.destinationAccountId);
  const suggestedBucket = suggestBudgetBucket({
    type: values.type,
    categoryName: selectedCategory?.name ?? null,
    parentCategoryName: parentCategory?.name ?? null,
    destinationAccountType: destinationAccount?.type ?? null,
  });

  return (
    <form.Field name="budgetBucket">
      {(field) => (
        <FieldShell
          error={getTransactionFormErrorMessage("budgetBucket", field.state.meta.errors)}
          label={
            <span className="inline-flex items-center gap-1.5">
              <span>Regra 50/30/20</span>
              <span className="font-normal text-muted-foreground text-xs">(opcional)</span>
              <InfoTip label="Entenda a classificação da regra 50/30/20">
                Classificação opcional de escolha única para acompanhar o seu equilíbrio no mês:
                Essenciais (necessidades básicas), Desejos (estilo de vida) ou Poupança (reservas,
                investimentos e dívidas).
              </InfoTip>
            </span>
          }
        >
          <BudgetBucketSelector
            disabled={disabled}
            onChange={field.handleChange}
            suggestedBucket={suggestedBucket}
            value={field.state.value}
          />
        </FieldShell>
      )}
    </form.Field>
  );
}
