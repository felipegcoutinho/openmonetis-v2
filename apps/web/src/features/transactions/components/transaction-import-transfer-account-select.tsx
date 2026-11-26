import type { ImportTransferDirection } from "@openmonetis/domain/transactions";
import type { AccountOutput } from "@openmonetis/validators/accounts";
import { Image } from "@unpic/react";
import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const directionLabels: Record<ImportTransferDirection, string> = {
  outgoing: "Para",
  incoming: "De",
};

/**
 * Other account of a transfer row. A debit on the statement goes to it ("Para"); a credit comes
 * from it ("De").
 */
export function RowTransferAccountSelect({
  accounts,
  direction,
  disabled,
  onChange,
  value,
}: {
  accounts: AccountOutput[];
  direction: ImportTransferDirection;
  disabled: boolean;
  onChange: (accountId: string) => void;
  value: string;
}) {
  const selectedAccount = accounts.find((account) => account.id === value);
  const label = directionLabels[direction];
  return (
    <Select
      disabled={disabled || !accounts.length}
      onValueChange={(next) => onChange(next as string)}
      value={value || null}
    >
      <SelectTrigger
        aria-label={direction === "outgoing" ? "Conta de destino" : "Conta de origem"}
        className="h-8 w-full"
      >
        <SelectValue placeholder={accounts.length ? `${label}: conta` : "Nenhuma outra conta"}>
          {selectedAccount ? (
            <AccountOption account={selectedAccount} prefix={`${label}:`} />
          ) : null}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {accounts.map((account) => (
          <SelectItem key={account.id} value={account.id}>
            <AccountOption account={account} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function AccountOption({ account, prefix }: { account: AccountOutput; prefix?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {account.logo ? (
        <Image
          alt=""
          className="size-5 shrink-0 rounded-full object-contain"
          height={20}
          layout="fixed"
          src={account.logo}
          width={20}
        />
      ) : (
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-muted font-medium text-2xs text-muted-foreground">
          {account.name.slice(0, 1).toLocaleUpperCase("pt-BR")}
        </span>
      )}
      <span className="truncate">
        {prefix ? <span className="text-muted-foreground">{prefix} </span> : null}
        {account.name}
      </span>
    </span>
  );
}
