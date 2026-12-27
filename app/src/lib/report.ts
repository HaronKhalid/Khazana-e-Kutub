/** "Report a mistake": a pre-filled GitHub issue. Library books only. */
import type { Book } from "./types";

export const REPOSITORY = "https://github.com/HaronKhalid/Khazana-e-Kutub";

/** A new issue from one of the forms in .github/ISSUE_TEMPLATE, with fields filled in. */
export function issueUrl(template: string, fields: Record<string, string>): string {
  const query = new URLSearchParams({ template });
  for (const [key, value] of Object.entries(fields)) if (value) query.set(key, value);
  return `${REPOSITORY}/issues/new?${query}`;
}

/** One line, at most `max` characters, cut at a word where possible. */
export function shorten(text: string, max: number): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  if (chars.length <= max) return chars.join("");
  const cut = chars.slice(0, max).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > cut.length / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Null for a reader's own book: nothing from their file may ever be sent anywhere. */
export function reportUrl(book: Book, chapterTitle: string, passage: string): string | null {
  if (book.origin !== "library" || book.id.startsWith("device:")) return null;
  const chapter = shorten(chapterTitle, 100);
  return issueUrl("report-text-error.yml", {
    title: `Text error: ${shorten(book.title, 80)} (${chapter})`,
    book: `${shorten(book.title, 80)} [${book.id}, text version ${book.textVersion}]`,
    chapter,
    passage: shorten(passage, 200),
  });
}
