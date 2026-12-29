/** Coming back to a chapter where it was left. */
import { newer, relocate } from "../lib/position";
import { db, loadChapterPlace } from "../lib/store";
import type { Block, Position } from "../lib/types";
import type { Point } from "./paginator";

/**
 * The book's last place is also written where it survives a killed tab. The
 * per-chapter copy may have missed it, so it is brought up to date on opening,
 * before the reader can move on to another chapter.
 */
export async function healChapterPlace(saved: Position) {
  const known = await loadChapterPlace(saved.bookId, saved.chapterId);
  if (newer(saved, known) === saved) await db.chapterPlaces.put(saved).catch(() => {});
}

const START: Point = { block: 0, offset: 0 };

/** Where to open a chapter: the sentence last read in it, or its start. */
export async function placeInChapter(bookId: string, chapterId: string) {
  const place = await loadChapterPlace(bookId, chapterId);
  return (blocks: Block[]): Point => (place ? (relocate(blocks, place) ?? START) : START);
}

/** A chapter asked for by address (from the book page), taken once so a reload does not jump again. */
export function takeAskedChapter(): string | null {
  const url = new URL(location.href);
  const id = url.searchParams.get("c");
  if (id === null) return null;
  url.searchParams.delete("c");
  history.replaceState(history.state, "", url);
  return id;
}
