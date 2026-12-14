import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

/** Segmented vertical-tick meter: softly rounded vertical bars, filled ones carry the value. */
const progressTickMask =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='5' height='10' viewBox='0 0 5 10' preserveAspectRatio='none'%3E%3Crect width='3' height='10' rx='1' ry='1'/%3E%3C/svg%3E\")";

const progressTickMaskStyle: CSSProperties = {
  maskImage: progressTickMask,
  maskSize: "5px 100%",
  maskRepeat: "repeat-x",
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
      <ProgressTrack className={trackClassName}>
        <ProgressIndicator className={indicatorClassName} />
      </ProgressTrack>
    </ProgressPrimitive.Root>
  );
}

function ProgressTrack({ className, ...props }: ProgressPrimitive.Track.Props) {
  return (
    <ProgressPrimitive.Track
      className={cn(
        "relative flex h-2.5 w-full overflow-hidden bg-muted-foreground/12 dark:bg-muted-foreground/18",
        className,
      )}
      data-slot="progress-track"
      style={progressTickMaskStyle}
      {...props}
    />
  );
}

function ProgressIndicator({ className, ...props }: ProgressPrimitive.Indicator.Props) {
  return (
    <ProgressPrimitive.Indicator
      data-slot="progress-indicator"
      className={cn(
        "h-full origin-left animate-[progress-fill_0.6s_var(--ease-out-strong)_both] bg-foreground transition-[width] duration-300 ease-out [mask-image:linear-gradient(to_right,rgb(0_0_0/0.58),rgb(0_0_0/1))] motion-reduce:animate-none motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  );
}

export { Progress, progressTickMaskStyle };
