import { describe, expect, it } from "vitest";
import { buildIndex, loadIndex, searchBooks } from "../../src/lib/search";
import type { Book } from "../../src/lib/types";
import { coverLook } from "../../src/ui/Cover";

const book = (id: string, title: string, author: string, extra: Partial<Book> = {}): Book => ({
  id, title, author, origin: "library", lang: "ur", dir: "rtl", chapters: [], textVersion: "1", ...extra,
});

const index = loadIndex(
  buildIndex([
    book("one", "امراؤ جان ادا", "مرزا ہادی رسوا", {
      titleRoman: "Umrao Jan Ada", aliases: ["Umrao Jaan Ada"], authorRoman: "Mirza Hadi Ruswa",
    }),
    book("two", "علی کی کتاب", "مصنف", { titleRoman: "Ali ki Kitaab" }),
    book("three", "As a Man Thinketh", "James Allen", { lang: "en", dir: "ltr" }),
  ]),
);
const find = (q: string) => searchBooks(index, q);

describe("library search", () => {
  it("finds one book however the Roman vowels are spelled", () => {
    expect(find("umrao jaan")).toEqual(["one"]);
    expect(find("umrao jan")).toEqual(["one"]);
    expect(find("Ali ki Kitab")).toEqual(["two"]);
  });
  it("treats Arabic and Urdu letters and diacritics alike", () => {
    expect(find("علي")).toEqual(["two"]);
    expect(find("علی")).toEqual(["two"]);
    expect(find("كتاب")).toEqual(["two"]);
    expect(find("اُمراؤ")).toEqual(["one"]);
  });
  it("forgives a typing mistake and searches authors, Roman names and word starts", () => {
    expect(find("thinkith")).toEqual(["three"]);
    expect(find("james alen")).toEqual(["three"]);
    expect(find("ruswa")).toEqual(["one"]);
    expect(find("رسوا")).toEqual(["one"]);
    expect(find("think")).toEqual(["three"]);
  });
  it("finds nothing for nonsense", () => {
    expect(find("xyz")).toEqual([]);
    expect(find("umrao thinketh")).toEqual([]);
  });
});

describe("covers", () => {
  it("is the same for the same book and varied across a shelf", () => {
    expect(coverLook("A", "B", "en")).toEqual(coverLook("A", "B", "en"));
    const looks = Array.from({ length: 20 }, (_, i) => coverLook(`Invented title ${i}`, "Somebody", "en"));
    expect(new Set(looks.map((l) => l.drawing + l.colour.name)).size).toBeGreaterThanOrEqual(14);
    expect(new Set(looks.map((l) => l.drawing)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(looks.map((l) => l.colour.name)).size).toBeGreaterThanOrEqual(6);
  });
});
