import { type MouseEvent, type PointerEvent, useRef } from "react";
import { hapticTick } from "@/lib/haptics";
import { prefersReducedMotion } from "@/lib/pwa";

/** Horizontal travel before the gesture counts as a swipe rather than a tap or a scroll. */
const DECISION_DISTANCE_PX = 8;
/** Distance that arms the settle, capped so wide phones do not need a longer reach. */
const SETTLE_DISTANCE_RATIO = 0.35;
const MAX_SETTLE_DISTANCE_PX = 112;
/** A quick flick settles even when short of the distance. */
const FLICK_VELOCITY_PX_PER_MS = 0.5;
const MIN_FLICK_DISTANCE_PX = 32;
/** Past the settle distance the row keeps following the finger, with growing resistance. */
const OVERDRAG_FRICTION = 0.35;
const CLICK_SUPPRESSION_MS = 80;
const RETURN_TRANSITION = "translate var(--duration-base) var(--ease-out-strong)";

type SwipeToSettleOptions = {
  enabled: boolean;
  onSettle: () => void;
};

/**
 * Lets a touch user drag an open transaction to the right to settle it, like a native list row.
 * The row content slides over a reveal strip; crossing the settle distance arms it (a tick and a
 * bigger check), and releasing there or flicking opens the same settlement flow as the button.
 * Vertical drags stay native scrolls (`touch-action: pan-y` on the row), and a swipe never also
 * opens the details behind the row. Mouse input is left alone: the row stays a plain button.
 */
export function useSwipeToSettle({ enabled, onSettle }: SwipeToSettleOptions) {
  const rowRef = useRef<HTMLLIElement>(null);
  const revealRef = useRef<HTMLSpanElement>(null);
  const gesture = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    swiping: boolean;
    armed: boolean;
    offset: number;
    lastX: number;
    lastTime: number;
    velocity: number;
  } | null>(null);
  const suppressClick = useRef(false);

  function content() {
    const row = rowRef.current;
    return row
      ? Array.from(row.children).filter(
          (child): child is HTMLElement =>
            child instanceof HTMLElement && child !== revealRef.current,
        )
      : [];
  }

  function settleDistance() {
    return Math.min(
      MAX_SETTLE_DISTANCE_PX,
      (rowRef.current?.clientWidth ?? 0) * SETTLE_DISTANCE_RATIO,
    );
  }

  function paint(offset: number, transition: string | null) {
    for (const element of content()) {
      element.style.transition = transition ?? "none";
      element.style.translate = offset === 0 ? "" : `${offset}px 0`;
    }
    const reveal = revealRef.current;
    if (reveal) {
      reveal.style.transition = transition?.replace("translate", "width") ?? "none";
      reveal.style.width = `${offset}px`;
    }
  }

  function release() {
    const reduced = prefersReducedMotion();
    paint(0, reduced ? null : RETURN_TRANSITION);
    if (revealRef.current) delete revealRef.current.dataset.armed;
  }

  function onPointerDown(event: PointerEvent<HTMLLIElement>) {
    if (!enabled || event.pointerType === "mouse" || gesture.current) return;
    gesture.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      swiping: false,
      armed: false,
      offset: 0,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      velocity: 0,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLLIElement>) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;

    if (!current.swiping) {
      if (Math.abs(dx) < DECISION_DISTANCE_PX && Math.abs(dy) < DECISION_DISTANCE_PX) return;
      // Only a rightward, mostly horizontal drag becomes a swipe; anything else is a scroll.
      if (dx <= 0 || Math.abs(dy) > Math.abs(dx)) {
        gesture.current = null;
        return;
      }
      current.swiping = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    const elapsed = Math.max(1, event.timeStamp - current.lastTime);
    current.velocity = (event.clientX - current.lastX) / elapsed;
    current.lastX = event.clientX;
    current.lastTime = event.timeStamp;

    const distance = settleDistance();
    const travel = Math.max(0, dx);
    current.offset =
      travel <= distance ? travel : distance + (travel - distance) * OVERDRAG_FRICTION;

    const armed = travel >= distance;
    if (armed !== current.armed) {
      current.armed = armed;
      if (armed) hapticTick();
      if (revealRef.current) {
        if (armed) revealRef.current.dataset.armed = "true";
        else delete revealRef.current.dataset.armed;
      }
    }
    paint(current.offset, null);
  }

  function onPointerUp(event: PointerEvent<HTMLLIElement>) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.pointerId) return;
    gesture.current = null;
    if (!current.swiping) return;

    // The click that follows this pointerup is swallowed; reset soon after in case none comes.
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, CLICK_SUPPRESSION_MS);
    const flicked =
      current.velocity >= FLICK_VELOCITY_PX_PER_MS && current.offset >= MIN_FLICK_DISTANCE_PX;
    release();
    if (current.armed || flicked) onSettle();
  }

  function onPointerCancel() {
    if (gesture.current?.swiping) release();
    gesture.current = null;
  }

  /** The finger lifting after a swipe would otherwise also "tap" the row open. */
  function onClickCapture(event: MouseEvent<HTMLLIElement>) {
    if (!suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  return {
    revealRef,
    rowProps: {
      ref: rowRef,
      onClickCapture,
      onPointerCancel,
      onPointerDown,
      onPointerMove,
      onPointerUp,
    },
  };
}
