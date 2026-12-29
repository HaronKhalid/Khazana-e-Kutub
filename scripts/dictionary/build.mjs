/**
 * Builds the dictionary the reader looks words up in.
 *
 *   node scripts/dictionary/build.mjs            (Node 22.18 or newer)
 *
 * Downloads openly licensed data into scripts/dictionary/cache (about 700 MB,
 * not committed; delete it afterwards if you like) and writes small files to
 * app/public/dictionary. Every meaning comes from a source; none is written here.
 *
 *   Open English WordNet 2026         CC BY 4.0
 *   English Wiktionary (kaikki.org)   CC BY-SA 4.0 and GFDL
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";
import { langOf, wordForms, wordKey } from "../../app/src/lib/dictionary-words.ts";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = join(HERE, "../..");
const CACHE = join(HERE, "cache");
const OUT = join(ROOT, "app/public/dictionary");
const SHARD = 90_000; // characters of JSON in one file: about 25 KB once compressed

const WORDNET = "https://en-word.net/static/english-wordnet-2026-json.zip";
const wiktionary = (name) => `https://kaikki.org/dictionary/${name}/kaikki.org-dictionary-${name}.jsonl.gz`;

// ---------- Sources ----------

async function download(url, file) {
  const path = join(CACHE, file);
  if (existsSync(path)) return path;
  console.log("downloading", url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(`${path}.part`));
  renameSync(`${path}.part`, path);
  return path;
}

async function* records(name) {
  const path = await download(wiktionary(name), `${name}.jsonl.gz`);
  const lines = createInterface({ input: createReadStream(path).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of lines) if (line) yield JSON.parse(line);
}

/** Every distinct word in the library's own books. */
function bookWords() {
  const found = { en: new Set(), ur: new Set() };
  const books = join(ROOT, "books");
  for (const author of readdirSync(books)) {
    for (const book of readdirSync(join(books, author))) {
      const { lang } = JSON.parse(readFileSync(join(books, author, book, "book.json"), "utf8"));
      const folder = join(books, author, book, "chapters");
      for (const file of readdirSync(folder)) {
        for (const [word] of readFileSync(join(folder, file), "utf8").matchAll(/[\p{L}\p{M}\u200C]+(?:['’-][\p{L}\p{M}]+)*/gu)) {
          if (langOf(word) === lang) found[lang].add(wordKey(word, lang));
        }
      }
    }
  }
  return found;
}

// ---------- Entries ----------

const POS = {
  noun: "n", verb: "v", adj: "a", adv: "r", name: "name", pron: "pron", prep: "prep", postp: "prep", conj: "conj", det: "det", article: "det",
  intj: "int", num: "num", particle: "part", phrase: "phr", prep_phrase: "phr", proverb: "phr", adv_phrase: "phr", contraction: "con",
  prefix: "pre", suffix: "suf", combining_form: "suf", interfix: "suf",
};
const OLD = ["archaic", "obsolete", "dated", "literary", "poetic", "historical"];
const NOTES = new Set([...OLD, "rare", "figuratively", "formal", "informal", "colloquial", "slang", "dialectal", "derogatory", "offensive", "vulgar", "idiomatic", "euphemistic", "humorous", "Hinduism", "Islam", "Sikhism"]);
const CLOSED = new Set(["pron", "prep", "conj", "det", "int", "part", "con", "num", "pre", "suf"]);
/** This is a family library: senses that are only crude are left out. */
const CRUDE = /\b(fuck\w*|cunts?|puss(y|ies)|cocks?ucker|penis(es)?|dildo\w*|blowjob\w*|handjob\w*|masturbat\w*|wank\w*|whore\w*|sluts?|arse ?hole|ass ?hole|dick|containing spermatozoa|obscene (terms?|words?|slang))\b/i;

const tidy = (text) => text.replace(/\s+/g, " ").trim();
const cut = (text, max) => (text.length <= max ? text : `${text.slice(0, text.lastIndexOf(" ", max))}…`);
/** An array without its empty tail. */
const trim = (list) => {
  while (list.length && (!list.at(-1) || !list.at(-1).length)) list.pop();
  return list;
};

/** key -> entries: { h, p?, l?, s?, o?, u?, f? }. See lib/dictionary.ts for what each letter holds. */
const tables = { en: new Map(), ur: new Map() };
const put = (lang, key, entry) => {
  if (!key || key.length > 60) return;
  const list = tables[lang].get(key);
  if (list) list.push(entry);
  else tables[lang].set(key, [entry]);
};
/** `pos` is the part of speech that has this form: spoke is speak as a verb, not as whatever else it is. */
const link = (lang, key, word, pos) => {
  if (!key || key === word) return;
  const target = `${word}|${pos}`;
  const joined = (tables[lang].get(key) ?? []).find((e) => e.f)?.f;
  const at = joined?.findIndex((f) => f.startsWith(`${word}|`)) ?? -1;
  if (at !== -1) {
    // One word, several parts of speech: "snake|n v".
    if (!joined[at].split("|")[1].split(" ").includes(pos)) joined[at] += ` ${pos}`;
    return;
  }
  const list = tables[lang].get(key);
  const existing = list?.find((e) => e.f);
  if (existing) {
    if (!existing.f.includes(target) && existing.f.length < 3) existing.f.push(target);
  } else put(lang, key, { f: [target] });
};

/** Wiktionary senses as [part of speech, meaning, notes, synonyms, example]. */
function senses(record, lang, keep = () => true) {
  const pos = POS[record.pos];
  if (!pos) return [];
  const out = [];
  for (const sense of record.senses ?? []) {
    const tags = sense.tags ?? [];
    if (((sense.form_of || sense.alt_of) && pos !== "con") || tags.includes("no-gloss") || tags.includes("form-of") || tags.includes("vulgar") || !sense.glosses?.length || !keep(tags)) continue;
    // Notes such as "(+ के लिए)" are in a script most readers here cannot use.
    const gloss = cut(tidy(sense.glosses.at(-1).replace(/\s*\([^()]*[\u0900-\u097F][^()]*(\([^()]*\)[^()]*)*\)/g, "")), 260);
    if (!gloss || CRUDE.test(gloss) || /^nuqtaless form|^vulva|^Misspelling of \w+n['’]t|^Something or someone that is defined by the lack|^Used other than figuratively|^Alternative (form|spelling)|^\W*$/.test(gloss)) continue;
    const same = (sense.synonyms ?? []).map((s) => s.word).filter((w) => w && !w.includes(":") && w.length < 40);
    out.push(trim([pos, gloss, tags.filter((t) => NOTES.has(t)).join(", "), [...new Set(same)].slice(0, 6), ""]));
  }
  return out;
}
/** Where a "plural of" or "old spelling of" entry points. */
const ENDINGS = ["past", "participle", "plural", "present", "comparative", "superlative"];
const ODD = ["alternative", "obsolete", "dialectal", "nonstandard", "archaic", "dated", "misspelling", "rare", "uncommon", "Scotland", "slang", "informal"];
const INFLECTED = (tags) => tags.some((t) => ENDINGS.includes(t)) && !tags.some((t) => ODD.includes(t));
const SHORTENED = ["abbreviation", "initialism", "acronym", "ellipsis", "clipping", "misspelling"];
const targets = (record, spellings = true) =>
  (record.senses ?? [])
    .flatMap((s) => [...(s.form_of ?? []), ...(spellings && !s.tags?.some((t) => SHORTENED.includes(t)) ? (s.alt_of ?? []) : [])])
    .map((f) => f.word)
    .filter(Boolean);

const TABLE = /^(no-table-tags|[a-z]{2,3}-|[a-z]+-[a-z-]*$)/;

function wordnet(file) {
  const folder = join(CACHE, "wordnet");
  if (!existsSync(folder)) {
    mkdirSync(folder);
    // Windows, macOS and most Linux systems have a tar that reads zip files; unzip covers the rest.
    try {
      execFileSync("tar", ["-xf", `../${file.split(/[\\/]/).pop()}`], { cwd: folder, stdio: "ignore" });
    } catch {
      execFileSync("unzip", ["-oq", file, "-d", folder]);
    }
  }
  const all = readdirSync(folder, { recursive: true }).filter((f) => f.endsWith(".json")).map((f) => join(folder, f));
  const synsets = new Map();
  for (const path of all) {
    if (/entries-|frames/.test(path)) continue;
    for (const [id, synset] of Object.entries(JSON.parse(readFileSync(path, "utf8")))) synsets.set(id, synset);
  }
  let count = 0;
  for (const path of all.filter((p) => /entries-/.test(p))) {
    for (const [word, parts] of Object.entries(JSON.parse(readFileSync(path, "utf8")))) {
      const out = [];
      let sound = "";
      for (const [part, { sense, pronunciation, form }] of Object.entries(parts)) {
        const pos = { n: "n", v: "v", a: "a", s: "a", r: "r" }[part[0]];
        // Long names of species and places fill the data and are not words a reader taps.
        if (word.includes(" ") && pos === "n") continue;
        sound ||= (pronunciation?.find((p) => p.variety === "GB") ?? pronunciation?.[0])?.value ?? "";
        for (const { synset } of sense.slice(0, 7)) {
          const { definition, example = [], members } = synsets.get(synset);
          if (CRUDE.test(definition[0])) continue;
          const sentence = example.map((e) => (typeof e === "string" ? e : e.text)).find((e) => e && e.length < 90 && e.toLowerCase().includes(word.toLowerCase()));
          out.push(trim([pos, cut(tidy(definition[0]), 260), "", members.filter((m) => m !== word).slice(0, 8), sentence ?? ""]));
        }
        for (const other of form ?? []) if (!wordForms(wordKey(other, "en"), "en").includes(wordKey(word, "en"))) link("en", wordKey(other, "en"), wordKey(word, "en"), pos);
      }
      if (!out.length) continue;
      const entry = { h: word, s: out };
      if (sound) entry.p = sound;
      put("en", wordKey(word, "en"), entry);
      count++;
    }
  }
  console.log("WordNet words", count);
}

/** Urdu key -> what English entries give it as a translation of. */
const reversed = new Map();

async function english(inBooks) {
  // Book words may be forms of a word: want those too.
  const wanted = new Set(inBooks);
  for (const key of inBooks) for (const form of wordForms(key, "en")) wanted.add(form);
  const pending = [];
  for await (const record of records("English")) {
    const key = wordKey(record.word, "en");
    const pos = POS[record.pos];
    if (!key || !pos || (/[^\x20-\x7E\u00C0-\u017F’]/.test(record.word))) continue;
    const known = tables.en.get(key);
    const listed = known?.some((e) => e.s);

    const urdu = [];
    for (const t of [...(record.translations ?? []), ...(record.senses ?? []).flatMap((s) => s.translations ?? [])]) {
      if ((t.lang_code ?? t.code) !== "ur" || !t.word || langOf(t.word) !== "ur") continue;
      const sense = cut(tidy(t.sense ?? ""), 80);
      if (!urdu.some((u) => u[0] === t.word)) urdu.push([t.word, t.roman ?? "", sense]);
      const back = wordKey(t.word, "ur");
      const list = reversed.get(back) ?? reversed.set(back, []).get(back);
      if (list.length < 6 && !list.some((r) => r.word === record.word)) list.push({ word: record.word, pos, sense, h: t.word, roman: t.roman ?? "" });
    }

    const capital = /^[A-Z]/.test(record.word) && pos === "name";
    const old = (tags) => tags.some((t) => OLD.includes(t));
    let kept = senses(record, "en", listed && !CLOSED.has(pos) ? old : undefined);
    if (capital && (listed || !wanted.has(key))) kept = [];
    const isOld = (record.senses ?? []).some((s) => (s.tags ?? []).some((t) => ["archaic", "obsolete", "literary", "poetic", "dated"].includes(t)));
    const useful = listed || wanted.has(key) || urdu.length || (isOld && !record.word.includes(" "));
    if (useful && (kept.length || urdu.length)) {
      const entry = { h: record.word };
      if (kept.length) entry[listed ? "o" : "s"] = kept.slice(0, listed ? 4 : 6);
      if (urdu.length) entry.u = urdu.slice(0, 8);
      if (!listed) {
        const sound = record.sounds?.find((s) => s.ipa)?.ipa;
        if (sound) entry.p = sound.replace(/^[/[]|[/\]]$/g, "");
        entry.w = 1;
      }
      pending.push([key, entry]);
    }
    for (const target of targets(record, !listed)) pending.push([key, wordKey(target, "en"), pos]);
    if (listed || useful) {
      for (const { form, tags = [] } of record.forms ?? []) {
        if (TABLE.test(form) && !form.includes(" ")) if (/^(en-|no-table|glossary)/.test(form)) continue;
        if (tags.includes("table-tags") || tags.includes("inflection-template") || tags.includes("romanization")) continue;
        const other = wordKey(form, "en");
        if (other && !other.includes(" ") && other !== key && !wordForms(other, "en").includes(key)) pending.push([other, key, pos, !INFLECTED(tags)]);
      }
    }
  }
  // Join the parts of speech Wiktionary keeps apart on to one entry for each spelling.
  const links = [];
  for (const [key, item, pos, loose] of pending) {
    if (typeof item === "string") {
      links.push([key, item, pos, loose]);
      continue;
    }
    const list = tables.en.get(key);
    const same = list?.find((e) => e.h === item.h) ?? (item.w ? undefined : list?.find((e) => e.s));
    if (!same) {
      put("en", key, item);
      continue;
    }
    for (const part of ["s", "o", "u"]) {
      if (!item[part]) continue;
      const room = part === "o" ? 6 : 10;
      const seen = new Set((same[part] ?? []).map((x) => x[part === "u" ? 0 : 1]));
      same[part] = [...(same[part] ?? []), ...item[part].filter((x) => !seen.has(x[part === "u" ? 0 : 1]))].slice(0, room);
    }
  }
  // A form is worth a line only when it leads to a word that is here and the reader's rules would miss it.
  for (const [key, target, pos, loose] of links) {
    // Someone once spelled litter "letter"; that is no help to a reader asking about a letter.
    if ((loose || pos === "name") && tables.en.get(key)?.some((e) => e.s)) continue;
    if (!tables.en.get(target)?.some((e) => !e.f || e.s)) continue;
    if (wordForms(key, "en").includes(target) && !tables.en.has(key)) continue;
    if (tables.en.get(key)?.some((e) => e.s) && !inBooks.has(key)) continue;
    link("en", key, target, pos);
  }
  for (const list of tables.en.values()) for (const e of list) delete e.w;
}

/**
 * Hindi letters as Urdu writes the same sounds. Only letters with one usual match:
 * a word with an Urdu ع or ص simply is not found this way.
 */
const LETTERS = {
  क: "ک", ख: "کھ", ग: "گ", घ: "گھ", ङ: "ن", च: "چ", छ: "چھ", ज: "ج", झ: "جھ", ञ: "ن", ट: "ٹ", ठ: "ٹھ", ड: "ڈ", ढ: "ڈھ", ण: "ن",
  त: "ت", थ: "تھ", द: "د", ध: "دھ", न: "ن", प: "پ", फ: "پھ", ब: "ب", भ: "بھ", म: "م", य: "ی", र: "ر", ल: "ل", व: "و", श: "ش", ष: "ش",
  स: "س", ह: "ہ", "क़": "ق", "ख़": "خ", "ग़": "غ", "ज़": "ز", "ड़": "ڑ", "ढ़": "ڑھ", "फ़": "ف",
  अ: "ا", आ: "ا", इ: "ا", ई: "ای", उ: "ا", ऊ: "او", ए: "ای", ऐ: "ای", ओ: "او", औ: "او",
  "ा": "ا", "ि": "", "ी": "ی", "ु": "", "ू": "و", "े": "ی", "ै": "ی", "ो": "و", "ौ": "و", "ं": "ن", "ँ": "ن", "्": "",
};
function inUrduLetters(word) {
  const letters = word.normalize("NFD").match(/[\u0900-\u097F]\u093C?/g) ?? [];
  if (letters.join("") !== word.normalize("NFD")) return "";
  let out = "";
  for (const [i, letter] of letters.entries()) {
    const last = i === letters.length - 1;
    const match = LETTERS[letter.normalize("NFC")] ?? LETTERS[letter] ?? BY_PARTS.get(letter);
    if (match === undefined) return "";
    if (last && (letter === "े" || letter === "ै" || letter === "ए")) out += letter === "ए" ? "یے" : "ے";
    else if (last && (letter === "ं" || letter === "ँ")) out += "ں";
    // A vowel after a vowel is carried by a hamza, which a key writes as ی: भाई, भाي.
    else if (i > 0 && "ईए".includes(letter)) out += "یی";
    else if (i > 0 && "इ".includes(letter)) out += "ی";
    else out += match;
  }
  return out;
}
const BY_PARTS = new Map(Object.entries(LETTERS).map(([k, v]) => [k.normalize("NFD"), v]));

const ARABIC = /[\u0600-\u06FF]/;
const roman = (record) => record.forms?.find((f) => f.tags?.includes("romanization"))?.form ?? "";

async function urdu(inBooks) {
  const canonical = (record) => {
    const form = record.forms?.find((f) => f.tags?.includes("canonical"))?.form;
    return form && wordKey(form, "ur") === wordKey(record.word, "ur") ? form : record.word;
  };
  const add = (key, record, extra, spelled) => {
    const kept = senses(record, "ur").slice(0, 8);
    if (!kept.length) return false;
    const list = tables.ur.get(key);
    const sound = roman(record);
    const head = spelled ?? canonical(record);
    // Same spelling, same sound: one word with several parts of speech.
    const same = list?.find((e) => e.s && e.l === extra.l && (e.p ?? "") === sound);
    if (same) same.s = [...same.s, ...kept].slice(0, 12);
    else put("ur", key, { h: head, ...(sound && { p: sound }), ...extra, s: kept });
    return true;
  };

  const links = [];
  for await (const record of records("Urdu")) {
    if (!POS[record.pos]) continue;
    const key = wordKey(record.word, "ur");
    add(key, record, {});
    for (const target of targets(record)) links.push([key, wordKey(target, "ur"), POS[record.pos]]);
    for (const { form, tags = [] } of record.forms ?? []) {
      // Without tags it is a heading of the table (I, you, he), not a form.
      if (!ARABIC.test(form) || !tags.length || tags.includes("canonical") || tags.includes("Hindi")) continue;
      for (const one of form.split(/[،,/]/)) links.push([wordKey(one, "ur"), key, POS[record.pos]]);
    }
  }
  console.log("Urdu words", tables.ur.size);

  // Hindi entries that give their own Urdu spelling: the same word in the other script.
  for await (const record of records("Hindi")) {
    if (!POS[record.pos] || record.pos === "name") continue;
    for (const { form, tags = [] } of record.forms ?? []) {
      if (!tags.includes("Urdu") || !ARABIC.test(form)) continue;
      for (const one of form.split(/[،,/]/)) {
        const key = wordKey(one, "ur");
        const pos = POS[record.pos];
        if (tables.ur.get(key)?.some((e) => e.s?.some((s) => s[0] === pos) && e.l !== "hi")) continue;
        add(key, record, { l: "hi" }, tidy(one));
      }
    }
  }
  console.log("with Hindi", tables.ur.size);

  // Hindi entries without an Urdu spelling: the Persian word they were borrowed from is one,
  // and for the rest the letters are matched by sound. Only for words the books really use.
  const lacking = new Set();
  for (const key of inBooks) {
    if (tables.ur.has(key) || wordForms(key, "ur").some((f) => tables.ur.has(f) && f.length > 2)) continue;
    lacking.add(key);
    for (const form of wordForms(key, "ur")) if (form.length > 2) lacking.add(form);
  }
  const already = new Set(tables.ur.keys());
  let matched = 0;
  for await (const record of records("Hindi")) {
    if (!POS[record.pos] || record.pos === "name" || record.forms?.some((f) => f.tags?.includes("Urdu"))) continue;
    const loan = record.etymology_templates?.find((t) => /^(l?bor|ubor)\+?$/.test(t.name) && /^(fa|ar)/.test(t.args[2] ?? ""))?.args[3] ?? "";
    const spellings = ARABIC.test(loan) ? [loan, loan.replace(/ة$/, "ت")] : [];
    // Learned words from Sanskrit belong to formal Hindi: in an Urdu book the same letters are another word.
    const learned = record.etymology_templates?.some((t) => /bor\+?$/.test(t.name) && t.args[2] === "sa");
    const bySound = learned ? "" : inUrduLetters(record.word);
    for (const [spelling, l] of [...spellings.map((w) => [w, "hi"]), [bySound, "hs"]]) {
      const key = wordKey(spelling, "ur");
      if (key.length < 3 || !lacking.has(key) || already.has(key)) continue;
      if (add(key, record, { l }, spelling)) matched++;
      break;
    }
  }
  console.log("matched from Hindi", matched);

  // Words that English entries give as their Urdu translation.
  for (const [key, list] of reversed) {
    if (!key || tables.ur.get(key)?.some((e) => e.s)) continue;
    const { h, roman: sound } = list[0];
    put("ur", key, { h, ...(sound && { p: sound }), l: "en", s: list.map((r) => trim([r.pos, r.word, r.sense])) });
  }
  console.log("with translations", tables.ur.size);

  for (const [key, target, pos] of links) {
    // Kept even where a rule would find it: what a source says comes before any guess.
    if (!tables.ur.get(target)?.some((e) => e.s)) continue;
    link("ur", key, target, pos);
  }

  // Classical Urdu borrows freely from Persian, then Arabic: used only where the sources above
  // have nothing, and always named as such to the reader.
  const reach = (key) => tables.ur.has(key) || wordForms(key, "ur").some((f) => tables.ur.has(f));
  const open = new Set([...inBooks].filter((key) => !reach(key)));
  const wantedForms = new Set(open);
  for (const key of open) for (const f of wordForms(key, "ur")) wantedForms.add(f);
  const own = new Set(tables.ur.keys());
  for await (const record of records("Persian")) {
    if (!POS[record.pos] || record.pos === "name" || record.pos === "verb" && !wantedForms.has(wordKey(record.word, "ur"))) continue;
    const key = wordKey(record.word, "ur");
    if (!own.has(key) && key.length > 1) add(key, record, { l: "fa" });
  }
  console.log("with Persian", tables.ur.size);
  const before = new Set(tables.ur.keys());
  // Broken plurals (خطوط, اقسام) follow no rule, so the Arabic entry's own list is needed.
  const plurals = [];
  for await (const record of records("Arabic")) {
    if (!["noun", "adj", "adv", "phrase"].includes(record.pos)) continue;
    // Final ta marbuta is written ہ in some Urdu words and ت in most.
    const spellings = [record.word, ...(/ة$/.test(record.word) ? [record.word.replace(/ة$/, "ت")] : [])];
    for (const { form, tags = [] } of record.forms ?? []) {
      if (!tags.includes("plural") || !ARABIC.test(form) || record.pos !== "noun") continue;
      const key = wordKey(form, "ur");
      if (key.length > 2 && open.has(key) && !before.has(key)) for (const one of spellings) plurals.push([key, wordKey(one, "ur"), record, one]);
    }
    for (const spelling of spellings) {
      const key = wordKey(spelling, "ur");
      if (key.length > 2 && open.has(key) && !before.has(key)) add(key, record, { l: "ar" }, spelling);
    }
  }
  for (const [key, single, record, spelling] of plurals) {
    // A singular Urdu knows gives Urdu's own meaning; otherwise the Arabic one is added, and named so.
    if (!tables.ur.get(single)?.some((e) => e.s) && !(spelling === record.word && add(single, record, { l: "ar" }, spelling))) continue;
    link("ur", key, single, "n");
  }
  console.log("with Arabic", tables.ur.size);
}

// ---------- Output ----------

/** Path to text of every file to write. */
const files = new Map();

function cutUp(lang) {
  const table = tables[lang];
  // Plain code-unit order: the reader finds a file by comparing strings the same way.
  const keys = [...table.keys()].filter((k) => k.length > 0).sort();
  const starts = [];
  const sizes = [];
  let part = {};
  let size = 0;
  const flush = () => {
    if (!size) return;
    const text = JSON.stringify(part);
    files.set(`${lang}/${starts.length - 1}.json`, text);
    sizes.push(Buffer.byteLength(text));
    part = {};
    size = 0;
  };
  for (const key of keys) {
    const length = JSON.stringify(table.get(key)).length + key.length + 4;
    if (size && size + length > SHARD) flush();
    if (!size) starts.push(key);
    part[key] = table.get(key);
    size += length;
  }
  flush();
  const list = JSON.stringify(keys.join("\n"));
  files.set(`${lang}/words.json`, list);
  const bytes = sizes.reduce((a, b) => a + b, 0) + Buffer.byteLength(list);
  console.log(lang, "words", keys.length, "files", starts.length, "MB", (bytes / 1e6).toFixed(1));
  return { starts, bytes, words: keys.length };
}

mkdirSync(CACHE, { recursive: true });
const inBooks = bookWords();
console.log("distinct book words", inBooks.en.size, inBooks.ur.size);
wordnet(await download(WORDNET, "english-wordnet-2026-json.zip"));
await english(inBooks.en);
await urdu(inBooks.ur);

const index = { en: cutUp("en"), ur: cutUp("ur") };
const hash = createHash("sha256");
for (const [path, text] of files) hash.update(path).update(text);
const version = hash.digest("hex").slice(0, 10);

// The folder is named after its contents: a copy of the app saved earlier never reads files cut differently.
for (const item of existsSync(OUT) ? readdirSync(OUT, { withFileTypes: true }) : []) {
  if (item.isDirectory()) rmSync(join(OUT, item.name), { recursive: true });
}
for (const lang of ["en", "ur"]) mkdirSync(join(OUT, version, lang), { recursive: true });
for (const [path, text] of files) writeFileSync(join(OUT, version, path), text);
writeFileSync(join(ROOT, "app/src/lib/dictionary-index.json"), `${JSON.stringify({ version, ...index })}\n`);
