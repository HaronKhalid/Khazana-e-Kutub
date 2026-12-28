/**
 * Everything the reader keeps, all in this browser. Positions and settings are
 * written to localStorage as well as IndexedDB: localStorage is synchronous, so
 * the write still lands when a phone browser kills the page without warning.
 */
import Dexie, { type Table } from "dexie";
import { newer } from "./position";
import type { Book, Bookmark, Chapter, Highlight, OwnFont, Position } from "./types";

export type DeviceBook = Book & { addedAt: number; size: number; format?: "epub" | "pdf"; fileName?: string };
export type Resource = { bookId: string; key: string; type: string; data: ArrayBuffer };

class Store extends Dexie {
  books!: Table<DeviceBook, string>;
  files!: Table<{ bookId: string; data: ArrayBuffer }, string>;
  chapters!: Table<Chapter & { bookId: string }, [string, string]>;
  resources!: Table<Resource, [string, string]>;
  positions!: Table<Position, string>;
  bookmarks!: Table<Bookmark, number>;
  settings!: Table<{ key: string; value: unknown }, string>;
  highlights!: Table<Highlight, number>;
  /** The last place read in each chapter, so returning to one does not restart it. */
  chapterPlaces!: Table<Position, [string, string]>;
  fonts!: Table<OwnFont, string>;

  constructor() {
    super("khazana");
    this.version(1).stores({
      books: "id, addedAt",
      files: "bookId",
      chapters: "[bookId+id], bookId",
      resources: "[bookId+key], bookId",
      positions: "bookId, updatedAt",
      bookmarks: "++id, bookId",
      settings: "key",
    });
    this.version(2).stores({
      highlights: "++id, bookId, [bookId+chapterId]",
      chapterPlaces: "[bookId+chapterId], bookId",
      fonts: "id",
    });
  }
}

export const db = new Store();

const POSITION_KEY = "khazana:pos:";

function local<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}
function setLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: IndexedDB still has its copy */
  }
}

export function savePosition(position: Position) {
  setLocal(POSITION_KEY + position.bookId, position);
  db.positions.put(position).catch((error) => console.error("Position not saved to database", error));
  db.chapterPlaces.put(position).catch(() => {});
}

export const loadChapterPlace = (bookId: string, chapterId: string): Promise<Position | undefined> =>
  db.chapterPlaces.get([bookId, chapterId]).catch(() => undefined);

export async function loadPosition(bookId: string): Promise<Position | undefined> {
  const stored = await db.positions.get(bookId).catch(() => undefined);
  return newer(local<Position>(POSITION_KEY + bookId), stored);
}

export async function allPositions(): Promise<Position[]> {
  const byBook = new Map<string, Position>();
  for (const p of await db.positions.toArray().catch(() => [])) byBook.set(p.bookId, p);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      if (!key.startsWith(POSITION_KEY)) continue;
      const p = local<Position>(key);
      if (p) byBook.set(p.bookId, newer(p, byBook.get(p.bookId))!);
    }
  } catch {
    /* localStorage blocked */
  }
  return [...byBook.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export const readSetting = <T>(key: string): T | undefined => local<T>("khazana:" + key);
export function writeSetting(key: string, value: unknown) {
  setLocal("khazana:" + key, value);
  db.settings.put({ key, value }).catch(() => {});
}
export async function restoreSettings(keys: string[]) {
  for (const key of keys) {
    if (readSetting(key) !== undefined) continue;
    const row = await db.settings.get(key).catch(() => undefined);
    if (row) setLocal("khazana:" + key, row.value);
  }
}

export async function deleteDeviceBook(bookId: string, alsoMarks: boolean) {
  await db.transaction("rw", [db.books, db.files, db.chapters, db.resources, db.positions, db.bookmarks, db.highlights, db.chapterPlaces], async () => {
    await db.books.delete(bookId);
    await db.files.delete(bookId);
    await db.chapters.where("bookId").equals(bookId).delete();
    await db.resources.where("bookId").equals(bookId).delete();
    if (alsoMarks) {
      await db.positions.delete(bookId);
      await db.bookmarks.where("bookId").equals(bookId).delete();
      await db.highlights.where("bookId").equals(bookId).delete();
      await db.chapterPlaces.where("bookId").equals(bookId).delete();
    }
  });
  if (alsoMarks) {
    try {
      localStorage.removeItem(POSITION_KEY + bookId);
    } catch {
      /* nothing to remove */
    }
  }
}
