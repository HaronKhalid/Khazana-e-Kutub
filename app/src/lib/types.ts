export type Dir = "rtl" | "ltr";

export type ChapterMeta = { id: string; title: string; chars: number; minutes?: number };

export type Book = {
  id: string;
  origin: "library" | "device";
  lang: string;
  dir: Dir;
  title: string;
  author: string;
  chapters: ChapterMeta[];
  textVersion: string;
  sample?: boolean;
  source?: { url: string; edition: string; rights: string; proofread: boolean };
  /** Library books only, from book.json. */
  titleRoman?: string;
  authorRoman?: string;
  aliases?: string[];
  categories?: string[];
  description?: string;
  authorDied?: number;
  firstPublished?: number;
};

export type BlockType = "p" | "h" | "verse" | "quote" | "break" | "img" | "note";
export type Block = { type: BlockType; html: string; text: string; align?: "center" | "end" };
export type Chapter = { id: string; title: string; blocks: Block[] };

export type Position = {
  bookId: string;
  chapterId: string;
  block: number;
  offset: number;
  snippet: string;
  fraction: number;
  textVersion: string;
  updatedAt: number;
};

export type Bookmark = {
  id?: number;
  bookId: string;
  chapterId: string;
  block: number;
  offset: number;
  snippet: string;
  fraction: number;
  textVersion: string;
  createdAt: number;
};

export const RTL_LANGS = ["ur", "ar", "fa", "sd", "ps", "he", "yi", "ks", "ug"];
export const dirOf = (lang: string): Dir => (RTL_LANGS.includes(lang.split("-")[0]!.toLowerCase()) ? "rtl" : "ltr");
