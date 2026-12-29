/** The bar for selected words, the sheet for one highlight, and the panel's list. */
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { WordLang } from "../lib/dictionary-words";
import type { UiLang } from "../lib/i18n";
import { highlightStrings } from "../lib/strings/highlights";
import { lookupStrings } from "../lib/strings/lookup";
import { num, readerStrings } from "../lib/strings/reader";
import { HIGHLIGHT_COLOURS, type Book, type HighlightColour } from "../lib/types";
import { Logo } from "../ui/Logo";
import { asText, groups, MAX_NOTE, type Group } from "./highlights";
import { selectedWord } from "./lookup-word";
import type { Highlights } from "./useHighlights";

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No clipboard over plain http (a phone on the same Wi-Fi): the old way still works.
    const field = document.createElement("textarea");
    field.value = text;
    field.readOnly = true;
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    (document.querySelector("dialog[open]") ?? document.body).append(field);
    field.select();
    const done = document.execCommand("copy");
    field.remove();
    return done;
  }
}

/** Shown only while words are selected. It stays clear of the phone's own menu, at a screen edge. */
export function SelectionBar(props: {
  highlights: Highlights;
  lang: UiLang;
  /** Changes when the page does: a selection left behind on another page is dropped. */
  where: string;
  onShow: () => void;
  onNote: (key: string) => void;
  /** The text itself, to find the whole word a selection touches, and what opens its meaning. */
  flow: RefObject<HTMLElement | null>;
  onMeaning: (word: string, lang: WordLang) => void;
}) {
  const own = highlightStrings(props.lang);
  const latest = useRef(props);
  latest.current = props;
  const [selected, setSelected] = useState<(ReturnType<Highlights["selection"]> & { top: boolean; word: ReturnType<typeof selectedWord> }) | null>(null);
  const [said, setSaid] = useState<"copied" | "copyFailed" | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    let timer = 0;
    let mouseDown = false;
    const read = () => {
      const found = latest.current.highlights.selection();
      setSaid(null);
      if (!found) return setSelected(null);
      latest.current.onShow();
      // If the words are at the foot of the screen, the bar goes to the top instead.
      setSelected({ ...found, word: selectedWord(latest.current.flow.current), top: found.box.bottom > innerHeight - 110 && found.box.top > 130 });
    };
    const later = () => {
      clearTimeout(timer);
      // Not while the mouse is still dragging. A short wait also lets a press on
      // the bar arrive before the selection it came for is reported gone.
      if (!mouseDown) timer = window.setTimeout(read, getSelection()?.isCollapsed ? 250 : 120);
    };
    const down = (e: PointerEvent) => {
      mouseDown = e.pointerType === "mouse" && !(e.target as Element).closest?.(".hl-bar");
    };
    const up = () => {
      if (!mouseDown) return;
      mouseDown = false;
      later();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && getSelection()?.removeAllRanges();
    document.addEventListener("selectionchange", later);
    addEventListener("pointerdown", down);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    addEventListener("keydown", key);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", later);
      removeEventListener("pointerdown", down);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      removeEventListener("keydown", key);
    };
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    getSelection()?.removeAllRanges();
    setSelected(null);
  }, [props.where]);

  const done = () => {
    getSelection()?.removeAllRanges();
    setSelected(null);
  };

  const mark = async (colour: HighlightColour, note: boolean) => {
    if (!selected || busy.current) return;
    busy.current = true;
    const key = await props.highlights.add(selected.parts, colour);
    busy.current = false;
    if (!key) return;
    done();
    if (note) props.onNote(key);
  };

  if (!selected) return null;
  return (
    <div
      class={`hl-bar${selected.top ? " top" : ""}`} role="toolbar" aria-label={own("selected")}
      dir={props.lang === "ur" ? "rtl" : "ltr"}
      // Pressing a button must not clear the selection it acts on.
      onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
    >
      <div class="hl-colours">
        {HIGHLIGHT_COLOURS.map((colour) => (
          <button key={colour} class="hl-dot" aria-label={`${own("highlight")}: ${own(colour)}`} onClick={() => void mark(colour, false)}>
            <i class={`hl-${colour}`} />
          </button>
        ))}
      </div>
      {selected.word && (
        <button
          class="hl-action hl-meaning"
          onClick={() => {
            const { word, lang } = selected.word!;
            done();
            props.onMeaning(word, lang);
          }}
        >
          {lookupStrings(props.lang)("meaning")}
        </button>
      )}
      <button class="hl-action" onClick={() => void mark("yellow", true)}>{own("addNote")}</button>
      <button
        class="hl-action" aria-live="polite"
        onClick={() => void copy(selected.text).then((ok) => setSaid(ok ? "copied" : "copyFailed"))}
      >
        {own(said ?? "copy")}
      </button>
      {props.highlights.failed && <p class="error" role="alert">{own("notSaved")}</p>}
    </div>
  );
}

