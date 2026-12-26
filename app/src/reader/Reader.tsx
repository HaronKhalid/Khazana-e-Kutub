import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { chapterProgress, translator, uiLang } from "../lib/i18n";
import { findMatches } from "../lib/normalise";
import { chapterAtFraction, charsBefore, fractionAt, pointAtChars, relocate, snippetAt } from "../lib/position";
import {
  familyOf, LINE_HEIGHTS, loadSettings, MARGINS, saveSettings, script, type Settings,
} from "../lib/settings";
import { db, loadPosition, savePosition } from "../lib/store";
import type { Block, Book, Bookmark, Chapter } from "../lib/types";
import { AaPanel } from "./AaPanel";
import { base, chapterLoader, findBook } from "./content";
import { renderBlocks } from "./dom";
import { Back, ContentsIcon, Nuqta, SearchIcon } from "./icons";
import { Paginator, type Point } from "./paginator";
import { Sheet } from "./Sheet";

type SheetName = "contents" | "bookmarks" | "aa" | "search";
type Target = Point | "end" | ((blocks: Block[]) => Point);
type Place = { chapter: number; point: Point };
type Hit = { chapter: number; block: number; start: number; end: number; before: string; match: string; after: string };
type View = { chapter: number; page: number; pages: number; percent: number; fraction: number; marked: number[] };

const EMPTY_VIEW: View = { chapter: 0, page: 0, pages: 1, percent: 0, fraction: 0, marked: [] };
const SAMPLE = { ur: "اردو متن ہے", en: "Sample text" };

