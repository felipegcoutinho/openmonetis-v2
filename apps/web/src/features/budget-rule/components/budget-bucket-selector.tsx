import type { BudgetBucket } from "@openmonetis/domain/budget-rule";
import { Lightbulb, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { budgetBucketMeta, budgetBucketOptions } from "../budget-rule.presentation";
import { BudgetBucketIcon } from "./budget-bucket-badge";

/**
 * Optional single-choice 50/30/20 selector with non-binding category/account suggestion.
 * Uses a quiet concentric segmented track in forms and inline pills in compact triage rows.
 * Clicking an active option clears it so the classification always stays optional.
 */
export function BudgetBucketSelector({
  value,
  suggestedBucket = null,
  disabled = false,
  compact = false,
  showDescription = true,
  onChange,
}: {
  value: BudgetBucket | null;
  suggestedBucket?: BudgetBucket | null;
  disabled?: boolean;
  compact?: boolean;
  showDescription?: boolean;
  onChange: (next: BudgetBucket | null) => void;
}) {
  const selectedMeta = value ? budgetBucketMeta[value] : null;
  const suggestionMeta = !value && suggestedBucket ? budgetBucketMeta[suggestedBucket] : null;

  if (compact) {
    return (
      <fieldset
        aria-label="Classificação na regra 50/30/20"
        className="flex flex-wrap items-center gap-2 border-0 p-0"
      >
        {budgetBucketOptions.map((option) => {
          const selected = value === option.bucket;
          const isSuggested = !value && suggestedBucket === option.bucket;
          return (
            <button
              aria-pressed={selected}
              className={cn(
                "inline-flex min-h-8 items-center gap-1.5 rounded-lg border py-1 pr-2.5 pl-2 font-medium text-xs transition-[background-color,border-color,color,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50",
                selected
                  ? "shadow-xs"
                  : "border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
              data-hit-slop=""
              disabled={disabled}
              key={option.bucket}
              onClick={() => onChange(selected ? null : option.bucket)}
              style={
                selected
                  ? {
                      color: option.colorToken,
                      borderColor: `color-mix(in oklch, ${option.colorToken} 48%, transparent)`,
                      backgroundColor: `color-mix(in oklch, ${option.colorToken} 14%, transparent)`,
                    }
                  : isSuggested
                    ? {
                        borderColor: `color-mix(in oklch, ${option.colorToken} 38%, transparent)`,
                      }
                    : undefined
              }
              title={option.summary}
              type="button"
            >
              <BudgetBucketIcon active={selected} bucket={option.bucket} className="size-3.5" />
              <span>{option.shortLabel}</span>
            </button>
          );
        })}
      </fieldset>
    );
  }

  return (
    <div className="grid gap-1.5">
      <fieldset
        aria-label="Classificação na regra 50/30/20"
        className="grid grid-cols-3 gap-1 rounded-xl border border-border/80 bg-muted/25 p-1"
      >
        {budgetBucketOptions.map((option) => {
          const selected = value === option.bucket;
          return (
            <button
              aria-pressed={selected}
              className={cn(
                "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border py-1.5 pr-3 pl-2.5 font-medium text-xs transition-[background-color,border-color,color,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50",
                selected
                  ? "shadow-xs"
                  : "border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground",
              )}
              disabled={disabled}
              key={option.bucket}
              onClick={() => onChange(selected ? null : option.bucket)}
              style={
                selected
                  ? {
                      color: option.colorToken,
                      borderColor: `color-mix(in oklch, ${option.colorToken} 38%, transparent)`,
                      backgroundColor: `color-mix(in oklch, ${option.colorToken} 12%, transparent)`,
                    }
                  : undefined
              }
              title={option.summary}
              type="button"
            >
              <BudgetBucketIcon active={selected} bucket={option.bucket} className="size-3.5" />
              <span className="truncate">{option.label}</span>
            </button>
          );
        })}
      </fieldset>

      {showDescription ? (
        <div className="flex min-h-5 items-center justify-between gap-2 px-0.5 text-xs">
          {selectedMeta ? (
            <>
              <p className="min-w-0 truncate text-muted-foreground">{selectedMeta.summary}.</p>
              <button
                aria-label="Remover classificação da regra 50/30/20"
                className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-muted-foreground transition-colors duration-150 hover:bg-muted/70 hover:text-foreground active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50"
                disabled={disabled}
                onClick={() => onChange(null)}
                type="button"
              >
                <X aria-hidden="true" className="size-3" />
                <span>Limpar</span>
              </button>
            </>
          ) : suggestionMeta ? (
            <>
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-muted-foreground">
                <Lightbulb
                  aria-hidden="true"
                  className="size-3.5 shrink-0"
                  style={{ color: suggestionMeta.colorToken }}
                />
                <span className="truncate">
                  Sugestão:{" "}
                  <strong className="font-medium text-foreground">{suggestionMeta.label}</strong>
                </span>
              </span>
              <button
                className="shrink-0 font-medium underline-offset-2 transition-opacity duration-150 hover:underline active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50"
                disabled={disabled}
                onClick={() => onChange(suggestionMeta.bucket)}
                style={{ color: suggestionMeta.colorToken }}
                type="button"
              >
                Aplicar
              </button>
            </>
          ) : (
            <p className="text-muted-foreground/80">
              Opcional — clique em um pilar para classificar este lançamento.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
