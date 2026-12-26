/** Where a book comes from: this site, or this device. */
import { db } from "../lib/store";
import type { Book, Chapter } from "../lib/types";

export const base = import.meta.env.BASE_URL.replace(/\/?$/, "/");

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(base + path);
  if (!response.ok) throw new Error(`${response.status} for ${path}`);
  return response.json() as Promise<T>;
}

export async function findBook(id: string): Promise<Book | undefined> {
  if (id.startsWith("device:")) return db.books.get(id);
  if (!/^[a-z0-9-]+$/.test(id)) return undefined;
  return getJson<Book>(`data/${id}/book.json`);
}

export function chapterLoader(book: Book) {
  const cache = new Map<number, Promise<Chapter>>();
  const urls: string[] = [];
  const load = (index: number): Promise<Chapter> => {
    let found = cache.get(index);
    if (!found) {
      const id = book.chapters[index]!.id;
      found =
        book.origin === "library"
          ? getJson<Chapter>(`data/${book.id}/${id}.json`)
          : db.chapters.get([book.id, id]).then((c) => c ?? Promise.reject(new Error("Chapter missing")));
      cache.set(index, found);
      found.catch(() => cache.delete(index));
    }
    return found;
  };
  /** Blob URLs for a device book's images. Revoked when the chapter changes. */
  async function images(chapter: Chapter) {
    urls.splice(0).forEach(URL.revokeObjectURL);
    const found = new Map<string, string>();
    if (book.origin !== "device") return found;
    const keys = chapter.blocks.flatMap((b) => [...b.html.matchAll(/data-res="([^"]*)"/g)].map((m) => m[1]!));
    for (const escaped of keys) {
      const key = escaped.replace(/&amp;/g, "&");
      const resource = await db.resources.get([book.id, key]);
      if (!resource) continue;
      const url = URL.createObjectURL(new Blob([resource.data], { type: resource.type }));
      urls.push(url);
      found.set(key, url);
    }
    return found;
  }
  return { load, images };
}