export function Reader({ bookId }: { bookId: string }) {
  const lang = uiLang();
  const t = translator(lang);

  const [book, setBook] = useState<Book | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed" | "missing">("loading");
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [view, setView] = useState<View>(EMPTY_VIEW);
  const [bars, setBars] = useState(false);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [backTo, setBackTo] = useState<Place | null>(null);
  const [marks, setMarks] = useState<Bookmark[]>([]);
  const [wide, setWide] = useState(() => matchMedia("(min-width: 900px)").matches);

  const stageRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);

  // Mutable reading state: events must always see the latest values.
  const r = useRef({
    book: null as Book | null,
    settings,
    marks: [] as Bookmark[],
    paginator: null as Paginator | null,
    loader: null as ReturnType<typeof chapterLoader> | null,
    chapter: null as Chapter | null,
    index: 0,
    anchor: { block: 0, offset: 0 } as Point,
    ready: false,
    dirty: false,
    token: 0,
    saveTimer: 0,
    scrollTimer: 0,
    scrollAt: -1,
    turns: 0,
    retry: null as null | (() => void),
  }).current;
  r.settings = settings;
  r.marks = marks;

  const typeOf = (b: Book) => r.settings[script(b.dir)];

  // ---------- Position ----------

  const flush = useCallback(() => {
    clearTimeout(r.saveTimer);
    const { book, chapter, anchor, index } = r;
    if (!r.ready || !r.dirty || !book || !chapter) return;
    r.dirty = false;
    savePosition({
      bookId: book.id,
      chapterId: chapter.id,
      block: anchor.block,
      offset: anchor.offset,
      snippet: snippetAt(chapter.blocks, anchor.block, anchor.offset),
      fraction: fractionAt(book.chapters, index, charsBefore(chapter.blocks, anchor.block, anchor.offset)),
      textVersion: book.textVersion,
      updatedAt: Date.now(),
    });
  }, []);

  const scheduleSave = () => {
    r.dirty = true;
    clearTimeout(r.saveTimer);
    r.saveTimer = window.setTimeout(flush, 300);
  };

  // ---------- Layout ----------

  const refresh = () => {
    const { book, chapter, paginator, anchor, index } = r;
    if (!book || !chapter || !paginator) return;
    const fraction = fractionAt(book.chapters, index, charsBefore(chapter.blocks, anchor.block, anchor.offset));
    const onScreen = (mark: Bookmark) => {
      if (mark.chapterId !== chapter.id) return false;
      const at = relocate(chapter.blocks, mark);
      if (!at) return false;
      return paginator.mode === "pages"
        ? paginator.pageOf(at) === paginator.page
        : at.block === anchor.block && Math.abs(at.offset - anchor.offset) < 200;
    };
    setView({
      chapter: index,
      page: paginator.page,
      pages: paginator.pageCount,
      fraction,
      percent: Math.round(fraction * 100),
      marked: r.marks.filter(onScreen).map((m) => m.id!),
    });
  };

  const show = (point: Point) => {
    const paginator = r.paginator!;
    if (paginator.mode === "pages") paginator.goToPage(paginator.pageOf(point));
    else {
      paginator.scrollTo(point);
      r.scrollAt = stageRef.current!.scrollTop;
    }
  };

  const layout = () => {
    const { book, paginator, chapter } = r;
    const flow = flowRef.current;
    if (!book || !paginator || !chapter || !flow) return;
    const type = typeOf(book);
    const rtl = book.dir === "rtl";
    flow.classList.remove("slide");
    flow.dir = book.dir;
    flow.lang = book.lang;
    flow.dataset.align = type.align;
    flow.style.fontFamily = `${familyOf(type)}, ${rtl ? '"Noto Naskh Arabic", serif' : "serif"}`;
    flow.style.fontSize = `${type.size}px`;
    flow.style.lineHeight = String(LINE_HEIGHTS[type.font][type.spacing]);
    paginator.layout({
      mode: r.settings.mode,
      dir: book.dir,
      margin: MARGINS[type.margin]!,
      fontPx: type.size,
      // Comfortable measure: about 66 characters for English, a little less for Urdu.
      maxEm: rtl ? 28 : 33,
      minEm: rtl ? 20 : 23,
    });
    // The anchor is not recalculated here, so repeated changes never drift.
    show(r.anchor);
  };

  const relayout = () => {
    if (!r.ready) return;
    layout();
    refresh();
  };

  const fontsReady = (b: Book) => {
    const type = typeOf(b);
    const sample = SAMPLE[script(b.dir)];
    const wanted = Promise.all(
      ["400", "700"].map((weight) => document.fonts.load(`${weight} ${type.size}px ${familyOf(type)}`, sample)),
    ).catch(() => undefined);
    // On a very slow connection, show fallback text; layout runs again when the font lands.
    return Promise.race([wanted, new Promise((done) => setTimeout(done, 4000))]);
  };

  const openChapter = async (index: number, target: Target, userMove = true) => {
    const { book, loader } = r;
    if (!book || !loader || index < 0 || index >= book.chapters.length) return false;
    const token = ++r.token;
    let chapter: Chapter;
    let images: Map<string, string>;
    try {
      chapter = await loader.load(index);
      images = await loader.images(chapter);
      await fontsReady(book);
    } catch (error) {
      console.error(error);
      if (token === r.token) {
        r.retry = () => {
          setStatus(r.ready ? "ready" : "loading");
          void openChapter(index, target, userMove);
        };
        setStatus("failed");
      }
      return false;
    }
    if (token !== r.token) return false;

    r.chapter = chapter;
    r.index = index;
    r.paginator!.page = 0;
    renderBlocks(flowRef.current!, chapter.blocks, book.lang, book.dir, (key) => images.get(key) ?? "");
    for (const img of flowRef.current!.querySelectorAll("img")) img.addEventListener("load", relayout, { once: true });
    r.anchor = { block: 0, offset: 0 };
    stageRef.current!.scrollTop = 0;
    layout();

    if (target === "end") {
      const paginator = r.paginator!;
      if (paginator.mode === "pages") paginator.goToPage(paginator.pageCount - 1);
      else stageRef.current!.scrollTop = stageRef.current!.scrollHeight;
      r.scrollAt = stageRef.current!.scrollTop;
      r.anchor = paginator.firstVisible();
    } else {
      r.anchor = typeof target === "function" ? target(chapter.blocks) : target;
      show(r.anchor);
    }
    r.ready = true;
    setStatus("ready");
    if (userMove) scheduleSave();
    refresh();
    if (index + 1 < book.chapters.length) loader.load(index + 1).catch(() => {});
    return true;
  };

  // ---------- Moving ----------

  const counted = () => {
    r.turns++;
    if (r.turns === 5) navigator.storage?.persist?.().catch(() => {});
    if (r.turns > 3) setBackTo(null);
  };

  const turn = (step: 1 | -1) => {
    const { paginator, book } = r;
    if (!r.ready || !paginator || !book) return;
    if (paginator.mode === "scroll") {
      const stage = stageRef.current!;
      const atEnd = stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2;
      if (step === 1 && atEnd) void openChapter(r.index + 1, { block: 0, offset: 0 });
      else if (step === -1 && stage.scrollTop <= 1) void openChapter(r.index - 1, "end");
      else stage.scrollBy({ top: step * (stage.clientHeight - 60) });
      return;
    }
    const next = paginator.page + step;
    counted();
    if (next < 0) void openChapter(r.index - 1, "end");
    else if (next >= paginator.pageCount) void openChapter(r.index + 1, { block: 0, offset: 0 });
    else {
      flowRef.current!.classList.add("slide");
      paginator.goToPage(next);
      r.anchor = paginator.firstVisible();
      scheduleSave();
      refresh();
    }
  };

  const onScroll = () => {
    if (!r.ready || r.paginator?.mode !== "scroll") return;
    // Ignore the echo of our own restoring scroll.
    if (Math.abs(stageRef.current!.scrollTop - r.scrollAt) < 2) return;
    r.scrollAt = -1;
    clearTimeout(r.scrollTimer);
    r.scrollTimer = window.setTimeout(settleScroll, 200);
  };
  const settleScroll = () => {
    clearTimeout(r.scrollTimer);
    r.scrollTimer = 0;
    if (!r.ready || r.paginator?.mode !== "scroll") return;
    r.anchor = r.paginator.firstVisible();
    scheduleSave();
    refresh();
  };

  // ---------- Sheets and browser Back ----------

  const openSheet = (name: SheetName) => {
    // Pinned contents are already on screen: a hidden sheet would swallow the keyboard.
    if (name === "contents" && matchMedia("(min-width: 900px)").matches && r.settings.pinned) return setTab("contents");
    if (history.state?.sheet) history.replaceState({ sheet: name }, "");
    else history.pushState({ sheet: name }, "");
    setSheet(name);
  };
  const closeSheet = () => {
    if (history.state?.sheet) history.back();
    setSheet(null);
  };

  const jump = async (chapter: number, target: Target, remember = true) => {
    const from = { chapter: r.index, point: { ...r.anchor } };
    closeSheet();
    if (!(await openChapter(chapter, target))) return false;
    r.turns = 0;
    setBackTo(remember ? from : null);
    return true;
  };

  const goToSaved = (mark: Bookmark) => {
    const b = r.book!;
    let chapter = b.chapters.findIndex((c) => c.id === mark.chapterId);
    const fallback = chapterAtFraction(b.chapters, mark.fraction);
    if (chapter === -1) chapter = fallback.chapter;
    void jump(chapter, (blocks) => relocate(blocks, mark) ?? pointAtChars(blocks, fallback.chars));
  };

  // ---------- Bookmarks ----------

  const reloadMarks = async () => {
    const list = await db.bookmarks.where("bookId").equals(bookId).toArray();
    list.sort((a, b) => a.fraction - b.fraction);
    r.marks = list;
    setMarks(list);
    refresh();
  };

  const toggleBookmark = async () => {
    const { book, chapter, anchor } = r;
    if (!r.ready || !book || !chapter) return;
    if (view.marked.length) await db.bookmarks.bulkDelete(view.marked);
    else {
      await db.bookmarks.add({
        bookId: book.id,
        chapterId: chapter.id,
        block: anchor.block,
        offset: anchor.offset,
        snippet: snippetAt(chapter.blocks, anchor.block, anchor.offset),
        fraction: fractionAt(book.chapters, r.index, charsBefore(chapter.blocks, anchor.block, anchor.offset)),
        textVersion: book.textVersion,
        createdAt: Date.now(),
      });
    }
    await reloadMarks();
  };

  // ---------- Opening the book ----------

  const openBook = async () => {
    setStatus("loading");
    let found: Book | undefined;
    try {
      found = await findBook(bookId);
    } catch (error) {
      console.error(error);
      r.retry = () => void openBook();
      return setStatus("failed");
    }
    if (!found) return setStatus("missing");
    r.book = found;
    r.loader = chapterLoader(found);
    setBook(found);
    document.title = `${found.title} · Khazana-e-Kutub`;
    await reloadMarks().catch(() => {});

    const saved = await loadPosition(found.id);
    if (!saved) return void openChapter(0, { block: 0, offset: 0 });
    let index = found.chapters.findIndex((c) => c.id === saved.chapterId);
    const fallback = chapterAtFraction(found.chapters, saved.fraction);
    const known = index !== -1;
    if (!known) index = fallback.chapter;
    void openChapter(
      index,
      (blocks) => (known ? relocate(blocks, saved) : null) ?? pointAtChars(blocks, fallback.chars),
      false,
    );
  };

  useEffect(() => {
    r.paginator = new Paginator(stageRef.current!, flowRef.current!);
    if (history.state?.sheet) history.replaceState(null, "");
    void openBook();

    const onPop = () => setSheet((history.state?.sheet as SheetName | undefined) ?? null);
    const onHide = () => {
      if (r.scrollTimer) settleScroll();
      flush();
    };
    const onVisibility = () => document.visibilityState === "hidden" && onHide();
    const media = matchMedia("(min-width: 900px)");
    const onMedia = () => setWide(media.matches);
    let frame = 0;
    let size = "";
    const observer = new ResizeObserver(() => {
      const next = `${stageRef.current!.clientWidth}x${stageRef.current!.clientHeight}`;
      if (next === size) return;
      size = next;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(relayout);
    });
    observer.observe(stageRef.current!);
    addEventListener("popstate", onPop);
    addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    document.fonts.addEventListener("loadingdone", relayout);
    media.addEventListener("change", onMedia);
    return () => {
      observer.disconnect();
      removeEventListener("popstate", onPop);
      removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      document.fonts.removeEventListener("loadingdone", relayout);
      media.removeEventListener("change", onMedia);
    };
  }, []);

  const applied = useRef(false);
  useEffect(() => {
    if (!applied.current) {
      applied.current = true;
      return;
    }
    saveSettings(settings);
    const b = r.book;
    if (b) void fontsReady(b).then(relayout);
  }, [settings]);

  // ---------- Input ----------

  const rtl = book?.dir === "rtl";

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (sheet || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea")) return;
      const onControl = !!target.closest("button, a");
      const actions: Record<string, () => void> = {
        ArrowLeft: () => turn(rtl ? 1 : -1),
        ArrowRight: () => turn(rtl ? -1 : 1),
        PageDown: () => turn(1),
        PageUp: () => turn(-1),
        "/": () => openSheet("search"),
        t: () => {
          setTab("contents");
          openSheet("contents");
        },
        b: () => void toggleBookmark(),
        Escape: () => setBars(false),
      };
      if (!onControl) actions[" "] = () => turn(event.shiftKey ? -1 : 1);
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const press = useRef<{ x: number; y: number; time: number; selected: boolean } | null>(null);
  const hasSelection = () => !!getSelection()?.toString();

  const onPointerDown = (event: PointerEvent) => {
    press.current = event.isPrimary && event.button === 0
      ? { x: event.clientX, y: event.clientY, time: Date.now(), selected: hasSelection() }
      : null;
  };

  const onPointerUp = (event: PointerEvent) => {
    const start = press.current;
    press.current = null;
    // Selecting text, or a pinch-zoomed page, never turns the page.
    if (!start || start.selected || hasSelection() || (visualViewport?.scale ?? 1) > 1.01) return;
    if ((event.target as HTMLElement).closest("a, button")) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const pages = r.paginator?.mode === "pages";
    if (pages && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      setBars(false);
      turn((rtl ? dx > 0 : dx < 0) ? 1 : -1);
      return;
    }
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10 || Date.now() - start.time > 500) return;
    if (bars) return setBars(false);
    const box = surfaceRef.current!.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    if (pages && x < 0.28) turn(rtl ? 1 : -1);
    else if (pages && x > 0.72) turn(rtl ? -1 : 1);
    else setBars(true);
  };

  const onLink = (event: MouseEvent) => {
    const link = (event.target as HTMLElement).closest("a");
    if (!link || !book) return;
    event.preventDefault();
    const chapter = book.chapters.findIndex((c) => c.id === link.dataset.c);
    if (chapter !== -1) void jump(chapter, { block: Number(link.dataset.blk ?? 0), offset: 0 });
  };

  // ---------- View ----------

  const pinned = wide && settings.pinned && !!book;
  const meta = book?.chapters[view.chapter];
  const left = settings.mode === "pages" ? Math.max(0, view.pages - 1 - view.page) : null;

  const contents = book && (
    <ol class="list">
      {book.chapters.map((chapter, i) => (
        <li key={chapter.id}>
          <button aria-current={i === view.chapter ? "true" : undefined} onClick={() => void jump(i, { block: 0, offset: 0 })}>
            <span lang={book.lang} dir="auto">{chapter.title}</span>
          </button>
        </li>
      ))}
    </ol>
  );

  const bookmarkList = book && (marks.length === 0 ? (
    <p class="note">{t("noBookmarks")}</p>
  ) : (
    <ul class="list">
      {marks.map((mark) => (
        <li key={mark.id}>
          <button onClick={() => goToSaved(mark)}>
            <span lang={book.lang} dir="auto">{mark.snippet}…</span>
            <small>
              {book.chapters.find((c) => c.id === mark.chapterId)?.title} · {Math.round(mark.fraction * 100)}%
            </small>
          </button>
          <button
            class="icon" aria-label={t("removeBookmark")}
            onClick={() => void db.bookmarks.delete(mark.id!).then(reloadMarks)}
          >
            <Nuqta />
          </button>
        </li>
      ))}
    </ul>
  ));

  const [tab, setTab] = useState<"contents" | "bookmarks">("contents");
  const tabs = (
    <div class="tabs" role="tablist">
      {(["contents", "bookmarks"] as const).map((name) => (
        <button role="tab" key={name} aria-selected={tab === name} onClick={() => setTab(name)}>{t(name)}</button>
      ))}
    </div>
  );
  const pinButton = (
    <button class="wide-only" aria-pressed={settings.pinned} onClick={() => {
      setSettings({ ...settings, pinned: !settings.pinned });
      if (sheet) closeSheet();
    }}>
      {t(settings.pinned ? "unpin" : "pin")}
    </button>
  );

  const side = rtl ? "from-right" : "";

  return (
    <div class="reader" dir={book?.dir ?? "ltr"}>
      {pinned && (
        <aside class="pinned" dir={lang === "ur" ? "rtl" : "ltr"} aria-label={t("contents")}>
          <div class="sheet-head">{tabs}{pinButton}</div>
          <div class="sheet-body">{tab === "contents" ? contents : bookmarkList}</div>
        </aside>
      )}

      <main class="reading">
        <div
          class="surface" ref={surfaceRef} onPointerDown={onPointerDown} onPointerUp={onPointerUp}
          onPointerCancel={() => (press.current = null)} onClick={onLink}
        >
          <div
            class="stage" ref={stageRef} onScroll={(e) => {
              // Browsers scroll clipped boxes to reveal focus or a find match: undo that.
              if (r.paginator?.mode === "pages") e.currentTarget.scrollLeft = e.currentTarget.scrollTop = 0;
              else onScroll();
            }}
          >
            <div class="flow" ref={flowRef} />
            {book && status === "ready" && settings.mode === "scroll" && (
              <nav class="chapter-end" dir={lang === "ur" ? "rtl" : "ltr"}>
                {view.chapter > 0 && (
                  <button onClick={() => void openChapter(view.chapter - 1, { block: 0, offset: 0 })}>{t("prevChapter")}</button>
                )}
                {view.chapter < book.chapters.length - 1 && (
                  <button class="primary" onClick={() => void openChapter(view.chapter + 1, { block: 0, offset: 0 })}>
                    {t("nextChapter")}
                  </button>
                )}
              </nav>
            )}
          </div>
        </div>

        <div class="footer">
          {backTo ? (
            <button class="chip" dir="auto" onClick={() => void jump(backTo.chapter, backTo.point, false)}>
              {t("backToWhere")}
            </button>
          ) : (
            <div
              class="quiet-line" role="progressbar" aria-label={chapterProgress(lang, view.percent, left)}
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={view.percent}
            >
              <span style={{ width: `${view.fraction * 100}%` }} />
            </div>
          )}
        </div>

        {/* Keyboard and screen reader users reach the controls without tapping. */}
        {!bars && (
          <button class="visually-hidden" onClick={() => setBars(true)}>{t("settings")}</button>
        )}

        {bars && book && (
          <>
            <header class="bar top">
              <a class="button icon" href={base} aria-label={t("home")}><Back /></a>
              <span class="title" lang={book.lang} dir="auto">{book.title}</span>
              <button class="icon" aria-label={t("search")} onClick={() => openSheet("search")}><SearchIcon /></button>
              <button
                class="icon" aria-pressed={view.marked.length > 0}
                aria-label={t(view.marked.length ? "removeBookmark" : "addBookmark")}
                onClick={() => void toggleBookmark()}
              >
                <Nuqta hollow={view.marked.length === 0} />
              </button>
            </header>
            <footer class="bar bottom">
              <button class="icon" aria-label={t("contents")} onClick={() => { setTab("contents"); openSheet("contents"); }}>
                <ContentsIcon />
              </button>
              <div class="progress">
                <div class="segments" aria-hidden="true">
                  {book.chapters.map((chapter, i) => {
                    const before = book.chapters.slice(0, i).reduce((sum, c) => sum + c.chars, 0);
                    const total = book.chapters.reduce((sum, c) => sum + c.chars, 0) || 1;
                    const filled = Math.min(1, Math.max(0, (view.fraction * total - before) / (chapter.chars || 1)));
                    return (
                      <i key={chapter.id} style={{ flex: `${chapter.chars} 1 0` }}>
                        <b style={{ width: `${filled * 100}%` }} />
                      </i>
                    );
                  })}
                  <span style={{ position: "absolute", insetInlineStart: `${view.fraction * 100}%`, top: 0 }}><Nuqta /></span>
                </div>
                <p dir={lang === "ur" ? "rtl" : "ltr"}>
                  <span lang={book.lang} dir="auto">{meta?.title}</span>
                  <br />
                  {chapterProgress(lang, view.percent, left)}
                </p>
              </div>
              <button class="icon aa" aria-label={t("settings")} onClick={() => openSheet("aa")}>Aa</button>
            </footer>
          </>
        )}

        {status !== "ready" && (
          <div class="message" role="status" dir={lang === "ur" ? "rtl" : "ltr"}>
            <p>{t(status === "loading" ? "loading" : status === "missing" ? "notFound" : "loadFailed")}</p>
            {status === "failed" && <button class="primary" onClick={() => r.retry?.()}>{t("retry")}</button>}
            {status !== "loading" && <a class="button" href={base}>{t("home")}</a>}
          </div>
        )}
      </main>

      {(sheet === "contents" || sheet === "bookmarks") && !pinned && (
        <Sheet class={side} label={t(tab)} closeLabel={t("close")} onClose={closeSheet} head={<>{tabs}{pinButton}</>}>
          {tab === "contents" ? contents : bookmarkList}
        </Sheet>
      )}
      {sheet === "aa" && book && (
        <Sheet class={`aa-sheet ${rtl ? "from-left" : ""}`} label={t("settings")} closeLabel={t("close")} onClose={closeSheet}>
          <AaPanel t={t} script={script(book.dir)} settings={settings} onChange={setSettings} />
        </Sheet>
      )}
      {sheet === "search" && book && (
        <Sheet class={side} label={t("search")} closeLabel={t("close")} onClose={closeSheet}>
          <Search
            book={book} load={r.loader!.load} t={t}
            onPick={(hit) => {
              void jump(hit.chapter, { block: hit.block, offset: hit.start }).then((moved) => {
                if (!moved || typeof Highlight === "undefined") return;
                const range = r.paginator!.range(hit.block, hit.start, hit.end);
                if (!range) return;
                CSS.highlights.set("found", new Highlight(range));
                setTimeout(() => CSS.highlights.delete("found"), 4000);
              });
            }}
          />
        </Sheet>
      )}
    </div>
  );
}