/** One highlight: its words, colour and note. Every change is saved as it is made. */
export function HighlightSheet(props: {
  highlights: Highlights;
  book: Book;
  lang: UiLang;
  target: { key: string; write: boolean };
  onClose: () => void;
}) {
  const own = highlightStrings(props.lang);
  const { highlights, book, target } = props;
  const group = groups(book, highlights.rows).find((g) => g.key === target.key);
  const [asking, setAsking] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // After the dialog has opened and taken the focus.
    if (target.write) setTimeout(() => field.current?.focus(), 50);
  }, []);
  if (!group) return null;

  const remove = () => {
    highlights.remove(group.key);
    props.onClose();
  };

  return (
    <div class="hl-edit">
      <p class={`book-text hl-quote hl-${group.colour}`} lang={book.lang} dir={book.dir}>{group.text}</p>
      <div class="hl-colours" role="group">
        {HIGHLIGHT_COLOURS.map((colour) => (
          <button
            key={colour} class="hl-dot" aria-label={own(colour)} aria-pressed={group.colour === colour}
            onClick={() => highlights.change(group.key, { colour })}
          >
            <i class={`hl-${colour}`} />
          </button>
        ))}
      </div>
      <label class="hl-note-field">
        <span class="legend">{own("note")}</span>
        <textarea
          ref={field} dir="auto" rows={4} maxLength={MAX_NOTE} placeholder={own("noteHint")} value={group.note}
          onInput={(e) => highlights.change(group.key, { note: e.currentTarget.value })}
        />
      </label>
      {highlights.failed && <p class="error" role="alert">{own("notSaved")}</p>}
      {asking ? (
        <div class="hl-ask" role="alert">
          <p>{own("removeAsk")}</p>
          <button onClick={remove}>{own("removeYes")}</button>
          <button class="primary" onClick={() => setAsking(false)}>{own("keep")}</button>
        </div>
      ) : (
        <div class="hl-buttons">
          <button class="hl-remove" onClick={() => (group.note.trim() ? setAsking(true) : remove())}>{own("remove")}</button>
          <button class="primary" onClick={props.onClose}>{own("done")}</button>
        </div>
      )}
    </div>
  );
}

export function HighlightList(props: {
  highlights: Highlights;
  book: Book;
  lang: UiLang;
  onJump: (group: Group) => void;
  /** Without this, only a tap on the page could change one: no use to a keyboard. */
  onEdit: (key: string) => void;
}) {
  const own = highlightStrings(props.lang);
  const { book, lang } = props;
  const list = groups(book, props.highlights.rows);
  const [said, setSaid] = useState<"copied" | "copyFailed" | null>(null);

  if (!list.length) {
    return (
      <div class="empty">
        <Logo size={80} />
        <h3>{own("none")}</h3>
        <p>{own("noneHint")}</p>
      </div>
    );
  }

  const chapters = [...new Set(list.map((g) => g.chapter))];
  return (
    <>
      <div class="panel-actions hl-copy">
        <button onClick={() => void copy(asText(book, list, own("note"))).then((ok) => setSaid(ok ? "copied" : "copyFailed"))}>
          <span aria-live="polite">{own(said ?? "copyAll")}</span>
        </button>
      </div>
      {chapters.map((chapter) => (
        <section key={chapter}>
          {chapter !== -1 && (
            <h3 class="hit-chapter">
              {readerStrings(lang)("chapter")} {num(lang, chapter + 1)} · <bdi lang={book.lang}>{book.chapters[chapter]!.title}</bdi>
            </h3>
          )}
          <ul class="list marks hl-list">
            {list.filter((g) => g.chapter === chapter).map((group) => (
              <li key={group.key}>
                <button onClick={() => props.onJump(group)}>
                  <span class={`book-text hl-quote hl-${group.colour}`} lang={book.lang} dir={book.dir}>{group.text}</span>
                  {group.note && <span class="hl-note-text" dir="auto">{group.note}</span>}
                </button>
                <button class="icon" aria-label={own("edit")} onClick={() => props.onEdit(group.key)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L8 19zM14 7l3 3" /></svg>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
