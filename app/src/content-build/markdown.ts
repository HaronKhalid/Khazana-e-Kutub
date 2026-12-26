/**
 * Chapter Markdown -> internal blocks. Only paragraphs, headings, emphasis,
 * quotes, verse, footnotes and scene breaks. All other markup is escaped.
 */
import type { Block, Chapter } from "../lib/types";

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function inline(source: string, notes: string[] = []): { html: string; text: string } {
  let html = "";
  let text = "";
  const tokens = source.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\[\^[^\]]+\])/);
  for (const token of tokens) {
    let m: RegExpExecArray | null;
    if ((m = /^\*\*([^*]+)\*\*$/.exec(token))) {
      html += `<strong>${escapeHtml(m[1]!)}</strong>`;
      text += m[1];
    } else if ((m = /^\*([^*]+)\*$/.exec(token))) {
      html += `<em>${escapeHtml(m[1]!)}</em>`;
      text += m[1];
    } else if ((m = /^\[\^([^\]]+)\]$/.exec(token))) {
      let n = notes.indexOf(m[1]!);
      if (n === -1) n = notes.push(m[1]!) - 1;
      html += `<sup>${n + 1}</sup>`;
      text += String(n + 1);
    } else {
      html += escapeHtml(token);
      text += token;
    }
  }
  return { html, text };
}

export function parseChapter(id: string, source: string): Chapter {
  const normalised = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const front = /^---\n([\s\S]*?)\n---\n/.exec(normalised);
  if (!front) throw new Error(`${id}: missing front matter`);
  const title = /^title:\s*(.+)$/m.exec(front[1]!)?.[1]?.trim().replace(/^["']|["']$/g, "");
  if (!title) throw new Error(`${id}: missing title`);

  const body = normalised.slice(front[0].length);
  const definitions = new Map<string, string>();
  const rest = body.replace(/^\[\^([^\]]+)\]:\s*(.+)$/gm, (_, key: string, note: string) => {
    definitions.set(key, note.trim());
    return "";
  });

  const notes: string[] = [];
  const blocks: Block[] = [];
  const chunks = rest.match(/^:::verse\n[\s\S]*?\n:::$|(?:^(?!:::verse).*\S.*\n?)+/gm) ?? [];
  for (const chunk of chunks) {
    const c = chunk.trim();
    let m: RegExpExecArray | null;
    if ((m = /^:::verse\n([\s\S]*?)\n:::$/.exec(c))) {
      const lines = m[1]!.split("\n").map((l) => inline(l.trim(), notes));
      blocks.push({
        type: "verse",
        html: lines.map((l) => l.html).join("<br>\n"),
        text: lines.map((l) => l.text).join("\n"),
      });
    } else if (/^(\*\s*\*\s*\*|---)$/.test(c)) {
      blocks.push({ type: "break", html: "", text: "" });
    } else if ((m = /^#{1,4}\s+(.+)$/.exec(c))) {
      blocks.push({ type: "h", ...inline(m[1]!, notes) });
    } else if (c.startsWith(">")) {
      blocks.push({ type: "quote", ...inline(c.replace(/^>\s?/gm, "").replace(/\n/g, " "), notes) });
    } else {
      blocks.push({ type: "p", ...inline(c.replace(/\n/g, " "), notes) });
    }
  }
  notes.forEach((key, i) => {
    const note = inline(definitions.get(key) ?? "");
    blocks.push({ type: "note", html: `<sup>${i + 1}</sup> ${note.html}`, text: `${i + 1} ${note.text}` });
  });
  return { id, title, blocks };
}
