import { makeTranslator } from "../i18n";

export const strings = {
  updateReady: ["A new version is ready", "نیا ورژن تیار ہے"],
  later: ["Later", "بعد میں"],
  openNow: ["Open it now", "ابھی کھولیں"],
  offline: ["You are offline. Saved books still open.", "انٹرنیٹ نہیں ہے۔ محفوظ کتابیں پڑھی جا سکتی ہیں۔"],
  close: ["Close", "بند کریں"],
  installTitle: ["Keep Khazana on your Home Screen", "خزانہ کو ہوم اسکرین پر رکھیں"],
  installHow: [
    "Tap the Share button, then “Add to Home Screen”. Safari may clear your place if you do not visit for a while.",
    "شیئر کا بٹن دبائیں، پھر “Add to Home Screen” چنیں۔ کچھ عرصہ نہ آنے پر Safari آپ کا مقام مٹا سکتا ہے۔",
  ],
  installStorage: [
    "The installed app keeps its own storage. To take your place with you, use “Backup download” here, then “Restore backup” in the app.",
    "انسٹال شدہ ایپ کا ذخیرہ الگ ہوتا ہے۔ اپنا مقام ساتھ لے جانے کے لیے یہاں سے بیک اپ ڈاؤن لوڈ کریں، پھر ایپ میں بیک اپ بحال کریں۔",
  ],
  gotIt: ["Got it", "سمجھ گیا"],
  backupTitle: ["Backup", "بیک اپ"],
  backupAbout: [
    "Your places, bookmarks, highlights, notes and settings, as one file. Your books are not in it, and it is not sent anywhere.",
    "آپ کے مقام، نشانات، ہائی لائٹ، نوٹ اور ترتیبات، ایک فائل میں۔ کتابیں اس میں شامل نہیں، اور یہ کہیں بھیجی نہیں جاتی۔",
  ],
  download: ["Backup download", "بیک اپ ڈاؤن لوڈ کریں"],
  restore: ["Restore backup", "بیک اپ بحال کریں"],
  restored: ["Backup restored.", "بیک اپ بحال ہو گیا۔"],
  nothingNew: ["Backup checked. Everything in it is already here.", "بیک اپ دیکھ لیا۔ اس کی ہر چیز پہلے سے موجود ہے۔"],
  badFile: ["This is not a Khazana backup file, or it is damaged. Nothing was changed.", "یہ خزانہ کی بیک اپ فائل نہیں، یا خراب ہے۔ کچھ تبدیل نہیں ہوا۔"],
  newerFile: ["This backup was made by a newer version. Open the new version and try again. Nothing was changed.", "یہ بیک اپ نئے ورژن کا ہے۔ نیا ورژن کھول کر دوبارہ کوشش کریں۔ کچھ تبدیل نہیں ہوا۔"],
  restoreFailed: ["The backup could not be restored. Nothing you had was removed.", "بیک اپ بحال نہیں ہو سکا۔ آپ کی کوئی چیز نہیں ہٹی۔"],
  backupFailed: ["The backup could not be made.", "بیک اپ نہیں بن سکا۔"],
  showChanges: ["Show the changes", "تبدیلیاں دکھائیں"],
} satisfies Record<string, [string, string]>;

export const offlineTranslator = makeTranslator(strings);
