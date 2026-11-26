import { ArrowDown } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useLogoColors } from "@/hooks/useLogoColors";
import type { useTransactionForm } from "../useTransactionForm";
import { AccountSelect } from "./transaction-account-select";
import { FieldShell } from "./transaction-field-shell";
import type { TransactionFormValues } from "./transaction-form.validation";

import { getTransactionFormErrorMessage } from "./transaction-form.validation";

export function TransactionTransferFields({
  values,
  activeAccounts,
  setRelatedAccountField,
  setRelatedRecord,
  form,
  isSubmitting,
}: {
  values: TransactionFormValues;
  activeAccounts: ReturnType<typeof useTransactionForm>["activeAccounts"];
  setRelatedAccountField: ReturnType<typeof useTransactionForm>["setRelatedAccountField"];
  setRelatedRecord: ReturnType<typeof useTransactionForm>["setRelatedRecord"];
  form: ReturnType<typeof useTransactionForm>["form"];
  isSubmitting: boolean;
}) {
  return (
    <div className="grid">
      <form.Field name="sourceAccountId">
        {(field) => (
          <TransferAccountCard
            logo={activeAccounts.find((account) => account.id === field.state.value)?.logo}
          >
            <FieldShell
              error={getTransactionFormErrorMessage("sourceAccountId", field.state.meta.errors)}
              label="Conta de origem"
            >
              <AccountSelect
                showBalance
                onCreate={() => {
                  setRelatedAccountField("sourceAccountId");
                  setRelatedRecord("account");
                }}
                accounts={activeAccounts.filter(
                  (account) => account.id !== values.destinationAccountId,
                )}
                disabled={isSubmitting}
                error={field.state.meta.errors.length > 0}
                onChange={field.handleChange}
                triggerClassName={transferAccountTriggerClassName}
                value={field.state.value}
              />
            </FieldShell>
          </TransferAccountCard>
        )}
      </form.Field>

      {/* The arrow overlaps both cards, joining origin and destination into one movement. */}
      <div aria-hidden="true" className="relative z-10 -my-2.5 flex justify-center">
        <span className="grid size-8 place-items-center rounded-full border bg-popover text-muted-foreground shadow-xs">
          <ArrowDown className="size-4" />
        </span>
      </div>

      <form.Field name="destinationAccountId">
        {(field) => (
          <TransferAccountCard
            logo={activeAccounts.find((account) => account.id === field.state.value)?.logo}
          >
            <FieldShell
              error={getTransactionFormErrorMessage(
                "destinationAccountId",
                field.state.meta.errors,
              )}
              label="Conta de destino"
            >
              <AccountSelect
                showBalance
                onCreate={() => {
                  setRelatedAccountField("destinationAccountId");
                  setRelatedRecord("account");
                }}
                accounts={activeAccounts.filter((account) => account.id !== values.sourceAccountId)}
                disabled={isSubmitting}
                error={field.state.meta.errors.length > 0}
                onChange={field.handleChange}
                triggerClassName={transferAccountTriggerClassName}
                value={field.state.value}
              />
            </FieldShell>
          </TransferAccountCard>
        )}
      </form.Field>

      {activeAccounts.find((account) => account.id === values.sourceAccountId)
        ?.allowNegativeBalance ? (
        <p className="mt-2 text-muted-foreground text-xs">
          Esta conta permite saldo negativo: a transferência é registrada mesmo sem saldo.
        </p>
      ) : null}
    </div>
  );
}

/** The select inside a tinted card stays a clear, clickable surface. */
const transferAccountTriggerClassName = "bg-popover shadow-none";

/**
 * Each side of the transfer is a card tinted with its account's logo color, so origin and
 * destination read as two different places at a glance. Without a logo it stays neutral.
 */
function TransferAccountCard({ children, logo }: { children: ReactNode; logo?: string | null }) {
  const colors = useLogoColors(logo);
  return (
    <div
      className="min-w-0 rounded-xl border border-[color-mix(in_oklab,var(--account-accent,var(--border))_35%,var(--border))] bg-[color-mix(in_oklab,var(--account-accent,var(--muted))_10%,var(--popover))] p-3 transition-colors duration-300 motion-reduce:transition-none"
      style={colors ? ({ "--account-accent": colors.backgroundColor } as CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}
