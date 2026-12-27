/**
 * PDF.js, set up for hostile files. Only imported when a PDF is added or opened.
 *
 * - No PDF scripting: the sandbox that would run it is never loaded, and no
 *   annotation layer is built, so forms and links in the file do nothing.
 * - The character maps, standard fonts and image decoders are copies served by
 *   this site, so no request ever goes anywhere else. They are fetched by the
 *   page (not the worker), where `connect-src 'self'` applies.
 * - The legacy build carries polyfills for phones whose browsers are not new.
 */
import { getDocument, PDFWorker, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import PdfJsWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker";

const assets = import.meta.glob(
  [
    "/node_modules/pdfjs-dist/cmaps/*.bcmap",
    "/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}",
    "/node_modules/pdfjs-dist/wasm/{jbig2,openjpeg}.wasm",
  ],
  { query: "?url", import: "default", eager: true },
) as Record<string, string>;

const byName = new Map(Object.entries(assets).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1), url]));

/** Answers PDF.js's requests for its own data files, from a fixed list. */
class LocalData {
  async fetch({ filename }: { filename: string }) {
    const url = byName.get(filename);
    if (!url) throw new Error(`No local copy of ${filename}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} for ${filename}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}

export type OpenPdf = { pdf: PDFDocumentProxy; close: () => Promise<void> };

/** `data` is handed to the worker and cannot be used again by the caller. */
export async function openPdf(data: ArrayBuffer): Promise<OpenPdf> {
  const port = new PdfJsWorker();
  const worker = PDFWorker.create({ port });
  const task = getDocument({
    data,
    worker,
    BinaryDataFactory: LocalData,
    useWorkerFetch: false,
    cMapPacked: true,
    // Our own copies of the standard fonts, so pages look the same on every device.
    useSystemFonts: false,
    enableXfa: false,
    // A single picture larger than this is left out instead of exhausting the phone's memory.
    maxImageSize: 40_000_000,
  });
  const close = async () => {
    await task.destroy().catch(() => {});
    worker.destroy();
    port.terminate();
  };
  try {
    return { pdf: await task.promise, close };
  } catch (error) {
    await close();
    throw error;
  }
}
