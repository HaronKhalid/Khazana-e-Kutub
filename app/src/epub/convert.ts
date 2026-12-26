/**
 * EPUB 2 and 3 -> the internal format. Every file is treated as hostile: it is
 * sanitised with DOMPurify, then rebuilt from text and a tiny set of tags.
 * The publisher's CSS is discarded.
 */
import DOMPurify from "dompurify";
import { escapeHtml } from "../content-build/markdown";
import { dirOf, type Block, type Chapter, type Dir } from "../lib/types";
import { EpubError } from "./errors";

export type Converted = {
  title: string;
  author: string;
  lang: string;
  dir: Dir;
  chapters: Chapter[];
  images: { key: string; type: string; data: Uint8Array }[];
};

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
};
// Font obfuscation is not DRM.
const FONT_OBFUSCATION = ["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"];

const ALLOWED_TAGS = [
  "body", "div", "section", "article", "aside", "nav", "header", "footer", "main", "p", "h1", "h2", "h3", "h4", "h5",
  "h6", "blockquote", "pre", "ul", "ol", "li", "dl", "dt", "dd", "table", "tbody", "thead", "tr", "td", "th", "hr",
  "br", "figure", "figcaption", "img", "svg", "image", "span", "em", "strong", "i", "b", "sup", "sub", "a", "#text",
];
const ALLOWED_ATTR = ["id", "class", "href", "src", "alt", "lang", "dir", "style", "xlink:href", "align", "epub:type"];

const decoder = (bytes: Uint8Array) => {
  const utf16 = (bytes[0] === 0xff && bytes[1] === 0xfe) ? "utf-16le" : (bytes[0] === 0xfe && bytes[1] === 0xff) ? "utf-16be" : "utf-8";
  return new TextDecoder(utf16).decode(bytes);
};

export function resolvePath(from: string, href: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(href)) return null; // external: never followed
  let path = href.split("#")[0]!.split("?")[0]!;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep as written */
  }
  if (!path) return from;
  const parts = path.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

