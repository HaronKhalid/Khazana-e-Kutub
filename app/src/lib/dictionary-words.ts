/**
 * Word forms: from a word as it stands in a book to the words a dictionary may
 * list it under. Shared by the reader and by scripts/dictionary, so both spell
 * a key the same way. Nothing here decides a meaning: a guess only counts when
 * the dictionary really has that word.
 */
import { normalise } from "./normalise.ts";

export type WordLang = "en" | "ur";

const LIGATURES: Record<string, string> = { æ: "ae", œ: "oe" };

/** The spelling a word is filed under: folded letters, no vowel marks, no outer punctuation. */
export function wordKey(word: string, lang: WordLang): string {
  let key = normalise(word.replace(/\u200C/g, lang === "ur" ? " " : ""));
  if (lang === "en") {
    key = key.replace(/[æœ]/g, (c) => LIGATURES[c]!).replace(/[^a-z0-9' -]/g, "").replace(/^[' -]+|[' -]+$/g, (m) => (m === "'" ? m : ""));
    if (key.endsWith("'")) key = key.slice(0, -1);
    return key;
  }
  return key.replace(/[^\u0620-\u06D3\u06D5\u06EE-\u06FF ]/g, "").replace(/\s+/g, " ").trim();
}

export const langOf = (word: string): WordLang => (/[\u0600-\u06FF]/.test(word) ? "ur" : "en");

/** A letter, or a mark that belongs to the word. */
const INSIDE = /[\p{L}\p{M}\u200C\u0640]/u;
const JOINER = /['’\-\u2010\u2011]/;

/** The whole word around a selection, so half a word picked by a thumb still works. */
export function wordAround(text: string, start: number, end: number): [number, number] {
  const inside = (i: number) =>
    i >= 0 && i < text.length &&
    (INSIDE.test(text[i]!) || (JOINER.test(text[i]!) && INSIDE.test(text[i - 1] ?? "") && INSIDE.test(text[i + 1] ?? "")));
  while (start < end && !inside(start)) start++;
  while (end > start && !inside(end - 1)) end--;
  if (start === end) {
    if (!inside(start) && !inside(start - 1)) return [start, start];
  }
  while (inside(start - 1)) start--;
  while (inside(end)) end++;
  return [start, end];
}

/** A word this one may be a form of, and the parts of speech that would make it so ("" for any). */
export type Guess = [word: string, as: string];

/** English: plurals, verb endings (old ones too), comparison, and older spellings. */
function englishForms(key: string): Guess[] {
  const out: Guess[] = [];
  const add = (as: string, ...words: string[]) => out.push(...words.map((w): Guess => [w, as]));
  const stem = (ending: string, min = 2) => (key.endsWith(ending) && key.length - ending.length >= min ? key.slice(0, -ending.length) : null);
  /** What an ending was added to: hop(p)ed, hop(e)ing, carr(y→i)ed, panic(k)ing. */
  const base = (s: string, as: string) => {
    if (s.endsWith("i")) add(as, `${s.slice(0, -1)}y`);
    const twin = /([b-df-hj-np-tv-z])\1$/.test(s);
    // stopped is stop, but pressed is press.
    if (twin && !/(ll|ss|ff|zz)$/.test(s)) add(as, s.slice(0, -1));
    // hoping is hope: hop would have doubled its p.
    const silent = /(^|[^aeiou])[aeiouy][b-df-hj-np-tvz]$/.test(s);
    if (silent) add(as, `${s}e`, s);
    else add(as, s, `${s}e`);
    if (twin || s.endsWith("ck")) add(as, s.slice(0, -1));
  };
  let s: string | null;
  if ((s = stem("'s", 1)) !== null) add("", s);
  if (key.startsWith("a-")) add("", key.slice(2)); // a-thinking, a-year
  if ((s = stem("ies"))) add("n v", `${s}y`, `${s}ie`);
  if ((s = stem("ves"))) add("n", `${s}f`, `${s}fe`);
  if ((s = stem("men"))) add("n", `${s}man`);
  if ((s = stem("s"))) add("n v name", s);
  if ((s = stem("es"))) add("n v", s);
  for (const ending of ["'d", "ed", "ing", "eth", "edst"]) if ((s = stem(ending))) base(s, "v");
  for (const ending of ["est", "er"]) if ((s = stem(ending))) base(s, "a r");
  for (const ending of ["est", "st"]) if ((s = stem(ending))) base(s, "v");
  if ((s = stem("ly"))) add("a", s, `${s}le`, `${s}l`, s.endsWith("i") ? `${s.slice(0, -1)}y` : s);
  if ((s = stem("iness"))) add("a", `${s}y`);
  if ((s = stem("ness"))) add("a", s);
  // Spellings: civilise, colour, theatre, traveller, encyclopaedia, to-day, o'er.
  if (/is(e|ed|es|ing|ation|er|ers)$/.test(key)) add("", key.replace(/is(e|ed|es|ing|ation|er|ers)$/, "iz$1"));
  if (key.includes("our")) add("", key.replace("our", "or"));
  if (/tre$/.test(key)) add("", key.replace(/tre$/, "ter"));
  if (key.includes("ll")) add("", key.replace("ll", "l"));
  if (key.includes("ae")) add("", key.replace("ae", "e"));
  if (key.includes("-")) add("", key.replace(/-/g, ""), key.replace(/-/g, " "));
  if (key.includes("'")) add("", key.replace(/'/g, "e"), key.replace(/'/g, "v"), key.replace(/'/g, ""));
  return out;
}

/** Verb endings; stem + نا is the word a dictionary lists. Folded letters: ئ is ی, آ is ا. */
const VERB = [
  "تا", "تے", "تی", "تیں", "نے", "نی", "یا", "یے", "یی", "ییں", "ییے", "یں", "ا", "ے", "ی", "و", "وں",
  "یو", "ییو", "وے", "ویں", "کر", "کے", "ونگا", "وںگا", "ونگی", "وںگی", "یگا", "یگی", "ےگا", "ےگی", "یںگے", "ینگے", "وگے", "وگی",
  "ویگا", "ویگی", "ایے", "ییگا", "ییگی", "گا", "گے", "گی",
];

/** Urdu: verb endings, plurals, oblique forms and izafat. */
function urduEndings(key: string): Guess[] {
  const out: Guess[] = [];
  const add = (as: string, ...words: string[]) => out.push(...words.map((w): Guess => [w, as]));
  const stem = (ending: string, min = 2) => (key.endsWith(ending) && key.length - ending.length >= min ? key.slice(0, -ending.length) : null);
  const verbs = () => {
    // آ is the only verb of a single letter: آتا, آوے.
    for (const ending of VERB) {
      const s = stem(ending, 1);
      if (s && (s.length > 1 || s === "ا")) add("v", `${s}نا`);
    }
    add("v", `${key}نا`);
    if (key.endsWith("ہہ")) add("v", `${key.slice(0, -1)}نا`); // کہہ
  };
  let s: string | null;
  // A final nun is written with or without its dot: زمیں, زمین.
  if ((s = stem("ں"))) add("", `${s}ن`);
  if ((s = stem("ء"))) add("", s);
  if (key.startsWith("ال") && key.length > 4) add("", key.slice(2)); // الحقیقت
  // Izafat after a long vowel: دریائے. A short stem is far more often a verb: جائے, لائے.
  if ((s = stem("یے", 3))) add("n a", s);
  // Plurals and the oblique.
  if ((s = stem("یوں"))) add("", `${s}ی`, s);
  if ((s = stem("یاں"))) add("n a", `${s}ی`, `${s}یا`);
  if ((s = stem("وں"))) add("", s, `${s}ا`, `${s}ہ`);
  if ((s = stem("ییں"))) add("n", s);
  if ((s = stem("یں", 3))) add("n", s);
  if ((s = stem("گی"))) add("", `${s}ہ`); // زندگی, زندہ
  if ((s = stem("گان"))) add("n a", `${s}ہ`);
  if ((s = stem("ے"))) add("", `${s}ا`, `${s}ہ`);
  if ((s = stem("ی"))) add("a n num r pron det", `${s}ا`);
  verbs();
  if ((s = stem("ویں"))) add("num", s);
  if ((s = stem("ا"))) add("", `${s}ہ`);
  if ((s = stem("ہ"))) add("", `${s}ا`);
  if ((s = stem("ان", 4))) add("n a", s);
  if ((s = stem("ات", 3))) add("n", s, `${s}ہ`);
  if ((s = stem("ہاے")) || (s = stem("ہا"))) add("n num", s, `${s}ہ`);
  if ((s = stem("ی", 3))) add("n a", s);
  return out;
}
/** Letters old and new spelling exchange: انھوں and انہوں, گزرنا and گذرنا. */
const SWAPS: [string, string][] = [["ھ", "ہ"], ["ہ", "ھ"], ["ز", "ذ"], ["ذ", "ز"]];
/** Old printing dots the last nun, and leaves out the hamza: نہین is نہیں, ہاے is ہائے. */
export function oldSpelling(key: string): string[] {
  if (key.endsWith("ن")) return [`${key.slice(0, -1)}ں`];
  return key.endsWith("اے") ? [`${key.slice(0, -1)}یے`] : [];
}
const urduForms = (key: string): Guess[] => {
  const spellings = SWAPS.filter(([from]) => key.includes(from)).map(([from, to]) => key.replace(from, to));
  spellings.push(...oldSpelling(key));
  return [...urduEndings(key), ...spellings.flatMap((other): Guess[] => [[other, ""], ...urduEndings(other)])];
};

/** Other words this one may be a form of, likeliest first. */
export function guesses(key: string, lang: WordLang): Guess[] {
  const seen = new Set([key]);
  const out: Guess[] = [];
  for (const [word, as] of lang === "ur" ? urduForms(key) : englishForms(key)) {
    if (word.length < 2 || seen.has(word + as) || word === key) continue;
    seen.add(word + as);
    out.push([word, as]);
  }
  return out;
}
export const wordForms = (key: string, lang: WordLang): string[] => [...new Set(guesses(key, lang).map((g) => g[0]))];

const PREFIXES = new Set(["نا", "بے", "با", "بد", "غیر", "خوش", "ہم", "پر", "کم", "لا", "بہ", "ہر", "در", "بر", "از", "ب"]);
/** Little words that run on from the one before, or into the one after, in old spelling. */
const AFTER = new Set(["کے", "کی", "کا", "کو", "سے", "نے", "پر", "میں", "تک", "ہی", "بھی", "نہ", "ہے", "ہیں", "تھا", "تھے", "تھی", "گا", "گے", "گی", "تو", "کر", "اور"]);
/** The second half of a compound verb: ہوگیا, کردیا. */
const HELPERS = new Set(["گیا", "گیے", "گیی", "گییں", "دیا", "دیے", "دیی", "دیں", "لیا", "لیے", "لیی", "رہا", "رہے", "رہی", "جاتا", "جاتے", "جاتی", "سکتا", "سکتے", "سکتی"]);
const BEFORE = new Set(["اس", "ان", "جس", "کس", "یہ", "وہ", "نہ", "جو", "کہ", "اور", "ایک", "یک", "دو", "کیا", "میں", "تم", "سب"]);

/**
 * Two words written together, as old printing and transcription often do: کرکے,
 * اسطرف, میںنے. A wrong split would be a confident wrong meaning, so it needs a
 * sign besides both halves being words.
 */
export function splitWord(key: string, lang: WordLang, listed: (part: string) => boolean): string[] {
  const reach = (part: string) => listed(part) || wordForms(part, lang).some(listed);
  if (lang === "en" || key.includes(" ")) {
    // wasn't, hadn't: the verb and "not".
    const verb = lang === "en" && /^(is|are|was|were|has|have|had|does|did|must|might|need|ought|should|would|could|dare)n't$/.exec(key)?.[1];
    if (verb) return [verb, "not"];
    const parts = key.replace(/'s$/, "").split(/[- ]/).filter((p) => p.length > 1);
    const known = parts.filter(reach);
    return lang === "en" ? (parts.length > 1 && known.length === parts.length ? parts : []) : known;
  }
  let best: string[] = [];
  let score = 0;
  for (let i = 1; i <= key.length - 2; i++) {
    const [a, b] = [key.slice(0, i), key.slice(i)];
    let now = 0;
    // These two letters are only ever written at the end of a word.
    if (/[ںے]$/.test(a) && i > 1 && reach(a) && reach(b)) now = 5;
    else if (HELPERS.has(b) && listed(`${a}نا`)) now = 5;
    else if (AFTER.has(b) && reach(a) && i > 2) now = 4;
    else if (PREFIXES.has(a) && listed(b) && b.length > (a === "نا" || a === "بے" ? 1 : a === "ب" ? 3 : 2)) now = 3;
    else if (BEFORE.has(a) && b.length > 3 && listed(b)) now = 2;
    // After a letter that does not join on, a missing space cannot be seen on the page.
    else if (/[ادڈذرڑزژو]$/.test(a) && i > 2 && b.length > 2 && key.length > 6 && listed(a) && listed(b)) now = 1;
    if (now > score) [best, score] = [[a, b], now];
  }
  return best;
}

/** Letters apart, stopping once past `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, before[j - 2]! + 1);
      next.push(value);
      least = Math.min(least, value);
    }
    if (least > max) return max + 1;
    before = row;
    row = next;
  }
  return row[b.length]!;
}

/** Listed words spelled nearly the same, closest first. */
export function closeWords(key: string, words: Iterable<string>, count = 6): string[] {
  const max = key.length <= 4 ? 1 : key.length <= 8 ? 2 : 3;
  const found: [string, number][] = [];
  for (const word of words) {
    const d = distance(key, word, max);
    if (d <= max) found.push([word, d + (word[0] === key[0] ? 0 : 0.5)]);
  }
  return found.sort((a, b) => a[1] - b[1] || Math.abs(a[0].length - key.length) - Math.abs(b[0].length - key.length)).slice(0, count).map((f) => f[0]);
}
