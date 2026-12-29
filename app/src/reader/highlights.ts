/**
 * Highlighted passages: finding their words, joining overlaps and writing them
 * out. Offsets here are into a block's `text`; the page's own text can differ
 * from it by line breaks, which `alignText` allows for.
 */
import { charsBefore, fractionAt } from "../lib/position";
import type { Block, Book, Highlight, HighlightColour } from "../lib/types";

export type Part = { block: number; start: number; end: number };
export type Placed = { row: Highlight; part: Part };

export const MAX_NOTE = 5000;
export const MAX_PASSAGE = 20000;
/** Shorter words than this turn up too often to be trusted on their own. */
const DISTINCT = 12;

/** One selection can cover several paragraphs: its rows share this. */
export const groupKey = (row: Highlight) => `${row.createdAt}:${row.chapterId}`;

/** Converts between offsets in the page's text and in the block's text. */
export function alignText(dom: string, text: string) {
  const toText: number[] = [];
  let j = 0;
  for (let i = 0; i < dom.length; i++) {
    while (text[j] === "\n" && dom[i] !== "\n") j++;
    toText.push(Math.min(j, text.length));
    // A space the converter trimmed from the text does not move it on.
    if (dom[i] === text[j] || !/\s/.test(dom[i]!)) j++;
  }
  return {
    /** The part of the block's text covered by [start, end) of the page's text. */
    part(start: number, end: number): [number, number] {
      if (end <= start) return [0, 0];
      return [toText[start] ?? text.length, Math.min((toText[end - 1] ?? text.length) + 1, text.length)];
    },
    toDom(offset: number): number {
      const at = toText.findIndex((t) => t >= offset);
      return at === -1 ? dom.length : at;
    },
  };
}

const LETTER = /[\p{L}\p{N}\p{M}]/u;
const wholeWords = (text: string, start: number, end: number) =>
  !LETTER.test(text[start - 1] ?? "") && !LETTER.test(text[end] ?? "");

/** Where the marked words are now, or null. Never a place with other words. */
export function locate(blocks: Block[], saved: Pick<Highlight, "block" | "start" | "end" | "text">): Part | null {
  const { block, start, end, text } = saved;
  if (!text) return null;
  if (blocks[block]?.text.slice(start, end) === text) return { block, start, end };
  const found: Part[] = [];
  blocks.forEach((b, i) => {
    for (let at = b.text.indexOf(text); at !== -1; at = b.text.indexOf(text, at + 1)) {
      if (text.length >= DISTINCT || wholeWords(b.text, at, at + text.length)) {
        found.push({ block: i, start: at, end: at + text.length });
      }
    }
  });
  if (found.length > 1) {
    if (text.length < DISTINCT) return null;
    found.sort((a, b) => Math.abs(a.block - block) - Math.abs(b.block - block) || Math.abs(a.start - start) - Math.abs(b.start - start));
  }
  return found[0] ?? null;
}

export const place = (blocks: Block[], rows: Highlight[]): Placed[] =>
  rows.flatMap((row) => {
    const part = locate(blocks, row);
    return part ? [{ row, part }] : [];
  });

/** A selection with the spaces at its edges left out. */
export function trimPart(text: string, { block, start, end }: Part): Part | null {
  while (start < end && /\s/.test(text[start]!)) start++;
  while (end > start && /\s/.test(text[end - 1]!)) end--;
  // Never cut a character made of two halves.
  if (/[\uDC00-\uDFFF]/.test(text[start] ?? "")) start--;
  if (/[\uDC00-\uDFFF]/.test(text[end] ?? "")) end++;
  end = Math.min(end, start + MAX_PASSAGE);
  return end > start ? { block, start, end } : null;
}

const overlaps = (a: Part, b: Part) => a.block === b.block && a.start < b.end && b.start < a.end;

/**
 * Marking words that are already partly marked makes one highlight of them all,
 * in the new colour, keeping every note.
 */
export function mergeSelection(existing: Placed[], selection: Part[]) {
  const taken = new Set<string>();
  const parts = [...selection];
  for (let grew = true; grew; ) {
    grew = false;
    for (const { row, part } of existing) {
      const key = groupKey(row);
      if (taken.has(key) || !parts.some((p) => overlaps(p, part))) continue;
      taken.add(key);
      parts.push(...existing.filter((e) => groupKey(e.row) === key).map((e) => e.part));
      grew = true;
    }
  }
  const joined: Part[] = [];
  for (const part of parts.sort((a, b) => a.block - b.block || a.start - b.start)) {
    const last = joined[joined.length - 1];
    if (last && last.block === part.block && part.start <= last.end) last.end = Math.max(last.end, part.end);
    else joined.push({ ...part });
  }
  const replaced = existing.filter((e) => taken.has(groupKey(e.row))).map((e) => e.row);
  const notes = [...new Set(replaced.map((row) => row.note).filter(Boolean))];
  return { parts: joined, replaced, note: notes.join("\n").slice(0, MAX_NOTE) };
}

export function newRows(
  book: Book, chapter: number, blocks: Block[], parts: Part[], colour: HighlightColour, note: string, now: number,
): Highlight[] {
  return parts.map((part) => ({
    bookId: book.id,
    chapterId: book.chapters[chapter]!.id,
    block: part.block,
    start: part.start,
    end: part.end,
    text: blocks[part.block]!.text.slice(part.start, part.end),
    colour,
    note,
    fraction: fractionAt(book.chapters, chapter, charsBefore(blocks, part.block, part.start)),
    textVersion: book.textVersion,
    createdAt: now,
    updatedAt: now,
  }));
}

export type Group = { key: string; chapter: number; rows: Highlight[]; text: string; note: string; colour: HighlightColour };

/** One entry for each highlight, in the order of the book. */
export function groups(book: Book, rows: Highlight[]): Group[] {
  const map = new Map<string, Highlight[]>();
  for (const row of rows) map.set(groupKey(row), [...(map.get(groupKey(row)) ?? []), row]);
  return [...map]
    .map(([key, list]) => {
      list.sort((a, b) => a.block - b.block || a.start - b.start);
      return {
        key,
        chapter: book.chapters.findIndex((c) => c.id === list[0]!.chapterId),
        rows: list,
        text: list.map((r) => r.text).join("\n"),
        note: list.find((r) => r.note)?.note ?? "",
        colour: list[0]!.colour,
      };
    })
    .sort((a, b) => a.rows[0]!.fraction - b.rows[0]!.fraction || a.rows[0]!.block - b.rows[0]!.block || a.rows[0]!.start - b.rows[0]!.start);
}

/** Plain text of every highlight, under its chapter, for pasting elsewhere. */
export function asText(book: Book, list: Group[], noteLabel: string): string {
  const out = [book.author ? `${book.title} — ${book.author}` : book.title];
  let chapter: number | undefined;
  for (const group of list) {
    if (group.chapter !== chapter) {
      chapter = group.chapter;
      const title = book.chapters[chapter]?.title;
      if (title) out.push(title);
    }
    out.push(group.note ? `“${group.text}”\n${noteLabel}: ${group.note}` : `“${group.text}”`);
  }
  return out.join("\n\n") + "\n";
}
