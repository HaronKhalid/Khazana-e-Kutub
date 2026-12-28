/**
 * "Backup download" and "Restore backup": positions, bookmarks and settings as
 * one JSON file. A file is checked completely before anything is written, and
 * restoring only ever adds or moves forward in time.
 */
import { FONTS, JAMEEL, OWN_FONT, SIZES, THEMES, type Settings } from "./settings";
import { allPositions, db, loadPosition, readSetting, savePosition, writeSetting } from "./store";
import type { Bookmark, Position } from "./types";

export const APP = "khazana-e-kutub";
export const MAX_BYTES = 5 * 1024 * 1024;

export type BackupSettings = { settings?: Partial<Settings>; lang?: "en" | "ur" };
export type BackupData = {
  app: typeof APP;
  version: 1;
  createdAt: number;
  positions: Position[];
  bookmarks: Omit<Bookmark, "id">[];
  settings: BackupSettings;
};

/** "newer" means a later version of the app wrote the file; "bad" is everything else. */
export class BackupError extends Error {
  constructor(public code: "bad" | "newer", detail: string) {
    super(detail);
  }
}
const fail = (detail: string): never => {
  throw new BackupError("bad", detail);
};

type Raw = Record<string, unknown>;
const object = (value: unknown, what: string): Raw =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : fail(`${what} is not an object`);
const text = (value: unknown, max: number, what: string): string =>
  typeof value === "string" && value.length <= max ? value : fail(`${what} is not valid text`);
const number = (value: unknown, max: number, what: string): number =>
  typeof value === "number" && value >= 0 && value <= max ? value : fail(`${what} is not a valid number`);
const oneOf = <T>(value: unknown, allowed: readonly T[], what: string): T =>
  allowed.includes(value as T) ? (value as T) : fail(`${what} is not a known choice`);

const TIME = 8.64e15;

function place(value: unknown) {
  const p = object(value, "entry");
  const bookId = text(p.bookId, 200, "bookId");
  if (!/^(device:)?[a-z0-9-]+$/.test(bookId)) fail("bookId is not valid");
  return {
    bookId,
    chapterId: text(p.chapterId, 500, "chapterId"),
    block: number(p.block, 1e7, "block"),
    offset: number(p.offset, 1e7, "offset"),
    snippet: text(p.snippet, 500, "snippet"),
    fraction: number(p.fraction, 1, "fraction"),
    textVersion: text(p.textVersion, 200, "textVersion"),
  };
}
export const toPosition = (value: unknown): Position => ({
  ...place(value),
  updatedAt: number((value as Raw).updatedAt, TIME, "updatedAt"),
});
export const toBookmark = (value: unknown): Omit<Bookmark, "id"> => ({
  ...place(value),
  createdAt: number((value as Raw).createdAt, TIME, "createdAt"),
});

function type(value: unknown, script: "ur" | "en"): Settings["ur"] {
  const t = object(value, script);
  const out: Partial<Settings["ur"]> = {};
  if (t.font !== undefined) {
    // A reader's own font may not be on the restoring device; the usual face is used there.
    out.font = typeof t.font === "string" && OWN_FONT.test(t.font) ? t.font : oneOf(t.font, [JAMEEL.id, ...FONTS[script].map((f) => f.id)], "font");
  }
  if (t.size !== undefined) {
    out.size = number(t.size, SIZES[script].max, "size");
    if (out.size < SIZES[script].min) fail("size is too small");
  }
  if (t.spacing !== undefined) out.spacing = oneOf(t.spacing, [0, 1, 2] as const, "spacing");
  if (t.margin !== undefined) out.margin = oneOf(t.margin, [0, 1, 2] as const, "margin");
  if (t.align !== undefined) out.align = oneOf(t.align, ["start", "justify"] as const, "align");
  if (t.para !== undefined) out.para = oneOf(t.para, ["indent", "space"] as const, "para");
  return out as Settings["ur"];
}

function settings(value: unknown): BackupSettings {
  const s = object(value, "settings");
  const out: BackupSettings = {};
  if (s.lang !== undefined) out.lang = oneOf(s.lang, ["en", "ur"] as const, "lang");
  if (s.settings !== undefined) {
    const v = object(s.settings, "reading settings");
    const reading: Partial<Settings> = {};
    if (v.theme !== undefined) reading.theme = oneOf(v.theme, THEMES, "theme");
    if (v.mode !== undefined) reading.mode = oneOf(v.mode, ["pages", "scroll"] as const, "mode");
    if (v.pinned !== undefined) reading.pinned = oneOf(v.pinned, [true, false], "pinned");
    if (v.focus !== undefined) reading.focus = oneOf(v.focus, [true, false], "focus");
    if (v.guide !== undefined) reading.guide = oneOf(v.guide, [true, false], "guide");
    if (v.ur !== undefined) reading.ur = type(v.ur, "ur");
    if (v.en !== undefined) reading.en = type(v.en, "en");
    out.settings = reading;
  }
  return out;
}

