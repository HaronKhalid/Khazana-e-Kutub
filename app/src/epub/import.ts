/** Opens a file from the reader's own device. Nothing is ever sent anywhere. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { db } from "../lib/store";
import { cleanName, describePdf } from "../pdf/meta";
import { convertEpub } from "./convert";
import { EpubError, type EpubCode } from "./errors";

const MAX_FILE = 80 * 1024 * 1024;
// Scanned books are large, but the whole file is held in memory and in IndexedDB.
const MAX_PDF = 150 * 1024 * 1024;
const MAX_PDF_PAGES = 10_000;

function unzip(buffer: ArrayBuffer): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./unzip.worker.ts", import.meta.url), { type: "module" });
    const done = () => worker.terminate();
    worker.onmessage = (e: MessageEvent<{ files?: Record<string, Uint8Array>; code?: EpubCode }>) => {
      done();
      if (e.data.files) resolve(e.data.files);
      else reject(new EpubError(e.data.code ?? "damaged"));
    };
    worker.onerror = () => {
      done();
      reject(new EpubError("damaged", "worker failed"));
    };
    worker.postMessage(buffer);
  });
}

async function needSpace(bytes: number) {
  const estimate = await navigator.storage?.estimate?.();
  if (estimate?.quota && estimate.quota - (estimate.usage ?? 0) < bytes) {
    throw new DOMException("Not enough space", "QuotaExceededError");
  }
}

/** A PDF is only checked and described here: its pages are shown as they are. */
async function importPdf(id: string, data: ArrayBuffer, file: File) {
  await needSpace(file.size * 1.5);
  // Loaded only now, so that PDF.js is never downloaded for other books.
  const { openPdf } = await import("../pdf/load");
  let pages: number;
  let info: Record<string, unknown>;
  try {
    // The worker takes the buffer it is given, so it gets a copy.
    const { pdf, close } = await openPdf(data.slice(0));
    try {
      pages = pdf.numPages;
      if (pages > MAX_PDF_PAGES) throw new EpubError("too-big");
      await pdf.getPage(1);
      info = await pdf.getMetadata().then((m) => m.info as Record<string, unknown>, () => ({}));
    } finally {
      await close();
    }
  } catch (error) {
    if (error instanceof EpubError) throw error;
    const password = (error as { name?: string })?.name === "PasswordException";
    throw new EpubError(password ? "pdf-password" : "pdf-damaged", String(error));
  }

  const fileName = cleanName(file.name) || "file.pdf";
  await db.transaction("rw", [db.books, db.files], async () => {
    await db.files.put({ bookId: id, data });
    await db.books.put({
      id,
      origin: "device",
      format: "pdf",
      fileName,
      ...describePdf(info, fileName),
      textVersion: id.slice(7, 19),
      addedAt: Date.now(),
      size: file.size,
      // One "chapter" whose length is the page count.
      chapters: [{ id: "pdf", title: fileName, chars: pages }],
    });
  });
}

/** Returns the book id, which is the file's SHA-256, so a file is stored once. */
export async function importFile(file: File): Promise<string> {
  if (file.size > MAX_PDF) throw new EpubError("too-big");
  const data = await file.arrayBuffer();
  const head = new TextDecoder("latin1").decode(new Uint8Array(data, 0, Math.min(1024, data.byteLength)));
  // An EPUB is a zip. A PDF may have a little rubbish before its header.
  const zip = head.startsWith("PK");
  const pdf = !zip && head.includes("%PDF-");
  if (!zip && !pdf) throw new EpubError("damaged");
  if (zip && file.size > MAX_FILE) throw new EpubError("too-big");

  const id = "device:" + bytesToHex(sha256(new Uint8Array(data)));
  if (await db.books.get(id)) return id;

  if (pdf) {
    await importPdf(id, data, file);
    return id;
  }
  await needSpace(file.size * 4);

  // The buffer is copied to the worker, so the original stays here to be stored.
  const book = convertEpub(await unzip(data));
  await db.transaction("rw", [db.books, db.files, db.chapters, db.resources], async () => {
    await db.files.put({ bookId: id, data });
    await db.chapters.bulkPut(book.chapters.map((c) => ({ ...c, bookId: id })));
    await db.resources.bulkPut(
      book.images.map((i) => ({ bookId: id, key: i.key, type: i.type, data: i.data.slice().buffer as ArrayBuffer })),
    );
    await db.books.put({
      id,
      origin: "device",
      format: "epub",
      fileName: cleanName(file.name),
      lang: book.lang,
      dir: book.dir,
      title: book.title,
      author: book.author,
      textVersion: id.slice(7, 19),
      addedAt: Date.now(),
      size: file.size,
      chapters: book.chapters.map((c) => ({
        id: c.id,
        title: c.title,
        chars: c.blocks.reduce((sum, b) => sum + b.text.length, 0),
      })),
    });
  });
  return id;
}
