/**
 * Saving library books for offline reading. A saved book is its book.json, every
 * chapter and its book page, kept in a cache the service worker reads from. A
 * marker is written last, so a half-finished save never counts as saved.
 */
import { BOOKS_CACHE } from "../pwa/names";
import type { Book } from "./types";

const MARK = ".saved";
const root = () => new URL(import.meta.env.BASE_URL.replace(/\/?$/, "/"), location.href).href;
const marker = (bookId: string) => `${root()}data/${bookId}/${MARK}`;
const supported = () => typeof caches !== "undefined";

export async function savedBooks(): Promise<string[]> {
  if (!supported()) return [];
  const cache = await caches.open(BOOKS_CACHE);
  const found: string[] = [];
  for (const request of await cache.keys()) {
    const match = /\/data\/([a-z0-9-]+)\/\.saved$/.exec(new URL(request.url).pathname);
    if (match) found.push(match[1]!);
  }
  return found;
}

export async function isSaved(bookId: string): Promise<boolean> {
  if (!supported()) return false;
  const cache = await caches.open(BOOKS_CACHE);
  return !!(await cache.match(marker(bookId), { ignoreVary: true }));
}

/** Throws, leaving nothing half-saved, if any part cannot be fetched or stored. */
export async function saveForOffline(book: Book): Promise<void> {
  if (book.origin !== "library" || !/^[a-z0-9-]+$/.test(book.id)) throw new Error("Only library books can be saved");
  if (!supported()) throw new Error("This browser cannot save books for offline reading");

  const urls = [
    `${root()}data/${book.id}/book.json`,
    ...book.chapters.map((c) => `${root()}data/${book.id}/${c.id}.json`),
  ];
  const page = `${root()}book/${book.id}/`;

  // Download everything first, so a dropped connection changes nothing.
  const fetched = await Promise.all(
    [...urls, page].map(async (url) => {
      const response = await fetch(url, { cache: "no-cache" });
      // A book without its own page can still be read, so only that one may be missing.
      if (url === page && response.status === 404) return null;
      if (!response.ok) throw new Error(`${response.status} for ${url}`);
      const body = await response.blob();
      return { url, response: new Response(body, { headers: response.headers }) };
    }),
  );

  const cache = await caches.open(BOOKS_CACHE);
  const already = await isSaved(book.id);
  const stored = fetched.filter((item) => item !== null);
  try {
    for (const { url, response } of stored) await cache.put(url, response);
    await cache.put(marker(book.id), new Response(JSON.stringify(stored.map((s) => s.url))));
  } catch (error) {
    if (!already) for (const { url } of stored) await cache.delete(url);
    throw error;
  }
  navigator.storage?.persist?.().catch(() => {});
}

export async function removeOffline(bookId: string): Promise<void> {
  if (!supported() || !/^[a-z0-9-]+$/.test(bookId)) return;
  const cache = await caches.open(BOOKS_CACHE);
  await cache.delete(marker(bookId), { ignoreVary: true });
  const prefixes = [`${root()}data/${bookId}/`, `${root()}book/${bookId}/`];
  for (const request of await cache.keys()) {
    if (prefixes.some((p) => request.url.startsWith(p))) await cache.delete(request);
  }
}
