/**
 * Text folding for SEARCH ONLY. Displayed text is never changed.
 * `map[i]` is the index in the original string of folded character i,
 * so a match can be highlighted in the untouched text.
 */
const LETTERS: Record<string, string> = {
  "\u064A": "\u06CC", // ي -> ی
  "\u0649": "\u06CC", // ى -> ی
  "\u0643": "\u06A9", // ك -> ک
  "\u0647": "\u06C1", // ه -> ہ
  "\u06D5": "\u06C1", // ە -> ہ
  "\u0629": "\u06C1", // ة -> ہ
  "\u06C3": "\u06C1", // ۃ -> ہ   (ھ U+06BE is deliberately left alone)
  "\u2019": "'",
  "\u2018": "'",
  "\u201C": '"',
  "\u201D": '"',
};

// Combining marks, tatweel, zero-width and direction controls, soft hyphen, BOM.
const DROP = /[\p{Mn}\u0640\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/u;

export type Folded = { text: string; map: number[] };
export type FoldOptions = { foldVowels?: boolean };

export function fold(input: string, options: FoldOptions = {}): Folded {
  let text = "";
  const map: number[] = [];
  let index = 0;
  for (const original of input) {
    for (const part of original.normalize("NFKD")) {
      if (DROP.test(part)) continue;
      let c = LETTERS[part] ?? part;
      const code = c.codePointAt(0)!;
      if (code >= 0x0660 && code <= 0x0669) c = String(code - 0x0660);
      else if (code >= 0x06f0 && code <= 0x06f9) c = String(code - 0x06f0);
      else if (/\s/.test(c)) c = " ";
      else c = c.toLowerCase();
      if (c === " " && text.endsWith(" ")) continue;
      // Roman Urdu: "jaan" and "jan" are the same word.
      if (options.foldVowels && "aeiou".includes(c) && text.endsWith(c)) continue;
      for (let k = 0; k < c.length; k++) map.push(index);
      text += c;
    }
    index += original.length;
  }
  return { text, map };
}

export const normalise = (input: string, options?: FoldOptions): string => fold(input, options).text.trim();

/** Every match of `query` in `text`, as [start, end) offsets into the original text. */
export function findMatches(text: string, query: string, options?: FoldOptions): [number, number][] {
  const needle = normalise(query, options);
  if (!needle) return [];
  const hay = fold(text, options);
  const out: [number, number][] = [];
  for (let at = hay.text.indexOf(needle); at !== -1; at = hay.text.indexOf(needle, at + needle.length)) {
    const start = hay.map[at]!;
    const lastStart = hay.map[at + needle.length - 1]!;
    let end = lastStart + String.fromCodePoint(text.codePointAt(lastStart)!).length;
    // Keep trailing diacritics with their letter.
    while (end < text.length && DROP.test(text[end]!)) end++;
    out.push([start, end]);
  }
  return out;
}
