import { readSetting, writeSetting } from "./store";
import type { Dir } from "./types";

export type Theme = "light" | "sepia" | "night" | "black";
export const THEMES: Theme[] = ["light", "sepia", "night", "black"];
export type Mode = "pages" | "scroll";
export type Type = {
  font: "nastaliq" | "naskh" | "literata" | "sans";
  size: number;
  spacing: 0 | 1 | 2;
  margin: 0 | 1 | 2;
  align: "start" | "justify";
};
export type Settings = { theme: Theme; mode: Mode; ur: Type; en: Type; pinned: boolean };

export const DEFAULTS: Settings = {
  theme: "light",
  mode: "pages",
  pinned: false,
  ur: { font: "nastaliq", size: 22, spacing: 1, margin: 1, align: "justify" },
  en: { font: "literata", size: 19, spacing: 1, margin: 1, align: "justify" },
};

export const script = (dir: Dir): "ur" | "en" => (dir === "rtl" ? "ur" : "en");

export const SIZES = { ur: { min: 18, max: 36 }, en: { min: 15, max: 30 } };
export const FONTS = {
  ur: [
    { id: "nastaliq", label: "نستعلیق", family: '"Noto Nastaliq Urdu"' },
    { id: "naskh", label: "نسخ", family: '"Noto Naskh Arabic"' },
  ],
  en: [
    { id: "literata", label: "Literata", family: '"Literata"' },
    { id: "sans", label: "Sans", family: "system-ui" },
  ],
} as const;
export const LINE_HEIGHTS = {
  nastaliq: [2.0, 2.2, 2.5],
  naskh: [1.7, 1.9, 2.2],
  literata: [1.45, 1.6, 1.85],
  sans: [1.45, 1.6, 1.85],
};
export const MARGINS = [14, 22, 40];

export const familyOf = (type: Type) =>
  [...FONTS.ur, ...FONTS.en].find((f) => f.id === type.font)?.family ?? '"Literata"';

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
