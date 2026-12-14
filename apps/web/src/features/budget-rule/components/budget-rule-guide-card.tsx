import type { BudgetRuleTargets } from "@openmonetis/domain/budget-rule";
import { BookOpenText, ChevronDown, CircleDashed, Wallet } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { budgetBucketOptions, formatBudgetRuleRuleTitle } from "../budget-rule.presentation";
import { BudgetBucketIcon } from "./budget-bucket-badge";

/**
 * Collapsible visual guide explaining each pillar of the 50/30/20 rule,
 * its color coding, examples, and how optional classification + explicit savings work.
 */
export function BudgetRuleGuideCard({
  targets,
  defaultOpen = false,
}: {
  targets: BudgetRuleTargets;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const ruleLabel = formatBudgetRuleRuleTitle(targets);
  const targetByBucket = {
    needs: targets.needsPercentage,
    wants: targets.wantsPercentage,
    savings: targets.savingsPercentage,
  };

  return (
    <section
      aria-label="Como funciona a regra 50/30/20"
      className="min-w-0 overflow-hidden rounded-2xl border bg-card transition-colors duration-150"
    >
      <button
        aria-expanded={open}
        className="flex min-h-12 w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors duration-150 hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-5 sm:py-3.5"
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground">
            <BookOpenText aria-hidden="true" className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block font-semibold text-sm text-balance">
              Entenda a regra <span className="tabular-nums">{ruleLabel}</span> e o que significa
              cada cor
            </span>
            <span className="block text-pretty text-muted-foreground text-xs">
              A classificação é opcional e vale apenas para a sua parte nos lançamentos — marque só
              o que quiser acompanhar.
            </span>
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>

      <div
        aria-hidden={!open}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="overflow-hidden">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3.5 border-t px-3.5 py-3.5 sm:gap-4 sm:px-5 sm:py-4">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-3">
              {budgetBucketOptions.map((item) => {
                const targetPct = targetByBucket[item.bucket];
                return (
                  <div
                    className="grid min-w-0 gap-2 rounded-xl border p-3.5 sm:p-4"
                    key={item.bucket}
                    style={{
                      borderColor: `color-mix(in oklch, ${item.colorToken} 30%, transparent)`,
                      backgroundColor: `color-mix(in oklch, ${item.colorToken} 6%, transparent)`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 font-semibold text-sm"
                        style={{ color: item.colorToken }}
                      >
                        <BudgetBucketIcon active bucket={item.bucket} className="size-4" />
                        <span>{item.label}</span>
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5 font-semibold text-xs tabular-nums"
                        style={{
                          color: item.colorToken,
                          backgroundColor: `color-mix(in oklch, ${item.colorToken} 14%, transparent)`,
                        }}
                      >
                        {item.ruleDirection === "limit"
                          ? `até ${targetPct}%`
                          : `meta ${targetPct}%`}
                      </span>
                    </div>
                    <p className="text-pretty text-foreground/90 text-xs leading-relaxed">
                      {item.description}
                    </p>
                    <p className="text-pretty text-muted-foreground text-xs">
                      <strong className="font-medium text-foreground/80">Exemplos:</strong>{" "}
                      {item.examples}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-2.5 rounded-xl bg-muted/40 p-3.5 text-muted-foreground text-xs sm:grid-cols-2">
              <div className="flex items-start gap-2">
                <CircleDashed aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p className="text-pretty leading-relaxed">
                  <strong className="font-medium text-foreground">Não classificados:</strong>{" "}
                  despesas do mês que ainda estão sem marcação. Como o selo é opcional, elas ficam
                  separadas para não distorcer os percentuais.
                </p>
              </div>
              <div className="flex items-start gap-2">
                <Wallet aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <p className="text-pretty leading-relaxed">
                  <strong className="font-medium text-foreground">Saldo não alocado:</strong>{" "}
                  receita que sobrou no mês e ainda não foi gasta nem marcada como Poupança. Apenas
                  lançamentos e transferências marcados como{" "}
                  <strong className="font-medium text-foreground">Poupança</strong> entram nos{" "}
                  <span className="tabular-nums">{targets.savingsPercentage}%</span>.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
