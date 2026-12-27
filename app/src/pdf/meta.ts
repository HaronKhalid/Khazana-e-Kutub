import { dirOf, type Dir } from "../lib/types";

/** Text from inside a file, made safe to show as a name: one line, no direction tricks, not too long. */
export const cleanName = (value: unknown, max = 200): string =>
  typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : "";

export function describePdf(info: Record<string, unknown>, fileName: string) {
  const title = cleanName(info.Title) || cleanName(fileName.replace(/\.pdf$/i, "")) || "PDF";
  const declared = cleanName(info.Language, 20);
  const lang = /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/i.test(declared) ? declared : /[\u0600-\u06ff]/.test(title) ? "ur" : "en";
  const dir: Dir = dirOf(lang);
  return { title, author: cleanName(info.Author), lang, dir };
}
