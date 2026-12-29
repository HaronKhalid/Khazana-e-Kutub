/**
 * A cover made from type and one of six drawings, in one of eight colours.
 * The same book always gets the same cover. The spine is on the binding side:
 * right for Urdu, left for English.
 */
import { dirOf } from "../lib/types";

export const DRAWINGS = ["pages", "moon", "feathers", "stars", "arches", "sunrise"] as const;

/** Fixed colours: a cover looks the same in every theme. */
export const COLOURS = [
  { name: "navy", back: "#102645", art: "#C9992F", ink: "#F4EDDC" },
  { name: "cream", back: "#F1E1C1", art: "#BF8A22", ink: "#15202F" },
  { name: "maroon", back: "#6B2A2E", art: "#D4A03F", ink: "#F6E9D0" },
  { name: "green", back: "#23473C", art: "#8FB08A", ink: "#F4EDDC" },
  { name: "mustard", back: "#D4A03F", art: "#17223B", ink: "#17223B" },
  { name: "slate", back: "#8BA1B5", art: "#F4E9D2", ink: "#0F1F36" },
  { name: "terracotta", back: "#A95436", art: "#4A1F1F", ink: "#FFF3E2" },
  { name: "plum", back: "#402E4D", art: "#C99BA8", ink: "#F6E9EE" },
] as const;

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  // Mix the bits, so that similar titles do not get similar covers.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function coverLook(title: string, author: string, lang: string) {
  const h = hash(`${title}\n${author}\n${lang}`);
  return { drawing: DRAWINGS[h % DRAWINGS.length]!, colour: COLOURS[(h >>> 8) % COLOURS.length]! };
}

const star = (x: number, y: number) =>
  Array.from({ length: 16 }, (_, i) => {
    const r = i % 2 ? 9 : 17;
    const a = (i * Math.PI) / 8;
    return `${i ? "L" : "M"}${(x + r * Math.cos(a)).toFixed(1)} ${(y + r * Math.sin(a)).toFixed(1)}`;
  }).join("") + "Z";

const starBand = (top: number) => {
  let d = "";
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 6; col++) d += star(col * 40 + (row ? 20 : 0), top + row * 34);
  }
  return d;
};

const scales = () => {
  let d = "";
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 6; col++) {
      const x = col * 40 + (row % 2 ? 20 : 0);
      const y = 175 + row * 18;
      for (const r of [20, 13, 6]) d += `M${x - r} ${y}a${r} ${r} 0 0 1 ${2 * r} 0`;
    }
  }
  return d;
};

const rays = () =>
  Array.from({ length: 11 }, (_, i) => {
    const a = Math.PI + ((i + 0.5) * Math.PI) / 11;
    const p = (r: number, turn: number) => `${(100 + r * Math.cos(a + turn)).toFixed(1)} ${(300 + r * Math.sin(a + turn)).toFixed(1)}`;
    return `M${p(48, -0.035)}L${p(170, -0.045)}L${p(170, 0.045)}L${p(48, 0.035)}Z`;
  }).join("");

const PATHS = { feathers: scales(), stars: starBand(6) + starBand(260), sunrise: rays() };

function Drawing({ kind, art }: { kind: (typeof DRAWINGS)[number]; art: string }) {
  const line = { fill: "none", stroke: art, "stroke-width": 1.6 };
  const solid = { fill: art, stroke: "none" };
  return (
    <svg class="cover-art" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {kind === "pages" && (
        <path
          {...solid}
          d="M0 196C80 196 150 232 195 298C130 250 70 228 0 226ZM0 236C70 238 130 260 180 300C120 278 60 264 0 262ZM0 272C50 274 100 284 140 300H0Z"
        />
      )}
      {kind === "moon" && (
        <>
          <circle {...solid} cx="112" cy="72" r="40" />
          <path {...line} stroke-width={3} d="M58 130h112M70 141h96M92 152h88M36 163h104" />
        </>
      )}
      {kind === "feathers" && <path {...line} d={PATHS.feathers} />}
      {kind === "stars" && <path {...line} d={PATHS.stars} />}
      {kind === "arches" && (
        <path
          {...line}
          d="M22 300V122C22 92 66 82 100 54C134 82 178 92 178 122V300M32 300V127C32 101 70 92 100 68C130 92 168 101 168 127V300"
        />
      )}
      {kind === "sunrise" && (
        <>
          <path {...solid} d={PATHS.sunrise} />
          <path {...solid} d="M66 300a34 34 0 0 1 68 0Z" />
        </>
      )}
    </svg>
  );
}

/**
 * About how wide the longest word is, in ems of the cover's bold serif or of
 * Nastaliq. The title is sized from it so that no word is ever broken in two.
 */
export function longestWord(title: string, rtl: boolean): number {
  const width = (char: string) => {
    if (/\p{M}/u.test(char)) return 0;
    if (rtl) return 0.5;
    if (/[MWm]/.test(char)) return 1;
    if (/[fijlrtI.,:;'’!()]/.test(char)) return 0.44;
    if (/[\p{Lu}w]/u.test(char)) return 0.84;
    return 0.66;
  };
  return Math.max(1, ...title.split(/[\s-]+/).map((word) => [...word].reduce((sum, c) => sum + width(c), 0)));
}

/** Decorative: whatever shows a cover also says the title as text, or passes `label`. */
export function Cover(props: { title: string; author: string; lang: string; label?: string }) {
  const { drawing, colour } = coverLook(props.title, props.author, props.lang);
  const rtl = dirOf(props.lang) === "rtl";
  return (
    <span
      class={`cover cover-${drawing}${props.title.length > 28 ? " cover-long" : ""}`}
      data-spine={rtl ? "right" : "left"}
      data-colour={colour.name}
      style={{ backgroundColor: colour.back, color: colour.ink, "--word": longestWord(props.title, rtl).toFixed(2) }}
      {...(props.label ? { role: "img", "aria-label": props.label } : { "aria-hidden": "true" })}
    >
      <Drawing kind={drawing} art={colour.art} />
      <span class="cover-text" lang={props.lang} dir={rtl ? "rtl" : "ltr"}>
        <span class="cover-title">{props.title}</span>
        <span class="cover-author">{props.author}</span>
      </span>
    </span>
  );
}
