import {
  type ApplicationTheme,
  applicationThemes,
  type DarkPalette,
  darkPalettes,
  type LightPalette,
  lightPalettes,
} from "@openmonetis/domain/preferences";
import { ScriptOnce } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { browserThemeColors } from "@/lib/browser-theme-colors";
import { prefersReducedMotion } from "@/lib/pwa";

/**
 * What the app looks like: the mode, the palette used in each mode, whether the dashboard paints
 * the theme's colour wash behind its top, and whether dark mode turns pure black (AMOLED).
 */
export type Appearance = {
  theme: ApplicationTheme;
  lightPalette: LightPalette;
  darkPalette: DarkPalette;
  dashboardAtmosphere: boolean;
  amoledDark: boolean;
};

export type ResolvedMode = "light" | "dark";

type ThemeProviderProps = {
  children: ReactNode;
};

type ThemeProviderState = {
  appearance: Appearance;
  /** The mode on screen now: the chosen one, or the device's when following the system. */
  mode: ResolvedMode;
  setAppearance: (appearance: Partial<Appearance>) => void;
};

const ThemeProviderContext = createContext<ThemeProviderState | undefined>(undefined);

const defaultAppearance: Appearance = {
  theme: "system",
  lightPalette: "openmonetis",
  darkPalette: "openmonetis",
  dashboardAtmosphere: true,
  amoledDark: false,
};

const storageKeys = {
  theme: "openmonetis-theme",
  lightPalette: "openmonetis-light-palette",
  darkPalette: "openmonetis-dark-palette",
  dashboardAtmosphere: "openmonetis-dashboard-atmosphere",
  amoledDark: "openmonetis-amoled-dark",
} as const satisfies Record<keyof Appearance, string>;

function readStoredAppearance(): Appearance {
  const theme = localStorage.getItem(storageKeys.theme);
  const lightPalette = localStorage.getItem(storageKeys.lightPalette);
  const darkPalette = localStorage.getItem(storageKeys.darkPalette);
  const dashboardAtmosphere = localStorage.getItem(storageKeys.dashboardAtmosphere);
  const amoledDark = localStorage.getItem(storageKeys.amoledDark);

  return {
    theme: applicationThemes.includes(theme as ApplicationTheme)
      ? (theme as ApplicationTheme)
      : defaultAppearance.theme,
    lightPalette: lightPalettes.includes(lightPalette as LightPalette)
      ? (lightPalette as LightPalette)
      : defaultAppearance.lightPalette,
    darkPalette: darkPalettes.includes(darkPalette as DarkPalette)
      ? (darkPalette as DarkPalette)
      : defaultAppearance.darkPalette,
    dashboardAtmosphere:
      dashboardAtmosphere === null
        ? defaultAppearance.dashboardAtmosphere
        : dashboardAtmosphere !== "false",
    amoledDark: amoledDark === null ? defaultAppearance.amoledDark : amoledDark === "true",
  };
}

/**
 * Paints the stored appearance before the first frame, so a reload never flashes another mode or
 * palette. It belongs in the document head: from the body, a slow stream can paint a frame first.
 */
export function AppearanceScript() {
  return <ScriptOnce>{getAppearanceScript()}</ScriptOnce>;
}

function getAppearanceScript() {
  const config = JSON.stringify({
    keys: storageKeys,
    defaults: defaultAppearance,
    themes: applicationThemes,
    lightPalettes,
    darkPalettes,
    colors: browserThemeColors,
  });

  return `(function(){try{var c=${config};function r(k,l){var v=localStorage.getItem(c.keys[k]);return l.indexOf(v)>=0?v:c.defaults[k]}var t=r("theme",c.themes);var m=t==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t;var p=m==="dark"?r("darkPalette",c.darkPalettes):r("lightPalette",c.lightPalettes);var e=document.documentElement;e.classList.add(m);e.style.colorScheme=m;e.setAttribute("data-palette",p+"-"+m);if(localStorage.getItem(c.keys.dashboardAtmosphere)==="false")e.setAttribute("data-dashboard-atmosphere","off");if(localStorage.getItem(c.keys.amoledDark)==="true")e.setAttribute("data-amoled","on");var b=document.head.querySelector('meta[name="theme-color"]');if(!b){b=document.createElement("meta");b.name="theme-color";document.head.appendChild(b)}b.content=c.colors[m][p]}catch(e){}})();`;
}

function resolveMode(theme: ApplicationTheme): ResolvedMode {
  if (theme !== "system") return theme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyAppearance(appearance: Appearance) {
  const root = document.documentElement;
  const mode = resolveMode(appearance.theme);
  const palette = mode === "dark" ? appearance.darkPalette : appearance.lightPalette;

  root.classList.remove("light", "dark");
  root.classList.add(mode);
  root.style.colorScheme = mode;
  root.dataset.palette = `${palette}-${mode}`;
  if (appearance.dashboardAtmosphere) delete root.dataset.dashboardAtmosphere;
  else root.dataset.dashboardAtmosphere = "off";
  if (appearance.amoledDark) root.dataset.amoled = "on";
  else delete root.dataset.amoled;
  paintStatusBar(
    mode === "dark"
      ? browserThemeColors.dark[appearance.darkPalette]
      : browserThemeColors.light[appearance.lightPalette],
  );
}

/**
 * The status bar takes the primary of the theme on screen. The page's single `theme-color` tag
 * belongs to the appearance script, which creates it before the first frame; the route head must
 * not render one, because the router renders head tags again on hydration and the second copy
 * kept the default colour. The manifest keeps its fixed colour: Firefox for Android ignores this
 * tag and paints its installed app from the manifest only.
 */
function paintStatusBar(color: string) {
  let meta = document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.append(meta);
  }
  meta.content = color;
}

