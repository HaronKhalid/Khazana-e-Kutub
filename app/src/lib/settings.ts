import { readSetting, writeSetting } from "./store";
import type { Dir } from "./types";

export type Theme = "light" | "sepia" | "night" | "black" | "bw";
export const THEMES: Theme[] = ["light", "sepia", "night", "black", "bw"];
export type Mode = "pages" | "scroll";
export type Type = {
  /** A bundled font's id, "jameel", or "own:…" for a font the reader added. */
  font: string;
  size: number;
  spacing: 0 | 1 | 2;
  margin: 0 | 1 | 2;
  align: "start" | "justify";
  /** Paragraphs marked by an indent, or by space between them. */
  para: "indent" | "space";
};
export type Settings = {
  theme: Theme;
  mode: Mode;
  ur: Type;
  en: Type;
  pinned: boolean;
  /** Focused reading: nothing but the text, full screen, screen kept on. */
  focus: boolean;
  /** With focus, in Scroll mode: dim all but the lines in the middle. */
  guide: boolean;
};

export const DEFAULTS: Settings = {
  theme: "light",
  mode: "pages",
  pinned: false,
  focus: false,
  guide: false,
  ur: { font: "nastaliq", size: 22, spacing: 1, margin: 1, align: "justify", para: "indent" },
  en: { font: "literata", size: 19, spacing: 1, margin: 1, align: "justify", para: "indent" },
};

export const script = (dir: Dir): "ur" | "en" => (dir === "rtl" ? "ur" : "en");

export const SIZES = { ur: { min: 18, max: 36 }, en: { min: 15, max: 30 } };
export type Script = "ur" | "en";
export type Font = {
  id: string;
  label: string;
  family: string;
  /** Line heights for tight, normal and wide. */
  heights: readonly [number, number, number];
  /** Some faces draw small: the chosen size is multiplied so all look alike. */
  scale?: number;
};

const NASTALIQ = [2.0, 2.2, 2.5] as const;
const NASKH = [1.7, 1.9, 2.2] as const;
const LATIN = [1.45, 1.6, 1.85] as const;

/** Only nastaliq, naskh and literata are saved for offline use up front; the rest when first chosen. */
export const FONTS: Record<Script, Font[]> = {
  ur: [
    { id: "nastaliq", label: "Noto Nastaliq Urdu", family: '"Noto Nastaliq Urdu"', heights: NASTALIQ },
    { id: "gulzar", label: "Gulzar", family: '"Gulzar"', heights: NASTALIQ },
    { id: "naskh", label: "Noto Naskh Arabic", family: '"Noto Naskh Arabic"', heights: NASKH },
    { id: "scheherazade", label: "Scheherazade New", family: '"Scheherazade New"', heights: [1.6, 1.8, 2.1], scale: 1.15 },
    { id: "amiri", label: "Amiri", family: '"Amiri"', heights: NASKH, scale: 1.1 },
    { id: "lateef", label: "Lateef", family: '"Lateef"', heights: [1.45, 1.65, 1.95], scale: 1.25 },
  ],
  en: [
    { id: "literata", label: "Literata", family: '"Literata"', heights: LATIN },
    { id: "sourceserif", label: "Source Serif", family: '"Source Serif 4"', heights: LATIN },
    { id: "sourcesans", label: "Source Sans", family: '"Source Sans 3"', heights: LATIN, scale: 1.05 },
    { id: "atkinson", label: "Atkinson Hyperlegible", family: '"Atkinson Hyperlegible"', heights: LATIN },
    { id: "sans", label: "System", family: "system-ui", heights: LATIN },
  ],
};
/** Jameel Noori Nastaleeq is offered only where the device already has it (see lib/fonts.ts). */
export const JAMEEL: Font = { id: "jameel", label: "Jameel Noori Nastaleeq", family: '"Jameel on this device"', heights: [1.9, 2.1, 2.4] };
export const OWN_FONT = /^own:[0-9a-f]{16}$/;
export const ownFamily = (id: string) => `"kk-own-${id.slice(4)}"`;
export const MARGINS = [14, 22, 40];

export function fontOf(type: Type, script: Script): Font {
  if (OWN_FONT.test(type.font)) {
    // Nothing is known about a reader's own font, so Urdu gets room for Nastaliq.
    return { id: type.font, label: "", family: ownFamily(type.font), heights: script === "ur" ? NASTALIQ : LATIN };
  }
  if (type.font === JAMEEL.id) return JAMEEL;
  return FONTS[script].find((f) => f.id === type.font) ?? FONTS[script][0]!;
}
/** How book text is drawn with these settings. */
export function textLook(type: Type, script: Script) {
  const face = fontOf(type, script);
  return {
    family: `${face.family}, ${FALLBACK[script]}`,
    size: Math.round(type.size * (face.scale ?? 1)),
    lineHeight: face.heights[type.spacing],
  };
}
/** What to draw with while a font is missing: the script's usual face. */
export const FALLBACK = { ur: '"Noto Nastaliq Urdu", "Noto Naskh Arabic", serif', en: '"Literata", serif' };

export function loadSettings(): Settings {
  const saved = readSetting<Partial<Settings>>("settings") ?? {};
  return { ...DEFAULTS, ...saved, ur: { ...DEFAULTS.ur, ...saved.ur }, en: { ...DEFAULTS.en, ...saved.en } };
}
export function saveSettings(settings: Settings) {
  writeSetting("settings", settings);
  applyTheme(settings.theme);
}
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}
