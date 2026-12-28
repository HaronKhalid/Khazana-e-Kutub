/** Shows the original pages of a PDF from the reader's own device. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { markOpened } from "../lib/continue";
import { translator, uiLang } from "../lib/i18n";
import { db, loadPosition, readSetting, savePosition, writeSetting } from "../lib/store";
import { readerStrings } from "../lib/strings/reader";
import { digits, pageLabel, pageOfLabel, pdfTranslator } from "../lib/strings/pdf";
import type { Book, Bookmark } from "../lib/types";
import { base } from "../reader/content";
import { decodePlace, handoffUrl, samePlace, type Place } from "../reader/handoff";
import { PlaceChoice, SharePanel, waitingKey } from "../reader/handoff-ui";
import { Back, Close, ContentsIcon } from "../reader/icons";
import { Sheet } from "../reader/Sheet";
import { anchorFromFraction, fractionOf, nextZoom, ZOOMS, type Anchor } from "./layout";
import { openPdf, type OpenPdf } from "./load";
import { cleanName } from "./meta";
import { Pages } from "./pages";
import "../styles/pdf.css";

type Tab = "contents" | "bookmarks" | "share";
type Entry = { title: string; depth: number; dest: string | unknown[] | null };
type Node = { title: string; dest: string | unknown[] | null; items: Node[] };

/** The file's contents as one list, with limits against a hostile outline. */
function flatten(nodes: Node[], depth = 0, into: Entry[] = []): Entry[] {
  for (const node of nodes) {
    if (into.length >= 2000) break;
    into.push({ title: cleanName(node.title) || "—", depth, dest: node.dest });
    if (depth < 5) flatten(node.items ?? [], depth + 1, into);
  }
  return into;
}

