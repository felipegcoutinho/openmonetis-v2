/** Theme tokens the confetti borrows, so a celebration always wears the active palette. */
const CONFETTI_COLOR_TOKENS = ["--brand", "--brand-strong", "--success", "--warning", "--info"];

type Origin = { x: number; y: number };

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * canvas-confetti only reads hex colors, while the palettes use `oklch()` and `color-mix()`.
 * Painting a pixel lets the browser resolve any CSS color, which is then read back as hex.
 */
function resolveThemeColors() {
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!context) return undefined;
  const probe = document.createElement("span");
  document.body.append(probe);
  const colors = CONFETTI_COLOR_TOKENS.flatMap((token) => {
    probe.style.color = `var(${token})`;
    const color = getComputedStyle(probe).color;
    if (!color) return [];
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
    return [`#${[red, green, blue].map((value) => value.toString(16).padStart(2, "0")).join("")}`];
  });
  probe.remove();
  return colors.length > 0 ? colors : undefined;
}

/**
 * One short confetti burst for rare wins (a paid bill, a reached goal), with two smaller echoes at
 * the sides. Skipped entirely when the person asks for less motion. Returns a cancel function.
 */
export function celebrate(origin: Origin = { x: 0.5, y: 0.42 }) {
  if (prefersReducedMotion()) return () => undefined;

  let cancelled = false;
  const timers: number[] = [];
  const colors = resolveThemeColors();

  void import("canvas-confetti")
    .then(({ default: confetti }) => {
      if (cancelled) return;
      const echo = (x: number) =>
        confetti({
          colors,
          gravity: 1.1,
          origin: { x, y: origin.y + 0.04 },
          particleCount: 20,
          scalar: 0.75,
          spread: 46,
          startVelocity: 20,
          ticks: 150,
        });

      confetti({
        colors,
        gravity: 1.15,
        origin,
        particleCount: 64,
        scalar: 0.85,
        spread: 68,
        startVelocity: 26,
        ticks: 170,
      });
      timers.push(
        window.setTimeout(() => echo(origin.x - 0.18), 140),
        window.setTimeout(() => echo(origin.x + 0.18), 220),
      );
    })
    .catch(() => undefined);

  return () => {
    cancelled = true;
    for (const timer of timers) window.clearTimeout(timer);
  };
}
