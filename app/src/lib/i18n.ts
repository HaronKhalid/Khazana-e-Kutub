import { readSetting, writeSetting } from "./store";

export type UiLang = "en" | "ur";

const strings = {
  appName: ["Khazana-e-Kutub", "خزانۂ کتب"],
  continueReading: ["Continue reading", "پڑھنا جاری رکھیں"],
  resume: ["Resume", "جاری رکھیں"],
  library: ["Library", "لائبریری"],
  myBooks: ["My books", "میری کتابیں"],
  openOwn: ["Open your own book", "اپنی کتاب کھولیں"],
  dropHint: ["or drop an EPUB file here", "یا EPUB فائل یہاں چھوڑیں"],
  privacy: [
    "Yeh file sirf aap ke device par hai. Kahin upload nahi hoti.",
    "یہ فائل صرف آپ کے ڈیوائس پر ہے۔ کہیں اپ لوڈ نہیں ہوتی۔",
  ],
  noOwn: ["No books of your own yet. EPUB files you open appear here.", "ابھی آپ کی کوئی کتاب نہیں۔ کھولی گئی EPUB فائلیں یہاں نظر آئیں گی۔"],
  opening: ["Opening your book…", "آپ کی کتاب کھل رہی ہے…"],
  remove: ["Delete", "حذف کریں"],
  removeAsk: ["Delete this book from this device?", "یہ کتاب اس ڈیوائس سے حذف کریں؟"],
  removeBookOnly: ["Delete book, keep bookmarks", "کتاب حذف کریں، نشانات رکھیں"],
  removeAll: ["Delete book, bookmarks and position", "کتاب، نشانات اور مقام حذف کریں"],
  cancel: ["Cancel", "منسوخ"],
  sample: ["Sample text", "نمونہ متن"],
  interfaceLanguage: ["اردو", "English"],
  contents: ["Contents", "فہرست"],
  bookmarks: ["Bookmarks", "نشانات"],
  addBookmark: ["Add bookmark", "نشان لگائیں"],
  removeBookmark: ["Remove bookmark", "نشان ہٹائیں"],
  noBookmarks: ["No bookmarks yet. Tap the dot at the top of a page to keep your place.", "ابھی کوئی نشان نہیں۔ صفحے پر اوپر والے نقطے کو دبا کر نشان لگائیں۔"],
  settings: ["Text settings", "متن کی ترتیبات"],
  font: ["Font", "فونٹ"],
  size: ["Size", "حجم"],
  smaller: ["Smaller text", "چھوٹا متن"],
  larger: ["Larger text", "بڑا متن"],
  spacing: ["Line spacing", "سطروں کا فاصلہ"],
  margins: ["Margins", "حاشیہ"],
  tight: ["Tight", "کم"],
  normal: ["Normal", "درمیانہ"],
  wide: ["Wide", "زیادہ"],
  align: ["Alignment", "سیدھ"],
  alignStart: ["One side", "ایک طرف"],
  justify: ["Justify", "برابر"],
  theme: ["Theme", "رنگ"],
  light: ["Light", "سفید"],
  sepia: ["Sepia", "سیپیا"],
  night: ["Night", "رات"],
  black: ["Black", "سیاہ"],
  mode: ["Reading mode", "پڑھنے کا انداز"],
  pages: ["Pages", "صفحات"],
  scroll: ["Scroll", "اسکرول"],
  pin: ["Pin to side", "ایک طرف رکھیں"],
  unpin: ["Unpin", "ہٹائیں"],
  close: ["Close", "بند کریں"],
  search: ["Search in book", "کتاب میں تلاش"],
  searchHint: ["Type a word", "کوئی لفظ لکھیں"],
  noResults: ["Nothing found.", "کچھ نہیں ملا۔"],
  backToWhere: ["Back to where you were", "جہاں تھے وہاں واپس"],
  nextChapter: ["Next chapter", "اگلا باب"],
  prevChapter: ["Previous chapter", "پچھلا باب"],
  loading: ["Loading…", "لوڈ ہو رہا ہے…"],
  loadFailed: ["This chapter did not load.", "یہ باب لوڈ نہیں ہو سکا۔"],
  retry: ["Try again", "دوبارہ کوشش کریں"],
  notFound: ["This book is not on this device.", "یہ کتاب اس ڈیوائس پر نہیں ہے۔"],
  home: ["Go to home", "ہوم پر جائیں"],
  errDrm: ["This book is locked (DRM). You need a DRM-free copy.", "یہ کتاب لاک (DRM) ہے۔ آپ کو بغیر DRM والی کاپی چاہیے۔"],
  errDamaged: ["This file is damaged or is not an EPUB or PDF.", "یہ فائل خراب ہے یا EPUB یا PDF نہیں ہے۔"],
  errFixed: ["Fixed-layout EPUB books are not supported yet.", "فکسڈ لے آؤٹ EPUB ابھی سپورٹ نہیں۔"],
  errTooBig: ["This file is too large to open safely.", "یہ فائل بہت بڑی ہے۔"],
  errFull: ["Your device storage is full. Free some space and try again.", "آپ کے ڈیوائس میں جگہ نہیں۔ کچھ جگہ خالی کر کے دوبارہ کوشش کریں۔"],
  errPdfDamaged: ["This PDF file is damaged and cannot be opened.", "یہ PDF فائل خراب ہے اور نہیں کھل سکتی۔"],
  errPdfPassword: ["This PDF is protected by a password. A copy without a password is needed.", "یہ PDF پاس ورڈ سے محفوظ ہے۔ بغیر پاس ورڈ والی کاپی چاہیے۔"],
} satisfies Record<string, [string, string]>;

export type Key = keyof typeof strings;

export const uiLang = (): UiLang => readSetting<UiLang>("lang") ?? "en";
/** Each area of the app may keep its own strings file and build a translator from it. */
export const makeTranslator = <S extends Record<string, [string, string]>>(table: S) => (lang: UiLang) => (key: keyof S) =>
  table[key]![lang === "ur" ? 1 : 0];
export const translator = makeTranslator(strings);

export function setUiLang(lang: UiLang) {
  writeSetting("lang", lang);
  applyUiLang(lang);
}
export function applyUiLang(lang: UiLang) {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ur" ? "rtl" : "ltr";
}

export const chapterProgress = (lang: UiLang, percent: number, left: number | null) => {
  if (lang === "ur") {
    return `${percent}٪ کتاب` + (left === null ? "" : left === 0 ? " · باب کا آخری صفحہ" : ` · باب میں ${left} صفحے باقی`);
  }
  return (
    `${percent}% of book` +
    (left === null ? "" : left === 0 ? " · last page of chapter" : ` · ${left} ${left === 1 ? "page" : "pages"} left in chapter`)
  );
};
