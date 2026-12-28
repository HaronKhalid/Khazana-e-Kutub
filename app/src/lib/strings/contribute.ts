import { makeTranslator } from "../i18n";

export const contributeStrings = {
  pageTitle: ["Add a book to the library", "کتب خانے میں کتاب شامل کریں"],
  intro: [
    "It is fine if you cannot write code. The easiest way is to tell us the name of a book.",
    "آپ کو کوڈ لکھنا نہیں آتا تو بھی ٹھیک ہے۔ سب سے آسان طریقہ کتاب کا نام بتانا ہے۔",
  ],
  suggest: ["Suggest a book", "کتاب تجویز کریں"],
  bookName: ["Book name", "کتاب کا نام"],
  author: ["Author", "مصنف"],
  source: ["Where can it be found? (link, if you know one)", "کہاں سے ملے گی؟ (لنک، اگر معلوم ہو)"],
  send: ["Send suggestion", "تجویز بھیجیں"],
  sendNote: [
    "This opens GitHub with your words filled in. You need a free account, and what you send can be seen by everyone.",
    "اس سے GitHub کھلے گا اور آپ کی لکھی باتیں وہاں بھری ہوں گی۔ مفت اکاؤنٹ چاہیے، اور بھیجی ہوئی بات سب دیکھ سکتے ہیں۔",
  ],
  needName: ["Write the book's name first.", "پہلے کتاب کا نام لکھیں۔"],
  allowed: ["Which books can be added", "کون سی کتابیں شامل ہو سکتی ہیں"],
  allowedExpired: ["Books whose copyright has ended", "جن کا کاپی رائٹ ختم ہو چکا ہے"],
  allowedPermission: ["Books whose author gave written permission", "جن کے مصنف نے خود تحریری اجازت دی ہے"],
  allowedLicence: ["Books published under an open licence", "جو کھلے لائسنس کے ساتھ شائع ہوئی ہیں"],
  modern: [
    "Popular new books cannot be added here, even if they are free somewhere on the internet. Open a copy you bought under \"My books\".",
    "نئی مشہور کتابیں یہاں شامل نہیں ہو سکتیں، چاہے وہ انٹرنیٹ پر مفت مل رہی ہوں۔ اپنی خریدی ہوئی فائل \"میری کتابیں\" میں کھولیں۔",
  ],
  yourself: ["Adding a book yourself", "خود کتاب شامل کرنا"],
  step1: ["Check the book", "کتاب جانچیں"],
  step1Text: ["See that the book meets one of the conditions above.", "دیکھیں کہ کتاب دی گئی شرطوں پر پوری اترتی ہے۔"],
  step2: ["Make a free GitHub account", "مفت GitHub اکاؤنٹ بنائیں"],
  step2Text: [
    "GitHub is where our books are kept. You only need an email address.",
    "GitHub وہ جگہ ہے جہاں ہماری کتابیں رکھی ہیں۔ صرف ای میل چاہیے۔",
  ],
  step3: ["Copy an existing book's folder", "کسی موجود کتاب کا فولڈر نقل کریں"],
  step3Text: [
    "Each chapter is a plain text file. Write the book's name, author and source in a separate file.",
    "ہر باب ایک سادہ متن کی فائل ہے۔ کتاب کا نام، مصنف اور ماخذ ایک الگ فائل میں لکھیں۔",
  ],
  step4: ["Send it to us", "ہمیں بھیجیں"],
  step4Text: [
    "An automatic check points out mistakes. Then one of us reads the text and adds the book.",
    "خودکار جانچ غلطیاں بتا دے گی۔ پھر ہم میں سے کوئی متن دیکھ کر کتاب شامل کرے گا۔",
  ],
  guide: ["Read the full guide", "پوری رہنمائی پڑھیں"],
  takedownLink: ["Is a book here that should not be? Ask for removal", "کیا کوئی کتاب یہاں نہیں ہونی چاہیے؟ ہٹانے کی درخواست"],

  takedownTitle: ["Ask us to remove a book", "کتاب ہٹانے کی درخواست"],
  takedownIntro: [
    "If you hold the rights to something in this library and it should not be here, tell us.",
    "اگر اس کتب خانے کی کسی چیز کے حقوق آپ کے پاس ہیں اور وہ یہاں نہیں ہونی چاہیے، تو ہمیں بتائیں۔",
  ],
  takedownSteps: ["What to do", "کیا کریں"],
  take1: ["Find the book", "کتاب تلاش کریں"],
  take1Text: ["Note its name, or copy the address of its page.", "اس کا نام لکھ لیں، یا اس کے صفحے کا پتا نقل کریں۔"],
  take2: ["Open the complaint form", "شکایت کا فارم کھولیں"],
  take2Text: [
    "Say who you are, what your right in the work is, and what should be removed. You need a free GitHub account.",
    "بتائیں کہ آپ کون ہیں، اس کتاب پر آپ کا کیا حق ہے، اور کیا ہٹایا جائے۔ مفت GitHub اکاؤنٹ چاہیے۔",
  ],
  take3: ["A maintainer checks it", "منتظم جانچ کرے گا"],
  take3Text: [
    "We read every complaint and reply on the same page. What should not be here is removed.",
    "ہم ہر شکایت پڑھتے ہیں اور اسی صفحے پر جواب دیتے ہیں۔ جو چیز یہاں نہیں ہونی چاہیے، ہٹا دی جاتی ہے۔",
  ],
  publicWarning: [
    "The form is public. Do not put identity cards, contracts, addresses or phone numbers in it.",
    "یہ فارم سب دیکھ سکتے ہیں۔ اس میں شناختی کارڈ، معاہدے، پتا یا فون نمبر نہ لکھیں۔",
  ],
  complain: ["Open the rights complaint form", "حقوق کی شکایت کا فارم کھولیں"],
  dmca: [
    "You can also send a legal notice to GitHub, which hosts this site.",
    "آپ GitHub کو قانونی نوٹس بھی بھیج سکتے ہیں، جو اس سائٹ کی میزبانی کرتا ہے۔",
  ],
  dmcaLink: ["GitHub's copyright takedown policy", "GitHub کی کاپی رائٹ پالیسی"],
  back: ["Back to adding a book", "کتاب شامل کرنے والے صفحے پر واپس"],
} satisfies Record<string, [string, string]>;

export const contributeTranslator = makeTranslator(contributeStrings);
