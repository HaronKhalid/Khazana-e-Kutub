import { useEffect, useState } from "preact/hooks";
import { uiLang, type UiLang } from "../lib/i18n";
import { contributeStrings, contributeTranslator } from "../lib/strings/contribute";

/** The interface strings, following the language button wherever it sits. */
export function useContributeStrings() {
  const [lang, setLang] = useState<UiLang>(uiLang());
  useEffect(() => {
    const root = document.documentElement;
    const watch = new MutationObserver(() => setLang(root.lang === "ur" ? "ur" : "en"));
    watch.observe(root, { attributes: true, attributeFilter: ["lang"] });
    return () => watch.disconnect();
  }, []);
  return { lang, t: contributeTranslator(lang) };
}

type Key = keyof typeof contributeStrings;

export function Steps({ steps, lang, t }: { steps: [Key, Key][]; lang: UiLang; t: (key: Key) => string }) {
  const digits = lang === "ur" ? "۱۲۳۴" : "1234";
  return (
    <ol class="steps">
      {steps.map(([title, text], i) => (
        <li>
          <span class="step-number" aria-hidden="true">{digits[i]}</span>
          <div>
            <h3>{t(title)}</h3>
            <p>{t(text)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
