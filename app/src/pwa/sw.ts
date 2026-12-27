/**
 * The service worker. It keeps one copy of the app per version, serves saved
 * books when there is no network, and never takes over from an older version
 * until the reader says so.
 */
import { BOOKS_CACHE, RUNTIME_CACHE, SHELL_PREFIX } from "./names";

type Entry = { url: string; revision: string | null };
type Waiting = Event & { waitUntil(work: Promise<unknown>): void };
type Fetching = Waiting & { request: Request; respondWith(response: Promise<Response>): void };

const worker = self as unknown as {
  __WB_MANIFEST: Entry[];
  registration: { scope: string };
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: "install" | "activate", listener: (event: Waiting) => void): void;
  addEventListener(type: "fetch", listener: (event: Fetching) => void): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
};

const manifest = (self as unknown as { __WB_MANIFEST: Entry[] }).__WB_MANIFEST;
const scope = worker.registration.scope;
const root = new URL(scope).pathname;
const MATCH = { ignoreVary: true };

/** Address without query or fragment → the key it is cached under. */
const keys = new Map<string, string>();
const files: { key: string; url: string; fixed: boolean }[] = [];
for (const { url, revision } of manifest) {
  const address = new URL(url, scope).href;
  const key = revision ? `${address}?__rev=${revision}` : address;
  files.push({ key, url: address, fixed: !revision });
  keys.set(address, key);
  // The home page is listed as the folder and read/index.html as "read":
  // either spelling, with or without the slash, gets the same page.
  if (address.endsWith("/")) keys.set(address.slice(0, -1), key);
  else if (address.endsWith("/index.html")) {
    const folder = address.slice(0, -"index.html".length);
    keys.set(folder, key);
    keys.set(folder.slice(0, -1), key);
  } else if (!address.slice(address.lastIndexOf("/")).includes(".")) keys.set(`${address}/`, key);
}

const hash = (text: string) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
const SHELL = SHELL_PREFIX + hash(files.map((f) => f.key).sort().join("|"));

async function install() {
  const cache = await caches.open(SHELL);
  await Promise.all(
    files.map(async ({ key, url, fixed }) => {
      if (await cache.match(key, MATCH)) return;
      // Unchanged since the last version: copy it instead of downloading again.
      const old = await caches.match(key, MATCH);
      if (old) return cache.put(key, old);
      const response = await fetch(url, { cache: fixed ? "default" : "reload" });
      if (!response.ok) throw new Error(`${response.status} for ${url}`);
      // A redirected response may not answer a page load, so store a plain copy.
      await cache.put(key, response.redirected ? new Response(response.body, response) : response);
    }),
  );
}

/** Keeps this version and the one before it, which another open tab may still be using. */
async function activate() {
  const older = (await caches.keys()).filter((name) => name.startsWith(SHELL_PREFIX) && name !== SHELL);
  await Promise.all(older.slice(0, -1).map((name) => caches.delete(name)));
  await worker.clients.claim();
}

worker.addEventListener("install", (event) => event.waitUntil(install()));
worker.addEventListener("activate", (event) => event.waitUntil(activate()));
worker.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") void worker.skipWaiting();
});

type Contents = { textVersion: string; chapters: { id: string }[] };

/**
 * A saved book was corrected: fetch every chapter again before replacing its
 * book.json, so the saved copy is never a list of chapters it does not have.
 */
async function refreshBook(books: Cache, address: string, saved: Response, fresh: Response) {
  const stamp = (book: Contents) => JSON.stringify([book.textVersion, book.chapters.map((c) => c.id)]);
  const next = (await fresh.clone().json()) as Contents;
  if (stamp((await saved.json()) as Contents) === stamp(next)) return;
  const chapters = await Promise.all(
    next.chapters.map(async ({ id }) => {
      const url = new URL(`${id}.json`, address).href;
      const response = await fetch(url, { cache: "no-cache" });
      if (!response.ok) throw new Error(`${response.status} for ${url}`);
      return [url, response] as const;
    }),
  );
  for (const [url, response] of chapters) await books.put(url, response);
  await books.put(address, fresh);
}

/** A saved book: fresh text when the network answers quickly, the saved copy otherwise. */
async function bookData(event: Fetching, address: string): Promise<Response> {
  const { request } = event;
  const books = await caches.open(BOOKS_CACHE);
  const saved = await books.match(address, MATCH);
  if (!saved) return fetch(request);
  try {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 3000);
    const response = await fetch(request, { signal: abort.signal, cache: "no-cache" });
    clearTimeout(timer);
    if (!response.ok) return saved;
    const copy = response.clone();
    const store = address.endsWith("/book.json")
      ? refreshBook(books, address, saved.clone(), copy)
      : books.put(address, copy);
    // If it cannot all be stored, the old copy stays as it was.
    event.waitUntil(store.catch(() => {}));
    return response;
  } catch {
    return saved;
  }
}

async function fromShell(key: string, request: Request): Promise<Response> {
  const cache = await caches.open(SHELL);
  return (await cache.match(key, MATCH)) ?? fetch(request);
}

/** Files that are safe to keep once seen: their names change when they do, or they never do. */
const keepable = (path: string) => path.startsWith(`${root}_astro/`) || /\.(woff2|wasm|bcmap|pfb|ttf)$/.test(path);

async function other(request: Request, address: string, path: string): Promise<Response> {
  const page = request.mode === "navigate";
  if (!page && keepable(path)) {
    const found = await caches.match(address, MATCH);
    if (found) return found;
  }
  try {
    const response = await fetch(request);
    if (response.status === 200 && !page && keepable(path)) {
      const copy = response.clone();
      await caches.open(RUNTIME_CACHE).then((cache) => cache.put(address, copy)).catch(() => {});
    }
    return response;
  } catch (error) {
    const found = await caches.match(address, MATCH);
    if (found) return found;
    // An unknown page with no network: the home page is better than a browser error.
    const home = page ? keys.get(scope) : undefined;
    if (home) return Response.redirect(scope, 302);
    throw error;
  }
}

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || !request.url.startsWith(scope) || request.headers.has("range")) return;
  // The query (which book, which place) does not change which file is served.
  const address = url.origin + url.pathname;
  const key = keys.get(address);
  if (key) return event.respondWith(fromShell(key, request));
  if (url.pathname.startsWith(`${root}data/`)) return event.respondWith(bookData(event, address));
  event.respondWith(other(request, address, url.pathname));
});
