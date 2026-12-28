/** The font list in Text settings: each name in its own face, and the reader's own fonts. */
import { useEffect, useState } from "preact/hooks";
import { addOwnFont, FontError, hasJameel, listOwnFonts, removeOwnFont } from "../lib/fonts";
import { FONT_NAMES } from "../lib/font-names";
import type { Key, UiLang } from "../lib/i18n";
import { DEFAULTS, fontOf, FONTS, JAMEEL, ownFamily, type Settings } from "../lib/settings";
import { typeStrings } from "../lib/strings/type";
import type { OwnFont } from "../lib/types";
import { Close } from "./icons";

const ERRORS = { type: "fontType", big: "fontBig", bad: "fontBad", full: "fontFull" } as const;

/** Drawn outlines, so that looking at the list downloads no font. */
function Name({ id, label }: { id: string; label: string }) {
  const art = FONT_NAMES[id];
  if (!art) return <span class="font-text" style={id === "sans" ? { fontFamily: "system-ui" } : undefined}>{label}</span>;
  return <svg class="font-name" viewBox={art.box} style={{ width: `${art.width * 18}px` }} aria-hidden="true"><path d={art.d} /></svg>;
}

export function FontPicker(props: {
  t: (key: Key) => string;
  lang: UiLang;
  script: "ur" | "en";
  settings: Settings;
  onChange: (next: Settings) => void;
}) {
  const { t, lang, script, settings, onChange } = props;
  const s = typeStrings(lang);
  const type = settings[script];
  const [own, setOwn] = useState<OwnFont[] | null>(null);
  const [jameel, setJameel] = useState(false);
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const pick = (font: string) => onChange({ ...settings, [script]: { ...type, font } });

  const reload = () => listOwnFonts().then(setOwn, () => setOwn([]));
  useEffect(() => {
    void reload();
    if (script === "ur") void hasJameel().then(setJameel);
  }, []);

  // A font that is no longer here shows as the usual one, which is what is being drawn.
  const current =
    (type.font === JAMEEL.id && !jameel) || (type.font.startsWith("own:") && own && !own.some((f) => f.id === type.font))
      ? DEFAULTS[script].font
      : fontOf(type, script).id;

  const add = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setError(null);
    try {
      const font = await addOwnFont(file);
      await reload();
      pick(font.id);
    } catch (problem) {
      console.error(problem);
      setError(problem instanceof FontError ? problem.code : "bad");
    }
  };

  const remove = async (id: string) => {
    await removeOwnFont(id);
    await reload();
    const next = { ...settings };
    for (const key of ["ur", "en"] as const) if (next[key].font === id) next[key] = { ...next[key], font: DEFAULTS[key].font };
    onChange(next);
  };

  return (
    <div role="group" aria-label={t("font")}>
      <span class="legend" aria-hidden="true">{t("font")}</span>
      <div class="fonts">
        {FONTS[script].map((font) => (
          <button key={font.id} data-value={font.id} aria-label={font.label} aria-pressed={current === font.id} onClick={() => pick(font.id)}>
            <Name id={font.id} label={font.label} />
          </button>
        ))}
        {jameel && (
          <button data-value={JAMEEL.id} aria-label={JAMEEL.label} aria-pressed={current === JAMEEL.id} onClick={() => pick(JAMEEL.id)}>
            <span class="font-text" lang="ur" style={{ fontFamily: JAMEEL.family }}>جمیل نوری نستعلیق</span>
          </button>
        )}
      </div>
      {!!own?.length && (
        <ul class="own-fonts" aria-label={s("yourFonts")}>
          {own.map((font) => (
            <li key={font.id}>
              <div class="fonts" style={{ flex: "1", minWidth: 0 }}>
                <button data-value={font.id} aria-pressed={current === font.id} onClick={() => pick(font.id)}>
                  <bdi class="font-text" style={{ fontFamily: `${ownFamily(font.id)}, system-ui` }}>{font.name}</bdi>
                </button>
              </div>
              <button class="icon" aria-label={`${s("removeFont")}: ${font.name}`} onClick={() => void remove(font.id)}>
                <Close />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div class="add-font">
        <label class="button">
          {s("addFont")}
          <input
            class="visually-hidden" type="file"
            accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
            onChange={(e) => void add(e.currentTarget)}
          />
        </label>
        <p class="hint">{script === "ur" && !jameel ? `${s("jameelHint")} ` : ""}{s("fontPrivate")}</p>
        {error && <p class="font-error" role="alert">{s(ERRORS[error])}</p>}
      </div>
    </div>
  );
}
