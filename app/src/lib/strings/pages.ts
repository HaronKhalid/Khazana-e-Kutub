import { makeTranslator, type UiLang } from "../i18n";

const strings = {
  skip: ["Skip to content", "مواد پر جائیں"],
  mainNav: ["Main", "مرکزی"],
  home: ["Home", "سرورق"],
  library: ["Library", "کتب خانہ"],
  myBooks: ["My books", "میری کتابیں"],
  addBook: ["Add a book", "کتاب شامل کریں"],
  addBookLong: ["Add a book to the library", "کتب خانے میں کتاب شامل کریں"],
  readingNow: ["Reading now", "زیرِ مطالعہ"],
  themeGroup: ["Theme", "رنگ"],
  openOwn: ["Open your own book", "اپنی کتاب کھولیں"],
  searchLabel: ["Search books or authors", "کتاب یا مصنف تلاش کریں"],
  searchHint: ["Type in Urdu, Roman or English", "اردو، رومن یا انگریزی میں لکھیں"],
  continueReading: ["Continue reading", "پڑھنا جاری رکھیں"],
  resumeHere: ["Resume here", "یہیں سے پڑھیں"],
  moreReading: ["Also reading", "یہ کتابیں بھی زیرِ مطالعہ ہیں"],
  pageNumber: ["Page {n}", "صفحہ {n}"],
  unlist: ["Remove from this list", "اس فہرست سے ہٹائیں"],
  unlisted: ["Removed from the list. Your place is kept.", "فہرست سے ہٹا دی گئی۔ آپ کی جگہ محفوظ ہے۔"],
  undo: ["Undo", "واپس لائیں"],
  fromBookmarks: ["From your bookmarks", "آپ کی نشانی سے"],
  chapter: ["Chapter {n}", "باب {n}"],
  seeAll: ["See all", "سب دیکھیں"],
  all: ["All", "تمام"],
  language: ["Language", "زبان"],
  urdu: ["Urdu", "اردو"],
  english: ["English", "انگریزی"],
  category: ["Category", "قسم"],
  author: ["Author", "مصنف"],
  allCategories: ["All categories", "تمام قسمیں"],
  allAuthors: ["All authors", "تمام مصنف"],
  oneBook: ["1 book", "۱ کتاب"],
  manyBooks: ["{n} books", "{n} کتابیں"],
  noneTitle: ["No book found", "کوئی کتاب نہیں ملی"],
  noneText: [
    "Try another spelling, or tell us this book should be here.",
    "ہجے بدل کر دیکھیں، یا ہمیں بتائیں کہ یہ کتاب شامل ہونی چاہیے۔",
  ],
  clearSearch: ["Clear search", "تلاش صاف کریں"],
  suggest: ["Suggest a book", "کتاب تجویز کریں"],
  startReading: ["Start reading", "پڑھنا شروع کریں"],
  continueFrom: ["Continue from chapter {n}", "باب {n} سے جاری رکھیں"],
  saveOffline: ["Save for offline", "آف لائن محفوظ کریں"],
  saving: ["Saving…", "محفوظ ہو رہی ہے…"],
  savedOffline: ["Saved for offline", "آف لائن محفوظ ہے"],
  removeSaved: ["Remove saved copy", "محفوظ کاپی ہٹائیں"],
  saveFailed: [
    "The book could not be saved. Check your connection and free space, then try again.",
    "کتاب محفوظ نہیں ہو سکی۔ انٹرنیٹ اور خالی جگہ دیکھ کر دوبارہ کوشش کریں۔",
  ],
  removeFailed: ["The saved copy could not be removed.", "محفوظ کاپی ہٹائی نہیں جا سکی۔"],
  onPhone: ["Continue on phone", "فون پر جاری رکھیں"],
  chapters: ["Chapters", "ابواب"],
  chapterTotal: ["Chapters: {n}, about {m} min", "ابواب: {n}، تقریباً {m} منٹ"],
  minutes: ["{n} min", "{n} منٹ"],
  source: ["Source", "ماخذ"],
  sourceLink: ["Source page", "ماخذ کا صفحہ"],
  rights: ["Rights", "حقوق"],
  rightsPublic: ["public domain", "عوامی ملکیت"],
  rightsPermission: ["published with permission", "اجازت سے شائع"],
  authorDied: ["author died {n}", "مصنف کی وفات {n}"],
  firstPublished: ["first published {n}", "پہلی اشاعت {n}"],
  proofread: ["Proofread.", "پروف ریڈنگ ہو چکی ہے۔"],
  notProofread: ["Not yet proofread.", "ابھی پروف ریڈنگ نہیں ہوئی۔"],
  privacy: [
    "Yeh file sirf aap ke device par hai. Kahin upload nahi hoti.",
    "یہ فائل صرف آپ کے ڈیوائس پر ہے۔ کہیں اپ لوڈ نہیں ہوتی۔",
  ],
  noOwn: ["No books here yet", "ابھی یہاں کوئی کتاب نہیں"],
  dropHere: ["Drop a file here, or choose one from your device", "فائل یہاں چھوڑیں، یا ڈیوائس سے چنیں"],
  chooseFile: ["Choose a file", "فائل چنیں"],
  formats: ["EPUB and PDF files can be opened", "EPUB اور PDF کھل سکتی ہیں"],
  read: ["Read", "پڑھیں"],
  remove: ["Delete", "حذف کریں"],
  removeAsk: ["Delete this book from this device?", "یہ کتاب اس ڈیوائس سے حذف کریں؟"],
  removeBookOnly: ["Delete book, keep bookmarks", "کتاب حذف کریں، نشانات رکھیں"],
  removeAll: ["Delete book, bookmarks and position", "کتاب، نشانات اور مقام حذف کریں"],
  cancel: ["Cancel", "منسوخ کریں"],
  close: ["Close", "بند کریں"],
  opening: ["Opening your book…", "آپ کی کتاب کھل رہی ہے…"],
  drmTitle: ["This file is locked", "یہ فائل لاک ہے"],
  drmText: [
    "It is locked (DRM), so it cannot open here. Get a DRM-free copy from where you bought it.",
    "اس پر DRM لگا ہے، اس لیے یہ یہاں نہیں کھل سکتی۔ جہاں سے خریدی تھی وہاں سے بغیر DRM والی کاپی لیں۔",
  ],
  failTitle: ["This file did not open", "یہ فائل نہیں کھلی"],
  damagedText: [
    "The file is damaged or is something other than EPUB or PDF. Try downloading it again.",
    "فائل خراب ہے یا EPUB اور PDF کے علاوہ کچھ اور ہے۔ اسے دوبارہ ڈاؤن لوڈ کر کے کوشش کریں۔",
  ],
  fullTitle: ["Not enough space on this device", "ڈیوائس میں جگہ کم ہے"],
  fullText: [
    "Delete an old book or free some space, then try again.",
    "کوئی پرانی کتاب ہٹائیں یا کچھ جگہ خالی کریں، پھر دوبارہ کوشش کریں۔",
  ],
  fullSizes: [
    "This book needs about {need} MB and {free} MB is free.",
    "اس کتاب کے لیے تقریباً {need} MB چاہیے اور {free} MB خالی ہے۔",
  ],
} satisfies Record<string, [string, string]>;

