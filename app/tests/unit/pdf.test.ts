import { describe, expect, it } from "vitest";
import { anchorAt, anchorFromFraction, firstBelow, fractionOf, nextZoom, scrollFor, ZOOMS } from "../../src/pdf/layout";
import { cleanName, describePdf } from "../../src/pdf/meta";

// Three pages 100 high with a gap of 10, after a margin of 8.
const box = (i: number) => ({ top: 8 + i * 110, height: 100 });

describe("PDF positions", () => {
  it("finds the page at a scroll position", () => {
    expect(firstBelow(3, box, 0)).toBe(0);
    expect(firstBelow(3, box, 110)).toBe(1);
    expect(firstBelow(3, box, 10_000)).toBe(2);
  });

  it("goes back to the place it saved", () => {
    for (const top of [0, 8, 57, 118, 180, 300]) {
      const anchor = anchorAt(3, box, top);
      // Inside the gap between pages, the place is the top of the next page.
      expect(Math.abs(scrollFor(box, anchor) - top)).toBeLessThanOrEqual(10);
    }
    expect(anchorAt(3, box, 168)).toEqual({ page: 1, offset: 500 });
    expect(scrollFor(box, { page: 0, offset: 0 })).toBe(0);
  });

  it("turns a place into a share of the file and back", () => {
    expect(fractionOf({ page: 1, offset: 500 }, 3)).toBe(0.5);
    expect(anchorFromFraction(0.5, 3)).toEqual({ page: 1, offset: 500 });
    expect(anchorFromFraction(1, 3)).toEqual({ page: 2, offset: 1000 });
  });

  it("steps through the zoom levels and stops at the ends", () => {
    expect(nextZoom(1, 1)).toBe(1.25);
    expect(nextZoom(1, -1)).toBe(0.75);
    expect(nextZoom(ZOOMS.at(-1)!, 1)).toBe(ZOOMS.at(-1));
    expect(nextZoom(ZOOMS[0]!, -1)).toBe(ZOOMS[0]);
  });
});

describe("PDF names", () => {
  it("uses the title inside the file, else the file name", () => {
    expect(describePdf({ Title: "Invented Title" }, "a.pdf").title).toBe("Invented Title");
    expect(describePdf({ Title: "  " }, "Course notes.PDF").title).toBe("Course notes");
    expect(describePdf({ Title: 7 }, ".pdf").title).toBe("PDF");
  });

  it("removes control and direction characters and limits the length", () => {
    expect(cleanName("a\u202Eb\nc\u0000d")).toBe("a b c d");
    expect(cleanName("x".repeat(900))).toHaveLength(200);
  });

  it("reads Urdu from the language or the title", () => {
    expect(describePdf({ Language: "ur-PK" }, "a.pdf")).toMatchObject({ lang: "ur-PK", dir: "rtl" });
    expect(describePdf({ Title: "نمونہ" }, "a.pdf")).toMatchObject({ lang: "ur", dir: "rtl" });
    expect(describePdf({ Language: "<script>" }, "a.pdf")).toMatchObject({ lang: "en", dir: "ltr" });
  });
});
