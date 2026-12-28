/** The one panel with Contents, Bookmarks, Highlights and Search. */
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { translator, UiLang } from "../lib/i18n";
import { findMatches } from "../lib/normalise";
import { highlightStrings } from "../lib/strings/highlights";
import { num, readerStrings } from "../lib/strings/reader";
import type { Book, Bookmark, Chapter } from "../lib/types";
import { Logo } from "../ui/Logo";
import { FlagIcon, PhoneIcon, Ribbon, SearchIcon } from "./icons";

export type Tab = "contents" | "bookmarks" | "highlights" | "search";
export const TABS: Tab[] = ["contents", "bookmarks", "highlights", "search"];
export type Hit = { chapter: number; block: number; start: number; end: number; before: string; match: string; after: string };

/** A rough reading speed, in characters a minute. */
const PACE = { rtl: 800, ltr: 1100 };

export function PanelTabs(props: { tab: Tab; lang: UiLang; t: ReturnType<typeof translator>; onTab: (tab: Tab) => void }) {
  const { tab, lang, t, onTab } = props;
  return (
    <div class="tabs marks-tabs" role="tablist">
      {TABS.map((name) => (
        <button role="tab" key={name} aria-selected={tab === name} onClick={() => onTab(name)}>
          {name === "search" ? readerStrings(lang)("search") : name === "highlights" ? highlightStrings(lang)("highlights") : t(name)}
        </button>
      ))}
    </div>
  );
}

export function PanelBody(props: {
  tab: Tab;
  book: Book;
  lang: UiLang;
  t: ReturnType<typeof translator>;
  current: number;
  marks: Bookmark[];
  load: (index: number) => Promise<Chapter>;
  query: string;
  reportHref: string | null;
  onQuery: (query: string) => void;
  onChapter: (index: number) => void;
  onMark: (mark: Bookmark) => void;
  onUnmark: (mark: Bookmark) => void;
  onShare: () => void;
  onHit: (hit: Hit) => void;
  highlights: ComponentChildren;
}): ComponentChildren {
  const { tab, book, lang, t } = props;
  const own = readerStrings(lang);
  const chapterName = (index: number) => `${own("chapter")} ${num(lang, index + 1)}`;

  if (tab === "search") return <Search {...props} chapterName={chapterName} />;
  if (tab === "highlights") return props.highlights;

  if (tab === "bookmarks") {
    if (!props.marks.length) {
      return (
        <div class="empty">
          <Logo size={80} />
          <h3>{own("noBookmarks")}</h3>
          <p>{own("noBookmarksHint")}</p>
        </div>
      );
    }
    return (
      <ul class="list marks">
        {props.marks.map((mark) => {
          const index = book.chapters.findIndex((c) => c.id === mark.chapterId);
          return (
            <li key={mark.id}>
              <button onClick={() => props.onMark(mark)}>
                {index !== -1 && <small>{chapterName(index)}</small>}
                <span class="book-text" lang={book.lang} dir={book.dir}>{mark.snippet.trimEnd()}…</span>
              </button>
              <button class="icon" aria-label={t("removeBookmark")} onClick={() => props.onUnmark(mark)}>
                <Ribbon on />
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <h3 class="book-name" lang={book.lang} dir="auto">{book.title}</h3>
      <ol class="list contents">
        {book.chapters.map((chapter, i) => (
          <li key={chapter.id} class={i <= props.current ? "read" : undefined}>
            <button
              aria-current={i === props.current ? "true" : undefined}
              aria-describedby={`minutes-${i}`} onClick={() => props.onChapter(i)}
            >
              <span lang={book.lang} dir="auto">{chapter.title}</span>
            </button>
            {/* Outside the button, so a row's name is the chapter title alone. */}
            <small id={`minutes-${i}`}>{num(lang, Math.max(1, Math.round(chapter.chars / PACE[book.dir])))} {own("min")}</small>
          </li>
        ))}
      </ol>
      <div class="panel-actions">
        <button onClick={props.onShare}><PhoneIcon />{own("onPhone")}</button>
        {props.reportHref && (
          <a class="button" href={props.reportHref} target="_blank" rel="noopener"><FlagIcon />{own("report")}</a>
        )}
      </div>
    </>
  );
}

function Search(props: {
  book: Book;
  load: (index: number) => Promise<Chapter>;
  t: ReturnType<typeof translator>;
  query: string;
  onQuery: (query: string) => void;
  onHit: (hit: Hit) => void;
  chapterName: (index: number) => string;
}) {
  const { book, load, t, query } = props;
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current!.focus(), []);

  useEffect(() => {
    if (query.trim().length < 2) return setHits(null);
    let cancelled = false;
    const timer = setTimeout(async () => {
      const found: Hit[] = [];
      try {
        for (let c = 0; c < book.chapters.length && found.length < 100; c++) {
          const chapter = await load(c);
          chapter.blocks.forEach((block, b) => {
            for (const [start, end] of findMatches(block.text, query)) {
              if (found.length >= 100) break;
              const from = Math.max(0, start - 30);
              found.push({
                chapter: c, block: b, start, end,
                before: (from ? "…" : "") + block.text.slice(from, start),
                match: block.text.slice(start, end),
                after: block.text.slice(end, end + 40) + (end + 40 < block.text.length ? "…" : ""),
              });
            }
          });
        }
        if (!cancelled) {
          setFailed(false);
          setHits(found);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const groups = useMemo(() => {
    const map = new Map<number, Hit[]>();
    for (const hit of hits ?? []) map.set(hit.chapter, [...(map.get(hit.chapter) ?? []), hit]);
    return [...map];
  }, [hits]);

  return (
    <>
      <div class="search-field">
        <SearchIcon />
        <input
          ref={input} class="search-input" type="search" autoFocus dir="auto" value={query} placeholder={t("searchHint")}
          aria-label={t("search")} onInput={(e) => props.onQuery(e.currentTarget.value)}
        />
      </div>
      <div aria-live="polite">
        {failed && <p class="error">{t("loadFailed")}</p>}
        {hits?.length === 0 && <p class="note">{t("noResults")}</p>}
        {groups.map(([chapter, list]) => (
          <section key={chapter}>
            <h3 class="hit-chapter">
              {props.chapterName(chapter)} · <bdi lang={book.lang}>{book.chapters[chapter]!.title}</bdi>
            </h3>
            <ul class="list hits">
              {list.map((hit) => (
                <li key={`${hit.block}:${hit.start}`}>
                  <button onClick={() => props.onHit(hit)}>
                    <span class="book-text" lang={book.lang} dir={book.dir}>
                      {hit.before}<mark>{hit.match}</mark>{hit.after}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
