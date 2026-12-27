/**
 * The scrolling column of pages. Every page has an empty box of the right size;
 * only the boxes near the screen hold a canvas, so a long file stays light.
 */
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist/legacy/build/pdf.mjs";
import { anchorAt, firstBelow, scrollFor, type Anchor } from "./layout";

/** Largest picture of one page: about 16 MB of memory, sharp enough on a phone. */
const MAX_PIXELS = 4_000_000;
const MAX_SIDE = 8192;
const MAX_NEAR = 12;
const FIT_MAX = 800;

type Size = { width: number; height: number; known: boolean };
type Drawn = { canvas?: HTMLCanvasElement; width: number; page?: PDFPageProxy; failed?: boolean };

export class Pages {
  private sizes: Size[] = [];
  private slots: HTMLElement[] = [];
  private drawn = new Map<number, Drawn>();
  private task: { index: number; width: number; render?: RenderTask } | null = null;
  private zoom = 1;
  private width = 0;
  private closed = false;
  /** Where the reader is. Changed only by the reader's own moves, so zooming never drifts. */
  anchor: Anchor = { page: 0, offset: 0 };
  /** The reader has moved since the place was last saved. Cleared by whoever saves it. */
  moved = false;
  /** The scroll position that `anchor` was last matched with. */
  private at = 0;

  constructor(
    private pdf: PDFDocumentProxy,
    private scroller: HTMLElement,
    private column: HTMLElement,
    private failedText: string,
  ) {}

  get count() {
    return this.slots.length;
  }

  private box = (i: number) => ({ top: this.slots[i]!.offsetTop, height: this.slots[i]!.offsetHeight });

  async start(anchor: Anchor) {
    const first = await this.pdf.getPage(1);
    const { width, height } = first.getViewport({ scale: 1 });
    this.column.textContent = "";
    for (let i = 0; i < this.pdf.numPages; i++) {
      this.sizes.push({ width, height, known: i === 0 });
      const slot = document.createElement("div");
      slot.className = "pdf-page";
      slot.dataset.page = String(i + 1);
      this.slots.push(slot);
    }
    this.column.append(...this.slots);
    const page = Math.min(Math.max(0, anchor.page), this.count - 1);
    await this.measure(page);
    this.anchor = { page, offset: anchor.offset };
    this.resize();
  }

  private async measure(index: number) {
    if (this.sizes[index]!.known) return;
    try {
      const { width, height } = (await this.pdf.getPage(index + 1)).getViewport({ scale: 1 });
      this.sizes[index] = { width, height, known: true };
    } catch {
      this.sizes[index]!.known = true;
    }
  }

  private shape(i: number) {
    const size = this.sizes[i]!;
    // A hostile page size must not make a box of absurd length.
    const ratio = Math.min(20, Math.max(0.05, size.height / size.width || 1.414));
    const slot = this.slots[i]!;
    slot.style.width = `${this.width}px`;
    slot.style.height = `${Math.round(this.width * ratio)}px`;
  }

  /** Lays every page out again for the current window and zoom, keeping the place. */
  resize(zoom = this.zoom) {
    if (!this.count || !this.scroller.clientWidth) return;
    const sideways = this.scroller.scrollWidth
      ? (this.scroller.scrollLeft + this.scroller.clientWidth / 2) / this.scroller.scrollWidth
      : 0.5;
    this.zoom = zoom;
    this.width = Math.round(Math.min(FIT_MAX, this.scroller.clientWidth - 32) * zoom);
    for (let i = 0; i < this.count; i++) this.shape(i);
    this.show(this.anchor);
    this.scroller.scrollLeft = sideways * this.scroller.scrollWidth - this.scroller.clientWidth / 2;
    this.update();
  }

  /** Goes to a place and remembers it as where the reader is. */
  show(anchor: Anchor) {
    this.anchor = anchor;
    this.scroller.scrollTop = scrollFor(this.box, anchor);
    this.at = this.scroller.scrollTop;
  }

  /**
   * Takes the reader's own scrolling into `anchor`. Must run before any change
   * of layout, or that scrolling is lost.
   */
  follow() {
    const top = this.scroller.scrollTop;
    if (!this.count || Math.abs(top - this.at) < 1) return;
    this.at = top;
    this.anchor = anchorAt(this.count, this.box, top);
    this.moved = true;
  }

