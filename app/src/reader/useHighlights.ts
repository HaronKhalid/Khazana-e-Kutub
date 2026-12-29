/**
 * The reader's highlights: stored in db.highlights, drawn over the text without
 * changing it, so page breaks and the saved place stay exactly where they were.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import { db } from "../lib/store";
import { chapterAtFraction, pointAtChars } from "../lib/position";
import { HIGHLIGHT_COLOURS, type Block, type Book, type Chapter, type Highlight as Row, type HighlightColour } from "../lib/types";
import { alignText, groupKey, locate, mergeSelection, newRows, place, type Part } from "./highlights";
import type { Paginator, Point } from "./paginator";

/** What the reader is showing right now. Read at the moment of use, never remembered. */
export type Page = {
  book: Book | null;
  chapter: Chapter | null;
  index: number;
  paginator: Paginator | null;
};

type Painted = { key: string; colour: HighlightColour; note: boolean; range: Range };

const drawsItself = () => typeof Highlight !== "undefined" && !!CSS.highlights;

export function useHighlights(bookId: string, flowRef: { current: HTMLDivElement | null }, page: () => Page) {
  const [rows, setRows] = useState<Row[]>([]);
  const [failed, setFailed] = useState(false);
  const h = useRef({ rows: [] as Row[], painted: [] as Painted[], block: null as Element | null, of: null as Row[] | null, page }).current;
  h.page = page;

  /** For browsers without CSS highlights: boxes laid over the words, outside the text itself. */
  const overlay = (flow: HTMLElement) => {
    const stage = flow.parentElement!;
    let layer = stage.querySelector<HTMLDivElement>(":scope > .hl-layer");
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "hl-layer";
      layer.setAttribute("aria-hidden", "true");
      stage.append(layer);
    }
    layer.textContent = "";
    layer.classList.toggle("slide", flow.classList.contains("slide"));
    layer.style.left = `${flow.offsetLeft}px`;
    layer.style.top = `${flow.offsetTop}px`;
    layer.style.transform = flow.style.transform;
    const origin = flow.getBoundingClientRect();
    for (const { range, colour, note } of h.painted) {
      for (const rect of range.getClientRects()) {
        if (!rect.width || !rect.height) continue;
        const box = document.createElement("i");
        box.className = `hl-box hl-${colour}${note ? " hl-noted" : ""}`;
        box.style.left = `${rect.left - origin.left}px`;
        box.style.top = `${rect.top - origin.top}px`;
        box.style.width = `${rect.width}px`;
        box.style.height = `${rect.height}px`;
        layer.append(box);
      }
    }
  };

  const paint = () => {
    const flow = flowRef.current;
    const { chapter, paginator } = h.page();
    if (!flow || !chapter || !paginator) return;
    // The ranges last as long as the rendered chapter and the list they came from.
    if (h.block !== flow.firstElementChild || h.of !== h.rows) {
      h.block = flow.firstElementChild;
      h.of = h.rows;
      h.painted = place(chapter.blocks, h.rows.filter((r) => r.chapterId === chapter.id)).flatMap(({ row, part }) => {
        const element = flow.children[part.block];
        if (!element) return [];
        const map = alignText(element.textContent ?? "", chapter.blocks[part.block]!.text);
        const range = paginator.range(part.block, map.toDom(part.start), map.toDom(part.end));
        return range ? [{ key: groupKey(row), colour: row.colour, note: !!row.note, range }] : [];
      });
      if (drawsItself()) {
        const set = (name: string, list: Painted[]) => {
          if (list.length) CSS.highlights.set(name, new Highlight(...list.map((p) => p.range)));
          else CSS.highlights.delete(name);
        };
        for (const colour of HIGHLIGHT_COLOURS) set(`hl-${colour}`, h.painted.filter((p) => p.colour === colour));
        set("hl-note", h.painted.filter((p) => p.note));
      }
    }
    if (!drawsItself()) overlay(flow);
  };

  const apply = (next: Row[]) => {
    h.rows = next;
    setRows(next);
    paint();
  };

  const reload = async () => apply(await db.highlights.where("bookId").equals(bookId).toArray());

  useEffect(() => {
    reload().catch((error) => console.error(error));
    return () => {
      if (drawsItself()) for (const name of [...HIGHLIGHT_COLOURS, "note"]) CSS.highlights.delete(`hl-${name}`);
    };
  }, []);

  const save = async (write: () => Promise<unknown>) => {
    try {
      await write();
      setFailed(false);
      return true;
    } catch (error) {
      console.error(error);
      setFailed(true);
      return false;
    }
  };

  /** The words the reader has selected, block by block, and the same words as text. */
  const selection = (): { parts: Part[]; text: string; box: DOMRect } | null => {
    const flow = flowRef.current;
    const { chapter } = h.page();
    const selected = getSelection();
    if (!flow || !chapter || !selected?.rangeCount || selected.isCollapsed) return null;
    const range = selected.getRangeAt(0);
    if (!flow.contains(range.startContainer)) return null;
    const parts: Part[] = [];
    const lengthTo = (element: Element, node: Node, offset: number) => {
      const before = document.createRange();
      before.selectNodeContents(element);
      before.setEnd(node, offset);
      return before.toString().length;
    };
    [...flow.children].forEach((element, block) => {
      const source = chapter.blocks[block];
      if (!source?.text || !range.intersectsNode(element)) return;
      const dom = element.textContent ?? "";
      const from = element.contains(range.startContainer) ? lengthTo(element, range.startContainer, range.startOffset) : 0;
      const to = element.contains(range.endContainer) ? lengthTo(element, range.endContainer, range.endOffset) : dom.length;
      let [start, end] = alignText(dom, source.text).part(from, to);
      while (start < end && /\s/.test(source.text[start]!)) start++;
      while (end > start && /\s/.test(source.text[end - 1]!)) end--;
      if (end > start) parts.push({ block, start, end });
    });
    if (!parts.length) return null;
    const text = parts.map((p) => chapter.blocks[p.block]!.text.slice(p.start, p.end)).join("\n\n");
    return { parts, text, box: range.getBoundingClientRect() };
  };

  /** Returns the new highlight's key, or null if it could not be saved. */
  const add = async (parts: Part[], colour: HighlightColour) => {
    const { book, chapter, index } = h.page();
    if (!book || !chapter) return null;
    const here = place(chapter.blocks, h.rows.filter((r) => r.chapterId === chapter.id));
    const merged = mergeSelection(here, parts);
    const made = newRows(book, index, chapter.blocks, merged.parts, colour, merged.note, Date.now());
    const saved = await save(() =>
      db.transaction("rw", db.highlights, async () => {
        await db.highlights.bulkDelete(merged.replaced.map((r) => r.id!));
        await db.highlights.bulkAdd(made.map((row) => ({ ...row })));
      }),
    );
    if (!saved) return null;
    await reload();
    return groupKey(made[0]!);
  };

  const change = (key: string, patch: Partial<Pick<Row, "colour" | "note">>) => {
    const changed: Row[] = [];
    apply(
      h.rows.map((row) => {
        if (groupKey(row) !== key) return row;
        const next = { ...row, ...patch, updatedAt: Date.now() };
        changed.push(next);
        return next;
      }),
    );
    void save(() => db.highlights.bulkPut(changed));
  };

  const remove = (key: string) => {
    const gone = h.rows.filter((row) => groupKey(row) === key).map((row) => row.id!);
    apply(h.rows.filter((row) => groupKey(row) !== key));
    void save(() => db.highlights.bulkDelete(gone));
  };

  /** The highlight under a point of the screen. */
  const hit = (x: number, y: number) =>
    [...h.painted].reverse().find(({ range }) =>
      [...range.getClientRects()].some((r) => x >= r.left - 1 && x <= r.right + 1 && y >= r.top && y <= r.bottom),
    )?.key ?? null;

  /**
   * Where to go for a highlight. If a correction moved its words to another
   * chapter they are followed there; if they are gone, the old place by share of
   * the book is offered.
   */
  const find = async (row: Row, load: (index: number) => Promise<Chapter>) => {
    const { book, paginator } = h.page();
    const known = book!.chapters.findIndex((c) => c.id === row.chapterId);
    const fallback = chapterAtFraction(book!.chapters, row.fraction);
    let chapter = known;
    let found = known === -1 ? null : locate((await load(known).catch(() => null))?.blocks ?? [], row);
    if (!found && row.textVersion !== book!.textVersion && row.text.length >= 30) {
      for (let i = 0; i < book!.chapters.length && !found; i++) {
        if (i === known) continue;
        found = locate((await load(i)).blocks, row);
        if (found) chapter = i;
      }
      if (found) {
        const moved = { ...row, ...found, chapterId: book!.chapters[chapter]!.id, textVersion: book!.textVersion };
        if (await save(() => db.highlights.put(moved))) await reload();
      }
    }
    if (chapter === -1) chapter = fallback.chapter;
    return {
      chapter,
      target: (blocks: Block[]): Point => {
        const part = locate(blocks, found ? { ...row, ...found } : row);
        if (!part) return pointAtChars(blocks, fallback.chars);
        const dom = flowRef.current!.children[part.block]?.textContent ?? "";
        return { block: part.block, offset: paginator ? alignText(dom, blocks[part.block]!.text).toDom(part.start) : part.start };
      },
    };
  };

  return { rows, failed, paint, selection, add, change, remove, hit, find };
}

export type Highlights = ReturnType<typeof useHighlights>;
