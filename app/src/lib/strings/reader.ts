import { makeTranslator, type UiLang } from "../i18n";

export const readerStrings = makeTranslator({
  text: ["Text", "لکھائی"],
  search: ["Search", "تلاش"],
  chapter: ["Chapter", "باب"],
  min: ["min", "منٹ"],
  chapterStart: ["Start of chapter", "باب کا شروع"],
  noBookmarks: ["No bookmarks yet", "ابھی کوئی نشانی نہیں"],
  noBookmarksHint: ["Bookmark a page and its first line appears here.", "صفحے پر نشانی لگائیں تو وہ سطر یہاں نظر آئے گی۔"],
  failedTitle: ["This chapter did not open", "یہ باب نہیں کھلا"],
  failedText: ["Your place is safe. Check your internet and try again.", "آپ کی جگہ محفوظ ہے۔ انٹرنیٹ دیکھ کر دوبارہ کوشش کریں۔"],
  onPhone: ["Continue on phone", "فون پر جاری رکھیں"],
  scan: ["Scan with your phone's camera. The book opens at this sentence:", "فون کے کیمرے سے اسکین کریں۔ کتاب اسی جملے پر کھلے گی:"],
  qrLabel: ["QR code with a link to this place", "اس جگہ کے لنک کا کیو آر کوڈ"],
  noFile: [
    "The code cannot carry your file. Open the same file on the phone and your place will be applied.",
    "کوڈ آپ کی فائل ساتھ نہیں لے جا سکتا۔ فون پر یہی فائل کھولیں، آپ کی جگہ وہاں لگ جائے گی۔",
  ],
  waiting: [
    "A link cannot carry a file. Open the same file on this device and your place will be applied.",
    "لنک فائل ساتھ نہیں لا سکتا۔ اس ڈیوائس پر وہی فائل کھولیں، آپ کی جگہ لگ جائے گی۔",
  ],
  whichTitle: ["Which place do you want to keep?", "کون سی جگہ رکھنی ہے؟"],
  thisDevice: ["Keep the place on this device", "اسی ڈیوائس والی جگہ رکھیں"],
  fromLink: ["Go to the place from the link", "لنک والی جگہ پر جائیں"],
  report: ["Report a mistake", "غلطی بتائیں"],
});

/** Urdu interface numbers use Urdu digits. */
export const num = (lang: UiLang, value: number | string) =>
  lang === "ur" ? String(value).replace(/\d/g, (d) => String.fromCharCode(0x06f0 + Number(d))) : String(value);

export const percentText = (lang: UiLang, percent: number) => num(lang, percent) + (lang === "ur" ? "٪" : "%");

export const pagesLeft = (lang: UiLang, left: number) => {
  if (lang === "ur") return left === 0 ? "باب کا آخری صفحہ" : left === 1 ? "۱ صفحہ باقی" : `${num(lang, left)} صفحے باقی`;
  return left === 0 ? "Last page of chapter" : `${left} ${left === 1 ? "page" : "pages"} left in chapter`;
};
