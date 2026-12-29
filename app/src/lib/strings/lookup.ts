import { makeTranslator, type UiLang } from "../i18n";

export const lookupStrings = makeTranslator({
  title: ["Word meanings", "لفظوں کے معنی"],
  short: ["Words", "لغت"],
  meaning: ["Meaning", "معنی"],
  field: ["Look up a word", "لفظ کے معنی دیکھیں"],
  hint: ["Type an English or Urdu word", "اردو یا انگریزی لفظ لکھیں"],
  go: ["Look up", "دیکھیں"],
  loading: ["Looking…", "دیکھ رہے ہیں…"],
  failed: ["The dictionary did not load. Check your internet and try again.", "لغت نہیں کھلی۔ انٹرنیٹ دیکھ کر دوبارہ کوشش کریں۔"],
  retry: ["Try again", "دوبارہ کوشش کریں"],
  none: ["No meaning found", "معنی نہیں ملے"],
  noneText: ["It may be a name, or a spelling this dictionary does not have.", "شاید یہ کوئی نام ہے، یا یہ املا اس لغت میں نہیں۔"],
  close: ["Did you mean", "کیا آپ کا مطلب یہ تھا"],
  older: ["Older and other uses", "پرانے اور دوسرے معنی"],
  same: ["Similar words", "ملتے جلتے لفظ"],
  inUrdu: ["In Urdu", "اردو میں"],
  also: ["See also", "یہ بھی دیکھیں"],
  hi: ["Listed under Hindi: the same word in the other script.", "یہ معنی ہندی کے تحت ملے: لفظ وہی ہے، صرف لکھائی الگ ہے۔"],
  hs: [
    "Matched by sound with a Hindi word. Check that it fits the sentence.",
    "یہ معنی ملتی جلتی آواز والے ہندی لفظ سے لیے گئے ہیں۔ دیکھ لیں کہ جملے میں ٹھیک بیٹھتے ہیں۔",
  ],
  en: ["Found through a translation from English.", "یہ معنی انگریزی سے ترجمے کے ذریعے ملے۔"],
  fa: ["This is the Persian meaning. In Urdu it is usually close, not always the same.", "یہ فارسی معنی ہیں۔ اردو میں اکثر یہی ہوتے ہیں، ہمیشہ نہیں۔"],
  ar: ["This is the Arabic meaning. In Urdu it may differ.", "یہ عربی معنی ہیں۔ اردو میں فرق ہو سکتا ہے۔"],
  yours: ["Your words", "آپ کے لفظ"],
  yoursText: ["Words you look up are kept here, on this device only.", "جو لفظ آپ دیکھیں گے وہ یہاں رہیں گے، صرف اسی ڈیوائس پر۔"],
  clear: ["Clear the list", "فہرست صاف کریں"],
  keepText: ["Words you have looked up already work without internet.", "جو لفظ آپ دیکھ چکے ہیں وہ انٹرنیٹ کے بغیر بھی کھلتے ہیں۔"],
  keepFailed: ["The download stopped. Try again to go on from here.", "ڈاؤن لوڈ رک گیا۔ دوبارہ دبائیں، یہیں سے آگے چلے گا۔"],
  stop: ["Stop", "روکیں"],
  sources: ["Sources and licences", "ماخذ اور لائسنس"],
  sourcesText: [
    "Meanings are shortened and rearranged from these open sources:",
    "یہ معنی ان آزاد ماخذوں سے مختصر کر کے لیے گئے ہیں:",
  ],
});

const POS: Record<string, [string, string]> = {
  n: ["noun", "اسم"],
  v: ["verb", "فعل"],
  a: ["adjective", "صفت"],
  r: ["adverb", "متعلق فعل"],
  name: ["name", "نام"],
  pron: ["pronoun", "ضمیر"],
  prep: ["preposition", "حرفِ جار"],
  conj: ["conjunction", "حرفِ عطف"],
  det: ["determiner", "اسمِ اشارہ"],
  int: ["exclamation", "فجائیہ"],
  num: ["number", "عدد"],
  part: ["particle", "حرف"],
  phr: ["phrase", "محاورہ"],
  con: ["short form", "مختصر شکل"],
  pre: ["prefix", "سابقہ"],
  suf: ["suffix", "لاحقہ"],
};
export const posName = (lang: UiLang, pos: string) => POS[pos]?.[lang === "ur" ? 1 : 0] ?? pos;

const NOTES: Record<string, string> = {
  archaic: "قدیم", obsolete: "متروک", dated: "پرانا", literary: "ادبی", poetic: "شاعرانہ", historical: "تاریخی", rare: "کم یاب",
  figuratively: "مجازی", formal: "رسمی", informal: "بے تکلف", colloquial: "بول چال", slang: "عامیانہ", dialectal: "علاقائی",
  derogatory: "تحقیر آمیز", offensive: "ناشائستہ", vulgar: "فحش", idiomatic: "محاورہ", euphemistic: "نرم لفظ", humorous: "مزاحیہ",
  Hinduism: "ہندو مت", Islam: "اسلام", Sikhism: "سکھ مت",
};
export const noteNames = (lang: UiLang, notes: string) =>
  lang === "ur" ? notes.split(", ").map((n) => NOTES[n] ?? n).join("، ") : notes;

export const formOf = (lang: UiLang, asked: string, key: string) =>
  lang === "ur" ? [`${asked}`, " اس لفظ کی شکل ہے: ", key] : [`${asked}`, " is a form of ", key];
export const partOf = (lang: UiLang, asked: string) =>
  lang === "ur" ? [asked, " میں یہ لفظ جڑے ہوئے لگتے ہیں:"] : [asked, " looks like these words joined together:"];

export const keepLabel = (lang: UiLang, of: "en" | "ur", size: string) =>
  lang === "ur"
    ? `${of === "ur" ? "اردو" : "انگریزی"} لغت آف لائن کے لیے رکھیں (${size}\u00A0MB)`
    : `Keep the ${of === "ur" ? "Urdu" : "English"} dictionary for offline use (${size}\u00A0MB)`;
export const keptLabel = (lang: UiLang, of: "en" | "ur") =>
  lang === "ur" ? `${of === "ur" ? "اردو" : "انگریزی"} لغت اس ڈیوائس پر موجود ہے۔` : `The ${of === "ur" ? "Urdu" : "English"} dictionary is on this device.`;
export const removeWord = (lang: UiLang, word: string) => (lang === "ur" ? `${word} فہرست سے ہٹائیں` : `Remove ${word} from the list`);
