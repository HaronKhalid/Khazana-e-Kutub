/**
 * Looking a word up, on this device. The data is our own static files, cut into
 * small pieces: one lookup reads one or two of them, and a piece once read is
 * kept for offline use. No word is ever sent anywhere; the server only sees
 * that a piece holding a few hundred words was asked for.
 */
import { closeWords, guesses, oldSpelling, splitWord, wordKey, type WordLang } from "./dictionary-words.ts";

/** Part of speech, meaning, notes ("archaic, rare"), words with the same meaning, an example. */
export type Sense = [pos: string, meaning: string, notes?: string, same?: string[], example?: string];
export type Entry = {
  /** The word as its source writes it. */
  h?: string;
  /** How it sounds: IPA for English, Roman letters for Urdu. */
  p?: string;
  /** Where an Urdu word's meaning was found, when not under Urdu itself. */
  l?: "hi" | "hs" | "en" | "fa" | "ar";
  s?: Sense[];
  /** Older meanings and grammar words, from Wiktionary, beside the main ones. */
  o?: Sense[];
  /** Urdu translations: word, Roman letters, which meaning. */
  u?: [word: string, roman?: string, sense?: string][];
  /** The words this is a form of, each with the parts of speech that have it: "speak|v", "snake|n v". */
  f?: string[];
};
type Piece = Record<string, Entry[]>;
export type DictionaryIndex = {
  version: string;
  /** First word of each file, and the size of everything in bytes. */
  en: { starts: string[]; bytes: number; words: number };
  ur: { starts: string[]; bytes: number; words: number };
};

/** One word to show. `how` says how it was reached from the word that was asked for. */
export type Found = { key: string; entries: Entry[]; how: "exact" | "form" | "part" };
export type Lookup = { key: string; lang: WordLang; found: Found[]; also: string[]; close: string[] };

const holds = (entry: Entry) => !!(entry.s || entry.o || entry.u);
const senses = (entry: Entry) => [...(entry.s ?? []), ...(entry.o ?? [])];
const isA = (entry: Entry, as: string) => !as || senses(entry).some((s) => isPart(s, as));
/** The meanings that fit the form first: "served" is to serve before it is a serve. */
const leading = (entry: Entry, as: string): Entry =>
  as && entry.s ? { ...entry, s: [...entry.s].sort((a, b) => Number(isPart(b, as)) - Number(isPart(a, as))) } : entry;
const isPart = (sense: Sense, as: string) => as.split(" ").includes(sense[0]);
const onlyNames = (found: Found[]) => found.every((f) => f.entries.every((e) => e.s?.every((s) => s[0] === "name")));
/** Letters without vowel marks, but with آ and ا still apart, which the key does not keep. */
const letters = (word: string) => word.normalize("NFC").replace(/\p{Mn}/gu, "");

/** The entries spelled the way it was asked for: "polish" before "Polish", اس without آس. */
function sorted(list: Entry[], lang: WordLang, spelled: string): Entry[] {
  if (lang === "en") return [...list].sort((a, b) => Number(a.h !== a.h?.toLowerCase()) - Number(b.h !== b.h?.toLowerCase()));
  const madda = (word: string) => letters(word).startsWith("آ");
  const same = list.filter((e) => madda(e.h ?? "") === madda(spelled));
  return same.length ? same : list;
}
/** ناک is a nose, but at the end of غضبناک it is an ending: keep that meaning when there is one. */
function asPart(found: Found, kind: "pre" | "suf"): Found {
  const entries = found.entries.map((e) => ({ ...e, s: senses(e).filter((s) => s[0] === kind), o: undefined, u: undefined })).filter((e) => e.s.length);
  return entries.length ? { ...found, entries } : found;
}

