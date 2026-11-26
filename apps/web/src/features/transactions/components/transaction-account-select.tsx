import { Plus } from "lucide-react";

import { MobileRecordSelect } from "@/components/forms/mobile-record-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { MoneyValue } from "@/components/money-value";

import { SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { EntityOption } from "./transaction-entity-option";
import { FieldShellControl } from "./transaction-field-shell";
import type { AccountSelectProps } from "./transaction-form.types";
import { createValue, noneValue } from "./transaction-form-options";

export function AccountSelect({
  accounts,
  showBalance = false,
  triggerClassName,
  value,
  disabled,
  error,
  onChange,
  onCreate,
}: AccountSelectProps) {
  const option = (account: AccountSelectProps["accounts"][number] | undefined) => (
    <EntityOption
      aside={showBalance && account ? <AccountBalance amount={account.summary.balance} /> : null}
      entity={account}
    />
  );
  return (
    <MobileRecordSelect
      title="Conta"
      options={[
        { value: noneValue, label: "Selecione" },
        ...accounts.map((item) => ({
          value: item.id,
          label: item.name,
          content: option(item),
        })),
      ]}
      createOption={{ value: createValue, label: "Criar conta…" }}
      invalid={error}
      disabled={disabled}
      onValueChange={(nextValue) => {
        if (nextValue === createValue) {
          onCreate();
          return;
        }
        onChange(nextValue === noneValue || nextValue === null ? "" : nextValue);
      }}
      value={value || noneValue}
    >
      <FieldShellControl>
        <SelectTrigger className={cn("w-full", triggerClassName)} aria-invalid={error}>
          <SelectValue placeholder="Selecione">
            {option(accounts.find((account) => account.id === value))}
          </SelectValue>
        </SelectTrigger>
      </FieldShellControl>
      <SelectContent>
        <SelectItem value={noneValue}>Selecione</SelectItem>
        {accounts.map((account) => (
          <SelectItem key={account.id} value={account.id}>
            {option(account)}
          </SelectItem>
        ))}
        <SelectSeparator />
        <SelectItem value={createValue}>
          <Plus aria-hidden="true" className="size-4" />
          Criar conta…
        </SelectItem>
      </SelectContent>
    </MobileRecordSelect>
  );
}

function AccountBalance({ amount }: { amount: number }) {
  return (
    <MoneyValue
      amount={amount}
      className={amount < 0 ? "text-destructive text-xs" : "text-muted-foreground text-xs"}
    />
  );
}
