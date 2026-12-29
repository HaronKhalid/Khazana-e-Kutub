/** The dictionary's files in the browser: fetched from this site, kept once read. Also the list of words looked up. */
import { createDictionary, type DictionaryIndex } from "./dictionary";
import data from "./dictionary-index.json";
import type { WordLang } from "./dictionary-words";
import { readSetting, writeSetting } from "./store";

const index = data as DictionaryIndex;
/** Never cleared by an app update: only by a newer dictionary, or by the reader. */
const CACHE = "kk-dictionary";
const root = () => new URL(`${import.meta.env.BASE_URL.replace(/\/?$/, "/")}dictionary/${index.version}/`, location.href).href;
const address = (path: string) => root() + path;
const open = () => (typeof caches === "undefined" ? null : caches.open(CACHE).catch(() => null));

/** Files of an older dictionary are never read again. */
let checked = false;
async function dropOld(cache: Cache) {
  if (checked) return;
  checked = true;
  for (const request of await cache.keys()) if (!request.url.startsWith(root())) await cache.delete(request);
}

async function get(path: string): Promise<Response> {
  const cache = await open();
  const url = address(path);
  const kept = await cache?.match(url);
  if (kept) return kept;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} for ${path}`);
  if (cache) {
    const copy = response.clone();
    await dropOld(cache);
    // A full disk must not stop the lookup itself.
    await cache.put(url, copy).catch(() => {});
  }
  return response;
}

const dictionary = createDictionary(index, async (path) => (await get(path)).json());
export const lookup = (word: string, lang: WordLang) => dictionary.lookup(word, lang);

export const dictionaryMegabytes = (lang: WordLang) => Math.max(1, Math.round(index[lang].bytes / 1e6));

const missing = async (lang: WordLang) => {
  const cache = await open();
  if (!cache) return dictionary.files(lang);
  const kept = new Set((await cache.keys()).map((r) => r.url));
  return dictionary.files(lang).filter((path) => !kept.has(address(path)));
};
export const canKeepDictionary = () => typeof caches !== "undefined";
export const isDictionaryKept = async (lang: WordLang) => canKeepDictionary() && (await missing(lang)).length === 0;

/** Fetches every file not kept yet. Stopped half way, it goes on from there next time. */
export async function keepDictionary(lang: WordLang, onProgress: (done: number) => void, signal: AbortSignal) {
  const cache = await caches.open(CACHE);
  await dropOld(cache);
  const total = dictionary.files(lang).length;
  const queue = await missing(lang);
  let done = total - queue.length;
  const worker = async () => {
    for (let path = queue.shift(); path && !signal.aborted; path = queue.shift()) {
      const response = await fetch(address(path), { signal });
      if (!response.ok) throw new Error(`${response.status} for ${path}`);
      await cache.put(address(path), response);
      onProgress(++done / total);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  navigator.storage?.persist?.().catch(() => {});
}

// ---------- Words looked up ----------

export type SavedWord = { word: string; lang: WordLang };
const KEY = "words";
const MOST = 300;

export const savedWords = (): SavedWord[] => {
  const list = readSetting<SavedWord[]>(KEY);
  return Array.isArray(list) ? list.filter((w) => typeof w?.word === "string" && (w.lang === "en" || w.lang === "ur")) : [];
};
const same = (a: SavedWord, b: SavedWord) => a.word === b.word && a.lang === b.lang;
export function saveWord(word: SavedWord): SavedWord[] {
  const list = [word, ...savedWords().filter((w) => !same(w, word))].slice(0, MOST);
  writeSetting(KEY, list);
  return list;
}
export function forgetWord(word: SavedWord): SavedWord[] {
  const list = savedWords().filter((w) => !same(w, word));
  writeSetting(KEY, list);
  return list;
}
export function forgetAllWords(): SavedWord[] {
  writeSetting(KEY, []);
  return [];
}
