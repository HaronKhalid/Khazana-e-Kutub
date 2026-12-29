import { langOf, wordAround, type WordLang } from "../lib/dictionary-words";

/** The word or phrase selected in the text, made whole; null when nothing is, or when it is a passage. */
export function selectedWord(flow: HTMLElement | null): { word: string; lang: WordLang } | null {
  const selection = getSelection();
  if (!flow || !selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!flow.contains(range.startContainer)) return null;
  const start = range.startContainer;
  const block = (start instanceof Element ? start : start.parentElement)?.closest<HTMLElement>(".block");
  if (!block) return null;
  // A double tap on the last word of a paragraph can end the selection at the start of the next one.
  const inner = range.cloneRange();
  if (!block.contains(inner.endContainer)) inner.setEnd(block, block.childNodes.length);
  const lead = document.createRange();
  lead.setStart(block, 0);
  lead.setEnd(inner.startContainer, inner.startOffset);
  const from = lead.toString().length;
  const picked = inner.toString();
  if (range.toString().trim().length > picked.trim().length + 1) return null;
  const text = block.textContent ?? "";
  const [a, b] = wordAround(text, from, from + picked.length);
  const word = text.slice(a, b).replace(/\s+/g, " ").trim();
  if (!word || word.length > 60 || word.split(" ").length > 4) return null;
  return { word, lang: langOf(word) };
}
