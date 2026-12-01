import { Platform } from "react-native";
import {
  DEFAULT_UI_PREFS,
  UI_PALETTES,
  encodeSkin,
  inkOn,
  mixHex,
  resolveUiPrefs,
  uiAccent,
  type UiPrefs,
  type UiStyle,
} from "@tracy/shared";

// Token names come from DESIGN.md (Studio); values follow the user's personal theme (applyNativeTheme).
function colorsFor(p: UiPrefs) {
  const pal = UI_PALETTES[p.style];
  return {
    // Surfaces
    black: pal.night,
    charcoal: pal.nightSoft,
    white: "#FFFFFF",
    /** page background */
    canvas: pal.canvas,

    // Ink & Strokes
    ink: pal.ink,
    graphite: pal.inkSoft,
    fog: pal.line,
    ash: pal.inkMuted,

    // Accents
    skillGreen: uiAccent(p), // primary CTA fill (text: onAccent)
    neonPulse: p.accent ? mixHex(p.accent, "#FFFFFF", 0.25) : pal.signal, // micro-indicators on night surfaces
    cyan: "#24C2F2",
    violet: pal.link,
    violetDark: mixHex(pal.link, "#000000", 0.2),
    amber: pal.warn,
    danger: pal.danger,

    subtle: pal.sub,
  };
}

function withInk<T extends { skillGreen: string; neonPulse: string }>(c: T) {
  // text / tick colour on the accent fill and on the micro-indicator colour
  return { ...c, onAccent: inkOn(c.skillGreen), onSignal: inkOn(c.neonPulse) };
}

export const STYLE_RADIUS: Record<UiStyle, { none: number; card: number; button: number; input: number; elevated: number; pill: number }> = {
  STUDIO: { none: 0, card: 4, button: 4, input: 4, elevated: 8, pill: 100 },
  WARM: { none: 0, card: 16, button: 12, input: 12, elevated: 22, pill: 100 },
  MECHANICAL: { none: 0, card: 2, button: 2, input: 2, elevated: 3, pill: 2 },
};

/** Mutable: rewritten in place by applyNativeTheme. Read inside render or a themed() factory. */
export const COLORS = withInk(colorsFor(DEFAULT_UI_PREFS));
export const RADIUS: Record<keyof (typeof STYLE_RADIUS)["STUDIO"], number> = { ...STYLE_RADIUS.STUDIO };

// The current prefs as a mutable object (not `export let`: Metro's import/export transform has no live bindings).
// THEME.iconShape is the current icon shape; COLORS.onAccent is the text colour on COLORS.skillGreen.
export const THEME: UiPrefs = { ...DEFAULT_UI_PREFS };
let version = 0;

export function currentUiPrefs(): UiPrefs {
  return { ...THEME };
}

export function themeVersion(): number {
  return version;
}

/** Re-skins COLORS / RADIUS in place. Returns false when nothing changed. */
export function applyNativeTheme(prefs: UiPrefs): boolean {
  const next = resolveUiPrefs(prefs);
  if (encodeSkin(next) === encodeSkin(THEME)) return false;
  Object.assign(THEME, next);
  Object.assign(COLORS, withInk(colorsFor(next)));
  Object.assign(RADIUS, STYLE_RADIUS[next.style]);
  version += 1;
  return true;
}

/**
 * Module-level styles that follow the theme: the factory re-runs on first access after a theme change.
 * Usage: const styles = themed(() => StyleSheet.create({ ... }));
 */
export function themed<T extends object>(factory: () => T): T {
  let cache: T | null = null;
  let at = -1;
  const get = (): T => {
    if (!cache || at !== version) {
      cache = factory();
      at = version;
    }
    return cache;
  };
  return new Proxy({} as T, {
    get: (_t, key) => Reflect.get(get(), key),
    has: (_t, key) => Reflect.has(get(), key),
    ownKeys: () => Reflect.ownKeys(get()),
    getOwnPropertyDescriptor: (_t, key) => {
      const d = Reflect.getOwnPropertyDescriptor(get(), key);
      return d ? { ...d, configurable: true } : undefined;
    },
  });
}

// Shadow ONLY on white light cards — NEVER on #000000 dark surfaces
export const LIGHT_SHADOW = Platform.select({
  ios: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  android: {
    elevation: 2,
  },
  default: {
    boxShadow: "0 2px 4px rgba(0, 0, 0, 0.1)",
  },
});

export function formatDateCN(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatShortMD(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatDotDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
