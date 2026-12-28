import { describe, expect, it } from "vitest";
import { decodePlace, encodePlace, handoffUrl, samePlace } from "../../src/reader/handoff";
import { relocate } from "../../src/lib/position";
import type { Block } from "../../src/lib/types";

const text = "یہ صرف جانچ کے لیے بنایا گیا ایک لمبا جملہ ہے جو کسی کتاب سے نہیں۔";
const place = { chapterId: "03", block: 4, offset: 12, snippet: text.slice(12, 52), fraction: 0.4321, textVersion: "1" };

describe("continue on phone links", () => {
  it("carries the place in the fragment and only the book id in the query", () => {
    const url = new URL(handoffUrl("https://example.test/app/read/", "bazm-e-aakhir", place));
    expect(url.search).toBe("?b=bazm-e-aakhir");
    expect(decodePlace(url.hash)).toEqual({ ...place, snippet: place.snippet.slice(0, 24) });
  });

  it("keeps enough of the sentence to find it again after a correction", () => {
    const found = decodePlace(encodePlace(place))!;
    const blocks: Block[] = [{ type: "p", html: "", text: `نیا لفظ ${text}` }];
    expect(relocate(blocks, { ...found, block: 0 })).toEqual({ block: 0, offset: 12 + "نیا لفظ ".length });
  });

  it("never splits a surrogate pair", () => {
    const snippet = `${"a".repeat(23)}😀 more`;
    expect(decodePlace(encodePlace({ ...place, snippet }))!.snippet).toBe("a".repeat(23));
  });

  it("rejects anything else", () => {
    const good = encodePlace(place);
    for (const bad of ["", "#", "#section", good.replace("b=4", "b=-1"), good.replace("o=12", "o=1e99"), good.replace("f=0.43210", "f=2"), good.replace("f=0.43210", "f="), good.replace("c=03", "c=")]) {
      expect(decodePlace(bad), bad).toBeNull();
    }
  });

  it("treats a place a character or two apart as the same one", () => {
    expect(samePlace(place, { ...place, offset: 13 })).toBe(true);
    expect(samePlace(place, { ...place, block: 5 })).toBe(false);
  });
});
