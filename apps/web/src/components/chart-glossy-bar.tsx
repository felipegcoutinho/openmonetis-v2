import { useId } from "react";
import { type BarShapeProps, Rectangle } from "recharts";

/** Which ends of the bar are rounded: stacked segments only round the outer ends of the stack. */
export type GlossyBarCorners = "all" | "top" | "bottom" | "none";

type GlossyBarProps = Pick<BarShapeProps, "x" | "y" | "width" | "height"> & {
  /** Any CSS color, usually a chart token such as `var(--color-income)`. */
  fill?: string;
  fillOpacity?: number | string;
  corners?: GlossyBarCorners;
};

/** Corners of one segment in a stack, given whether it is the topmost and the lowest drawn one. */
export function stackSegmentCorners(isTop: boolean, isBottom: boolean): GlossyBarCorners {
  if (isTop && isBottom) return "all";
  if (isTop) return "top";
  return isBottom ? "bottom" : "none";
}

const MIN_RADIUS = 3;
const MAX_RADIUS = 10;
const RADIUS_TO_WIDTH = 0.28;
/** Bars shorter than this skip the inner light: it would wash the whole bar out. */
const MIN_LIT_HEIGHT = 6;
/** How far the light rim runs past a flat stack joint, so the clip hides its glow there. */
const JOINT_BLEED = 6;

function cornerRadius(width: number, height: number) {
  const radius = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, width * RADIUS_TO_WIDTH));
  return Math.min(radius, width / 2, height / 2);
}

/** Recharts radius order: top-left, top-right, bottom-right, bottom-left. */
function cornerRadii(
  corners: GlossyBarCorners,
  radius: number,
  isNegative: boolean,
): [number, number, number, number] {
  const top = corners === "all" || corners === (isNegative ? "bottom" : "top") ? radius : 0;
  const bottom = corners === "all" || corners === (isNegative ? "top" : "bottom") ? radius : 0;
  return [top, top, bottom, bottom];
}

/**
 * Vertical bar lit softly from above, like a raised button: a white sheen fades from the top edge,
 * a blurred light rim glows just inside the outline, as an inset shadow would, and the foot settles
 * a touch darker. Every layer is translucent white or black over the series fill, so the bar keeps
 * its token color in light and dark themes. Used as a Recharts `shape`.
 */
export function GlossyBar({
  x,
  y,
  width,
  height,
  fill = "currentColor",
  fillOpacity,
  corners = "all",
}: GlossyBarProps) {
  const id = useId();
  if (!width || !height || width <= 0) return null;

  const isNegative = height < 0;
  const top = isNegative ? y + height : y;
  const barHeight = Math.abs(height);
  const radii = cornerRadii(corners, cornerRadius(width, barHeight), isNegative);
  const geometry = { height: barHeight, radius: radii, width, x, y: top };
  const isLit = barHeight >= MIN_LIT_HEIGHT;
  // A stack reads as one bar: flat joints get no rim, the sheen only lights the cap of the stack
  // and only the foot of the stack settles darker.
  const hasTopCap = radii[0] > 0;
  const hasBottomCap = radii[2] > 0;
  const rimTop = hasTopCap ? top : top - JOINT_BLEED;
  const rimBottom = hasBottomCap ? top + barHeight : top + barHeight + JOINT_BLEED;
  const rimGeometry = { ...geometry, height: rimBottom - rimTop, y: rimTop };
  const clipId = `${id}-clip`;
  const sheenId = `${id}-sheen`;
  const rimId = `${id}-rim`;
  const blurId = `${id}-blur`;

  return (
    <g opacity={fillOpacity}>
      <Rectangle {...geometry} fill={fill} />
      {isLit ? (
        <>
          <defs>
            <clipPath id={clipId}>
              <Rectangle {...geometry} />
            </clipPath>
            <linearGradient id={sheenId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="white" stopOpacity={hasTopCap ? 0.34 : 0} />
              <stop offset="40%" stopColor="white" stopOpacity={hasTopCap ? 0.1 : 0} />
              <stop offset="70%" stopColor="white" stopOpacity={0} />
              <stop offset="100%" stopColor="black" stopOpacity={hasBottomCap ? 0.08 : 0} />
            </linearGradient>
            <linearGradient id={rimId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="white" stopOpacity={0.7} />
              <stop offset="100%" stopColor="white" stopOpacity={0.25} />
            </linearGradient>
            <filter
              colorInterpolationFilters="sRGB"
              height="140%"
              id={blurId}
              width="140%"
              x="-20%"
              y="-20%"
            >
              <feGaussianBlur stdDeviation={1.6} />
            </filter>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            <Rectangle {...geometry} fill={`url(#${sheenId})`} />
            <Rectangle
              {...rimGeometry}
              fill="none"
              filter={`url(#${blurId})`}
              stroke={`url(#${rimId})`}
              strokeWidth={3}
            />
          </g>
        </>
      ) : null}
    </g>
  );
}