function xml(files: Record<string, Uint8Array>, path: string): Document {
  const bytes = files[path];
  if (!bytes) throw new EpubError("damaged", `missing ${path}`);
  const doc = new DOMParser().parseFromString(decoder(bytes).replace(/^\uFEFF/, ""), "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new EpubError("damaged", `bad XML in ${path}`);
  return doc;
}
const all = (node: Document | Element, name: string) => [...node.getElementsByTagNameNS("*", name)];

function checkDrm(files: Record<string, Uint8Array>) {
  if (files["META-INF/rights.xml"]) throw new EpubError("drm");
  if (!files["META-INF/encryption.xml"]) return;
  for (const data of all(xml(files, "META-INF/encryption.xml"), "EncryptedData")) {
    const algorithm = all(data, "EncryptionMethod")[0]?.getAttribute("Algorithm") ?? "";
    if (!FONT_OBFUSCATION.includes(algorithm)) throw new EpubError("drm");
  }
}

type TocEntry = { path: string; fragment: string; title: string };

function readToc(files: Record<string, Uint8Array>, navPath?: string, ncxPath?: string): TocEntry[] {
  const out: TocEntry[] = [];
  const add = (from: string, href: string, title: string) => {
    const path = resolvePath(from, href);
    const label = title.replace(/\s+/g, " ").trim();
    if (path && label) out.push({ path, fragment: href.split("#")[1] ?? "", title: label.slice(0, 200) });
  };
  if (navPath && files[navPath]) {
    const doc = new DOMParser().parseFromString(decoder(files[navPath]!), "text/html");
    const navs = [...doc.querySelectorAll("nav")];
    const toc = navs.find((n) => n.getAttribute("epub:type") === "toc") ?? navs[0];
    toc?.querySelectorAll("a[href]").forEach((a) => add(navPath, a.getAttribute("href")!, a.textContent ?? ""));
  }
  if (!out.length && ncxPath && files[ncxPath]) {
    for (const point of all(xml(files, ncxPath), "navPoint")) {
      const src = all(point, "content")[0]?.getAttribute("src");
      if (src) add(ncxPath, src, all(point, "text")[0]?.textContent ?? "");
    }
  }
  return out;
}

type Draft = { title: string; blocks: Block[] };

const BLOCK_SELECTOR = "p,div,section,article,aside,nav,header,footer,main,h1,h2,h3,h4,h5,h6,blockquote,pre,ul,ol,li,dl,dt,dd,table,tbody,thead,tr,td,th,hr,figure,figcaption,img,svg";

function alignOf(element: Element): Block["align"] {
  const hint = `${element.getAttribute("style") ?? ""} ${element.getAttribute("class") ?? ""} ${element.getAttribute("align") ?? ""}`;
  if (/text-align\s*:\s*center|\bcent(er|re)(ed)?\b/i.test(hint)) return "center";
  if (/text-align\s*:\s*(right|end)\b/i.test(hint) && !/direction\s*:\s*rtl/i.test(hint)) return "end";
  return undefined;
}

export function convertEpub(files: Record<string, Uint8Array>): Converted {
  checkDrm(files);
  const container = xml(files, "META-INF/container.xml");
  const opfPath = all(container, "rootfile")[0]?.getAttribute("full-path");
  if (!opfPath) throw new EpubError("damaged", "no package file");
  const opf = xml(files, opfPath);

  const fixed = all(opf, "meta").some(
    (m) => m.getAttribute("property") === "rendition:layout" && m.textContent?.trim() === "pre-paginated",
  );
  const apple = files["META-INF/com.apple.ibooks.display-options.xml"];
  if (fixed || (apple && /fixed-layout"?>\s*true/.test(decoder(apple)))) throw new EpubError("fixed");

  const manifest = new Map(
    all(opf, "item").map((item) => [
      item.getAttribute("id") ?? "",
      {
        path: resolvePath(opfPath, item.getAttribute("href") ?? "") ?? "",
        type: item.getAttribute("media-type") ?? "",
        properties: item.getAttribute("properties") ?? "",
      },
    ]),
  );
  const spineElement = all(opf, "spine")[0];
  const spine = all(opf, "itemref")
    .filter((ref) => ref.getAttribute("linear") !== "no")
    .map((ref) => manifest.get(ref.getAttribute("idref") ?? ""))
    .filter((item) => item && files[item.path]) as { path: string; type: string; properties: string }[];
  if (!spine.length) throw new EpubError("damaged", "empty spine");

  const nav = [...manifest.values()].find((i) => i.properties.split(" ").includes("nav"));
  const ncx = manifest.get(spineElement?.getAttribute("toc") ?? "") ??
    [...manifest.values()].find((i) => i.type === "application/x-dtbncx+xml");
  const toc = readToc(files, nav?.path, ncx?.path);

  const drafts: Draft[] = [];
  const images = new Map<string, Converted["images"][number]>();
  // "path#id" -> where it ended up, for internal links.
  const targets = new Map<string, { chapter: number; block: number }>();
  let current: Draft | null = null;

  for (const item of spine) {
    const source = decoder(files[item.path]!);
    let doc = new DOMParser().parseFromString(source.replace(/^\uFEFF/, ""), "application/xhtml+xml");
    if (doc.getElementsByTagName("parsererror").length) doc = new DOMParser().parseFromString(source, "text/html");
    const rawBody = doc.getElementsByTagName("body")[0];
    if (!rawBody) continue;
    const body = DOMPurify.sanitize(rawBody.innerHTML, {
      ALLOWED_TAGS, ALLOWED_ATTR, ALLOW_DATA_ATTR: false, ADD_URI_SAFE_ATTR: ["epub:type"], RETURN_DOM: true,
    }) as unknown as HTMLElement;

    const entries = toc.filter((e) => e.path === item.path);
    const starts = new Map(entries.filter((e) => e.fragment).map((e) => [e.fragment, e.title]));
    const whole = entries.find((e) => !e.fragment);
    // A spine file starts a new chapter when the contents name it.
    current = null;
    let pendingTitle: string | undefined = whole?.title;
    const continuation = drafts.length > 0 && entries.length === 0 && toc.length > 0;
    if (continuation) current = drafts[drafts.length - 1]!;
    let pendingIds: string[] = [""];
    let run: Node[] = [];

    const ensure = () => {
      if (!current) {
        current = { title: pendingTitle ?? "", blocks: [] };
        drafts.push(current);
      }
      return current;
    };
    const emit = (block: Block) => {
      const draft = ensure();
      for (const id of pendingIds) targets.set(`${item.path}#${id}`, { chapter: drafts.indexOf(draft), block: draft.blocks.length });
      pendingIds = [];
      draft.blocks.push(block);
    };
    const note = (element: Element) => {
      if (!element.id) return;
      const title = starts.get(element.id);
      if (title !== undefined) {
        flush("p");
        if (current?.blocks.length || !current) current = null;
        pendingTitle = title;
        if (current) current.title = title;
      }
      pendingIds.push(element.id);
    };

    const inline = (node: Node, pre: boolean): { html: string; text: string } => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = pre ? node.textContent ?? "" : (node.textContent ?? "").replace(/[ \t\r\n\f]+/g, " ");
        return { html: escapeHtml(text), text };
      }
      if (!(node instanceof Element)) return { html: "", text: "" };
      const tag = node.localName;
      if (tag === "br") return { html: "<br>", text: "\n" };
      if (node.id) pendingIds.push(node.id);
      let html = "";
      let text = "";
      for (const child of node.childNodes) {
        const part = inline(child, pre);
        html += part.html;
        text += part.text;
      }
      if (!text) return { html, text };
      if (tag === "em" || tag === "i") html = `<em>${html}</em>`;
      else if (tag === "strong" || tag === "b") html = `<strong>${html}</strong>`;
      else if (tag === "sup") html = `<sup>${html}</sup>`;
      else if (tag === "a") {
        const href = node.getAttribute("href") ?? "";
        const path = href ? resolvePath(item.path, href) : null;
        if (path && spine.some((s) => s.path === path)) {
          html = `<a data-to="${escapeHtml(`${path}#${href.split("#")[1] ?? ""}`)}">${html}</a>`;
        }
      }
      return { html, text };
    };

    const block = (type: Block["type"], nodes: Node[], element?: Element) => {
      const pre = element?.localName === "pre";
      let html = "";
      let text = "";
      for (const n of nodes) {
        const part = inline(n, pre);
        html += part.html;
        text += part.text;
      }
      if (!text.trim()) return;
      // Trim the edges without disturbing inner tags.
      html = html.replace(/^(\s|<br>)+|(\s|<br>)+$/g, "");
      text = text.replace(/^\s+|\s+$/g, "");
      if (pre) html = html.replace(/\n/g, "<br>");
      const align = element && alignOf(element);
      emit({ type, html, text, ...(align && type !== "verse" ? { align } : {}) });
    };
    const flush = (type: Block["type"]) => {
      const nodes = run;
      run = [];
      if (nodes.length) block(type, nodes);
    };

    const image = (element: Element) => {
      const href = element.getAttribute("src") ?? element.getAttribute("xlink:href") ?? element.getAttribute("href") ?? "";
      const path = resolvePath(item.path, href);
      const type = IMAGE_TYPES[path?.split(".").pop()?.toLowerCase() ?? ""];
      if (!path || !type || !files[path]) return;
      images.set(path, { key: path, type, data: files[path]! });
      const alt = element.getAttribute("alt") ?? "";
      emit({ type: "img", html: `<img data-res="${escapeHtml(path)}" alt="${escapeHtml(alt)}">`, text: "" });
    };

    const walk = (element: Element, inherited: Block["type"]) => {
      note(element);
      const tag = element.localName;
      if (tag === "img" || tag === "image") return image(element);
      if (tag === "hr") return emit({ type: "break", html: "", text: "" });
      const hint = `${element.getAttribute("class") ?? ""} ${element.getAttribute("epub:type") ?? ""}`;
      let type = inherited;
      if (/poem|poetry|verse|stanza|z3998:poem/i.test(hint)) type = "verse";
      else if (tag === "blockquote" && type === "p") type = "quote";
      else if (/footnote|endnote/i.test(hint)) type = "note";
      else if (/^h[1-6]$/.test(tag)) type = "h";

      if (tag !== "svg" && !element.querySelector(BLOCK_SELECTOR)) return block(type, [...element.childNodes], element);
      for (const child of element.childNodes) {
        if (child instanceof Element && (child.matches(BLOCK_SELECTOR) || child.querySelector(BLOCK_SELECTOR))) {
          flush(type);
          walk(child, type);
        } else {
          if (child instanceof Element) note(child);
          run.push(child);
        }
      }
      flush(type);
    };

    for (const child of body.childNodes) {
      if (child instanceof Element && (child.matches(BLOCK_SELECTOR) || child.querySelector(BLOCK_SELECTOR))) {
        flush("p");
        walk(child, "p");
      } else {
        if (child instanceof Element) note(child);
        run.push(child);
      }
    }
    flush("p");
  }

  const kept = drafts.filter((d) => d.blocks.length);
  if (!kept.length) throw new EpubError("damaged", "no readable text");
  const chapters: Chapter[] = kept.map((draft, i) => ({
    id: `c${i + 1}`,
    title: draft.title || draft.blocks.find((b) => b.type === "h")?.text.slice(0, 80) || `${i + 1}`,
    blocks: draft.blocks,
  }));
  // Point internal links at real chapters and blocks.
  for (const chapter of chapters) {
    for (const b of chapter.blocks) {
      b.html = b.html.replace(/<a data-to="([^"]*)">/g, (_, raw: string) => {
        const key = raw.replace(/&amp;/g, "&");
        const found = targets.get(key);
        const at = found && kept.indexOf(drafts[found.chapter]!);
        return found && at !== undefined && at !== -1 ? `<a data-c="c${at + 1}" data-blk="${found.block}">` : "<a>";
      });
    }
  }

  const text = (name: string) => all(opf, name)[0]?.textContent?.trim() ?? "";
  let lang = text("language") || "en";
  const sample = chapters.slice(0, 5).flatMap((c) => c.blocks.map((b) => b.text)).join("").slice(0, 4000);
  const arabic = (sample.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (sample.match(/[A-Za-z]/g) ?? []).length;
  // Many Urdu files are mislabelled: trust the letters.
  if (arabic > latin * 2 && dirOf(lang) === "ltr") lang = "ur";
  if (latin > arabic * 2 && dirOf(lang) === "rtl") lang = "en";

  return {
    title: text("title").slice(0, 300) || "Untitled",
    author: text("creator").slice(0, 200),
    lang,
    dir: dirOf(lang),
    chapters,
    images: [...images.values()],
  };
}
