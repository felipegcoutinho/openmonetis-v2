import type { ComponentProps } from "react";
import { usePrivacyMode } from "@/components/privacy-provider";
import { cn } from "@/lib/utils";

const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

type MoneyValueProps = Omit<ComponentProps<"span">, "children"> & {
  amount: number;
  /**
   * Digits roll vertically to the new value when the amount changes, e.g. headline figures as the
   * month changes. Keep it for a few prominent values: in lists the motion would only add noise.
   */
  rolling?: boolean;
  showPositiveSign?: boolean;
};

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
const DIGIT_PATTERN = /\d/;

/** One digit drawn as a 0–9 column behind a one-line window; changing it slides the column. */
function RollingDigit({ digit }: { digit: number }) {
  return (
    <span className="inline-block h-[1lh] overflow-hidden">
      <span
        className="flex flex-col transition-[translate] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
        style={{ translate: `0 ${-digit}lh` }}
      >
        {DIGITS.map((value) => (
          <span key={value}>{value}</span>
        ))}
      </span>
    </span>
  );
}

/**
 * Keys count from the right, so units stay paired with units when the value grows a digit and
 * each position rolls from its old digit to its new one. The first render never rolls.
 */
function RollingText({ text }: { text: string }) {
  const characters = [...text];
  return (
    <span aria-hidden="true" className="inline-flex">
      {characters.map((character, index) => {
        const position = characters.length - index;
        return DIGIT_PATTERN.test(character) ? (
          <RollingDigit digit={Number(character)} key={`digit-${position}`} />
        ) : (
          <span className="whitespace-pre" key={`text-${position}`}>
            {character}
          </span>
        );
      })}
    </span>
  );
}

export function MoneyValue({
  amount,
  className,
  rolling = false,
  showPositiveSign = false,
  ...props
}: MoneyValueProps) {
  const { isPrivacyModeEnabled } = usePrivacyMode();
  const formattedValue = currencyFormatter.format(amount);
  const displayValue = showPositiveSign && amount > 0 ? `+${formattedValue}` : formattedValue;

  return (
    <span
      aria-label={isPrivacyModeEnabled ? "Valor oculto" : displayValue}
      className={cn(
        "inline-flex font-sans tabular-nums transition-[filter] duration-200",
        isPrivacyModeEnabled && "blur-md select-none hover:blur-none",
        className,
      )}
      data-privacy={isPrivacyModeEnabled ? "hidden" : undefined}
      role="img"
      title={isPrivacyModeEnabled ? "Valor oculto. Passe o cursor para revelar." : undefined}
      {...props}
    >
      {rolling ? <RollingText text={displayValue} /> : displayValue}
    </span>
  );
}
