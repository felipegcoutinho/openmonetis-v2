import type { BudgetBucket } from "@openmonetis/domain/budget-rule";
import { PiggyBank, ShieldCheck, Sparkles } from "lucide-react";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { cn } from "@/lib/utils";
import { budgetBucketMeta } from "../budget-rule.presentation";

export function BudgetBucketIcon({
  bucket,
  active = false,
  className,
}: {
  bucket: BudgetBucket;
  active?: boolean;
  className?: string;
}) {
  const fill = active ? "color-mix(in oklch, currentColor 20%, transparent)" : "none";
  if (bucket === "needs") {
    return (
      <ShieldCheck
        aria-hidden="true"
        className={cn("size-3.5 shrink-0", className)}
        fill={fill}
        strokeWidth={2}
      />
    );
  }
  if (bucket === "wants") {
    return (
      <Sparkles
        aria-hidden="true"
        className={cn("size-3.5 shrink-0", className)}
        fill={fill}
        strokeWidth={2}
      />
    );
  }
  return (
    <PiggyBank
      aria-hidden="true"
      className={cn("size-3.5 shrink-0", className)}
      fill={fill}
      strokeWidth={2}
    />
  );
}

/**
 * Compact tinted badge displaying a transaction's optional 50/30/20 classification.
 * Uses CSS color-mix on theme variables so it adapts cleanly to all light and dark palettes.
 */
export function BudgetBucketBadge({
  bucket,
  compact = false,
  className,
}: {
  bucket: BudgetBucket;
  compact?: boolean;
  className?: string;
}) {
  const meta = budgetBucketMeta[bucket];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border font-medium leading-none",
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        className,
      )}
      style={{
        color: meta.colorToken,
        borderColor: `color-mix(in oklch, ${meta.colorToken} 32%, transparent)`,
        backgroundColor: `color-mix(in oklch, ${meta.colorToken} 12%, transparent)`,
      }}
      title={`${meta.label} — ${meta.summary}`}
    >
      <BudgetBucketIcon bucket={bucket} className={compact ? "size-3" : "size-3.5"} />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

/**
 * Icon-only inline indicator for dense transaction rows with an explanatory HoverCard.
 * Keeps rows to two lines while revealing the pillar meaning on hover or keyboard focus.
 */
export function BudgetBucketIndicator({
  bucket,
  className,
}: {
  bucket: BudgetBucket;
  className?: string;
}) {
  const meta = budgetBucketMeta[bucket];
  return (
    <HoverCard>
      <HoverCardTrigger
        aria-label={`Regra 50/30/20: ${meta.label}`}
        className={cn(
          "inline-flex shrink-0 items-center rounded-sm align-middle transition-opacity duration-150 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          className,
        )}
        data-hit-slop=""
        delay={150}
        onClick={(event) => event.stopPropagation()}
        render={<button type="button" />}
        style={{ color: meta.colorToken }}
      >
        <BudgetBucketIcon bucket={bucket} className="size-3.5" />
      </HoverCardTrigger>
      <HoverCardContent align="start" className="w-72 gap-2.5 p-3.5" side="top">
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1.5 font-semibold text-sm"
              style={{ color: meta.colorToken }}
            >
              <BudgetBucketIcon bucket={bucket} className="size-4" />
              <span>{meta.label}</span>
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-[11px] text-muted-foreground">
              Regra 50/30/20
            </span>
          </div>
          <p className="text-pretty text-popover-foreground/90 text-xs leading-relaxed">
            {meta.description}
          </p>
          <p className="text-pretty text-muted-foreground text-xs leading-relaxed">
            <strong className="font-medium text-popover-foreground/80">Exemplos:</strong>{" "}
            {meta.examples}
          </p>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
