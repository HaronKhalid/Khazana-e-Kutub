/** The arithmetic of a PDF position: a page, and how far down it, in thousandths. */
export const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];

export const nextZoom = (zoom: number, step: 1 | -1) =>
  (step === 1 ? ZOOMS.find((z) => z > zoom) : [...ZOOMS].reverse().find((z) => z < zoom)) ?? zoom;

export type Anchor = { page: number; offset: number };
export type Box = { top: number; height: number };

/** Index of the first box that ends below `y`. Boxes are in reading order. */
export function firstBelow(count: number, box: (i: number) => Box, y: number) {
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    const { top, height } = box(mid);
    if (top + height > y) high = mid;
    else low = mid + 1;
  }
  return low;
}

export function anchorAt(count: number, box: (i: number) => Box, scrollTop: number): Anchor {
  const page = firstBelow(count, box, scrollTop);
  const { top, height } = box(page);
  const offset = height ? Math.round(((scrollTop - top) / height) * 1000) : 0;
  return { page, offset: Math.min(1000, Math.max(0, offset)) };
}

export function scrollFor(box: (i: number) => Box, anchor: Anchor) {
  const { top, height } = box(anchor.page);
  // The very start of the file keeps the margin above the first page.
  if (anchor.page === 0 && anchor.offset === 0) return 0;
  return top + (anchor.offset / 1000) * height;
}

export const fractionOf = (anchor: Anchor, pages: number) =>
  Math.min(1, Math.max(0, (anchor.page + anchor.offset / 1000) / Math.max(1, pages)));

export const anchorFromFraction = (fraction: number, pages: number): Anchor => {
  const at = Math.min(1, Math.max(0, fraction)) * pages;
  const page = Math.min(pages - 1, Math.floor(at));
  return { page, offset: Math.min(1000, Math.round((at - page) * 1000)) };
};
