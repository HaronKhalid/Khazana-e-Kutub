/** The word-meaning sheet: a word from the page or typed in, its meanings, and the words looked up before. */
import { useEffect, useRef, useState } from "preact/hooks";
import type { Entry, Found, Lookup as Result, Sense } from "../lib/dictionary";
import {
  canKeepDictionary, dictionaryMegabytes, forgetAllWords, forgetWord, isDictionaryKept, keepDictionary, lookup, savedWords, saveWord,
  type SavedWord,
} from "../lib/dictionary-store";
import { langOf, type WordLang } from "../lib/dictionary-words";
import { translator, uiLang, type UiLang } from "../lib/i18n";
import { formOf, keepLabel, keptLabel, lookupStrings, noteNames, partOf, posName, removeWord } from "../lib/strings/lookup";
import { num, percentText } from "../lib/strings/reader";
import { Close, SearchIcon } from "./icons";
import { Sheet } from "./Sheet";

type Go = (word: string, lang: WordLang) => void;

const Words = (props: { list: string[]; lang: WordLang; go: Go }) => (
  <span class="lookup-words">
    {props.list.map((word) => (
      <button key={word} lang={props.lang} dir={props.lang === "ur" ? "rtl" : "ltr"} onClick={() => props.go(word, props.lang)}>{word}</button>
    ))}
  </span>
);

