import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { hapticTick } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const DEFAULT_HOLD_DURATION_MS = 1500;
const HOLD_KEYS = new Set([" ", "Enter"]);
const HOLD_HINT = "Mantenha pressionado para confirmar.";

/**
 * Destructive actions fill red; reversible-but-heavy ones (wiping data while keeping the access)
 * fill amber, so the two never read as the same act.
 */
const toneClassNames = {
  destructive: { button: "", fill: "bg-destructive" },
  warning: {
    button:
      "bg-warning/10 text-warning hover:bg-warning/20 focus-visible:border-warning/40 focus-visible:ring-warning/20 dark:bg-warning/20 dark:hover:bg-warning/30 dark:focus-visible:ring-warning/40",
    fill: "bg-warning",
  },
} as const;

export type HoldToConfirmTone = keyof typeof toneClassNames;

type HoldToConfirmButtonProps = {
  /** Visible label, e.g. "Segure para excluir". It is drawn twice: over the canvas and over the fill. */
  children: ReactNode;
  /** Applies to the box around the button, e.g. its column span in a grid. */
  className?: string;
  disabled?: boolean;
  /** How long the pointer or key must stay down before `onConfirm` runs. */
  holdDuration?: number;
  icon?: ReactNode;
  /** Runs once the hold completes. While its promise is pending the fill stays full. */
  onConfirm: () => unknown;
  tone?: HoldToConfirmTone;
};

/**
 * Button for irreversible actions that only fires after being held down. A solid fill sweeps across while the
 * pointer, finger, Space or Enter stays down, and drains back quickly when released early, so a
 * stray click never confirms an irreversible action.
 */
export function HoldToConfirmButton({
  children,
  className,
  disabled = false,
  holdDuration = DEFAULT_HOLD_DURATION_MS,
  icon,
  onConfirm,
  tone = "destructive",
}: HoldToConfirmButtonProps) {
  const hintId = useId();
  const timer = useRef<number | undefined>(undefined);
  const [isHolding, setIsHolding] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function confirm() {
    timer.current = undefined;
    setIsHolding(false);
    setIsConfirming(true);
    hapticTick();
    try {
      await onConfirm();
    } finally {
      setIsConfirming(false);
    }
  }

  function startHold() {
    if (disabled || isConfirming || timer.current !== undefined) return;
    setIsHolding(true);
    hapticTick();
    timer.current = window.setTimeout(() => void confirm(), holdDuration);
  }

  function cancelHold() {
    if (timer.current === undefined) return;
    window.clearTimeout(timer.current);
    timer.current = undefined;
    setIsHolding(false);
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    // Keeps the hold alive when the pointer drifts off the button; releasing anywhere cancels it.
    event.currentTarget.setPointerCapture(event.pointerId);
    startHold();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!HOLD_KEYS.has(event.key)) return;
    event.preventDefault();
    if (!event.repeat) startHold();
  }

  function handleKeyUp(event: KeyboardEvent<HTMLButtonElement>) {
    if (HOLD_KEYS.has(event.key)) cancelHold();
  }

  const isFilled = isHolding || isConfirming;
  const label = (
    <>
      {icon}
      {children}
    </>
  );

  return (
    // One box for the button and its hint, so a parent layout sizes and places them together and
    // never stretches the visually hidden hint into a scrolling overflow.
    <div
      className={cn(
        "relative grid data-[confirming=true]:animate-[hold-settle_260ms_var(--ease-out-strong)] motion-reduce:animate-none",
        className,
      )}
      data-confirming={isConfirming}
    >
      <Button
        aria-describedby={hintId}
        aria-disabled={isConfirming || undefined}
        className={cn(
          "group/hold relative isolate w-full touch-none overflow-hidden select-none [-webkit-touch-callout:none]",
          toneClassNames[tone].button,
        )}
        data-holding={isFilled}
        disabled={disabled}
        onBlur={cancelHold}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onLostPointerCapture={cancelHold}
        onPointerCancel={cancelHold}
        onPointerDown={handlePointerDown}
        onPointerUp={cancelHold}
        style={{ "--hold-duration": `${holdDuration}ms` } as CSSProperties}
        type="button"
        variant="destructive"
      >
        {/* Both copies keep one line, so the light copy always lies exactly over the dark one. */}
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">{label}</span>
        {/* The fill carries its own copy of the label, so the text turns light exactly where the
          fill has reached it. Linear while held, so progress reads as time; quick to drain. */}
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-0 flex items-center justify-center gap-1.5 whitespace-nowrap text-background transition-[clip-path] duration-200 ease-out [clip-path:inset(0_100%_0_0)] group-data-[holding=true]/hold:duration-(--hold-duration) group-data-[holding=true]/hold:ease-linear group-data-[holding=true]/hold:[clip-path:inset(0)]",
            toneClassNames[tone].fill,
          )}
        >
          {label}
        </span>
      </Button>
      {/* Outside the button, so it describes the action without joining its accessible name. */}
      <span className="sr-only" id={hintId}>
        {HOLD_HINT}
      </span>
    </div>
  );
}
