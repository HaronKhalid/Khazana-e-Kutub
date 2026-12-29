import { describe, expect, it } from "vitest";
import { createDictionary, type DictionaryIndex, type Entry } from "../../src/lib/dictionary";
import { closeWords, distance, splitWord, wordAround, wordForms, wordKey } from "../../src/lib/dictionary-words";

describe("the spelling a word is filed under", () => {
  it("folds English capitals, accents and curly apostrophes", () => {
    expect(wordKey("O’er,", "en")).toBe("o'er");
    expect(wordKey("“Naïve”", "en")).toBe("naive");
    expect(wordKey("Cæsar", "en")).toBe("caesar");
    expect(wordKey("to-day", "en")).toBe("to-day");
  });
  it("folds Urdu vowel marks and Arabic letters", () => {
    expect(wordKey("خَلْق", "ur")).toBe("خلق");
    expect(wordKey("كتاب۔", "ur")).toBe("کتاب");
    expect(wordKey("بندۂ", "ur")).toBe(wordKey("بندہ", "ur"));
  });
  it("gives nothing for what is not a word", () => {
    expect(wordKey("—", "en")).toBe("");
    expect(wordKey("۱۲۳", "ur")).toBe("");
  });
});

describe("the word around a selection", () => {
  const cut = (text: string, start: number, end: number) => text.slice(...wordAround(text, start, end));
  it("makes half a word whole and drops spaces and punctuation", () => {
    expect(cut("he hath spoken.", 4, 6)).toBe("hath");
    expect(cut("he hath spoken.", 2, 8)).toBe("hath");
    expect(cut("a well-bred man's", 4, 5)).toBe("well-bred");
    expect(cut("کیا صانع ہے، کہ", 5, 7)).toBe("صانع");
    expect(cut("...", 0, 2)).toBe("");
  });
});

describe("word forms", () => {
  const en: [string, string][] = [
    ["speakest", "speak"], ["loveth", "love"], ["carrieth", "carry"], ["hopped", "hop"], ["lov'd", "love"],
    ["wives", "wife"], ["happily", "happy"], ["colour", "color"], ["to-day", "today"], ["civilised", "civilized"],
  ];
  it.each(en)("%s may be %s", (form, word) => expect(wordForms(wordKey(form, "en"), "en")).toContain(word));
  const ur: [string, string][] = [
    ["دیکھا", "دیکھنا"], ["جاوے", "جانا"], ["کتابوں", "کتاب"], ["لڑکیاں", "لڑکی"], ["زمیں", "زمین"], ["دریائے", "دریا"],
    ["غصے", "غصہ"], ["پوچھتے", "پوچھنا"], ["رکھیں", "رکھنا"],
  ];
  it.each(ur)("%s may be %s", (form, word) => expect(wordForms(wordKey(form, "ur"), "ur")).toContain(wordKey(word, "ur")));
  it("never offers the word itself", () => expect(wordForms("کتابوں", "ur")).not.toContain("کتابوں"));
});

describe("joined words", () => {
  const listed = (w: string) => ["کرنا", "کے", "میں", "نے", "تاب", "عین", "طرف", "اس", "money", "getting"].includes(w);
  it("come apart where there is a sign of two words", () => {
    expect(splitWord("میںنے", "ur", listed)).toEqual(["میں", "نے"]);
    expect(splitWord("money-getting", "en", listed)).toEqual(["money", "getting"]);
    expect(splitWord("wasn't", "en", (w) => w === "was")).toEqual(["was", "not"]);
  });
  it("reads old Urdu spellings", () => {
    expect(wordForms(wordKey("نہین", "ur"), "ur")).toContain(wordKey("نہیں", "ur"));
    expect(wordForms(wordKey("ہاے", "ur"), "ur")).toContain(wordKey("ہائے", "ur"));
  });
  it("stay whole when two short words only happen to fit", () => expect(splitWord("تابعین", "ur", listed)).toEqual([]));
});

it("finds close spellings", () => {
  expect(distance("recieve", "receive", 2)).toBe(1);
  expect(closeWords("recieve", ["deceive", "receive", "table"])[0]).toBe("receive");
});

describe("looking up", () => {
  const files: Record<string, unknown> = {
    "en/0.json": { found: [{ h: "found", s: [["v", "set up"]], f: ["find|v"] }], find: [{ h: "find", s: [["v", "come upon"]] }] },
    "en/1.json": { polish: [{ h: "Polish", s: [["a", "of Poland"]] }, { h: "polish", s: [["v", "make shine"]] }], wife: [{ h: "wife", s: [["n", "a married woman"]] }] },
    "en/words.json": "find\nfound\npolish\nwife",
    "ur/0.json": {}, "ur/words.json": "",
  };
  const index: DictionaryIndex = {
    version: "t", en: { starts: ["find", "polish"], bytes: 1, words: 4 }, ur: { starts: ["ا"], bytes: 1, words: 0 },
  };
  const make = () => {
    const asked: string[] = [];
    const load = async (path: string) => {
      asked.push(path);
      return files[path];
    };
    return { asked, ...createDictionary(index, load) };
  };
  const heads = (list: { entries: Entry[] }[]) => list.map((f) => f.entries[0]!.h);

  it("reads one small file, and shows the word a form comes from", async () => {
    const d = make();
    const { found } = await d.lookup("Found", "en");
    expect(heads(found)).toEqual(["found", "find"]);
    expect(found.map((f) => f.how)).toEqual(["exact", "form"]);
    expect(d.asked).toEqual(["en/0.json"]);
  });
  it("puts the everyday word before the capitalised one", async () => {
    expect(heads((await make().lookup("polish", "en")).found)).toEqual(["polish"]);
  });
  it("follows an irregular plural", async () => {
    const { found } = await make().lookup("wives", "en");
    expect(found[0]).toMatchObject({ key: "wife", how: "form" });
    expect((await make().lookup("wive", "en")).found).toEqual([]);
  });
  it("offers close words when there is nothing, and never trips on built-in names", async () => {
    const { found, close } = await make().lookup("wiffe", "en");
    expect(found).toEqual([]);
    expect(close).toEqual(["wife"]);
    expect((await make().lookup("constructor", "en")).found).toEqual([]);
  });
  it("tries again after a failed download", async () => {
    let fail = true;
    const d = createDictionary(index, async (path) => {
      if (fail) throw new Error("offline");
      return files[path];
    });
    await expect(d.lookup("find", "en")).rejects.toThrow("offline");
    fail = false;
    expect((await d.lookup("find", "en")).found).toHaveLength(1);
  });
});
