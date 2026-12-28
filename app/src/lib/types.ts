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

export const HIGHLIGHT_COLOURS = ["yellow", "green", "blue", "pink"] as const;
export type HighlightColour = (typeof HIGHLIGHT_COLOURS)[number];

/** A marked passage. `start` and `end` are character offsets in the block's text. */
export type Highlight = {
  id?: number;
  bookId: string;
  chapterId: string;
  block: number;
  start: number;
  end: number;
  /** The marked words, to find them again if the book is corrected. */
  text: string;
  colour: HighlightColour;
  note: string;
  fraction: number;
  textVersion: string;
  createdAt: number;
  updatedAt: number;
};

/** A font file the reader added from their own device. It never leaves it. */
export type OwnFont = { id: string; name: string; data: ArrayBuffer; addedAt: number };

export const RTL_LANGS = ["ur", "ar", "fa", "sd", "ps", "he", "yi", "ks", "ug"];
export const dirOf = (lang: string): Dir => (RTL_LANGS.includes(lang.split("-")[0]!.toLowerCase()) ? "rtl" : "ltr");