const THEME_REVEAL_DURATION_MS = 480;
const THEME_REVEAL_EASING = "cubic-bezier(0.65, 0, 0.35, 1)";

/** Where the next theme change should grow from; set by the control that asked for it. */
let pendingRevealOrigin: { x: number; y: number } | null = null;

/**
 * Call right before a theme switch made from a visible control (the sun/moon toggle): the new
 * theme then spreads from that control in a growing circle instead of cross-fading.
 */
export function revealNextThemeFrom(element: Element) {
  const rect = element.getBoundingClientRect();
  pendingRevealOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function revealFrom(origin: { x: number; y: number }, update: () => void) {
  const transition = document.startViewTransition({ update, types: ["theme-reveal"] });
  // The circle must reach the farthest corner of the viewport from the origin.
  const radius = Math.hypot(
    Math.max(origin.x, window.innerWidth - origin.x),
    Math.max(origin.y, window.innerHeight - origin.y),
  );
  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${origin.x}px ${origin.y}px)`,
            `circle(${radius}px at ${origin.x}px ${origin.y}px)`,
          ],
        },
        {
          duration: THEME_REVEAL_DURATION_MS,
          easing: THEME_REVEAL_EASING,
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => undefined);
}

/**
 * Cross-fades the page into a new mode or palette, so switching between very different themes
 * does not flash; a switch from the toggle grows from it instead. Skipped when nothing visible
 * changes, when the person asks for less motion, and in browsers without typed view transitions,
 * which would also run the navigation styles.
 */
function applyAppearanceSmoothly(appearance: Appearance) {
  const origin = pendingRevealOrigin;
  pendingRevealOrigin = null;
  const root = document.documentElement;
  const mode = resolveMode(appearance.theme);
  const palette = mode === "dark" ? appearance.darkPalette : appearance.lightPalette;
  // The dashboard wash is not a theme change: it switches without the cross-fade.
  const unchanged =
    root.classList.contains(mode) &&
    root.dataset.palette === `${palette}-${mode}` &&
    (mode === "light" || (root.dataset.amoled === "on") === appearance.amoledDark);
  const canAnimate =
    typeof document.startViewTransition === "function" &&
    window.CSS?.supports?.("selector(:active-view-transition-type(a))") &&
    !prefersReducedMotion();

  if (unchanged || !canAnimate) {
    applyAppearance(appearance);
    return;
  }
  if (origin) {
    revealFrom(origin, () => applyAppearance(appearance));
    return;
  }
  document.startViewTransition({ update: () => applyAppearance(appearance), types: ["theme"] });
}

function storeAppearance(appearance: Appearance) {
  for (const key of Object.keys(storageKeys) as (keyof Appearance)[]) {
    localStorage.setItem(storageKeys[key], String(appearance[key]));
  }
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const [appearance, setAppearanceState] = useState<Appearance>(defaultAppearance);
  const [mounted, setMounted] = useState(false);
  // The first apply only confirms what the inline script painted, so it never animates.
  const applied = useRef(false);
  const systemPrefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const mode: ResolvedMode =
    appearance.theme === "system" ? (systemPrefersDark ? "dark" : "light") : appearance.theme;

  useEffect(() => {
    setAppearanceState(readStoredAppearance());
    setMounted(true);
  }, []);

  // Reads the device mode itself rather than `mode`, which is still the server value while the
  // page hydrates; `systemPrefersDark` is a dependency only to re-apply when the device changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above.
  useEffect(() => {
    if (!mounted) return;
    storeAppearance(appearance);
    if (applied.current) applyAppearanceSmoothly(appearance);
    else applyAppearance(appearance);
    applied.current = true;
  }, [appearance, mounted, systemPrefersDark]);

  const setAppearance = useCallback((next: Partial<Appearance>) => {
    setAppearanceState((current) => {
      const merged = { ...current, ...next };
      return merged.theme === current.theme &&
        merged.lightPalette === current.lightPalette &&
        merged.darkPalette === current.darkPalette &&
        merged.dashboardAtmosphere === current.dashboardAtmosphere &&
        merged.amoledDark === current.amoledDark
        ? current
        : merged;
    });
  }, []);

  return (
    <ThemeProviderContext value={{ appearance, mode, setAppearance }}>
      {children}
    </ThemeProviderContext>
  );
}

export function useTheme() {
  const context = useContext(ThemeProviderContext);

  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }

  return context;
}
