/**
 * Reading settings outside a book. The controls are the reader's own, so the two
 * always agree; a short sample shows what the text of a book will look like.
 */
import { useEffect, useState } from "preact/hooks";
import { ensureFont } from "../lib/fonts";
import { translator, type UiLang } from "../lib/i18n";
import "../lib/reading-fonts";
import { loadSettings, MARGINS, saveSettings, textLook, type Script, type Settings } from "../lib/settings";
import { typeStrings } from "../lib/strings/type";
import { AaPanel } from "../reader/AaPanel";
import { Sheet } from "../reader/Sheet";

// Invented for this preview; it is not from any book.
const SAMPLE = {
  ur: ["یہ صرف ایک نمونہ ہے۔ آپ کی کتابوں کا متن اسی انداز میں نظر آئے گا۔", "فونٹ، حجم اور فاصلہ بدل کر دیکھیں کہ کون سا انداز آنکھوں کو اچھا لگتا ہے۔"],
  en: ["This is only a sample. The text of your books will look like this.", "Change the font, size and spacing to find what is easiest on your eyes."],
};

export default function Appearance(props: { lang: UiLang; onClose: () => void; onChange: (next: Settings) => void }) {
  const { lang } = props;
  const s = typeStrings(lang);
  const t = translator(lang);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [script, setScript] = useState<Script>(lang);
  const change = (next: Settings) => {
    saveSettings(next);
    setSettings(next);
    props.onChange(next);
  };
  const type = settings[script];
  const look = textLook(type, script);
  // Fetch the chosen font for the sample; the browser redraws it when it arrives.
  useEffect(() => void ensureFont(type, script), [type.font, script]);

  return (
    <Sheet class="appearance" label={s("appearance")} closeLabel={t("close")} onClose={props.onClose}>
      <div class="preview" role="figure" aria-label={s("preview")}>
        <div
          class="flow preview-text" lang={script} dir={script === "ur" ? "rtl" : "ltr"}
          data-align={type.align} data-para={type.para}
          style={{ fontFamily: look.family, fontSize: `${look.size}px`, lineHeight: look.lineHeight, paddingInline: `${MARGINS[type.margin]}px` }}
        >
          {SAMPLE[script].map((line) => <p class="block block-p" key={line}>{line}</p>)}
        </div>
      </div>
      <p class="hint">{s("appearanceNote")}</p>
      <div class="options" role="group" aria-label={s("textFor")}>
        {(["ur", "en"] as const).map((id) => (
          <button key={id} aria-pressed={script === id} onClick={() => setScript(id)}>
            {s(id === "ur" ? "urduBooks" : "englishBooks")}
          </button>
        ))}
      </div>
      {/* A new list for each language: it asks the device for Jameel only for Urdu. */}
      <AaPanel key={script} t={t} lang={lang} script={script} settings={settings} onChange={change} outside />
    </Sheet>
  );
}
