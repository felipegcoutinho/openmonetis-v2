import type { BudgetBucket } from "@openmonetis/domain/budget-rule";
import type { BudgetRuleBucketSummaryOutput } from "@openmonetis/validators/budget-rule";
import { InfoTip } from "@/components/info-tip";
import { MoneyValue } from "@/components/money-value";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  budgetBucketMeta,
  formatBudgetRuleCount,
  formatBudgetRulePercentage,
  getBudgetBucketProgressWidth,
  getBudgetBucketStatusLabel,
  getBudgetBucketStatusToneClassName,
} from "../budget-rule.presentation";
import { BudgetBucketIcon } from "./budget-bucket-badge";

/**
 * The three primary cards (Essenciais, Desejos, Poupança) with concentric radii,
 * theme color tokens, tabular figures, progress bars, and clear human status copy.
 */
export function BudgetRulePillarCards({
  buckets,
  activeFilter,
  onSelectBucket,
}: {
  buckets: BudgetRuleBucketSummaryOutput[];
  activeFilter: BudgetBucket | "all" | "unclassified" | "income";
  onSelectBucket: (bucket: BudgetBucket) => void;
}) {
  return (
    <section
      aria-label="Pilares da regra"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3.5 sm:gap-4 md:grid-cols-3"
    >
      {buckets.map((summary) => {
        const meta = budgetBucketMeta[summary.bucket];
        const progressWidth = getBudgetBucketProgressWidth(
          summary.actualPercentage,
          summary.targetPercentage,
        );
        const isOverLimit = summary.bucket !== "savings" && summary.status === "overTarget";
        const isSelected = activeFilter === summary.bucket;

        return (
          <article
            className={cn(
              "group flex min-w-0 flex-col gap-3.5 rounded-2xl border bg-card p-4 transition-[border-color,background-color,box-shadow] duration-150 ease-out sm:gap-4 sm:p-5",
              isSelected && "ring-1",
            )}
            key={summary.bucket}
            style={
              isSelected
                ? {
                    borderColor: `color-mix(in oklch, ${meta.colorToken} 55%, transparent)`,
                    boxShadow: `0 0 0 1px color-mix(in oklch, ${meta.colorToken} 24%, transparent)`,
                  }
                : undefined
            }
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-xl"
                  style={{
                    color: meta.colorToken,
                    backgroundColor: `color-mix(in oklch, ${meta.colorToken} 13%, transparent)`,
                  }}
                >
                  <BudgetBucketIcon
                    active={isSelected}
                    bucket={summary.bucket}
                    className="size-5"
                  />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="truncate font-semibold text-base text-balance">{meta.label}</h2>
                    <InfoTip label={`Sobre ${meta.label}`}>
                      <div className="grid gap-1.5">
                        <p className="font-medium text-foreground">{meta.label}</p>
                        <p className="text-muted-foreground">{meta.description}</p>
                        <p className="text-muted-foreground text-xs">
                          <strong className="font-medium text-foreground">Exemplos:</strong>{" "}
                          {meta.examples}
                        </p>
                      </div>
                    </InfoTip>
                  </div>
                  <p className="line-clamp-2 text-muted-foreground text-xs leading-snug sm:truncate">
                    {meta.summary}
                  </p>
                </div>
              </div>

              <span
                className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-semibold text-xs tabular-nums"
                style={{
                  color: meta.colorToken,
                  backgroundColor: `color-mix(in oklch, ${meta.colorToken} 12%, transparent)`,
                }}
              >
                {meta.ruleDirection === "limit" ? "Limite" : "Meta"} {summary.targetPercentage}%
              </span>
            </div>

            <div className="grid gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-bold text-3xl tabular-nums tracking-tight">
                  {formatBudgetRulePercentage(summary.actualPercentage)}
                </span>
                <span
                  className={cn(
                    "font-medium text-xs",
                    getBudgetBucketStatusToneClassName(summary.bucket, summary.status),
                  )}
                >
                  {getBudgetBucketStatusLabel(summary.bucket, summary.status)}
                </span>
              </div>

              <Progress
                aria-label={`${meta.label}: ${formatBudgetRulePercentage(summary.actualPercentage)} de ${summary.targetPercentage}%`}
                indicatorClassName={isOverLimit ? "bg-destructive" : meta.indicatorClassName}
                trackClassName={cn(isOverLimit && "bg-destructive/20")}
                value={progressWidth}
              />
            </div>

            <dl className="grid gap-1.5 border-t pt-3 text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted-foreground">Realizado no mês</dt>
                <dd className="font-semibold text-foreground tabular-nums">
                  <MoneyValue amount={summary.actualAmount} />
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted-foreground">
                  {meta.ruleDirection === "limit" ? "Ideal até" : "Meta ideal"}{" "}
                  <span className="tabular-nums">({summary.targetPercentage}%)</span>
                </dt>
                <dd className="text-muted-foreground tabular-nums">
                  <MoneyValue amount={summary.targetAmount} />
                </dd>
              </div>
              {summary.status !== "noIncome" ? (
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-muted-foreground">
                    {summary.bucket === "savings"
                      ? summary.differenceAmount >= 0
                        ? "Acima da meta"
                        : "Falta para a meta"
                      : summary.differenceAmount >= 0
                        ? "Folga restante"
                        : "Acima do limite"}
                  </dt>
                  <dd
                    className={cn(
                      "font-medium tabular-nums",
                      summary.differenceAmount < 0 ? "text-destructive" : "text-success",
                    )}
                  >
                    <MoneyValue amount={Math.abs(summary.differenceAmount)} />
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3 text-xs">
              <span className="text-muted-foreground tabular-nums">
                {formatBudgetRuleCount(summary.transactionCount)}
              </span>
              <button
                className="inline-flex min-h-9 items-center rounded-lg px-3 font-medium transition-[background-color,transform] duration-150 ease-out hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.96]"
                data-hit-slop=""
                onClick={() => onSelectBucket(summary.bucket)}
                style={{ color: meta.colorToken }}
                type="button"
              >
                {isSelected ? "Mostrando este pilar" : "Ver lançamentos"}
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
