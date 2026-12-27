/** Library search. The index is built while the site is built and loaded as JSON in the browser. */
import MiniSearch, { type Options } from "minisearch";
import { normalise } from "./normalise";
import type { Book } from "./types";

type Doc = { id: string; title: string; titleRoman: string; aliases: string; author: string; authorRoman: string };

/** One function for the index and the query: letter forms, diacritics and doubled Roman vowels. */
export const terms = (text: string): string[] =>
  normalise(text, { foldVowels: true }).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const OPTIONS: Options<Doc> = {
  fields: ["title", "titleRoman", "aliases", "author", "authorRoman"],
  tokenize: terms,
  processTerm: (term) => term,
  searchOptions: {
    combineWith: "AND",
    prefix: true,
    // Short words must be spelled right, or everything matches everything.
    fuzzy: (term) => (term.length > 3 ? 0.25 : false),
    boost: { title: 3, titleRoman: 3, aliases: 2 },
  },
};

const toDoc = (book: Book): Doc => ({
  id: book.id,
  title: book.title,
  titleRoman: book.titleRoman ?? "",
  aliases: (book.aliases ?? []).join(" , "),
  author: book.author,
  authorRoman: book.authorRoman ?? "",
});

export function buildIndex(books: Book[]): string {
  const index = new MiniSearch<Doc>(OPTIONS);
  index.addAll(books.map(toDoc));
  return JSON.stringify(index);
}

export const loadIndex = (json: string) => MiniSearch.loadJSON<Doc>(json, OPTIONS);

/** Ids of matching books, best first. */
export const searchBooks = (index: MiniSearch<Doc>, query: string): string[] =>
  index.search(query).map((hit) => String(hit.id));
