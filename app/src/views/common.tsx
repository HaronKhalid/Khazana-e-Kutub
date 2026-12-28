/** Shared by the pages around the readers. Safe to render while the site is built. */
import { useEffect, useState } from "preact/hooks";
import { hiddenTimes, openedTimes, readingList } from "../lib/continue";
import { applyUiLang, setUiLang, uiLang, type UiLang } from "../lib/i18n";
import { allPositions, db, type DeviceBook } from "../lib/store";
import type { Book, Bookmark, Position } from "../lib/types";

export const base = import.meta.env.BASE_URL.replace(/\/?$/, "/");
export const readHref = (id: string) => `${base}read/?b=${encodeURIComponent(id)}`;
export const bookHref = (id: string) => `${base}book/${encodeURIComponent(id)}/`;
export const libraryHref = (query = "") => `${base}library/${query}`;

const LANG = "khazana:uilang";
const SHELF = "khazana:shelf";

export function useUiLang() {
  const [lang, setLang] = useState<UiLang>(uiLang);
  useEffect(() => {
    const update = () => setLang(uiLang());
    addEventListener(LANG, update);
    addEventListener("pageshow", update);
    return () => {
      removeEventListener(LANG, update);
      removeEventListener("pageshow", update);
    };
  }, []);
  return lang;
}
export function switchLang() {
  setUiLang(uiLang() === "en" ? "ur" : "en");
  dispatchEvent(new Event(LANG));
}
export const syncLang = () => applyUiLang(uiLang());

export type Shelf = {
  own: DeviceBook[];
  positions: Position[];
  /** The positions on the "Continue reading" list, the book used last first. */
  reading: Position[];
  bookmarks: Bookmark[];
};

/** What this browser holds. Undefined until it has been read, so no empty state flashes. */
export function useShelf(): Shelf | undefined {
  const [shelf, setShelf] = useState<Shelf>();
  useEffect(() => {
    const load = async () => {
      const [own, positions, bookmarks] = await Promise.all([
        db.books.orderBy("addedAt").reverse().toArray().catch(() => []),
        allPositions(),
        db.bookmarks.toArray().catch(() => []),
      ]);
      setShelf({ own, positions, reading: readingList(positions, openedTimes(), hiddenTimes()), bookmarks: bookmarks.sort((a, b) => b.createdAt - a.createdAt) });
    };
    const reload = () => void load();
    reload();
    // Coming back with the browser's Back button must show fresh positions.
    addEventListener("pageshow", reload);
    addEventListener(SHELF, reload);
    return () => {
      removeEventListener("pageshow", reload);
      removeEventListener(SHELF, reload);
    };
  }, []);
  return shelf;
}
export const shelfChanged = () => dispatchEvent(new Event(SHELF));

export const chapterNumber = (book: Book, chapterId: string): number | null => {
  const index = book.chapters.findIndex((c) => c.id === chapterId);
  return index === -1 ? null : index + 1;
};
