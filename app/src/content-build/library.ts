/** Reads books/ at build time. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { dirOf, type Book, type Chapter } from "../lib/types";
import { parseChapter } from "./markdown";

const ROOT = resolve(process.cwd(), "../books");

export type LibraryBook = { book: Book; chapters: Chapter[] };

export function library(): LibraryBook[] {
  const found: LibraryBook[] = [];
  for (const author of readdirSync(ROOT, { withFileTypes: true })) {
    if (!author.isDirectory()) continue;
    for (const entry of readdirSync(join(ROOT, author.name), { withFileTypes: true })) {
      const dir = join(ROOT, author.name, entry.name);
      if (!entry.isDirectory() || !existsSync(join(dir, "book.json"))) continue;
      const meta = JSON.parse(readFileSync(join(dir, "book.json"), "utf8"));
      const chapters = readdirSync(join(dir, "chapters"))
        .filter((f) => f.endsWith(".md"))
        .sort()
        .map((f) => parseChapter(f.replace(/\.md$/, ""), readFileSync(join(dir, "chapters", f), "utf8")));
      found.push({
        chapters,
        book: {
          id: meta.id,
          origin: "library",
          lang: meta.lang,
          dir: dirOf(meta.lang),
          title: meta.title,
          author: meta.author,
          textVersion: String(meta.text_version),
          titleRoman: meta.title_roman || undefined,
          authorRoman: meta.author_roman || undefined,
          aliases: meta.aliases ?? [],
          categories: meta.categories ?? [],
          description: meta.description || undefined,
          authorDied: meta.author_died ?? undefined,
          firstPublished: meta.first_published ?? undefined,
          source: { url: meta.source_url, edition: meta.source_edition, rights: meta.rights, proofread: meta.proofread },
          chapters: chapters.map((c) => {
            const chars = c.blocks.reduce((sum, b) => sum + b.text.length, 0);
            // A rough reading speed in characters a minute: Urdu packs more into each one.
            const speed = dirOf(meta.lang) === "rtl" ? 700 : 1000;
            return { id: c.id, title: c.title, chars, minutes: Math.max(1, Math.round(chars / speed)) };
          }),
        },
      });
    }
  }
  return found.sort((a, b) => a.book.id.localeCompare(b.book.id));
}

/**
 * A book with only what a list of covers needs. The whole record, with every
 * chapter of every book, was most of the home and library pages' weight.
 */
export const listed = ({ id, origin, lang, dir, title, author, textVersion, categories }: Book, chapters: Book["chapters"] = []): Book =>
  ({ id, origin, lang, dir, title, author, textVersion, categories, chapters });
