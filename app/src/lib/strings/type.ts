import { makeTranslator } from "../i18n";

export const typeStrings = makeTranslator({
  appearance: ["Reading settings", "پڑھنے کی ترتیبات"],
  appearanceNote: [
    "The colour theme changes the whole app. The other settings change the text inside books.",
    "رنگ پوری ایپ کا بدلتا ہے۔ باقی ترتیبات کتاب کے متن کے لیے ہیں۔",
  ],
  preview: ["Preview", "نمونہ"],
  textFor: ["Settings for", "کس زبان کی کتابیں"],
  urduBooks: ["Urdu books", "اردو کتابیں"],
  englishBooks: ["English books", "انگریزی کتابیں"],
  addFont: ["Add a font from this device", "اپنے ڈیوائس سے فونٹ شامل کریں"],
  fontPrivate: ["TTF, OTF or WOFF. It stays on this device.", "TTF، OTF یا WOFF۔ فونٹ اسی ڈیوائس پر رہتا ہے۔"],
  jameelHint: [
    "For Jameel Noori Nastaleeq, add its font file from your device.",
    "جمیل نوری نستعلیق کے لیے اس کی فونٹ فائل اپنے ڈیوائس سے شامل کریں۔",
  ],
  yourFonts: ["Your fonts", "آپ کے فونٹ"],
  removeFont: ["Remove font", "فونٹ ہٹائیں"],
  fontType: ["Choose a TTF, OTF, WOFF or WOFF2 file.", "TTF، OTF، WOFF یا WOFF2 فائل چنیں۔"],
  fontBig: ["This file is too large for a font.", "یہ فائل فونٹ کے لیے بہت بڑی ہے۔"],
  fontBad: ["This file is damaged or is not a font.", "یہ فائل خراب ہے یا فونٹ نہیں ہے۔"],
  fontFull: ["The font could not be saved. Your storage may be full.", "فونٹ محفوظ نہیں ہو سکا۔ شاید ڈیوائس میں جگہ نہیں۔"],
  paragraphs: ["Paragraphs", "پیراگراف"],
  indented: ["Indented", "پہلی سطر اندر"],
  spaced: ["Spaced apart", "بیچ میں جگہ"],
  left: ["Left", "بائیں"],
  right: ["Right", "دائیں"],
  focus: ["Focused reading", "یکسوئی سے پڑھنا"],
  focusHint: [
    "Only the text, full screen, and the screen stays on. Tap the middle or press Esc for the controls.",
    "صرف متن، پوری اسکرین، اور اسکرین بند نہیں ہوتی۔ بٹنوں کے لیے بیچ میں چھوئیں یا Esc دبائیں۔",
  ],
  guide: ["Reading guide", "پڑھنے کی رہنما پٹی"],
  off: ["Off", "بند"],
  on: ["On", "چالو"],
  leaveFocus: ["Leave focused reading", "یکسوئی والا انداز بند کریں"],
});