export function createDictionary(index: DictionaryIndex, load: (path: string) => Promise<unknown>) {
  const pieces = new Map<string, Promise<Piece>>();
  const lists = new Map<WordLang, Promise<Set<string>>>();

  const once = <K, T>(map: Map<K, Promise<T>>, key: K, make: () => Promise<T>) => {
    let found = map.get(key);
    if (!found) {
      found = make();
      map.set(key, found);
      // A failed download is tried again next time.
      found.catch(() => map.delete(key));
    }
    return found;
  };

  /** The file a word would be in: the last one that starts at or before it. */
  const fileOf = (lang: WordLang, key: string) => {
    const { starts } = index[lang];
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle]! <= key) low = middle;
      else high = middle - 1;
    }
    return `${lang}/${low}.json`;
  };
  const entries = async (lang: WordLang, key: string): Promise<Entry[]> => {
    const path = fileOf(lang, key);
    const piece = await once(pieces, path, () => load(path) as Promise<Piece>);
    return Object.hasOwn(piece, key) ? piece[key]! : [];
  };
  const words = (lang: WordLang) => once(lists, lang, async () => new Set(((await load(`${lang}/words.json`)) as string).split("\n")));

  /** The words behind `key`: itself, and whatever its entry says it is a form of. */
  const named = async (lang: WordLang, key: string, spelled: string, how: Found["how"], as = ""): Promise<Found[]> => {
    const list = await entries(lang, key);
    const own = sorted(list.filter((e) => holds(e) && isA(e, as)), lang, spelled).map((e) => leading(e, as));
    const out: Found[] = own.length ? [{ key, entries: own, how }] : [];
    if (as) return out;
    for (const [target = "", pos = ""] of list.flatMap((e) => e.f ?? []).slice(0, 3).map((f) => f.split("|"))) {
      const there = sorted((await entries(lang, target)).filter(holds), lang, target).map((e) => leading(e, pos));
      if (there.length) out.push({ key: target, entries: there, how: how === "part" ? "part" : "form" });
    }
    return out;
  };

  const resolve = async (lang: WordLang, key: string, spelled: string, how: "exact" | "part"): Promise<Found[]> => {
    const direct = await named(lang, key, spelled, how);
    // Barons is a village somewhere, but written small it is more than one baron.
    const small = lang === "en" && spelled === spelled.toLowerCase();
    if (direct.length && !(small && onlyNames(direct))) {
      return small ? direct.sort((a, b) => Number(onlyNames([a])) - Number(onlyNames([b]))) : direct;
    }
    if (lang === "ur") {
      for (const now of oldSpelling(key)) {
        const found = await named(lang, now, now, how === "part" ? "part" : "form");
        if (found.length) return found;
      }
    }
    const out: Found[] = [];
    // The same ending can come from two words, so Urdu shows both: سکتے is سکنا or سکتہ.
    const most = lang === "ur" ? 2 : 1;
    const tried = (form: string, as: string) => named(lang, form, form, how === "part" ? "part" : "form", as);
    const list = guesses(key, lang);
    // English sources do not name every part of speech (sallied, though sally is only listed as a noun).
    if (lang === "en") list.push(...list.filter(([, as]) => as).map(([form]): [string, string] => [form, ""]));
    for (const [form, as] of list) {
      if (out.length >= most) break;
      for (const found of await tried(form, as)) {
        // Persian and Arabic entries only fill gaps: too thin a ground for a guess on a short word.
        const borrowed = found.entries.every((e) => e.l === "fa" || e.l === "ar");
        if (borrowed && (form.length < 4 || !/(ں|یے|ات|ان|ء)$|^ال/.test(key))) continue;
        if (out.length < most && !out.some((f) => f.key === found.key)) out.push(found);
      }
    }
    return [...out, ...direct];
  };

  async function lookup(word: string, lang: WordLang, suggest = true): Promise<Lookup> {
    const key = wordKey(word, lang);
    const result: Lookup = { key, lang, found: [], also: [], close: [] };
    if (!key) return result;
    result.found = await resolve(lang, key, word, "exact");

    if (result.found.length) {
      // Another reading of the same letters, offered only when it costs no further download.
      const shown = new Set(result.found.map((f) => f.key));
      for (const [form, as] of guesses(key, lang)) {
        if (shown.has(form) || form.length < 3 || !pieces.has(fileOf(lang, form))) continue;
        shown.add(form);
        if ((await entries(lang, form)).some((e) => holds(e) && isA(e, as) && e.l !== "fa" && e.l !== "ar")) result.also.push(form);
      }
      result.also.splice(3);
      return result;
    }

    const known = await words(lang);
    const parts = splitWord(key, lang, (part) => known.has(part));
    for (const [i, part] of parts.entries()) {
      const all = await resolve(lang, part, part, "part");
      const grammar = all[0]?.key === part && all[0].entries.some((e) => isA(e, "pron prep det conj part num"));
      // کر in کرکے is from کرنا, whatever else the letters may spell; books is book.
      const base = grammar ? undefined : all.find((f) => (lang === "ur" ? f.key.endsWith("نا") && f.key !== part : part === `${f.key}s` && part.length > 3));
      const first = base ?? all[0];
      if (!first || result.found.some((f) => f.key === first.key)) continue;
      if (base) {
        result.found.push(base);
        continue;
      }
      result.found.push(i === 0 ? asPart(first, "pre") : i === parts.length - 1 ? asPart(first, "suf") : first);
    }
    if (!result.found.length && suggest) result.close = closeWords(key, known);
    return result;
  }

  return { lookup, files: (lang: WordLang) => [...index[lang].starts.map((_, i) => `${lang}/${i}.json`), `${lang}/words.json`] };
}