export type PageKey = keyof typeof strings;
const translate = makeTranslator(strings);

export const num = (lang: UiLang, n: number) =>
  new Intl.NumberFormat(lang === "ur" ? "ur-PK-u-nu-arabext" : "en", { useGrouping: false }).format(n);

/** `t("chapter", { n: 2 })`; numbers are written in the interface language's digits. */
export const pageText = (lang: UiLang) => {
  const t = translate(lang);
  return (key: PageKey, values: Record<string, number> = {}) =>
    t(key).replace(/\{(\w+)\}/g, (_, name: string) => num(lang, values[name] ?? 0));
};

export const percent = (lang: UiLang, fraction: number) =>
  `${num(lang, Math.round(fraction * 100))}${lang === "ur" ? "٪" : "%"}`;

const categories: Record<string, [string, string]> = {
  novel: ["Novels", "ناول"],
  dastan: ["Dastans", "داستانیں"],
  stories: ["Stories", "کہانیاں"],
  "literary-history": ["Literary history", "ادبی تاریخ"],
  memoir: ["Memoirs", "آپ بیتی"],
  travel: ["Travel", "سفرنامے"],
  philosophy: ["Philosophy", "فلسفہ"],
  tales: ["Tales", "داستانیں"],
  poetry: ["Poetry", "شاعری"],
  prose: ["Prose", "نثر"],
  "self-help": ["Improve yourself", "خود کو بہتر بنائیں"],
  classic: ["Classics", "کلاسیک"],
  biography: ["Lives", "سوانح"],
  history: ["History", "تاریخ"],
  other: ["More books", "مزید کتابیں"],
};
export const categoryName = (lang: UiLang, id: string) => categories[id]?.[lang === "ur" ? 1 : 0] ?? id;