function Search(props: {
  book: Book;
  load: (index: number) => Promise<Chapter>;
  t: ReturnType<typeof translator>;
  onPick: (hit: Hit) => void;
}) {
  const { book, load, t } = props;
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [failed, setFailed] = useState(false);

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
              found.push({
                chapter: c, block: b, start, end,
                before: block.text.slice(Math.max(0, start - 30), start),
                match: block.text.slice(start, end),
                after: block.text.slice(end, end + 40),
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
      <input
        class="search-input" type="search" autoFocus dir="auto" value={query} placeholder={t("searchHint")}
        aria-label={t("search")} onInput={(e) => setQuery(e.currentTarget.value)}
      />
      <div aria-live="polite">
        {failed && <p class="error">{t("loadFailed")}</p>}
        {hits?.length === 0 && <p class="note">{t("noResults")}</p>}
        {groups.map(([chapter, list]) => (
          <section key={chapter}>
            <h3 lang={book.lang} dir="auto">{book.chapters[chapter]!.title}</h3>
            <ul class="list">
              {list.map((hit) => (
                <li key={`${hit.block}:${hit.start}`}>
                  <button onClick={() => props.onPick(hit)}>
                    <span lang={book.lang} dir={book.dir}>
                      …{hit.before}<mark>{hit.match}</mark>{hit.after}…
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
