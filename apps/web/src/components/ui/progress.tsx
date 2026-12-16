import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

/** Segmented vertical-tick meter: softly rounded vertical bars, filled ones carry the value. */
const progressTickMask =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='5' height='10' viewBox='0 0 5 10' preserveAspectRatio='none'%3E%3Crect width='3' height='10' rx='1' ry='1'/%3E%3C/svg%3E\")";

/**
 * Softly rounded tail whose gaps close gradually: transparent where it starts, fully solid for the
 * last ticks, so the meter densifies into a solid block at the current value.
 */
const progressSolidTailWidth = 28;
const progressSolidTailMask =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='10' viewBox='0 0 28 10' preserveAspectRatio='none'%3E%3Cdefs%3E%3ClinearGradient id='t'%3E%3Cstop offset='0' stop-opacity='0'/%3E%3Cstop offset='0.6'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='28' height='10' rx='1' ry='1' fill='url(%23t)'/%3E%3C/svg%3E\")";

/** Fill strength grows toward the value, so the solid tail reads as the leading edge. */
const progressFadeMask = "linear-gradient(to right, rgb(0 0 0 / 0.58), rgb(0 0 0 / 1))";

const progressTickMaskStyle: CSSProperties = {
  maskImage: progressTickMask,
  maskSize: "5px 100%",
  maskRepeat: "repeat-x",
};

/** Fade ∩ (tail ∪ ticks): the ticks keep the track's grid and their gaps fill in toward the value. */
const progressIndicatorMaskStyle: CSSProperties = {
  maskImage: `${progressFadeMask}, ${progressSolidTailMask}, ${progressTickMask}`,
  maskSize: `100% 100%, ${progressSolidTailWidth}px 100%, 5px 100%`,
  maskPosition: "0 0, 100% 0, 0 0",
  maskRepeat: "no-repeat, no-repeat, repeat-x",
  maskComposite: "intersect, add, add",
};

function Progress({
  className,
  children,
  indicatorClassName,
  trackClassName,
  value,
  ...props
}: ProgressPrimitive.Root.Props & {
  indicatorClassName?: string;
  trackClassName?: string;
}) {
  return (
    <ProgressPrimitive.Root
      value={value}
      data-slot="progress"
      className={cn("flex flex-wrap gap-3", className)}
      {...props}
    >
      {children}
      {/* The indicator sits beside the track, not inside it, so its solid tail escapes the track's tick mask. */}
      <div className="relative h-2.5 w-full" data-slot="progress-meter">
        <ProgressTrack className={trackClassName} />
        <ProgressIndicator className={indicatorClassName} />
      </div>
    </ProgressPrimitive.Root>
  );
}

function ProgressTrack({ className, ...props }: ProgressPrimitive.Track.Props) {
  return (
    <ProgressPrimitive.Track
      className={cn(
        "absolute inset-0 bg-muted-foreground/12 dark:bg-muted-foreground/18",
        className,
      )}
      data-slot="progress-track"
      style={progressTickMaskStyle}
      {...props}
    />
  );
}

function ProgressIndicator({ className, style, ...props }: ProgressPrimitive.Indicator.Props) {
  return (
    <ProgressPrimitive.Indicator
      data-slot="progress-indicator"
      className={cn(
        "absolute inset-y-0 start-0 animate-[progress-grow_0.6s_var(--ease-out-strong)_both] bg-foreground transition-[width] duration-300 ease-out motion-reduce:animate-none motion-reduce:transition-none",
        className,
      )}
      style={{ ...progressIndicatorMaskStyle, ...style }}
      {...props}
    />
  );
}

export { Progress, progressTickMaskStyle };
