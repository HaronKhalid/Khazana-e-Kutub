/**
 * "Continue on phone": a place in a book, written into the URL fragment so it is
 * never sent to a server. Only the place travels, never a book or a file.
 */
import type { Position } from "../lib/types";

export type Place = Pick<Position, "chapterId" | "block" | "offset" | "snippet" | "fraction" | "textVersion">;

/** Enough of the sentence to find it again, short enough for an easy QR code. */
const SNIPPET = 24;

export function encodePlace(place: Place): string {
  return new URLSearchParams({
    c: place.chapterId,
    b: String(place.block),
    o: String(place.offset),
    f: place.fraction.toFixed(5),
    v: place.textVersion,
    // Never end on half of a surrogate pair.
    s: place.snippet.slice(0, SNIPPET).replace(/[\uD800-\uDBFF]$/, ""),
  }).toString();
}

const whole = (value: string | null) => (value && /^\d{1,7}$/.test(value) ? Number(value) : null);

/** Anything can be typed into an address bar: every field is checked. */
export function decodePlace(fragment: string): Place | null {
  const data = new URLSearchParams(fragment.replace(/^#/, ""));
  const chapterId = data.get("c");
  const block = whole(data.get("b"));
  const offset = whole(data.get("o"));
  const fraction = Number(data.get("f") || NaN);
  const textVersion = data.get("v") ?? "";
  const snippet = data.get("s") ?? "";
  if (!chapterId || chapterId.length > 200 || block === null || offset === null) return null;
  if (!(fraction >= 0 && fraction <= 1) || textVersion.length > 100 || snippet.length > 100) return null;
  return { chapterId, block, offset, snippet, fraction, textVersion };
}

export const handoffUrl = (readerUrl: string, bookId: string, place: Place) =>
  `${readerUrl}?b=${encodeURIComponent(bookId)}#${encodePlace(place)}`;

export const samePlace = (a: Place, b: Place) =>
  a.chapterId === b.chapterId && a.block === b.block && Math.abs(a.offset - b.offset) <= 2;
