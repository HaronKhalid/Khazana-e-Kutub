/**
 * Getting a reading font ready. Bundled fonts are downloaded when first chosen;
 * a reader's own font is read from this device and never leaves it.
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { RUNTIME_CACHE } from "../pwa/names";
import { fontOf, JAMEEL, OWN_FONT, ownFamily, type Script, type Type } from "./settings";
import { db } from "./store";
import type { OwnFont } from "./types";

const SAMPLE = { ur: "اردو متن ہے ٹڈڑے", en: "Sample text" };
export const MAX_FONT_BYTES = 30 * 1024 * 1024;

// ---------- Jameel Noori Nastaleeq, only if the device has it ----------

const JAMEEL_NAMES = ["Jameel Noori Nastaleeq", "Jameel Noori Nastaleeq Regular", "JameelNooriNastaleeq", "Jameel Noori Nastaleeq Kasheeda"];
let jameel: Promise<boolean> | undefined;

/** Its licence does not let us send it to anyone, so it is only ever the device's own copy. */
export function hasJameel(): Promise<boolean> {
  return (jameel ??= (async () => {
    const source = JAMEEL_NAMES.map((name) => `local("${name}")`).join(", ");
    const face = new FontFace(JAMEEL.family.replaceAll('"', ""), source);
    await face.load();
    document.fonts.add(face);
    return true;
  })().catch(() => false));
}

// ---------- Fonts the reader added ----------

export class FontError extends Error {
  constructor(public code: "type" | "big" | "bad" | "full") {
    super(code);
  }
}

const registered = new Map<string, Promise<FontFace>>();

function register(font: OwnFont) {
  let face = registered.get(font.id);
  if (!face) {
    face = new FontFace(ownFamily(font.id).replaceAll('"', ""), font.data).load().then((loaded) => {
      document.fonts.add(loaded);
      return loaded;
    });
    registered.set(font.id, face);
    face.catch(() => registered.delete(font.id));
  }
  return face;
}

export const listOwnFonts = () => db.fonts.toArray().then((list) => list.sort((a, b) => a.addedAt - b.addedAt));

/** TrueType, OpenType, WOFF and WOFF2 each start with their own four bytes. */
export function looksLikeFont(data: ArrayBuffer) {
  if (data.byteLength < 100) return false;
  const tag = String.fromCharCode(...new Uint8Array(data, 0, 4));
  return ["\0\u0001\0\0", "OTTO", "true", "wOFF", "wOF2"].includes(tag);
}

export async function addOwnFont(file: File): Promise<OwnFont> {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new FontError("type");
  if (file.size > MAX_FONT_BYTES) throw new FontError("big");
  const data = await file.arrayBuffer().catch(() => {
    throw new FontError("bad");
  });
  if (!looksLikeFont(data)) throw new FontError("bad");
  const font: OwnFont = {
    id: "own:" + bytesToHex(sha256(new Uint8Array(data))).slice(0, 16),
    name: file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Font",
    data,
    addedAt: Date.now(),
  };
  // The browser checks the whole file here, so a damaged one is never stored.
  await register(font).catch(() => {
    throw new FontError("bad");
  });
  await db.fonts.put(font).catch(() => {
    throw new FontError("full");
  });
  return font;
}

export async function removeOwnFont(id: string) {
  await db.fonts.delete(id);
  const face = await registered.get(id)?.catch(() => undefined);
  if (face) document.fonts.delete(face);
  registered.delete(id);
}

// ---------- Before the pages are measured ----------

/** Resolves when the chosen font can be drawn, or cannot be had at all. */
export async function ensureFont(type: Type, script: Script): Promise<void> {
  try {
    if (OWN_FONT.test(type.font)) {
      const font = registered.has(type.font) ? undefined : await db.fonts.get(type.font);
      await (font ? register(font) : registered.get(type.font));
      return;
    }
    if (type.font === JAMEEL.id) return void (await hasJameel());
    const { family } = fontOf(type, script);
    await Promise.all(["400", "700"].map((weight) => document.fonts.load(`${weight} ${type.size}px ${family}`, SAMPLE[script])));
    void keepOffline(family).catch(() => {});
  } catch {
    /* the usual face is shown instead */
  }
}

/**
 * A chosen font must still be there without a network, including one fetched
 * before the service worker had taken charge of the page.
 */
async function keepOffline(family: string) {
  if (!("caches" in self) || !navigator.serviceWorker?.controller) await navigator.serviceWorker?.ready;
  if (!("caches" in self)) return;
  const name = family.replaceAll('"', "");
  const urls: string[] = [];
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule) || rule.style.getPropertyValue("font-family").replaceAll('"', "") !== name) continue;
      const url = /url\("?([^")]+-(?:arabic|latin)-[^")]+\.woff2)"?\)/.exec(rule.style.getPropertyValue("src"))?.[1];
      if (url) urls.push(new URL(url, sheet.href ?? location.href).href);
    }
  }
  const cache = await caches.open(RUNTIME_CACHE);
  for (const url of urls) if (!(await caches.match(url, { ignoreVary: true }))) await cache.add(url);
}
