import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { markOpened } from "../lib/continue";
import { chapterProgress, translator, uiLang } from "../lib/i18n";
import { chapterAtFraction, charsBefore, fractionAt, pointAtChars, relocate, snippetAt } from "../lib/position";
import { reportUrl } from "../lib/report";
import {
  loadSettings, MARGINS, saveSettings, script, textLook, type Settings,
} from "../lib/settings";
import { ensureFont } from "../lib/fonts";
import { db, loadPosition, readSetting, savePosition, writeSetting } from "../lib/store";
import { lookupStrings } from "../lib/strings/lookup";
import { num, pagesLeft, percentText, readerStrings } from "../lib/strings/reader";
import type { Block, Book, Bookmark, Chapter } from "../lib/types";
import { AaPanel } from "./AaPanel";
import { base, chapterLoader, findBook } from "./content";
import { renderBlocks } from "./dom";
import { FocusChip, ReadingGuide, useFocusMode } from "./focus";
import { decodePlace, handoffUrl, samePlace, type Place as SavedPlace } from "./handoff";
import { highlightStrings } from "../lib/strings/highlights";
import type { Group } from "./highlights";
import { HighlightList, HighlightSheet, SelectionBar } from "./HighlightUi";
import { useHighlights } from "./useHighlights";
import { PlaceChoice, SharePanel, waitingKey } from "./handoff-ui";
import { Back, ContentsIcon, DictionaryIcon, PinIcon, Ribbon, SearchIcon } from "./icons";
import { Lookup } from "./Lookup";
import { Paginator, type Point } from "./paginator";
import { PanelBody, PanelTabs, type Hit, type Tab } from "./Panel";
import { healChapterPlace, placeInChapter, takeAskedChapter } from "./resume";
import { Sheet } from "./Sheet";

type SheetName = "panel" | "aa" | "share" | "mark" | "lookup";
type Target = Point | "end" | ((blocks: Block[]) => Point);
type Place = { chapter: number; point: Target };
type View = { chapter: number; page: number; pages: number; percent: number; fraction: number; marked: number[] };

const EMPTY_VIEW: View = { chapter: 0, page: 0, pages: 1, percent: 0, fraction: 0, marked: [] };
/** A place from a link, waiting for this file to be opened on this device. */

/** One segment for each chapter, sized by its length. Very long books get one bar. */
function Segments(props: { book: Book; fraction: number; class: string; knob?: boolean }) {
  const { chapters } = props.book;
  const total = chapters.reduce((sum, c) => sum + c.chars, 0) || 1;
  const parts = chapters.length <= 24 ? chapters : [{ id: "all", chars: total }];
  let before = 0;
  return (
    <div class={props.class} dir={props.book.dir}>
      {parts.map((part) => {
        const filled = Math.min(1, Math.max(0, (props.fraction * total - before) / (part.chars || 1)));
        before += part.chars;
        return (
          <i key={part.id} style={{ flex: `${part.chars} 1 0` }}>
            <b style={{ width: `${filled * 100}%` }} />
          </i>
        );
      })}
      {props.knob && <span class="knob" style={{ insetInlineStart: `${props.fraction * 100}%` }} />}
    </div>
  );
}

