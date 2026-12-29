/**
 * The "Continue reading" list. Which books were opened, and which the reader
 * took off the list, are kept apart from the reading positions: taking a book
 * off the list never touches its place, bookmarks or highlights.
 */
import { readSetting, writeSetting } from "./store";
import type { Book, Position } from "./types";

/** Book id → when. */
export type Times = Record<string, number>;

const OPENED = "opened";
const HIDDEN = "unlisted";

const times = (key: string): Times => readSetting<Times>(key) ?? {};

export const openedTimes = () => times(OPENED);
export const hiddenTimes = () => times(HIDDEN);

/** Opening a book moves it to the front, and back onto the list if it was taken off. */
export function markOpened(bookId: string, now = Date.now()) {
  writeSetting(OPENED, { ...openedTimes(), [bookId]: now });
}
export function hideFromList(bookId: string, now = Date.now()) {
  writeSetting(HIDDEN, { ...hiddenTimes(), [bookId]: now });
}
export function showOnList(bookId: string) {
  const rest = hiddenTimes();
  delete rest[bookId];
  writeSetting(HIDDEN, rest);
}

const lastUsed = (p: Position, opened: Times) => Math.max(p.updatedAt, opened[p.bookId] ?? 0);

/** Listed positions, the book used most recently first. */
export function readingList(positions: Position[], opened: Times, hidden: Times): Position[] {
  return positions
    .filter((p) => !((hidden[p.bookId] ?? -1) >= lastUsed(p, opened)))
    .sort((a, b) => lastUsed(b, opened) - lastUsed(a, opened));
}

/** Still on the first line of the book: opened, but not yet started. */
export const untouched = (position: Position, book: Pick<Book, "chapters">) =>
  position.block === 0 &&
  position.offset === 0 &&
  (position.chapterId === "pdf" || position.chapterId === book.chapters[0]?.id);
