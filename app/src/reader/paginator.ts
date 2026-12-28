/**
 * Measures where characters land, in Pages mode (CSS columns moved with a
 * transform, which avoids the browsers' differing RTL scrollLeft) and in
 * Scroll mode. A place is always (block, character offset), never a page.
 */
import type { Dir } from "../lib/types";

export type Point = { block: number; offset: number };
export type Layout = {
  mode: "pages" | "scroll";
  dir: Dir;
  margin: number;
  fontPx: number;
  maxEm: number; minEm: number;
  /** Scroll mode with the reading guide: the height of its clear band, in pixels. */
  band?: number;
};

export class Paginator {
  page = 0;
  columns = 1;
  /** Where the reading guide's clear band starts below the top of the stage; 0 without it. */
  private guideTop = 0;
  private width = 0;
  private stride = 0;
  private columnStride = 0;
  private layoutOptions!: Layout;

  constructor(
    readonly stage: HTMLElement,
    readonly flow: HTMLElement,
  ) {}

  get mode() {
    return this.layoutOptions.mode;
  }

  layout(options: Layout) {
    this.layoutOptions = options;
    const { mode, margin, fontPx, maxEm, minEm } = options;
    const stageWidth = this.stage.clientWidth;
    const available = Math.max(100, stageWidth - margin * 2);
    // Room above and below the columns, so tall Nastaliq glyphs are never cut.
    const padY = Math.ceil(fontPx * 0.7);
    const gap = margin * 2;
    this.columns = mode === "pages" && available >= 2 * minEm * fontPx + gap ? 2 : 1;
    const column = Math.floor(Math.min(maxEm * fontPx, (available - gap * (this.columns - 1)) / this.columns));
    this.width = column * this.columns + gap * (this.columns - 1);
    this.columnStride = column + gap;
    this.stride = this.columnStride * this.columns;
    const side = Math.floor((stageWidth - this.width) / 2);
    const style = this.flow.style;
    this.stage.dataset.mode = mode;
    style.width = `${this.width}px`;
    style.marginLeft = `${side}px`;
    style.marginTop = `${padY}px`;
    style.transform = "";
    const height = this.stage.clientHeight - padY * 2;
    this.stage.style.setProperty("--column-height", `${height}px`);
    if (mode === "pages") {
      style.paddingBottom = "0px";
      style.height = `${height}px`;
      style.columnWidth = `${column}px`;
      style.columnCount = String(this.columns);
      style.columnGap = `${gap}px`;
      // Only the page itself and its margins are painted, never the next page.
      this.stage.style.clipPath = `inset(0 ${Math.max(0, side - margin)}px)`;
      this.stage.scrollTop = 0;
    } else {
      style.paddingBottom = `${padY * 2}px`;
      style.height = "auto";
      style.columnWidth = "auto";
      style.columnCount = "auto";
      this.stage.style.clipPath = "";
    }
    this.stage.scrollLeft = 0;
    const band = mode === "scroll" ? (options.band ?? 0) : 0;
    this.guideTop = band ? Math.max(0, Math.round((this.stage.clientHeight - band) / 2)) : 0;
    this.stage.dataset.band = String(band);
    this.stage.dataset.eye = String(this.guideTop);
    this.stage.dispatchEvent(new Event("relaid"));
  }

  private element(block: number) {
    return this.flow.children[block] as HTMLElement | undefined;
  }

  private columnOf(rect: DOMRect, origin: DOMRect) {
    const centre = rect.left + rect.width / 2;
    const distance = this.layoutOptions.dir === "rtl" ? origin.right - centre : centre - origin.left;
    return Math.max(0, Math.floor((distance + this.layoutOptions.margin) / this.columnStride));
  }

  private lastColumnOf(element: HTMLElement, origin: DOMRect) {
    let max = 0;
    for (const rect of element.getClientRects()) max = Math.max(max, this.columnOf(rect, origin));
    return max;
  }

  get pageCount() {
    if (this.mode !== "pages") return 1;
    const origin = this.flow.getBoundingClientRect();
    let last = 0;
    for (let i = this.flow.children.length - 1; i >= 0 && i >= this.flow.children.length - 3; i--) {
      last = Math.max(last, this.lastColumnOf(this.element(i)!, origin));
    }
    return Math.floor(last / this.columns) + 1;
  }