export function Reader({ bookId }: { bookId: string }) {
  const lang = uiLang();
  const t = translator(lang);
  const own = readerStrings(lang);

  const [book, setBook] = useState<Book | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed" | "missing">("loading");
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [view, setView] = useState<View>(EMPTY_VIEW);
  const [bars, setBars] = useState(false);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [backTo, setBackTo] = useState<Place | null>(null);
  const [marks, setMarks] = useState<Bookmark[]>([]);
  const [wide, setWide] = useState(() => matchMedia("(min-width: 900px)").matches);
  const [tab, setTab] = useState<Tab>("contents");
  const [query, setQuery] = useState("");
  const [choice, setChoice] = useState<{ mine: SavedPlace; theirs: SavedPlace } | null>(null);
  const [waiting, setWaiting] = useState(false);
  /** The chapter reopened part way through, while "Start of chapter" is offered. */
  const [midway, setMidway] = useState<number | null>(null);
  const [asked, setAsked] = useState<{ word: string; lang: "en" | "ur" } | null>(null);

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
    scrollTimer: 0,
    /** Stage size at the last layout: scrolls seen at another size come from the resize, not the reader. */
    laidOut: "",
    /** Where scrolling stood when the chips were offered. */
    chipAt: 0,
    scrollAt: -1,
    turns: 0,
    retry: null as null | (() => void),
    /** A place that arrived by link and has not been taken or refused yet. */
    incoming: null as SavedPlace | null,
    /** Text the reader last selected on this page, for reporting a mistake. */
    selected: "",
    /** The chapter asked for did not load: the page behind the message is not the reader's. */
    failed: false,
    /** Progress of the saved place, shown if its chapter cannot be loaded. */
    hint: 0,
  }).current;
  r.settings = settings;
  r.marks = marks;

  const highlights = useHighlights(bookId, flowRef, () => r);
  /** The highlight whose sheet is open; `write` puts the cursor in its note. */
  const [editing, setEditing] = useState({ key: "", write: false });

  const typeOf = (b: Book) => r.settings[script(b.dir)];

  // ---------- Position ----------

  const flush = useCallback(() => {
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

  /** Written at once: a phone browser can kill the tab before any timer runs. */
  const save = () => {
    r.dirty = true;
    flush();
  };

  // ---------- Layout ----------

  const refresh = () => {
    const { book, chapter, paginator, anchor, index } = r;
    // While the message is up, the header keeps naming the chapter that failed.
    if (!book || !chapter || !paginator || r.failed) return;
    highlights.paint();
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

  const stageSize = () => `${stageRef.current!.clientWidth}x${stageRef.current!.clientHeight}`;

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
    flow.dataset.para = type.para;
    const { family, size: fontPx, lineHeight } = textLook(type, script(book.dir));
    flow.style.fontFamily = family;
    flow.style.fontSize = `${fontPx}px`;
    flow.style.lineHeight = String(lineHeight);
    paginator.layout({
      mode: r.settings.mode,
      dir: book.dir,
      margin: MARGINS[type.margin]!,
      fontPx,
      // Three lines stay clear under the reading guide.
      band: r.settings.focus && r.settings.guide ? Math.round(fontPx * lineHeight * 3) : 0,
      // Comfortable measure: about 66 characters for English, a little less for Urdu.
      maxEm: rtl ? 28 : 33,
      minEm: rtl ? 20 : 23,
    });
    r.laidOut = stageSize();
    // The anchor is not recalculated here, so repeated changes never drift.
    show(r.anchor);
  };

  const relayout = () => {
    if (!r.ready) return;
    // A scroll not yet taken in is read before the text moves under it.
    if (r.scrollTimer) {
      if (stageSize() === r.laidOut) settleScroll();
      else dropScroll();
    }
    layout();
    refresh();
  };

  const fontsReady = (b: Book) => {
    const wanted = ensureFont(typeOf(b), script(b.dir));
    // On a very slow connection, show fallback text; layout runs again when the font lands.
    return Promise.race([wanted, new Promise((done) => setTimeout(done, 4000))]);
  };

  const openChapter = async (index: number, target: Target, userMove = true, done?: () => void) => {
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
          void openChapter(index, target, userMove, done);
        };
        const fraction = r.ready ? fractionAt(book.chapters, index, 0) : r.hint;
        setView((v) => ({ ...v, chapter: index, fraction, percent: Math.round(fraction * 100), marked: [] }));
        r.failed = true;
        setStatus("failed");
      }
      return false;
    }
    if (token !== r.token) return false;

    r.failed = false;
    dropScroll();
    setMidway(null);
    r.chapter = chapter;
    r.index = index;
    r.paginator!.page = 0;
    r.selected = "";
    // The chapter's title heads its first page, unless its own text already opens with a heading.
    flowRef.current!.dataset.title = chapter.blocks[0]?.type === "h" ? "" : chapter.title;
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
    if (userMove) save();
    refresh();
    done?.();
    if (index + 1 < book.chapters.length) loader.load(index + 1).catch(() => {});
    return true;
  };

  // ---------- Moving ----------

  const counted = () => {
    r.turns++;
    if (r.turns === 5) navigator.storage?.persist?.().catch(() => {});
    if (r.turns > 3) {
      setBackTo(null);
      setMidway(null);
    }
  };

  const turn = (step: 1 | -1) => {
    const { paginator, book } = r;
    if (!r.ready || !paginator || !book) return;
    if (r.failed) {
      // Turning back dismisses the message; hidden pages are never turned.
      if (step === -1) {
        r.failed = false;
        setStatus("ready");
        refresh();
      }
      return;
    }
    if (paginator.mode === "scroll") {
      const stage = stageRef.current!;
      const atEnd = stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2;
      if (step === 1 && atEnd) void openChapter(r.index + 1, { block: 0, offset: 0 });
      else if (step === -1 && stage.scrollTop <= 1) void openChapter(r.index - 1, "end");
      // Under the reading guide, move on by the lines that were clear.
      else stage.scrollBy({ top: step * (Number(stage.dataset.band) || stage.clientHeight - 60) });
      return;
    }
    const next = paginator.page + step;
    r.selected = "";
    counted();
    if (next < 0) void openChapter(r.index - 1, "end");
    else if (next >= paginator.pageCount) void openChapter(r.index + 1, { block: 0, offset: 0 });
    else {
      // A chapter still on its way is not wanted any more.
      r.token++;
      flowRef.current!.classList.add("slide");
      paginator.goToPage(next);
      r.anchor = paginator.firstVisible();
      save();
      refresh();
    }
  };

  const onScroll = () => {
    if (!r.ready || r.paginator?.mode !== "scroll") return;
    // Ignore the echo of our own restoring scroll, and the jolt of a resize not yet laid out.
    if (Math.abs(stageRef.current!.scrollTop - r.scrollAt) < 2 || stageSize() !== r.laidOut) return;
    r.scrollAt = -1;
    // Not restarted by each event, so a long glide is saved as it goes.
    r.scrollTimer ||= window.setTimeout(settleScroll, 150);
  };
  const dropScroll = () => {
    clearTimeout(r.scrollTimer);
    r.scrollTimer = 0;
  };
  const settleScroll = () => {
    dropScroll();
    if (!r.ready || r.paginator?.mode !== "scroll") return;
    r.anchor = r.paginator.firstVisible();
    save();
    refresh();
    const stage = stageRef.current!;
    // Having read on for a while, the chips are no longer offered.
    if (Math.abs(stage.scrollTop - r.chipAt) > stage.clientHeight * 2) {
      setBackTo(null);
      setMidway(null);
    }
  };

  // ---------- Sheets and browser Back ----------

  const openSheet = (name: SheetName) => {
    if (history.state?.sheet) history.replaceState({ sheet: name }, "");
    else history.pushState({ sheet: name }, "");
    setSheet(name);
  };
  const closeSheet = () => {
    if (history.state?.sheet) history.back();
    setSheet(null);
  };

  const openPanel = (name: Tab) => {
    setTab(name);
    // A pinned panel is already on screen: a hidden sheet would swallow the keyboard.
    if (matchMedia("(min-width: 900px)").matches && r.settings.pinned) {
      if (name === "search") requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".search-input")?.focus());
      return;
    }
    openSheet("panel");
  };

  /** Word meanings: for a selected word, or empty to type one. */
  const openLookup = (word?: string, lang: "en" | "ur" = "en") => {
    setAsked(word ? { word, lang } : null);
    openSheet("lookup");
  };

  const jump = async (chapter: number, target: Target, remember = true) => {
    const from = { chapter: r.index, point: { ...r.anchor } };
    closeSheet();
    setBars(false);
    if (!(await openChapter(chapter, target))) return false;
    offerBack(remember ? from : null);
    return true;
  };

  const offerBack = (from: Place | null) => {
    r.turns = 0;
    r.chipAt = stageRef.current!.scrollTop;
    setBackTo(from);
  };

  /** "Start of chapter" is offered only if the chapter did not open there anyway. */
  const offerStart = () => {
    const paginator = r.paginator!;
    r.chipAt = stageRef.current!.scrollTop;
    r.turns = 0;
    setMidway((paginator.mode === "pages" ? paginator.page > 0 : r.chipAt > 4) ? r.index : null);
  };

  /** A chapter chosen by name, as opposed to turned to: back where it was left. */
  const openRemembered = async (index: number, fromPanel = true) => {
    const id = r.book?.chapters[index]?.id;
    if (!id) return;
    const here = r.ready && r.chapter?.id === id ? { ...r.anchor } : null;
    const target = here ?? (await placeInChapter(bookId, id));
    if (await (fromPanel ? jump(index, target) : openChapter(index, target))) offerStart();
  };

  const toStart = () => {
    r.anchor = { block: 0, offset: 0 };
    show(r.anchor);
    setMidway(null);
    save();
    refresh();
  };

  /** Where a saved place is now: by its sentence, or failing that by how far into the book it was. */
  const locate = (place: { chapterId: string; block: number; offset: number; snippet: string; fraction: number }) => {
    const b = r.book!;
    const known = b.chapters.findIndex((c) => c.id === place.chapterId);
    const fallback = chapterAtFraction(b.chapters, place.fraction);
    return {
      chapter: known === -1 ? fallback.chapter : known,
      target: (blocks: Block[]) => (known === -1 ? null : relocate(blocks, place)) ?? pointAtChars(blocks, fallback.chars),
    };
  };

  const goToSaved = (mark: Bookmark) => {
    const { chapter, target } = locate(mark);
    void jump(chapter, target);
  };

  const goToHit = (hit: Hit) => {
    void jump(hit.chapter, { block: hit.block, offset: hit.start }).then((moved) => {
      if (!moved || typeof Highlight === "undefined") return;
      const range = r.paginator!.range(hit.block, hit.start, hit.end);
      if (!range) return;
      CSS.highlights.set("found", new Highlight(range));
      setTimeout(() => CSS.highlights.delete("found"), 4000);
    });
  };

  const openHighlight = (key: string, write = false) => {
    setEditing({ key, write });
    setBars(false);
    openSheet("mark");
  };

  const goToHighlight = (group: Group) => {
    void highlights.find(group.rows[0]!, (i) => r.loader!.load(i)).then(
      ({ chapter, target }) => jump(chapter, target),
      (error) => {
        console.error(error);
        // The chapter did not load: opening it shows the usual message and retry.
        void jump(Math.max(group.chapter, 0), { block: group.rows[0]!.block, offset: 0 });
      },
    );
  };

  const currentPlace = (): SavedPlace | null => {
    const { book, chapter, anchor, index } = r;
    if (!book || !chapter) return null;
    return {
      chapterId: chapter.id,
      block: anchor.block,
      offset: anchor.offset,
      snippet: snippetAt(chapter.blocks, anchor.block, anchor.offset),
      fraction: fractionAt(book.chapters, index, charsBefore(chapter.blocks, anchor.block, anchor.offset)),
      textVersion: book.textVersion,
    };
  };

  // ---------- A place from another device ----------

  /** The link is dealt with: forget it, so a reload does not ask again. */
  const finishIncoming = () => {
    r.incoming = null;
    if (readSetting(waitingKey(bookId))) writeSetting(waitingKey(bookId), null);
    if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
  };

  const takeIncoming = () => {
    const place = r.incoming;
    if (!place) return;
    const from = r.ready ? { chapter: r.index, point: { ...r.anchor } } : null;
    const { chapter, target } = locate(place);
    void openChapter(chapter, target, true, () => {
      finishIncoming();
      offerBack(from);
    });
  };

  /** Two different places: the reader decides which to keep. */
  const offerIncoming = () => {
    const mine = currentPlace();
    const theirs = r.incoming;
    if (!mine || !theirs) return;
    if (samePlace(mine, theirs)) finishIncoming();
    else setChoice({ mine, theirs });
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
    if (!r.ready || r.failed || !book || !chapter) return;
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
    const linked = decodePlace(location.hash);
    if (!found) {
      // A link cannot carry a file: keep the place until the same file is opened here.
      if (linked && bookId.startsWith("device:")) {
        writeSetting(waitingKey(bookId), linked);
        setWaiting(true);
      }
      return setStatus("missing");
    }
    r.book = found;
    r.loader = chapterLoader(found);
    setBook(found);
    document.title = `${found.title} · Khazana-e-Kutub`;
    markOpened(found.id);
    await reloadMarks().catch(() => {});

    const asked = takeAskedChapter();
    r.incoming = linked ?? readSetting<SavedPlace>(waitingKey(found.id)) ?? null;
    const saved = await loadPosition(found.id);
    if (saved) await healChapterPlace(saved);
    // A chapter picked on the book page. A link's place, if any, comes first.
    const wanted = r.incoming ? -1 : found.chapters.findIndex((c) => c.id === asked);
    const target = wanted === -1 ? null : await placeInChapter(found.id, found.chapters[wanted]!.id);
    if (!saved) {
      if (target) return void openChapter(wanted, target, true, () => { offerStart(); afterOpening(); });
      // Nothing to lose: go straight to the linked place, or the beginning.
      if (r.incoming) return takeIncoming();
      return void openChapter(0, { block: 0, offset: 0 }, true, afterOpening);
    }
    const last = locate(saved);
    r.index = last.chapter;
    r.anchor = { block: saved.block, offset: saved.offset };
    r.hint = saved.fraction;
    if (!target) return void openChapter(last.chapter, last.target, false, afterOpening);
    void openChapter(wanted, target, true, () => {
      offerStart();
      if (wanted !== last.chapter) offerBack({ chapter: last.chapter, point: last.target });
      afterOpening();
    });
  };

  const afterOpening = () => {
    const url = new URL(location.href);
    const share = url.searchParams.get("share") === "1";
    if (share) {
      url.searchParams.delete("share");
      history.replaceState(null, "", url);
    }
    if (r.incoming) offerIncoming();
    else if (share) openSheet("share");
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
    const onHash = () => {
      const place = decodePlace(location.hash);
      if (!place || !r.ready) return;
      r.incoming = place;
      offerIncoming();
    };
    const onSelection = () => {
      const selection = getSelection();
      if (selection && !selection.isCollapsed && flowRef.current?.contains(selection.anchorNode)) {
        r.selected = selection.toString().trim();
      }
    };
    // A page brought back by Back or Forward: settings may have changed on another screen since.
    const onShow = (event: PageTransitionEvent) => event.persisted && setSettings(loadSettings());
    addEventListener("pageshow", onShow);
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
    addEventListener("hashchange", onHash);
    document.addEventListener("selectionchange", onSelection);
    addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    document.fonts.addEventListener("loadingdone", relayout);
    media.addEventListener("change", onMedia);
    return () => {
      observer.disconnect();
      removeEventListener("pageshow", onShow);
      removeEventListener("popstate", onPop);
      removeEventListener("hashchange", onHash);
      document.removeEventListener("selectionchange", onSelection);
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
      if (sheet || choice || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea")) return;
      const onControl = !!target.closest("button, a");
      const actions: Record<string, () => void> = {
        ArrowLeft: () => turn(rtl ? 1 : -1),
        ArrowRight: () => turn(rtl ? -1 : 1),
        PageDown: () => turn(1),
        PageUp: () => turn(-1),
        "/": () => openPanel("search"),
        t: () => openPanel("contents"),
        b: () => void toggleBookmark(),
        // In focused reading there is nothing else on screen, so Escape also brings the controls.
        Escape: () => setBars(settings.focus && !bars),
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
    // A highlight opens when tapped. The very edges still turn the page, however much is marked.
    const marked = !(pages && (x < 0.12 || x > 0.88)) && highlights.hit(event.clientX, event.clientY);
    if (marked) return openHighlight(marked);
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

  const focused = settings.focus && !!book && status === "ready";
  useFocusMode(focused, () => setBars(true));
  const focusChip = settings.focus && (
    <FocusChip lang={lang} onLeave={() => setSettings({ ...settings, focus: false })} />
  );

  const pinned = wide && settings.pinned && !!book;
  const meta = book?.chapters[view.chapter];
  const failed = status === "failed";
  const left = settings.mode === "pages" && !failed ? Math.max(0, view.pages - 1 - view.page) : null;
  // A failed chapter keeps the controls up, so there is always a way out.
  const chrome = !!book && status !== "missing" && (bars || failed || (wide && (sheet === "panel" || sheet === "aa")));
  const marked = view.marked.length > 0;
  const percent = percentText(lang, view.percent);
  const uiDir = lang === "ur" ? "rtl" : "ltr";

  const reportHref = () => {
    const { book, chapter, anchor } = r;
    if (!book || !chapter || book.origin !== "library") return null;
    const visible = chapter.blocks[anchor.block]?.text.slice(anchor.offset) ?? "";
    return reportUrl(book, chapter.title, (r.selected || visible).slice(0, 200));
  };

  const panel = book && (
    <PanelBody
      tab={tab} book={book} lang={lang} t={t} current={view.chapter} marks={marks} load={(i) => r.loader!.load(i)}
      query={query} onQuery={setQuery} reportHref={reportHref()}
      onChapter={(i) => void openRemembered(i)}
      onMark={goToSaved}
      onUnmark={(mark) => void db.bookmarks.delete(mark.id!).then(reloadMarks)}
      onShare={() => openSheet("share")}
      onHit={goToHit}
      highlights={<HighlightList highlights={highlights} book={book} lang={lang} onJump={goToHighlight} onEdit={openHighlight} />}
    />
  );
  const panelHead = (
    <>
      <PanelTabs tab={tab} lang={lang} t={t} onTab={setTab} />
      <button
        class="icon wide-only" aria-pressed={settings.pinned} aria-label={t(settings.pinned ? "unpin" : "pin")}
        onClick={() => {
          setSettings({ ...settings, pinned: !settings.pinned });
          if (sheet) closeSheet();
        }}
      >
        <PinIcon />
      </button>
    </>
  );

  const bookmarkButton = (
    <button
      class="icon round" aria-pressed={marked} disabled={failed}
      aria-label={t(marked ? "removeBookmark" : "addBookmark")} onClick={() => void toggleBookmark()}
    >
      <Ribbon on={marked} />
    </button>
  );
  const startChip = midway !== null && midway === view.chapter && !failed;
  const chips = (backTo || startChip) && (
    <div class="chips-row">
      {startChip && <button class="chip" dir="auto" onClick={toStart}>{own("chapterStart")}</button>}
      {backTo && (
        <button class="chip" dir="auto" onClick={() => void jump(backTo.chapter, backTo.point, false)}>
          {t("backToWhere")}
        </button>
      )}
    </div>
  );
  const progress = book && (
    <>
      <div
        role="progressbar" aria-label={chapterProgress(lang, view.percent, left)}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={view.percent}
      >
        <Segments book={book} fraction={view.fraction} class="segments" knob />
      </div>
      <p class="progress-labels">
        <span>{left === null ? "" : pagesLeft(lang, left)}</span>
        <span>{percent}</span>
      </p>
    </>
  );
  const tile = (icon: ComponentChildren, label: string, name: string, onClick: () => void, count?: number) => (
    <button class="tile" aria-label={name} onClick={onClick}>
      <span class="tile-icon">
        {icon}
        {!!count && <span class="count">{num(lang, count)}</span>}
      </span>
      {label}
    </button>
  );

  const side = rtl ? "from-right" : "";
  const share = sheet === "share" ? currentPlace() : null;

  return (
    <div
      class={`reader${chrome ? " chrome" : ""}${focused ? " focus" : ""}${wide && !pinned && sheet === "panel" ? " panel-open" : ""}`}
      dir={book?.dir ?? "ltr"}
    >
      {pinned && (
        <aside class="pinned" dir={uiDir} aria-label={t("contents")}>
          <div class="sheet-head">{panelHead}</div>
          <div class="sheet-body">{panel}</div>
        </aside>
      )}

      <main class="reading">
        <div class="page-card" />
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
              <nav class="chapter-end" dir={uiDir}>
                {view.chapter > 0 && (
                  <button onClick={() => void openRemembered(view.chapter - 1, false)}>{t("prevChapter")}</button>
                )}
                {view.chapter < book.chapters.length - 1 && (
                  <button class="primary" onClick={() => void openRemembered(view.chapter + 1, false)}>
                    {t("nextChapter")}
                  </button>
                )}
              </nav>
            )}
          </div>
        </div>

        {focused && settings.guide && settings.mode === "scroll" && !chrome && !sheet && !choice && (
          <ReadingGuide stage={stageRef} />
        )}

        {!chrome && !focused && book && status === "ready" && (
          <div class="running-title" lang={book.lang} dir="auto">{meta?.title}</div>
        )}
        {!(chrome && wide) && book && (
          <div class="footer">
            {chips || (
              <div
                class="footer-progress" role="progressbar" aria-label={chapterProgress(lang, view.percent, left)}
                aria-valuemin={0} aria-valuemax={100} aria-valuenow={view.percent}
              >
                <Segments book={book} fraction={view.fraction} class="quiet-line" />
              </div>
            )}
          </div>
        )}

        {/* Keyboard and screen reader users reach the controls without tapping. */}
        {!chrome && (
          <button class="visually-hidden" onClick={() => setBars(true)}>{t("settings")}</button>
        )}

        {status !== "ready" && (
          <div class="message" role="status" dir={uiDir}>
            {failed ? (
              <>
                <h2>{own("failedTitle")}</h2>
                <p>{own("failedText")}</p>
              </>
            ) : (
              <p>{waiting ? own("waiting") : t(status === "loading" ? "loading" : "notFound")}</p>
            )}
            {failed && <button class="primary" onClick={() => r.retry?.()}>{t("retry")}</button>}
            {status !== "loading" && !(failed && book) && <a class="button" href={base}>{t("home")}</a>}
          </div>
        )}

        {chrome && book && (
          <>
            <header class="bar top" dir={uiDir}>
              <a class="button icon round" href={base} aria-label={t("home")}><Back /></a>
              <div class="heading">
                <span class="title" lang={book.lang} dir="auto">{book.title}</span>
                <span class="subtitle">{own("chapter")} {num(lang, view.chapter + 1)}{lang === "ur" ? "، " : ", "}{percent}</span>
              </div>
              {wide && (
                <>
                  <button class="icon" aria-label={t("contents")} onClick={() => openPanel("contents")}><ContentsIcon /></button>
                  <button class="icon" aria-label={t("search")} onClick={() => openPanel("search")}><SearchIcon /></button>
                  <button class="icon" aria-label={lookupStrings(lang)("title")} onClick={() => openLookup()}><DictionaryIcon /></button>
                  <button class="icon aa" aria-label={t("settings")} onClick={() => openSheet("aa")}>Aa</button>
                </>
              )}
              {bookmarkButton}
            </header>
            {wide ? (
              <footer class="bar bottom" dir={uiDir}>
                {chips}
                {focusChip}
                {progress}
              </footer>
            ) : (
              <footer class="bar bottom navy" dir={uiDir}>
                <span class="handle" aria-hidden="true" />
                <p class="sheet-title" lang={book.lang} dir="auto">{meta?.title}</p>
                {book.author && <p class="sheet-author" lang={book.lang} dir="auto">{book.author}</p>}
                {chips}
                {focusChip}
                {progress}
                <div class="tiles">
                  {tile(<ContentsIcon />, t("contents"), t("contents"), () => openPanel("contents"))}
                  {tile(<Ribbon />, t("bookmarks"), t("bookmarks"), () => openPanel("bookmarks"), marks.length)}
                  {tile(<SearchIcon />, own("search"), t("search"), () => openPanel("search"))}
                  {tile(<DictionaryIcon />, lookupStrings(lang)("short"), lookupStrings(lang)("title"), () => openLookup())}
                  {tile(<span class="aa">Aa</span>, own("text"), t("settings"), () => openSheet("aa"))}
                </div>
              </footer>
            )}
          </>
        )}
        {book && status === "ready" && !sheet && !choice && (
          <SelectionBar
            highlights={highlights} lang={lang} where={`${view.chapter}:${view.page}`}
            onShow={() => setBars(false)} onNote={(key) => openHighlight(key, true)}
            flow={flowRef} onMeaning={openLookup}
          />
        )}
      </main>

      {sheet === "panel" && !pinned && book && (
        <Sheet class={`panel ${side}`} label={tab === "highlights" ? highlightStrings(lang)("highlights") : t(tab)} closeLabel={t("close")} onClose={closeSheet} head={panelHead}>
          {panel}
        </Sheet>
      )}
      {sheet === "mark" && book && editing.key && (
        <Sheet class="mark-sheet" label={highlightStrings(lang)("highlight")} closeLabel={t("close")} onClose={closeSheet}>
          <HighlightSheet key={editing.key} highlights={highlights} book={book} lang={lang} target={editing} onClose={closeSheet} />
        </Sheet>
      )}
      {sheet === "aa" && book && (
        <Sheet class="aa-sheet" label={t("settings")} closeLabel={t("close")} onClose={closeSheet}>
          <AaPanel t={t} lang={lang} script={script(book.dir)} settings={settings} onChange={setSettings} />
        </Sheet>
      )}
      {sheet === "lookup" && <Lookup word={asked?.word} lang={asked?.lang} onClose={closeSheet} />}
      {share && book && (
        <Sheet class="share-sheet" label={own("onPhone")} closeLabel={t("close")} onClose={closeSheet}>
          <SharePanel
            url={handoffUrl(new URL(`${base}read/`, location.origin).href, book.id, share)}
            book={book} snippet={share.snippet} lang={lang}
          />
        </Sheet>
      )}
      {choice && book && (
        <Sheet
          class="choice-sheet" label={own("whichTitle")} closeLabel={t("close")}
          // Closing keeps the place on this device.
          onClose={() => { setChoice(null); finishIncoming(); }}
        >
          <PlaceChoice
            book={book} lang={lang} mine={choice.mine} theirs={choice.theirs}
            onMine={() => { setChoice(null); finishIncoming(); }}
            onTheirs={() => { setChoice(null); takeIncoming(); }}
          />
        </Sheet>
      )}
    </div>
  );
}
