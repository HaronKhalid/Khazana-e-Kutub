import { describe, expect, it } from "vitest";
import {
  APP, BackupError, makeBackup, newBookmarks, parseBackup, restoreBackup, type BackupStore,
} from "../../src/lib/backup";
import type { Bookmark, Highlight, Position } from "../../src/lib/types";

const position = (bookId: string, updatedAt: number, extra: Partial<Position> = {}): Position => ({
  bookId, chapterId: "01", block: 2, offset: 5, snippet: "invented filler words", fraction: 0.4,
  textVersion: "1", updatedAt, ...extra,
});
const mark = (bookId: string, block: number): Omit<Bookmark, "id"> => ({
  bookId, chapterId: "01", block, offset: 0, snippet: "invented filler", fraction: 0.1, textVersion: "1", createdAt: 10,
});
const lit = (extra: Partial<Highlight> = {}): Omit<Highlight, "id"> => ({
  bookId: "one", chapterId: "01", block: 1, start: 0, end: 8, text: "invented", colour: "yellow", note: "",
  fraction: 0.2, textVersion: "1", createdAt: 10, updatedAt: 10, ...extra,
});
const file = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ app: APP, version: 1, createdAt: 100, positions: [], bookmarks: [], settings: {}, ...extra });

function memory(
  positions: Position[] = [], bookmarks: Bookmark[] = [], settings: Record<string, unknown> = {},
  highlights: Highlight[] = [], chapters: Position[] = [],
) {
  const lights = [...highlights];
  const byChapter = new Map(chapters.map((p) => [`${p.bookId} ${p.chapterId}`, p]));
  const places = new Map(positions.map((p) => [p.bookId, p]));
  const marks = [...bookmarks];
  const store: BackupStore = {
    positions: async () => [...places.values()],
    position: async (id) => places.get(id),
    putPosition: async (p) => void places.set(p.bookId, p),
    bookmarks: async () => [...marks],
    addBookmarks: async (list) => void marks.push(...list),
    highlights: async () => [...lights],
    putHighlights: async (list) => {
      for (const row of list) {
        const at = lights.findIndex((h) => h.id !== undefined && h.id === row.id);
        if (at === -1) lights.push(row);
        else lights[at] = row;
      }
    },
    chapterPlaces: async () => [...byChapter.values()],
    putChapterPlaces: async (list) => void list.forEach((p) => byChapter.set(`${p.bookId} ${p.chapterId}`, p)),
    read: (key) => settings[key],
    write: (key, value) => void (settings[key] = value),
  };
  const state = () => JSON.stringify([[...places], marks, settings, lights, [...byChapter]]);
  return { store, places, marks, settings, state, lights, byChapter };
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
    ["highlights that are not a list", file({ highlights: {} })],
    ["an unknown highlight colour", file({ positions: [good], highlights: [{ ...lit(), colour: "red" }] })],
    ["an empty highlight", file({ highlights: [lit({ end: 0 })] })],
    ["a highlight with no note field", file({ highlights: [{ ...lit(), note: undefined }] })],
    ["an enormous note", file({ highlights: [lit({ note: "x".repeat(5001) })] })],
    ["a highlight of a strange book", file({ highlights: [lit({ bookId: "../x" })] })],
    ["a bad chapter place", file({ positions: [good], chapterPlaces: [{ ...good, block: -1 }] })],
  ];
  it.each(bad)("changes nothing for %s", async (_name, source) => {
    const m = memory([position("one", 0)], [{ ...mark("one", 1), id: 1 }], { lang: "en" });
    const before = m.state();
    await expect(restoreBackup(source, m.store)).rejects.toBeInstanceOf(BackupError);
    expect(m.state()).toBe(before);
  });

  it("accepts a file from before there were highlights", () => {
    const parsed = parseBackup(file());
    expect([parsed.highlights, parsed.chapterPlaces]).toEqual([[], []]);
  });

  it("adds highlights once, and takes only later changes to the ones here", async () => {
    const m = memory([], [], {}, [{ ...lit({ note: "old" }), id: 1 }]);
    const backup = file({ highlights: [lit({ note: "new", updatedAt: 20, createdAt: 99 }), lit({ block: 2 }), lit({ block: 2 })] });
    expect((await restoreBackup(backup, m.store)).highlights).toBe(2);
    expect((await restoreBackup(backup, m.store)).highlights).toBe(0);
    expect(m.lights.map((h) => [h.block, h.note, h.createdAt])).toEqual([[1, "new", 10], [2, "", 10]]);
    await restoreBackup(file({ highlights: [lit({ note: "older", updatedAt: 5 })] }), m.store);
    expect(m.lights[0]!.note).toBe("new");
  });

  it("keeps the later place in each chapter", async () => {
    const m = memory([], [], {}, [], [position("one", 50)]);
    await restoreBackup(file({ chapterPlaces: [position("one", 10, { block: 9 }), position("one", 1, { chapterId: "02" })] }), m.store);
    expect([...m.byChapter.values()].map((p) => [p.chapterId, p.block])).toEqual([["01", 2], ["02", 2]]);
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
    }, [{ ...lit({ note: "a note" }), id: 3 }], [position("one", 4)]);
    const made = await makeBackup(source.store, 123);
    const target = memory();
    await restoreBackup(JSON.stringify(made), target.store);
    expect(target.places.get("device:abc123")).toEqual(position("device:abc123", 5));
    expect(target.marks).toEqual([mark("one", 1)]);
    expect(target.lights).toEqual([lit({ note: "a note" })]);
    expect([...target.byChapter.values()]).toEqual([position("one", 4)]);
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
