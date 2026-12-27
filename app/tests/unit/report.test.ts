import { describe, expect, it } from "vitest";
import { REPOSITORY, issueUrl, reportUrl, shorten } from "../../src/lib/report";
import type { Book } from "../../src/lib/types";

const book: Book = {
  id: "blue-teapot",
  origin: "library",
  lang: "ur",
  dir: "rtl",
  title: "نیلی کیتلی",
  author: "کوئی نہیں",
  chapters: [],
  textVersion: "3",
};

describe("reportUrl", () => {
  it("fills in the text error form", () => {
    const url = new URL(reportUrl(book, "پہلا باب", "ایک بنایا ہوا جملہ & #1?")!);
    expect(url.origin + url.pathname).toBe(`${REPOSITORY}/issues/new`);
    expect(url.searchParams.get("template")).toBe("report-text-error.yml");
    expect(url.searchParams.get("book")).toBe("نیلی کیتلی [blue-teapot, text version 3]");
    expect(url.searchParams.get("chapter")).toBe("پہلا باب");
    expect(url.searchParams.get("passage")).toBe("ایک بنایا ہوا جملہ & #1?");
    expect(url.searchParams.get("title")).toContain("نیلی کیتلی");
  });

  it("sends nothing from a reader's own file", () => {
    expect(reportUrl({ ...book, origin: "device" }, "c", "private words")).toBeNull();
    expect(reportUrl({ ...book, id: "device:abc" }, "c", "private words")).toBeNull();
  });

  it("cuts a long passage short", () => {
    const url = reportUrl(book, "باب ".repeat(100), "لفظ ".repeat(5000))!;
    expect(Array.from(new URL(url).searchParams.get("passage")!).length).toBeLessThanOrEqual(201);
    expect(url.length).toBeLessThan(8000);
  });
});

describe("shorten", () => {
  it("keeps short text, on one line", () => expect(shorten("  one\n two ", 20)).toBe("one two"));
  it("cuts at a word", () => expect(shorten("alpha beta gamma", 12)).toBe("alpha beta…"));
  it("never splits a character in two", () => expect(shorten("😀".repeat(10), 3)).toBe("😀😀😀…"));
});

describe("issueUrl", () => {
  it("leaves empty fields out", () => {
    expect(issueUrl("rights-complaint.yml", { book: "" })).toBe(`${REPOSITORY}/issues/new?template=rights-complaint.yml`);
  });
});
