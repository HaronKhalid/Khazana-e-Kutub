/** Opens a file from the reader's own device. Nothing is ever sent anywhere. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { db } from "../lib/store";
import { convertEpub } from "./convert";
import { EpubError, type EpubCode } from "./errors";

const MAX_FILE = 80 * 1024 * 1024;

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

/** Returns the book id, which is the file's SHA-256, so a file is stored once. */
export async function importFile(file: File): Promise<string> {
  if (file.size > MAX_FILE) throw new EpubError("too-big");
  const data = await file.arrayBuffer();
  const head = new Uint8Array(data, 0, Math.min(4, data.byteLength));
  if (String.fromCharCode(...head) === "%PDF") throw new EpubError("pdf");
  if (head[0] !== 0x50 || head[1] !== 0x4b) throw new EpubError("damaged");

  const id = "device:" + bytesToHex(sha256(new Uint8Array(data)));
  if (await db.books.get(id)) return id;

  const estimate = await navigator.storage?.estimate?.();
  if (estimate?.quota && estimate.quota - (estimate.usage ?? 0) < file.size * 4) {
    throw new DOMException("Not enough space", "QuotaExceededError");
  }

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
