/**
 * How many of the words in books/ the dictionary can explain, using the same
 * lookup code and files as the reader.
 *
 *   node scripts/dictionary/coverage.mjs [en|ur] [--misses 100] [--sample 60]
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDictionary } from "../../app/src/lib/dictionary.ts";
import { langOf, wordKey } from "../../app/src/lib/dictionary-words.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const index = JSON.parse(readFileSync(join(ROOT, "app/src/lib/dictionary-index.json"), "utf8"));
const option = (name) => (process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : 0);
const dictionary = createDictionary(index, async (path) =>
  JSON.parse(readFileSync(join(ROOT, "app/public/dictionary", index.version, path), "utf8")),
);

const counts = { en: new Map(), ur: new Map() };
for (const author of readdirSync(join(ROOT, "books"))) {
  for (const book of readdirSync(join(ROOT, "books", author))) {
    const folder = join(ROOT, "books", author, book);
    const { lang } = JSON.parse(readFileSync(join(folder, "book.json"), "utf8"));
    for (const file of readdirSync(join(folder, "chapters"))) {
      for (const [word] of readFileSync(join(folder, "chapters", file), "utf8").matchAll(/[\p{L}\p{M}\u200C]+(?:['’-][\p{L}\p{M}]+)*/gu)) {
        if (langOf(word) !== lang) continue;
        const key = wordKey(word, lang);
        if (!key) continue;
        const seen = counts[lang].get(key) ?? { word, count: 0, capital: true };
        seen.count++;
        // Always written with a capital: most likely a name.
        if (word === word.toLowerCase()) seen.capital = false;
        counts[lang].set(key, seen);
      }
    }
  }
}

const share = (part, all) => `${((100 * part) / all).toFixed(1)}%`;
const wanted = process.argv.slice(2).filter((a) => a === "en" || a === "ur");
for (const lang of wanted.length ? wanted : ["en", "ur"]) {
  const words = [...counts[lang].values()];
  const total = words.reduce((sum, w) => sum + w.count, 0);
  const tally = {};
  const misses = [];
  const samples = {};
  for (const item of words) {
    const { found } = await dictionary.lookup(item.word, lang, false);
    let how = found[0]?.how ?? "none";
    if (how !== "none" && how !== "part" && found[0].entries.every((e) => ["fa", "ar", "hs"].includes(e.l))) how += ` (${found[0].entries[0].l})`;
    tally[how] ??= { distinct: 0, running: 0 };
    tally[how].distinct++;
    tally[how].running += item.count;
    if (how === "none") misses.push(item);
    else (samples[how] ??= []).push(`${item.word} = ${found.map((f) => `${f.key}: ${(f.entries[0].s ?? f.entries[0].o)?.[0]?.[1].slice(0, 40)}`).join(" + ")}`);
  }
  const none = tally.none ?? { distinct: 0, running: 0 };
  console.log(`\n${lang}: ${words.length} distinct words, ${total} running words`);
  console.log(`  explained: ${share(words.length - none.distinct, words.length)} of distinct, ${share(total - none.running, total)} of running words`);
  for (const [how, t] of Object.entries(tally).sort()) console.log(`  ${how}: ${t.distinct} (${share(t.distinct, words.length)}), running ${share(t.running, total)}`);
  if (lang === "en") {
    const plain = words.filter((w) => !w.capital);
    console.log(`  without words only ever seen capitalised: ${share(plain.length - misses.filter((m) => !m.capital).length, plain.length)} of ${plain.length}`);
  }
  const n = option("--misses");
  if (n) console.log("  misses:", misses.sort((a, b) => b.count - a.count).slice(0, n).map((m) => `${m.word} ${m.count}`).join(", "));
  const s = option("--sample");
  if (s) for (const [how, list] of Object.entries(samples)) console.log(`\n  ${how}:\n   `, list.filter((_, i) => i % Math.ceil(list.length / s) === 0).join("\n    "));
}