const Ribbon = ({ filled }: { filled: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" class={filled ? "ribbon filled" : "ribbon"}>
    <path d="M6 3h12v18l-6-4.500L6 21z" />
  </svg>
);

/** A PDF is a file on this device, with no chapters or text of its own here. */
const fileBook: Pick<Book, "lang" | "dir" | "origin" | "chapters"> = { lang: "en", dir: "ltr", origin: "device", chapters: [] };

export function PdfReader({ bookId }: { bookId: string }) {
  const lang = uiLang();
  const t = translator(lang);
  const p = pdfTranslator(lang);

  const [status, setStatus] = useState<"loading" | "ready" | "failed" | "missing">("loading");
  const [name, setName] = useState("");
  const [page, setPage] = useState(0);
  const [count, setCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [marks, setMarks] = useState<Bookmark[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [sheet, setSheet] = useState(false);
  const [tab, setTab] = useState<Tab>("contents");
  const [backTo, setBackTo] = useState<Anchor | null>(null);
  const [choice, setChoice] = useState<{ mine: Place; theirs: Place } | null>(null);
  const own = readerStrings(lang);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);

  // Mutable state: event handlers must always see the latest values.
  const r = useRef({
    pages: null as Pages | null,
    doc: null as OpenPdf | null,
    textVersion: "",
    dirty: false,
    timer: 0,
    moves: 0,
    jumpedTo: 0,
    incoming: null as Place | null,
  }).current;

  // ---------- Position ----------

  const flush = useCallback(() => {
    clearTimeout(r.timer);
    r.timer = 0;
    const { pages } = r;
    if (!pages?.count) return false;
    pages.follow();
    if (!r.dirty && !pages.moved) return false;
    r.dirty = pages.moved = false;
    const { anchor } = pages;
    savePosition({
      bookId,
      chapterId: "pdf",
      block: anchor.page,
      offset: anchor.offset,
      snippet: "",
      fraction: fractionOf(anchor, pages.count),
      textVersion: r.textVersion,
      updatedAt: Date.now(),
    });
    return true;
  }, []);

  const onScroll = () => {
    const { pages } = r;
    if (!pages?.count) return;
    setPage(pages.current());
    pages.update();
    // Not restarted by each event, so a long glide is saved as it goes.
    r.timer ||= window.setTimeout(() => {
      if (!flush()) return;
      if (++r.moves === 5) navigator.storage?.persist?.().catch(() => {});
      const stage = scrollerRef.current!;
      // Having read on for a while, the way back is no longer offered.
      if (Math.abs(stage.scrollTop - r.jumpedTo) > stage.clientHeight * 2) setBackTo(null);
    }, 200);
  };

  const go = (anchor: Anchor) => {
    const { pages } = r;
    if (!pages?.count) return;
    pages.show(anchor);
    r.jumpedTo = scrollerRef.current!.scrollTop;
    r.dirty = true;
    flush();
    setPage(pages.current());
    pages.update();
  };

  const jump = (anchor: Anchor) => {
    const { pages } = r;
    if (!pages) return;
    pages.follow();
    setBackTo(pages.anchor);
    closeSheet();
    go(anchor);
  };

  const goToEntry = async (entry: Entry) => {
    const pdf = r.doc?.pdf;
    if (!pdf || !entry.dest) return;
    try {
      const dest = typeof entry.dest === "string" ? await pdf.getDestination(entry.dest) : entry.dest;
      if (!dest) return;
      const ref = dest[0] as Parameters<typeof pdf.getPageIndex>[0] | number;
      const index = typeof ref === "number" ? ref : await pdf.getPageIndex(ref);
      if (!Number.isInteger(index) || index < 0 || index >= pdf.numPages) return;
      let offset = 0;
      // "XYZ left top zoom" and "FitH top" say how far down the page the heading is.
      const kind = (dest[1] as { name?: string } | undefined)?.name;
      const top = kind === "XYZ" ? dest[3] : kind === "FitH" ? dest[2] : null;
      if (typeof top === "number") {
        const viewport = (await pdf.getPage(index + 1)).getViewport({ scale: 1 });
        const y = viewport.convertToViewportPoint(0, top)[1]!;
        offset = Math.min(1000, Math.max(0, Math.round((y / viewport.height) * 1000)));
      }
      jump({ page: index, offset });
    } catch (error) {
      console.error(error);
    }
  };

  // ---------- A place from another device ----------

  const placeAt = (anchor: Anchor, pages: number): Place => ({
    chapterId: "pdf",
    block: anchor.page,
    offset: anchor.offset,
    snippet: "",
    fraction: fractionOf(anchor, pages),
    textVersion: r.textVersion,
  });
  const anchorFor = (place: Place, pages: number): Anchor =>
    place.chapterId === "pdf"
      ? { page: Math.min(place.block, pages - 1), offset: Math.min(place.offset, 1000) }
      : anchorFromFraction(place.fraction, pages);

  /** The link is dealt with: forget it, so a reload does not ask again. */
  const finishIncoming = () => {
    r.incoming = null;
    setChoice(null);
    if (readSetting(waitingKey(bookId))) writeSetting(waitingKey(bookId), null);
    if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
  };

  const takeIncoming = () => {
    const { pages, incoming } = r;
    if (!pages?.count || !incoming) return;
    pages.follow();
    const from = pages.anchor;
    finishIncoming();
    go(anchorFor(incoming, pages.count));
    setBackTo(from);
  };

  /** Two different places: the reader decides which to keep. */
  const offerIncoming = () => {
    const { pages, incoming } = r;
    if (!pages?.count || !incoming) return;
    pages.follow();
    const mine = placeAt(pages.anchor, pages.count);
    const theirs = placeAt(anchorFor(incoming, pages.count), pages.count);
    if (samePlace(mine, theirs)) finishIncoming();
    else setChoice({ mine, theirs });
  };

  // ---------- Zoom ----------

  const zoomTo = (value: number) => {
    const { pages } = r;
    if (!pages?.count) return;
    flush();
    setZoom(value);
    pages.resize(value);
    setPage(pages.current());
  };

  // ---------- Panel and browser Back ----------

  const openSheet = (name: Tab) => {
    setTab(name);
    if (!history.state?.sheet) history.pushState({ sheet: "pdf" }, "");
    setSheet(true);
  };
  const closeSheet = () => {
    if (history.state?.sheet) history.back();
    setSheet(false);
  };

  // ---------- Bookmarks ----------

  const reloadMarks = async () => {
    const list = await db.bookmarks.where("bookId").equals(bookId).toArray();
    setMarks(list.sort((a, b) => a.block - b.block || a.offset - b.offset));
  };
  const here = marks.filter((mark) => mark.block === page);

  const toggleBookmark = async () => {
    const { pages } = r;
    if (status !== "ready" || !pages?.count) return;
    flush();
    const index = pages.current();
    const existing = await db.bookmarks.where("bookId").equals(bookId).filter((m) => m.block === index).primaryKeys();
    if (existing.length) await db.bookmarks.bulkDelete(existing);
    else {
      const anchor = { page: index, offset: pages.anchor.page === index ? pages.anchor.offset : 0 };
      await db.bookmarks.add({
        bookId,
        chapterId: "pdf",
        block: anchor.page,
        offset: anchor.offset,
        snippet: "",
        fraction: fractionOf(anchor, pages.count),
        textVersion: r.textVersion,
        createdAt: Date.now(),
      });
    }
    await reloadMarks();
  };

  // ---------- Opening ----------

  useEffect(() => {
    let closed = false;
    if (history.state?.sheet) history.replaceState(null, "");

    void (async () => {
      try {
        const [book, file] = await Promise.all([db.books.get(bookId), db.files.get(bookId)]);
        if (!book || !file) return setStatus("missing");
        const fileName = book.fileName || book.title;
        setName(fileName);
        document.title = `${fileName} · Khazana-e-Kutub`;
        r.textVersion = book.textVersion;
        markOpened(bookId);
        const doc = await openPdf(file.data);
        if (closed) return void doc.close();
        r.doc = doc;
        const saved = await loadPosition(bookId);
        r.incoming = decodePlace(location.hash) ?? readSetting<Place>(waitingKey(bookId)) ?? null;
        // With no place of its own there is nothing to lose: go straight to the linked one.
        const start = saved ?? r.incoming;
        const anchor = start ? anchorFor(start, doc.pdf.numPages) : { page: 0, offset: 0 };
        const pages = new Pages(doc.pdf, scrollerRef.current!, columnRef.current!, p("pageFailed"));
        await pages.start(anchor);
        if (closed) return;
        r.pages = pages;
        setCount(pages.count);
        setPage(pages.current());
        setStatus("ready");
        if (saved) offerIncoming();
        else if (r.incoming) {
          finishIncoming();
          go(anchor);
        }
        await reloadMarks().catch(() => {});
        setEntries(flatten(((await doc.pdf.getOutline()) ?? []) as unknown as Node[]));
      } catch (error) {
        console.error(error);
        if (!closed) setStatus("failed");
      }
    })();

    const onPop = () => setSheet(!!history.state?.sheet);
    const onVisibility = () => document.visibilityState === "hidden" && flush();
    let width = 0;
    const observer = new ResizeObserver(() => {
      const next = scrollerRef.current!.clientWidth;
      // Only the height changes when a phone's address bar slides: nothing to lay out again.
      if (next === width) return r.pages?.update();
      width = next;
      // A scroll still waiting to be saved is taken in first, then the place is kept.
      if (r.timer) flush();
      r.pages?.resize();
    });
    observer.observe(scrollerRef.current!);
    const onHash = () => {
      const place = decodePlace(location.hash);
      if (!place) return;
      r.incoming = place;
      offerIncoming();
    };
    addEventListener("hashchange", onHash);
    addEventListener("popstate", onPop);
    addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      closed = true;
      flush();
      observer.disconnect();
      removeEventListener("hashchange", onHash);
      removeEventListener("popstate", onPop);
      removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      r.pages?.destroy();
      r.pages = null;
      void r.doc?.close();
    };
  }, [bookId]);

  // ---------- Keyboard ----------

  // Before paint, so a key pressed as a panel closes is not judged by the old state.
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (sheet || choice || event.ctrlKey || event.metaKey || event.altKey) return;
      const stage = scrollerRef.current!;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea")) return;
      const screen = stage.clientHeight * 0.9;
      const by = (top: number, left = 0) => stage.scrollBy({ top, left, behavior: "instant" });
      const actions: Record<string, () => void> = {
        ArrowDown: () => by(80),
        ArrowUp: () => by(-80),
        ArrowRight: () => by(0, 80),
        ArrowLeft: () => by(0, -80),
        PageDown: () => by(screen),
        PageUp: () => by(-screen),
        Home: () => go({ page: 0, offset: 0 }),
        End: () => by(stage.scrollHeight),
        "+": () => zoomTo(nextZoom(zoom, 1)),
        "=": () => zoomTo(nextZoom(zoom, 1)),
        "-": () => zoomTo(nextZoom(zoom, -1)),
        t: () => openSheet("contents"),
        b: () => void toggleBookmark(),
        Escape: () => setBackTo(null),
      };
      // Space on a button presses the button.
      if (!target.closest("button, a")) actions[" "] = () => by(event.shiftKey ? -screen : screen);
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  // ---------- View ----------

  const ready = status === "ready";
  const label = (name: Tab) => (name === "share" ? own("onPhone") : t(name));
  const here_ = sheet && tab === "share" && r.pages?.count ? placeAt(r.pages.anchor, r.pages.count) : null;
  const percent = digits(lang, Math.round(zoom * 100)) + (lang === "ur" ? "٪" : "%");

  return (
    <div class="pdf" dir={lang === "ur" ? "rtl" : "ltr"}>
      <header class="pdf-top">
        <a class="button icon" href={base} aria-label={t("home")}><Back /></a>
        <h1><bdi>{name}</bdi></h1>
        <button
          class="icon" disabled={!ready} aria-pressed={here.length > 0}
          aria-label={t(here.length ? "removeBookmark" : "addBookmark")}
          onClick={() => void toggleBookmark()}
        >
          <Ribbon filled={here.length > 0} />
        </button>
      </header>

      <main class="pdf-body">
        {/* Always left to right, so sideways scrolling behaves the same in both interfaces. */}
        <div class="pdf-scroll" dir="ltr" ref={scrollerRef} onScroll={onScroll} tabIndex={0} role="region" aria-label={p("pages")}>
          <div class="pdf-column" ref={columnRef} />
        </div>
        {backTo && (
          <button class="pdf-back" onClick={() => { go(backTo); setBackTo(null); }}>{t("backToWhere")}</button>
        )}
        {!ready && (
          <div class="message" role="status">
            <p>{t(status === "loading" ? "loading" : status === "missing" ? "notFound" : "loadFailed")}</p>
            {status === "failed" && <button class="primary" onClick={() => location.reload()}>{t("retry")}</button>}
            {status !== "loading" && <a class="button" href={base}>{t("home")}</a>}
          </div>
        )}
      </main>

      <footer class="pdf-dock">
        <button class="icon" disabled={!ready} aria-label={t("contents")} onClick={() => openSheet("contents")}>
          <ContentsIcon />
        </button>
        <p class="pdf-count">{ready ? pageOfLabel(lang, page + 1, count) : ""}</p>
        <button class="icon" disabled={!ready || zoom <= ZOOMS[0]!} aria-label={p("zoomOut")} onClick={() => zoomTo(nextZoom(zoom, -1))}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>
        <button class="icon pdf-zoom" disabled={!ready} title={p("fit")} aria-label={`${percent} · ${p("fit")}`} onClick={() => zoomTo(1)}>
          {percent}
        </button>
        <button class="icon" disabled={!ready || zoom >= ZOOMS.at(-1)!} aria-label={p("zoomIn")} onClick={() => zoomTo(nextZoom(zoom, 1))}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>
        </button>
      </footer>

      {sheet && (
        <Sheet
          class={lang === "ur" ? "from-right" : ""} label={label(tab)} closeLabel={t("close")} onClose={closeSheet}
          head={
            <div class="tabs" role="tablist">
              {(["contents", "bookmarks", "share"] as const).map((n) => (
                <button role="tab" key={n} aria-selected={tab === n} onClick={() => setTab(n)}>{label(n)}</button>
              ))}
            </div>
          }
        >
          {tab === "share" ? here_ && (
            <SharePanel
              url={handoffUrl(new URL(`${base}read/`, location.origin).href, bookId, here_)}
              book={fileBook} snippet="" lang={lang}
            />
          ) : tab === "contents" ? (
            entries.length === 0 ? <p class="note">{p("noContents")}</p> : (
              <ol class="list">
                {entries.map((entry, i) => (
                  <li key={i}>
                    <button
                      disabled={!entry.dest} style={{ paddingInlineStart: `${12 + entry.depth * 16}px` }}
                      onClick={() => void goToEntry(entry)}
                    >
                      <bdi>{entry.title}</bdi>
                    </button>
                  </li>
                ))}
              </ol>
            )
          ) : marks.length === 0 ? <p class="note">{p("noBookmarks")}</p> : (
            <ul class="list">
              {marks.map((mark) => (
                <li key={mark.id}>
                  <button onClick={() => jump({ page: mark.block, offset: mark.offset })}>
                    {pageLabel(lang, mark.block + 1)}
                  </button>
                  <button class="icon" aria-label={t("removeBookmark")} onClick={() => void db.bookmarks.delete(mark.id!).then(reloadMarks)}>
                    <Close />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      )}

      {choice && (
        // Closing keeps the place on this device.
        <Sheet class="choice-sheet" label={own("whichTitle")} closeLabel={t("close")} onClose={finishIncoming}>
          <PlaceChoice
            book={fileBook} lang={lang} mine={choice.mine} theirs={choice.theirs}
            where={(place) => pageLabel(lang, place.block + 1)}
            onMine={finishIncoming} onTheirs={takeIncoming}
          />
        </Sheet>
      )}
    </div>
  );
}
