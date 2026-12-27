import { describe, expect, it } from "vitest";
import {
  APP, BackupError, makeBackup, newBookmarks, parseBackup, restoreBackup, type BackupStore,
} from "../../src/lib/backup";
import type { Bookmark, Position } from "../../src/lib/types";

const position = (bookId: string, updatedAt: number, extra: Partial<Position> = {}): Position => ({
  bookId, chapterId: "01", block: 2, offset: 5, snippet: "invented filler words", fraction: 0.4,
  textVersion: "1", updatedAt, ...extra,
});
const mark = (bookId: string, block: number): Omit<Bookmark, "id"> => ({
  bookId, chapterId: "01", block, offset: 0, snippet: "invented filler", fraction: 0.1, textVersion: "1", createdAt: 10,
});
const file = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ app: APP, version: 1, createdAt: 100, positions: [], bookmarks: [], settings: {}, ...extra });

function memory(positions: Position[] = [], bookmarks: Bookmark[] = [], settings: Record<string, unknown> = {}) {
  const places = new Map(positions.map((p) => [p.bookId, p]));
  const marks = [...bookmarks];
  const store: BackupStore = {
    positions: async () => [...places.values()],
    position: async (id) => places.get(id),
    putPosition: async (p) => void places.set(p.bookId, p),
    bookmarks: async () => [...marks],
    addBookmarks: async (list) => void marks.push(...list),
    read: (key) => settings[key],
    write: (key, value) => void (settings[key] = value),
  };
  const state = () => JSON.stringify([[...places], marks, settings]);
  return { store, places, marks, settings, state };
}

describe("restore", () => {
  it("keeps the newer position for each book, in both directions", async () => {
    const m = memory([position("one", 50), position("two", 50)]);
    const result = await restoreBackup(
      file({ positions: [position("one", 90, { block: 9 }), position("two", 10, { block: 9 }), position("three", 1)] }),
      m.store,
    );
    expect(result.positions).toBe(2);
    expect(m.places.get("one")!.block).toBe(9);
    expect(m.places.get("two")!.block).toBe(2);
    expect(m.places.has("three")).toBe(true);
  });

  it("merges bookmarks without duplicates and removes none", async () => {
    const m = memory([], [{ ...mark("one", 1), id: 1 }]);
    const backup = file({ bookmarks: [mark("one", 1), mark("one", 2), mark("one", 2)] });
    expect((await restoreBackup(backup, m.store)).bookmarks).toBe(1);
    expect((await restoreBackup(backup, m.store)).bookmarks).toBe(0);
    expect(m.marks.map((b) => b.block)).toEqual([1, 2]);
  });

  it("applies settings without dropping the ones the file does not mention", async () => {
    const m = memory([], [], { settings: { mode: "scroll", ur: { size: 30, font: "naskh" } }, lang: "en" });
    await restoreBackup(file({ settings: { lang: "ur", settings: { theme: "sepia", ur: { size: 24 } } } }), m.store);
    expect(m.settings.settings).toEqual({ mode: "scroll", theme: "sepia", ur: { size: 24, font: "naskh" } });
    expect(m.settings.lang).toBe("ur");
  });

  const good = position("one", 1);
  const bad: [string, string][] = [
    ["not JSON", "{oops"],
    ["a list", "[]"],
    ["another app", file({ app: "other" })],
    ["no lists", file({ positions: undefined })],
    ["a wrong type", file({ positions: [{ ...good, block: "2" }] })],
    ["a negative number", file({ positions: [{ ...good, offset: -1 }] })],
    ["a fraction above 1", file({ positions: [{ ...good, fraction: 2 }] })],
    ["a strange book id", file({ positions: [{ ...good, bookId: "../x" }] })],
    ["one bad bookmark after good positions", file({ positions: [good], bookmarks: [{ bookId: "one" }] })],
    ["an unknown theme", file({ positions: [good], settings: { settings: { theme: "pink" } } })],
    ["a huge text size", file({ settings: { settings: { en: { size: 900 } } } })],
  ];
  it.each(bad)("changes nothing for %s", async (_name, source) => {
    const m = memory([position("one", 0)], [{ ...mark("one", 1), id: 1 }], { lang: "en" });
    const before = m.state();
    await expect(restoreBackup(source, m.store)).rejects.toBeInstanceOf(BackupError);
    expect(m.state()).toBe(before);
  });

  it("says when the file comes from a newer version", () => {
    expect(() => parseBackup(file({ version: 2 }))).toThrow(expect.objectContaining({ code: "newer" }));
  });

  it("drops fields it does not know", () => {
    const parsed = parseBackup(file({ positions: [{ ...good, html: "<b>" }] }));
    expect(parsed.positions[0]).toEqual(good);
  });
});

describe("download", () => {
  it("makes a file that restores to the same data", async () => {
    const source = memory([position("device:abc123", 5)], [{ ...mark("one", 1), id: 7 }], {
      settings: { theme: "night", mode: "pages", pinned: false },
      lang: "ur",
    });
    const made = await makeBackup(source.store, 123);
    const target = memory();
    await restoreBackup(JSON.stringify(made), target.store);
    expect(target.places.get("device:abc123")).toEqual(position("device:abc123", 5));
    expect(target.marks).toEqual([mark("one", 1)]);
    expect(target.settings).toEqual({ settings: { theme: "night", mode: "pages", pinned: false }, lang: "ur" });
  });

  it("leaves out entries that could not be restored", async () => {
    const source = memory([position("one", 5), position("two", 5, { fraction: NaN })]);
    const made = await makeBackup(source.store);
    expect(made.positions.map((p) => p.bookId)).toEqual(["one"]);
    expect(() => parseBackup(JSON.stringify(made))).not.toThrow();
  });
});

it("tells bookmarks apart by book, chapter and place", () => {
  expect(newBookmarks([mark("one", 1)], [mark("two", 1), mark("one", 1)])).toEqual([mark("two", 1)]);
});