  /** The page that fills most of the screen, counted from 0. */
  current() {
    if (!this.count) return 0;
    const top = this.scroller.scrollTop;
    const bottom = top + this.scroller.clientHeight;
    let best = firstBelow(this.count, this.box, top);
    let most = 0;
    for (let i = best; i < this.count; i++) {
      const box = this.box(i);
      if (box.top >= bottom) break;
      const seen = Math.min(bottom, box.top + box.height) - Math.max(top, box.top);
      if (seen > most + 1) {
        most = seen;
        best = i;
      }
    }
    return best;
  }

  /** The pages within one screen above and two below, nearest first. */
  private near() {
    const top = this.scroller.scrollTop;
    const height = this.scroller.clientHeight;
    const found: number[] = [];
    for (let i = firstBelow(this.count, this.box, top - height); i < this.count; i++) {
      if (this.box(i).top > top + height * 2) break;
      found.push(i);
    }
    const middle = top + height / 2;
    const distance = (i: number) => {
      const box = this.box(i);
      return Math.max(0, box.top - middle, middle - box.top - box.height);
    };
    return found.sort((a, b) => distance(a) - distance(b)).slice(0, MAX_NEAR);
  }

  private free(index: number) {
    const drawn = this.drawn.get(index);
    if (!drawn) return;
    if (drawn.canvas) drawn.canvas.width = drawn.canvas.height = 0;
    this.slots[index]!.textContent = "";
    delete this.slots[index]!.dataset.drawn;
    drawn.page?.cleanup();
    this.drawn.delete(index);
  }

  /** Drops far pages and draws the next near one. One page is drawn at a time. */
  update() {
    if (this.closed || !this.count) return;
    const near = this.near();
    const keep = new Set(near);
    for (const index of [...this.drawn.keys()]) if (!keep.has(index)) this.free(index);
    if (this.task) {
      if (!keep.has(this.task.index) || this.task.width !== this.width) this.task.render?.cancel();
      return;
    }
    const next = near.find((i) => this.drawn.get(i)?.width !== this.width);
    if (next !== undefined) void this.draw(next);
  }

  private async draw(index: number) {
    const task: NonNullable<Pages["task"]> = { index, width: this.width };
    this.task = task;
    const slot = this.slots[index]!;
    const canvas = document.createElement("canvas");
    let page: PDFPageProxy | undefined;
    try {
      page = await this.pdf.getPage(index + 1);
      if (!this.sizes[index]!.known) {
        const { width, height } = page.getViewport({ scale: 1 });
        this.sizes[index] = { width, height, known: true };
        this.follow();
        this.shape(index);
        this.show(this.anchor);
      }
      if (this.closed || task.width !== this.width) return;
      const base = page.getViewport({ scale: 1 });
      const cssWidth = slot.offsetWidth;
      const cssHeight = slot.offsetHeight;
      const sharp = Math.min(
        devicePixelRatio || 1,
        Math.sqrt(MAX_PIXELS / (cssWidth * cssHeight)),
        MAX_SIDE / cssWidth,
        MAX_SIDE / cssHeight,
      );
      const viewport = page.getViewport({ scale: (cssWidth / base.width) * sharp });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      canvas.setAttribute("aria-hidden", "true");
      task.render = page.render({ canvas, viewport });
      await task.render.promise;
      if (this.closed || task.width !== this.width) return;
      const old = this.drawn.get(index)?.canvas;
      if (old) old.width = old.height = 0;
      slot.replaceChildren(canvas);
      slot.dataset.drawn = String(task.width);
      this.drawn.set(index, { canvas, width: task.width, page });
    } catch (error) {
      if ((error as { name?: string })?.name !== "RenderingCancelledException" && !this.closed) {
        console.error(error);
        this.free(index);
        const note = document.createElement("p");
        note.textContent = this.failedText;
        note.dir = "auto";
        slot.replaceChildren(note);
        this.drawn.set(index, { width: task.width, failed: true });
      }
    } finally {
      this.task = null;
      this.update();
    }
  }

  destroy() {
    this.closed = true;
    this.task?.render?.cancel();
    for (const index of [...this.drawn.keys()]) this.free(index);
  }
}
