import type { Key } from "../lib/i18n";
import { FONTS, SIZES, type Settings, type Type } from "../lib/settings";

export function AaPanel(props: {
  t: (key: Key) => string;
  script: "ur" | "en";
  settings: Settings;
  onChange: (next: Settings) => void;
}) {
  const { t, script, settings, onChange } = props;
  const type = settings[script];
  const set = (patch: Partial<Type>) => onChange({ ...settings, [script]: { ...type, ...patch } });
  const size = (value: number) => set({ size: Math.min(SIZES[script].max, Math.max(SIZES[script].min, value)) });

  const group = <T,>(label: string, value: T, choices: [T, string][], pick: (v: T) => void) => (
    <fieldset class="field">
      <legend>{label}</legend>
      <div class="options">
        {choices.map(([id, name]) => (
          <button key={String(id)} aria-pressed={id === value} onClick={() => pick(id)}>
            {name}
          </button>
        ))}
      </div>
    </fieldset>
  );
  const levels: [0 | 1 | 2, string][] = [[0, t("tight")], [1, t("normal")], [2, t("wide")]];

  return (
    <>
      {group(t("font"), type.font, FONTS[script].map((f): [Type["font"], string] => [f.id, f.label]), (font) => set({ font }))}
      <fieldset class="field">
        <legend>{t("size")}: {type.size}px</legend>
        <div class="size-row">
          <button aria-label={t("smaller")} onClick={() => size(type.size - 1)}>−</button>
          <input
            type="range" aria-label={t("size")} min={SIZES[script].min} max={SIZES[script].max} value={type.size}
            onInput={(e) => size(Number(e.currentTarget.value))}
          />
          <button aria-label={t("larger")} onClick={() => size(type.size + 1)}>+</button>
        </div>
      </fieldset>
      {group(t("spacing"), type.spacing, levels, (spacing) => set({ spacing }))}
      {group(t("margins"), type.margin, levels, (margin) => set({ margin }))}
      {group(t("align"), type.align, [["start", t("alignStart")], ["justify", t("justify")]] as [Type["align"], string][], (align) => set({ align }))}
      {group(t("theme"), settings.theme, [["light", t("light")], ["sepia", t("sepia")], ["night", t("night")], ["black", t("black")]] as [Settings["theme"], string][], (theme) =>
        onChange({ ...settings, theme }),
      )}
      {group(t("mode"), settings.mode, [["pages", t("pages")], ["scroll", t("scroll")]] as [Settings["mode"], string][], (mode) => onChange({ ...settings, mode }))}
    </>
  );
}