export function parseBackup(source: string): BackupData {
  if (source.length > MAX_BYTES) fail("file is too large");
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    fail("not JSON");
  }
  const b = object(raw, "file");
  if (b.app !== APP) fail("not a Khazana backup");
  if (typeof b.version === "number" && b.version > 1) throw new BackupError("newer", "made by a newer version");
  if (b.version !== 1) fail("unknown version");
  if (!Array.isArray(b.positions) || !Array.isArray(b.bookmarks)) fail("lists are missing");
  return {
    app: APP,
    version: 1,
    createdAt: number(b.createdAt, TIME, "createdAt"),
    positions: (b.positions as unknown[]).map(toPosition),
    bookmarks: (b.bookmarks as unknown[]).map(toBookmark),
    settings: settings(b.settings),
  };
}

/** Where restore reads and writes. Tests pass their own. */
export type BackupStore = {
  positions(): Promise<Position[]>;
  position(bookId: string): Promise<Position | undefined>;
  putPosition(position: Position): Promise<void>;
  bookmarks(): Promise<Bookmark[]>;
  addBookmarks(list: Omit<Bookmark, "id">[]): Promise<void>;
  read(key: string): unknown;
  write(key: string, value: unknown): void;
};

const browserStore: BackupStore = {
  positions: allPositions,
  position: loadPosition,
  async putPosition(position) {
    savePosition(position);
    // savePosition does not wait, and a restore should know the write landed.
    await db.positions.put(position).catch(() => {});
  },
  bookmarks: () => db.bookmarks.toArray(),
  async addBookmarks(list) {
    await db.bookmarks.bulkAdd(list.map((mark) => ({ ...mark })));
  },
  read: readSetting,
  write: writeSetting,
};

/** Keeps the entries that pass the check, so a backup can always be restored. */
const usable = <T>(list: unknown[], check: (value: unknown) => T): T[] =>
  list.flatMap((value) => {
    try {
      return [check(value)];
    } catch {
      return [];
    }
  });

export async function makeBackup(store: BackupStore = browserStore, now = Date.now()): Promise<BackupData> {
  const kept: BackupSettings = {};
  for (const [key, value] of [["settings", store.read("settings")], ["lang", store.read("lang")]] as const) {
    if (value === undefined) continue;
    try {
      Object.assign(kept, settings({ [key]: value }));
    } catch {
      /* an unreadable setting is left out */
    }
  }
  return {
    app: APP,
    version: 1,
    createdAt: now,
    positions: usable(await store.positions(), toPosition),
    bookmarks: usable(await store.bookmarks(), toBookmark),
    settings: kept,
  };
}

const spot = (m: Omit<Bookmark, "id">) => JSON.stringify([m.bookId, m.chapterId, m.block, m.offset]);

/** The bookmarks in `incoming` that are not already there, each once. */
export function newBookmarks(existing: Omit<Bookmark, "id">[], incoming: Omit<Bookmark, "id">[]) {
  const seen = new Set(existing.map(spot));
  return incoming.filter((mark) => !seen.has(spot(mark)) && !!seen.add(spot(mark)));
}

/** Throws BackupError, having changed nothing, if the file is not a good backup. */
export async function restoreBackup(source: string, store: BackupStore = browserStore) {
  const backup = parseBackup(source);
  // Bookmarks first: if the database fails, nothing else has been touched.
  const marks = newBookmarks(await store.bookmarks(), backup.bookmarks);
  if (marks.length) await store.addBookmarks(marks);

  let positions = 0;
  for (const incoming of backup.positions) {
    const current = await store.position(incoming.bookId);
    if (current && current.updatedAt >= incoming.updatedAt) continue;
    await store.putPosition(incoming);
    positions++;
  }

  const { lang, settings: reading } = backup.settings;
  if (reading) {
    const current = (store.read("settings") ?? {}) as Partial<Settings>;
    store.write("settings", {
      ...current,
      ...reading,
      ...(reading.ur && { ur: { ...current.ur, ...reading.ur } }),
      ...(reading.en && { en: { ...current.en, ...reading.en } }),
    });
  }
  if (lang) store.write("lang", lang);
  return { positions, bookmarks: marks.length };
}
