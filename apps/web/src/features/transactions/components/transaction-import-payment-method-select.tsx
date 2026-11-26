import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { paymentMethodLabels } from "../transactions.presentation";
import {
  type AccountPaymentMethod,
  accountPaymentMethods,
} from "./transaction-import-screen-options";

export function RowPaymentMethodSelect({
  disabled,
  onChange,
  value,
}: {
  disabled: boolean;
  onChange: (method: AccountPaymentMethod) => void;
  value: AccountPaymentMethod;
}) {
  return (
    <Select
      disabled={disabled}
      onValueChange={(next) => onChange(next as AccountPaymentMethod)}
      value={value}
    >
      <SelectTrigger aria-label="Forma de pagamento" className="h-8 w-full">
        <SelectValue>{paymentMethodLabels[value]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {accountPaymentMethods.map((method) => (
          <SelectItem key={method} value={method}>
            {paymentMethodLabels[method]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
