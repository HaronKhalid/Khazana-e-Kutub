import { makeTranslator } from "../i18n";

export const pdfTranslator = makeTranslator({
  zoomIn: ["Zoom in", "بڑا کریں"],
  zoomOut: ["Zoom out", "چھوٹا کریں"],
  fit: ["Fit to screen width", "سکرین کی چوڑائی کے برابر"],
  pages: ["PDF pages", "PDF کے صفحات"],
  noContents: ["This PDF has no table of contents.", "اس PDF میں فہرست نہیں ہے۔"],
  noBookmarks: [
    "No bookmarks yet. Tap the bookmark at the top to keep your place.",
    "ابھی کوئی نشان نہیں۔ اوپر نشان والا بٹن دبا کر جگہ محفوظ کریں۔",
  ],
  pageFailed: ["This page could not be shown.", "یہ صفحہ نہیں دکھایا جا سکا۔"],
});

/** Urdu digits in the Urdu interface, as in the design. */
export const digits = (lang: "en" | "ur", value: number | string) =>
  lang === "ur" ? String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!) : String(value);

export const pageLabel = (lang: "en" | "ur", page: number) =>
  lang === "ur" ? `صفحہ ${digits(lang, page)}` : `Page ${page}`;

export const pageOfLabel = (lang: "en" | "ur", page: number, total: number) =>
  lang === "ur" ? `صفحہ ${digits(lang, page)} / ${digits(lang, total)}` : `Page ${page} of ${total}`;