/** Senses under their part of speech. Meanings are in English, so they always read left to right. */
function Senses(props: { list: Sense[]; lang: WordLang; ui: UiLang; go: Go }) {
  const t = lookupStrings(props.ui);
  const groups = new Map<string, Sense[]>();
  for (const sense of props.list) groups.set(sense[0], [...(groups.get(sense[0]) ?? []), sense]);
  return (
    <>
      {[...groups].map(([pos, list]) => (
        <div class="lookup-group" key={pos}>
          <h4>{posName(props.ui, pos)}</h4>
          <ol dir="ltr">
            {list.map(([, meaning, notes, same, example], i) => (
              <li key={i}>
                {notes && <i class="lookup-note" lang={props.ui} dir="auto">{noteNames(props.ui, notes)}</i>}
                <span lang="en">{meaning}</span>
                {example && <q lang="en">{example}</q>}
                {!!same?.length && (
                  <div class="lookup-same">
                    <span class="visually-hidden">{t("same")}: </span>
                    <Words list={same} lang={props.lang} go={props.go} />
                  </div>
                )}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </>
  );
}

function OneEntry(props: { entry: Entry; lang: WordLang; ui: UiLang; go: Go }) {
  const { entry, lang, ui, go } = props;
  const t = lookupStrings(ui);
  return (
    <article class="lookup-entry">
      <header dir={lang === "ur" ? "rtl" : "ltr"}>
        <h3 lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>{entry.h}</h3>
        {entry.p && <span class="lookup-sound" lang={lang === "ur" ? "ur-Latn" : "en"} dir="ltr">{lang === "ur" ? entry.p : `/${entry.p}/`}</span>}
      </header>
      {entry.u && (
        <div class="lookup-urdu">
          <h4>{t("inUrdu")}</h4>
          <ul>
            {entry.u.map(([word, roman, sense]) => (
              <li key={word}>
                <button lang="ur" dir="rtl" onClick={() => go(word, "ur")}>{word}</button>
                <small dir="ltr">{[roman, sense].filter(Boolean).join(" · ")}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      {entry.s && <Senses list={entry.s} lang={entry.l === "en" ? "en" : lang} ui={ui} go={go} />}
      {entry.o && (
        <>
          {entry.s && <h4 class="lookup-older">{t("older")}</h4>}
          <Senses list={entry.o} lang={lang} ui={ui} go={go} />
        </>
      )}
      {entry.l && <p class="note">{t(entry.l)}</p>}
    </article>
  );
}

function Meanings(props: { result: Result; asked: string; ui: UiLang; go: Go }) {
  const { result, asked, ui, go } = props;
  const t = lookupStrings(ui);
  const { lang } = result;
  if (!result.found.length) {
    return (
      <div class="lookup-none">
        <h3>{t("none")}</h3>
        <p class="lookup-asked"><bdi lang={lang}>{asked}</bdi></p>
        <p class="note">{t("noneText")}</p>
        {result.close.length > 0 && (
          <>
            <h4>{t("close")}</h4>
            <Words list={result.close} lang={lang} go={go} />
          </>
        )}
      </div>
    );
  }
  const line = (parts: string[]) => (
    <p class="lookup-how">
      {parts.map((part, i) => (i === 1 ? part : <bdi key={i} lang={lang}>{part}</bdi>))}
    </p>
  );
  const name = (found: Found) => found.entries[0]?.h ?? found.key;
  return (
    <>
      {result.found[0]!.how === "part" && line(partOf(ui, asked))}
      {result.found.map((found) => (
        <section key={found.key}>
          {found.how === "form" && line(formOf(ui, asked, name(found)))}
          {found.entries.map((entry, i) => <OneEntry key={i} entry={entry} lang={lang} ui={ui} go={go} />)}
        </section>
      ))}
      {result.also.length > 0 && (
        <div class="lookup-also">
          <h4>{t("also")}</h4>
          <Words list={result.also} lang={lang} go={go} />
        </div>
      )}
    </>
  );
}

function KeepOffline({ lang, ui }: { lang: WordLang; ui: UiLang }) {
  const t = lookupStrings(ui);
  const [kept, setKept] = useState<boolean | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const running = useRef<AbortController | null>(null);
  useEffect(() => {
    setKept(null);
    setProgress(null);
    setFailed(false);
    let current = true;
    void isDictionaryKept(lang).then((yes) => current && setKept(yes)).catch(() => {});
    return () => {
      current = false;
      running.current?.abort();
    };
  }, [lang]);
  if (!canKeepDictionary() || kept === null) return null;
  if (kept) return <p class="note" role="status">{keptLabel(ui, lang)}</p>;

  const start = async () => {
    const control = new AbortController();
    running.current = control;
    setFailed(false);
    setProgress(0);
    try {
      await keepDictionary(lang, setProgress, control.signal);
      if (!control.signal.aborted) setKept(true);
    } catch {
      if (!control.signal.aborted) setFailed(true);
    }
    if (running.current === control) setProgress(null);
  };
  return (
    <div class="lookup-keep">
      {progress === null ? (
        <button onClick={() => void start()}>{keepLabel(ui, lang, num(ui, dictionaryMegabytes(lang)))}</button>
      ) : (
        <>
          <progress max={1} value={progress} aria-label={keepLabel(ui, lang, num(ui, dictionaryMegabytes(lang)))} />
          <span>{percentText(ui, Math.floor(progress * 100))}</span>
          <button onClick={() => running.current?.abort()}>{t("stop")}</button>
        </>
      )}
      <p class="note" role={failed ? "alert" : undefined}>{t(failed ? "keepFailed" : "keepText")}</p>
    </div>
  );
}

/** Names of works and licences stay as their owners write them. */
const Sources = ({ ui }: { ui: UiLang }) => {
  const t = lookupStrings(ui);
  const out = (href: string, text: string) => <a href={href} target="_blank" rel="noreferrer noopener">{text}</a>;
  return (
    <details class="lookup-sources">
      <summary>{t("sources")}</summary>
      <p>{t("sourcesText")}</p>
      <ul dir="ltr" lang="en">
        <li>
          {out("https://en-word.net/", "Open English WordNet 2026")}, © The Open English WordNet Team, based on Princeton WordNet,{" "}
          {out("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}
        </li>
        <li>
          {out("https://en.wiktionary.org/", "Wiktionary")}, © its contributors, extracted by {out("https://kaikki.org/", "kaikki.org")},{" "}
          {out("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0")}
        </li>
      </ul>
    </details>
  );
};

export function Lookup(props: { word?: string; lang?: WordLang; onClose: () => void }) {
  const ui = uiLang();
  const t = lookupStrings(ui);
  const [asked, setAsked] = useState<SavedWord | null>(props.word ? { word: props.word, lang: props.lang ?? langOf(props.word) } : null);
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const [words, setWords] = useState(savedWords);
  const [typed, setTyped] = useState(props.word ?? "");
  const top = useRef<HTMLFormElement>(null);

  const go: Go = (word, lang) => {
    setAsked({ word, lang });
    setTyped(word);
  };
  useEffect(() => {
    if (!asked) return;
    let current = true;
    setFailed(false);
    setResult(null);
    lookup(asked.word, asked.lang).then(
      (found) => {
        if (!current) return;
        setResult(found);
        top.current?.scrollIntoView({ block: "start" });
        if (found.found.length) setWords(saveWord(asked));
      },
      (error) => {
        console.error(error);
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [asked]);

  return (
    <Sheet class="lookup-sheet" label={t("title")} closeLabel={translator(ui)("close")} onClose={props.onClose}>
      <form
        class="search-field" role="search" ref={top}
        onSubmit={(event) => {
          event.preventDefault();
          const word = typed.trim();
          if (word) go(word, langOf(word));
          // Puts a phone's keyboard away, so the meaning is in view.
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <input
          class="search-input lookup-input" type="text" dir="auto" autocomplete="off" autocapitalize="none" spellcheck={false} enterkeyhint="search"
          maxLength={60} aria-label={t("field")} placeholder={t("hint")} value={typed} onInput={(e) => setTyped(e.currentTarget.value)}
        />
        <button class="icon" aria-label={t("go")}><SearchIcon /></button>
      </form>

      <div class="lookup-result" aria-live="polite" aria-busy={!!asked && !result && !failed}>
        {failed ? (
          <div class="lookup-none">
            <p>{t("failed")}</p>
            <button class="primary" onClick={() => setAsked({ ...asked! })}>{t("retry")}</button>
          </div>
        ) : result && asked ? (
          <Meanings result={result} asked={asked.word} ui={ui} go={go} />
        ) : (
          asked && <p class="note">{t("loading")}</p>
        )}
      </div>

      <section class="lookup-yours">
        <h3>{t("yours")}</h3>
        {words.length === 0 && <p class="note">{t("yoursText")}</p>}
        {words.length > 0 && (
          <>
            <ul>
              {words.map((word) => (
                <li key={word.lang + word.word}>
                  <button lang={word.lang} dir={word.lang === "ur" ? "rtl" : "ltr"} onClick={() => go(word.word, word.lang)}>{word.word}</button>
                  <button class="icon" aria-label={removeWord(ui, word.word)} onClick={() => setWords(forgetWord(word))}><Close /></button>
                </li>
              ))}
            </ul>
            <button class="lookup-clear" onClick={() => setWords(forgetAllWords())}>{t("clear")}</button>
          </>
        )}
      </section>
      <KeepOffline lang={asked?.lang ?? (ui === "ur" ? "ur" : "en")} ui={ui} />
      <Sources ui={ui} />
    </Sheet>
  );
}
