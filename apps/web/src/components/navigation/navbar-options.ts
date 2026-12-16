import { cn } from "@/lib/utils";

export const headerIconButtonClassName =
  "max-md:size-11 md:size-10 rounded-md text-muted-foreground hover:bg-foreground/6 hover:text-foreground hover:backdrop-blur-md aria-expanded:bg-foreground/8 aria-expanded:text-foreground aria-expanded:backdrop-blur-md";

/*
 * Header item backgrounds are a tint of the foreground, never `--muted` or `--brand`: those vary
 * from near-invisible to saturated between palettes, while a foreground tint keeps the same
 * contrast against the navbar in every one. Inactive items recede to `muted-foreground` and the
 * active section steps up to full `foreground` ink on the tinted pill for crisp contrast across
 * every palette. Tinted states also frost what sits behind them (the hero's grain, the page while
 * scrolling), so the pill reads as glass. A trigger keeps focus after its menu closes, so focus
 * alone paints nothing (only keyboard focus).
 */
export const desktopNavigationItemClassName =
  "inline-flex h-9 items-center justify-center rounded-full border-0 bg-transparent px-4 text-sm font-medium text-muted-foreground transition-[color,background-color,backdrop-filter] duration-150 hover:bg-foreground/6 hover:text-foreground hover:backdrop-blur-md focus:bg-transparent hover:focus:bg-foreground/6 focus-visible:bg-foreground/6 focus-visible:text-foreground focus-visible:backdrop-blur-md data-open:bg-foreground/8 data-open:text-foreground data-open:backdrop-blur-md data-popup-open:bg-foreground/8 data-popup-open:text-foreground data-popup-open:backdrop-blur-md data-open:hover:bg-foreground/8 data-popup-open:hover:bg-foreground/8 data-open:focus:bg-foreground/8 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring motion-reduce:transition-none";

export const desktopNavigationActiveClassName =
  "bg-foreground/8 text-foreground backdrop-blur-md hover:bg-foreground/8 focus:bg-foreground/8 hover:focus:bg-foreground/8";

/*
 * Rows inside navigation menus answer hover, keyboard focus and press with a brand tint instead of
 * the neutral grey of `accent`/`--pressed`, which reads as a dull, disabled-looking block on the
 * warm menu surface. `--pressed` feeds the `pressable` utility.
 */
export const navigationMenuItemInteractiveClassName =
  "hover:bg-brand/8 hover:text-foreground focus-visible:bg-brand/8 [--pressed:color-mix(in_oklab,var(--brand)_14%,transparent)]";

/** Current page inside a navigation menu: a deeper step of the same brand tint. */
export const navigationMenuItemActiveClassName =
  "bg-brand/12 text-foreground hover:bg-brand/16 focus-visible:bg-brand/16 [--pressed:color-mix(in_oklab,var(--brand)_22%,transparent)]";

/** Surface of every desktop navigation menu; the preview menus use it for each of their panels. */
export const desktopNavigationPanelClassName = "material rounded-lg border shadow-menu p-1.5";

export const previewNavigationSections = new Set(["Finanças", "Organização"]);

export const mobileNavigationTopThreshold = 64;

export const mobileNavigationHideDistance = 20;

export const mobileNavigationShowDistance = 12;

/** Tab bar item, icon only: the active tab is marked by colour and an icon pill. */
export function mobileNavigationItemClassName(active: boolean) {
  return cn(
    "group/nav-item flex min-h-14 min-w-0 items-center justify-center rounded-lg text-muted-foreground outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-3 focus-visible:ring-ring/50",
    active && "text-brand-strong",
  );
}
