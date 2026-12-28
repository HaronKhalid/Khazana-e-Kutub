import type { Key, UiLang } from "../lib/i18n";
import { SIZES, THEMES, type Settings, type Type } from "../lib/settings";
import { num } from "../lib/strings/reader";
import { typeStrings } from "../lib/strings/type";
import { enterFullscreen, leaveFullscreen } from "./focus";
import { FontPicker } from "./FontPicker";

export function AaPanel(props: {
  t: (key: Key) => string;
  lang: UiLang;
  script: "ur" | "en";
  settings: Settings;
  onChange: (next: Settings) => void;
  /** Outside a book, choosing focus must not turn that screen full screen. */
  outside?: boolean;
}) {
  const { t, lang, script, settings, onChange } = props;
  const type = settings[script];
  const own = typeStrings(lang);
  const set = (patch: Partial<Type>) => onChange({ ...settings, [script]: { ...type, ...patch } });
  const size = (value: number) => set({ size: Math.min(SIZES[script].max, Math.max(SIZES[script].min, value)) });

  const group = <T,>(label: string, value: T, choices: [T, string][], pick: (v: T) => void) => (
    <div class="field" role="group" aria-label={label}>
      <span class="legend" aria-hidden="true">{label}</span>
      <div class="options">
        {choices.map(([id, name]) => (
          <button key={String(id)} data-value={String(id)} aria-pressed={id === value} onClick={() => pick(id)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
  const levels: [0 | 1 | 2, string][] = [[0, t("tight")], [1, t("normal")], [2, t("wide")]];

  return (
    <div class="aa-panel">
      <div class="themes" role="group" aria-label={t("theme")}>
        {THEMES.map((theme) => (
          <button key={theme} aria-pressed={settings.theme === theme} onClick={() => onChange({ ...settings, theme })}>
            <span class={`swatch swatch-${theme}`} aria-hidden="true" />
            {t(theme)}
          </button>
        ))}
      </div>
      <div class="stepper" role="group" aria-label={t("size")}>
        <button class="icon" aria-label={t("smaller")} disabled={type.size <= SIZES[script].min} onClick={() => size(type.size - 1)}>−</button>
        <output aria-live="polite">{num(lang, type.size)}</output>
        <button class="icon" aria-label={t("larger")} disabled={type.size >= SIZES[script].max} onClick={() => size(type.size + 1)}>+</button>
      </div>
      <FontPicker t={t} lang={lang} script={script} settings={settings} onChange={onChange} />
      {group(t("spacing"), type.spacing, levels, (spacing) => set({ spacing }))}
      {group(t("margins"), type.margin, [[0, t("narrow")], [1, t("normal")], [2, t("wide")]] as [Type["margin"], string][], (margin) => set({ margin }))}
      {group(own("paragraphs"), type.para, [["indent", own("indented")], ["space", own("spaced")]] as [Type["para"], string][], (para) => set({ para }))}
      {group(t("align"), type.align, [["justify", t("justify")], ["start", own(script === "ur" ? "right" : "left")]] as [Type["align"], string][], (align) => set({ align }))}
      {group(t("mode"), settings.mode, [["pages", t("pages")], ["scroll", t("scroll")]] as [Settings["mode"], string][], (mode) => onChange({ ...settings, mode }))}
      {group(own("focus"), settings.focus, [[false, own("off")], [true, own("on")]] as [boolean, string][], (focus) => {
        // Full screen may only be asked for inside the tap itself.
        if (!props.outside) (focus ? enterFullscreen : leaveFullscreen)();
        onChange({ ...settings, focus });
      })}
      {settings.focus && settings.mode === "scroll" &&
        group(own("guide"), settings.guide, [[false, own("off")], [true, own("on")]] as [boolean, string][], (guide) => onChange({ ...settings, guide }))}
      <p class="hint">{own("focusHint")}</p>
    </div>
  );
}
