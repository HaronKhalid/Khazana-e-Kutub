/** Block rendering shared by the reader and its measurements. */
import type { Block, Dir } from "../lib/types";

const TAGS: Record<Block["type"], string> = {
  p: "p",
  h: "h2",
  verse: "p",
  quote: "blockquote",
  break: "hr",
  img: "figure",
  note: "aside",
};

const RTL_RUN = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]+(?:[ \u060C\u061B\u061F\u06D4]+[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]+)*/g;
const LTR_RUN = /[A-Za-z\u00C0-\u024F][A-Za-z0-9\u00C0-\u024F'’-]*(?:[ .,&]+[A-Za-z0-9\u00C0-\u024F][A-Za-z0-9\u00C0-\u024F'’-]*)*/g;

/** Wraps words of the other direction in an isolate. textContent is unchanged. */
function isolate(element: HTMLElement, dir: Dir) {
  const pattern = dir === "rtl" ? LTR_RUN : RTL_RUN;
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    const matches = [...node.data.matchAll(pattern)];
    for (const match of matches.reverse()) {
      const run = node.splitText(match.index);
      run.splitText(match[0].length);
      const span = document.createElement("bdi");
      span.lang = dir === "rtl" ? "en" : "ur";
      span.dir = dir === "rtl" ? "ltr" : "rtl";
      run.replaceWith(span);
      span.append(run);
    }
  }
}

/** `html` is safe: it is built by our converters from escaped text and an allow-list. */
export function renderBlocks(flow: HTMLElement, blocks: Block[], lang: string, dir: Dir, images: (key: string) => string) {
  flow.textContent = "";
  blocks.forEach((block, index) => {
    const element = document.createElement(TAGS[block.type]);
    element.className = `block block-${block.type}${block.align ? ` align-${block.align}` : ""}`;
    element.dataset.b = String(index);
    element.lang = lang;
    element.dir = dir;
    element.innerHTML = block.html;
    for (const img of element.querySelectorAll("img")) {
      img.src = images(img.dataset.res ?? "");
      img.removeAttribute("data-res");
    }
    for (const link of element.querySelectorAll("a")) link.href = "#";
    isolate(element, dir);
    flow.append(element);
  });
}
