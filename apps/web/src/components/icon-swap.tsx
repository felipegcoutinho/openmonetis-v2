import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type IconSwapProps = {
  /** Which icon shows: `on` when true, `off` when false. */
  active: boolean;
  className?: string;
  off: ReactNode;
  on: ReactNode;
};

/**
 * Two icons stacked in one cell that trade places with a short scale, fade and blur, so a state
 * change (hidden values, copied text) reads as one icon morphing instead of a hard swap. Both stay
 * mounted, so the exit animates too. Reduced motion keeps only the fade.
 */
export function IconSwap({ active, className, off, on }: IconSwapProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid shrink-0 place-items-center *:col-start-1 *:row-start-1",
        className,
      )}
    >
      <IconSwapItem visible={!active}>{off}</IconSwapItem>
      <IconSwapItem visible={active}>{on}</IconSwapItem>
    </span>
  );
}

function IconSwapItem({ children, visible }: { children: ReactNode; visible: boolean }) {
  return (
    <span
      className="inline-grid place-items-center transition-[opacity,scale,filter] duration-200 ease-[cubic-bezier(0.2,0,0,1)] data-[visible=false]:scale-25 data-[visible=false]:opacity-0 data-[visible=false]:blur-[4px] motion-reduce:transition-opacity motion-reduce:data-[visible=false]:scale-100 motion-reduce:data-[visible=false]:blur-none"
      data-visible={visible}
    >
      {children}
    </span>
  );
}