  goToPage(page: number) {
    this.page = Math.min(Math.max(page, 0), this.pageCount - 1);
    const sign = this.layoutOptions.dir === "rtl" ? 1 : -1;
    this.flow.style.transform = `translateX(${sign * this.page * this.stride}px)`;
  }

  private textNodes(element: HTMLElement) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: { node: Text; start: number }[] = [];
    let length = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      nodes.push({ node, start: length });
      length += node.length;
    }
    return { nodes, length };
  }

  private charRect(nodes: { node: Text; start: number }[], offset: number): DOMRect | undefined {
    let entry = nodes[0];
    for (const n of nodes) if (n.start <= offset) entry = n;
    if (!entry) return;
    const at = offset - entry.start;
    if (at >= entry.node.length) return;
    const range = document.createRange();
    range.setStart(entry.node, at);
    range.setEnd(entry.node, at + 1);
    for (const rect of range.getClientRects()) if (rect.width > 0 && rect.height > 0) return rect;
    return;
  }

  /** Range covering [start, end) of a block's text, for highlighting. */
  range(block: number, start: number, end: number): Range | undefined {
    const element = this.element(block);
    if (!element) return;
    const { nodes } = this.textNodes(element);
    const locate = (offset: number) => {
      let entry = nodes[0];
      for (const n of nodes) if (n.start < offset) entry = n;
      return entry && ([entry.node, Math.min(offset - entry.start, entry.node.length)] as const);
    };
    const a = locate(start);
    const b = locate(end);
    if (!a || !b) return;
    const range = document.createRange();
    range.setStart(...a);
    range.setEnd(...b);
    return range;
  }

  pageOf(point: Point): number {
    const element = this.element(point.block);
    // The start of a chapter is page one, where its title is, however little room is left under it.
    if (!element || this.mode !== "pages" || (point.block === 0 && point.offset === 0)) return 0;
    const origin = this.flow.getBoundingClientRect();
    const { nodes, length } = this.textNodes(element);
    let rect: DOMRect | undefined;
    for (let i = point.offset; i < length && !rect; i++) rect = this.charRect(nodes, i);
    rect ??= element.getClientRects()[0];
    return rect ? Math.floor(this.columnOf(rect, origin) / this.columns) : 0;
  }

  scrollTo(point: Point) {
    const element = this.element(point.block);
    if (!element) return;
    if (point.block === 0 && point.offset === 0) {
      this.stage.scrollTop = 0;
      return;
    }
    const { nodes, length } = this.textNodes(element);
    let rect: DOMRect | undefined;
    for (let i = point.offset; i < length && !rect; i++) rect = this.charRect(nodes, i);
    rect ??= element.getBoundingClientRect();
    this.stage.scrollTop += rect.top - this.stage.getBoundingClientRect().top - 4 - this.guideTop;
  }

  /** The first character the reader can see. */
  firstVisible(): Point {
    const origin = this.flow.getBoundingClientRect();
    // Under the guide the reader is at the clear band, except before the page has scrolled that far.
    const top = this.stage.getBoundingClientRect().top + Math.min(this.guideTop, this.stage.scrollTop);
    const reached =
      this.mode === "pages"
        ? (rect: DOMRect) => this.columnOf(rect, origin) >= this.page * this.columns
        : (rect: DOMRect) => rect.top + rect.height / 2 > top + 2 && rect.top > top - rect.height / 3;

    for (let block = 0; block < this.flow.children.length; block++) {
      const element = this.element(block)!;
      const rects = [...element.getClientRects()];
      const visible =
        this.mode === "pages" ? rects.some(reached) : rects.some((r) => r.bottom > top + this.layoutOptions.fontPx);
      if (!visible) continue;
      const { nodes, length } = this.textNodes(element);
      let low = 0;
      let high = length;
      while (low < high) {
        const middle = (low + high) >> 1;
        let probe = middle;
        let rect: DOMRect | undefined;
        while (probe < high && !(rect = this.charRect(nodes, probe))) probe++;
        if (!rect || reached(rect)) high = middle;
        else low = probe + 1;
      }
      if (length && low >= length) continue;
      // A space collapsed at a line break has no box: start at the next visible character.
      while (low < length - 1 && !this.charRect(nodes, low)) low++;
      // Never start inside a surrogate pair.
      const text = element.textContent ?? "";
      if (low > 0 && /[\uDC00-\uDFFF]/.test(text[low] ?? "")) low--;
      return { block, offset: low };
    }
    return { block: Math.max(this.flow.children.length - 1, 0), offset: 0 };
  }
}
