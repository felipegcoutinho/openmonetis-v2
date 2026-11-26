import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrency } from "@/lib/money-presentation";
import type { ImportRowMatch } from "./transaction-import-screen.types";
import { formatDate } from "./transaction-import-screen-options";

const newTransactionValue = "new";

/**
 * Lets a statement row be a new transaction or one the user already registered. Choosing an
 * existing one keeps it as it is; the import only links it and settles it when still pending.
 */
export function RowResolutionSelect({
  disabled,
  match,
  onChange,
  settlesPending,
  value,
}: {
  disabled: boolean;
  /** Account imports settle a pending transaction they reconcile; card purchases have no settlement. */
  settlesPending: boolean;
  match: ImportRowMatch;
  onChange: (transactionId: string | null) => void;
  value: string | null;
}) {
  const selected = match.candidates.find((candidate) => candidate.transactionId === value);
  return (
    <Select
      disabled={disabled}
      onValueChange={(next) => onChange(next === newTransactionValue ? null : (next as string))}
      value={value ?? newTransactionValue}
    >
      <SelectTrigger aria-label="Situação do lançamento" className="h-8 w-full">
        <SelectValue>
          {selected ? `Conciliar com ${selected.name}` : "Importar como novo"}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={newTransactionValue}>Importar como novo</SelectItem>
        {match.candidates.map((candidate) => (
          <SelectItem key={candidate.transactionId} value={candidate.transactionId}>
            <span className="grid min-w-0 gap-0.5">
              <span className="truncate">Conciliar com {candidate.name}</span>
              <span className="text-muted-foreground text-xs">
                {formatDate(candidate.referenceDate)} ·{" "}
                {formatCurrency(
                  candidate.isSettled
                    ? (candidate.settledAmount ?? candidate.amount)
                    : candidate.amount,
                )}
                {candidate.isSettled
                  ? " · Efetivado"
                  : settlesPending
                    ? " · Pendente, será efetivado"
                    : null}
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
