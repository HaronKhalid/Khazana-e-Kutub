import type { Block, ChapterMeta, Position } from "./types";

export const SNIPPET_LENGTH = 40;

export const snippetAt = (blocks: Block[], block: number, offset: number): string =>
  blocks[block]?.text.slice(offset, offset + SNIPPET_LENGTH) ?? "";

function nearest(text: string, needle: string, near: number): number {
  let best = -1;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) {
    if (best === -1 || Math.abs(at - near) < Math.abs(best - near)) best = at;
  }
  return best;
}

/**
 * Finds a saved place in a chapter, even if the text was corrected since:
 * the same block and offset, then near it, then anywhere in the chapter.
 * Returns null when the snippet is gone, so the caller can use `fraction`.
 */
export function relocate(blocks: Block[], saved: { block: number; offset: number; snippet: string }) {
  const { block, offset, snippet } = saved;
  if (!snippet) {
    const b = Math.min(Math.max(block, 0), Math.max(blocks.length - 1, 0));
    return { block: b, offset: Math.min(offset, blocks[b]?.text.length ?? 0) };
  }
  if (blocks[block]?.text.startsWith(snippet, offset)) return { block, offset };

  const order: number[] = [];
  for (let distance = 0; distance <= blocks.length + block; distance++) {
    for (const i of distance ? [block - distance, block + distance] : [block]) {
      if (i >= 0 && i < blocks.length) order.push(i);
    }
  }
  // Full snippet first, then shorter pieces in case the edit fell inside it.
  const needles = [
    { text: snippet, shift: 0 },
    { text: snippet.slice(0, 20), shift: 0 },
    { text: snippet.slice(-20), shift: snippet.length - 20 },
  ];
  for (const needle of needles) {
    if (needle.text.length < Math.min(12, snippet.length)) continue;
    for (const i of order) {
      const at = nearest(blocks[i]!.text, needle.text, offset + needle.shift);
      if (at !== -1) return { block: i, offset: Math.max(0, at - needle.shift) };
    }
  }
  return null;
}

const total = (chapters: ChapterMeta[]) => chapters.reduce((sum, c) => sum + c.chars, 0) || 1;
export const charsBefore = (blocks: Block[], block: number, offset: number): number =>
  blocks.slice(0, block).reduce((sum, b) => sum + b.text.length, 0) + offset;

/** Share of the whole book before this point, by characters. */
export function fractionAt(chapters: ChapterMeta[], chapter: number, chars: number): number {
  const before = chapters.slice(0, chapter).reduce((sum, c) => sum + c.chars, 0);
  return Math.min(1, Math.max(0, (before + chars) / total(chapters)));
}

export function chapterAtFraction(chapters: ChapterMeta[], fraction: number) {
  let remaining = Math.min(1, Math.max(0, fraction)) * total(chapters);
  for (let i = 0; i < chapters.length; i++) {
    if (remaining < chapters[i]!.chars || i === chapters.length - 1) return { chapter: i, chars: Math.floor(remaining) };
    remaining -= chapters[i]!.chars;
  }
  return { chapter: 0, chars: 0 };
}

export function pointAtChars(blocks: Block[], chars: number) {
  for (let i = 0; i < blocks.length; i++) {
    const length = blocks[i]!.text.length;
    if (chars < length) return { block: i, offset: Math.max(0, chars) };
    chars -= length;
  }
  return { block: Math.max(blocks.length - 1, 0), offset: 0 };
}

export const newer = <T extends Pick<Position, "updatedAt">>(a?: T | null, b?: T | null): T | undefined =>
  a && b ? (a.updatedAt >= b.updatedAt ? a : b) : (a ?? b ?? undefined);
