import { useEffect, useState } from "preact/hooks";
import { setUiLang, translator, uiLang, type Key } from "../lib/i18n";
import { allPositions, db, deleteDeviceBook, type DeviceBook } from "../lib/store";
import type { Book, Position } from "../lib/types";
import { base } from "./content";
import { Nuqta } from "./icons";
import { Sheet } from "./Sheet";

const href = (id: string) => `${base}read/?b=${encodeURIComponent(id)}`;

export function Home({ books }: { books: Book[] }) {
  const [lang, setLang] = useState(uiLang);
  const t = translator(lang);
  const [own, setOwn] = useState<DeviceBook[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Key | null>(null);
  const [over, setOver] = useState(false);
  const [deleting, setDeleting] = useState<DeviceBook | null>(null);

  const reload = async () => {
    setOwn(await db.books.orderBy("addedAt").reverse().toArray().catch(() => []));
    setPositions(await allPositions());
  };
  useEffect(() => {
    void reload();
    // Coming back with the browser's Back button must show fresh positions.
    const onShow = () => void reload();
    addEventListener("pageshow", onShow);
    return () => removeEventListener("pageshow", onShow);
  }, []);

  const all: Book[] = [...books, ...own];
  const current = positions.map((p) => ({ p, book: all.find((b) => b.id === p.bookId) })).find((x) => x.book);

  const open = async (file?: File) => {
    if (!file || busy) return;
    setError(null);
    setBusy(true);
    try {
      // Loaded only when a file is opened, to keep the first visit light.
      const { importFile } = await import("../epub/import");
      location.href = href(await importFile(file));
    } catch (e) {
      console.error(e);
      const { errorKey } = await import("../epub/errors");
      setError(errorKey(e));
      setBusy(false);
    }
  };

  const remove = async (alsoMarks: boolean) => {
    await deleteDeviceBook(deleting!.id, alsoMarks);
    setDeleting(null);
    await reload();
  };

  const row = (book: Book) => {
    const position = positions.find((p) => p.bookId === book.id);
    return (
      <a class="row" href={href(book.id)}>
        <p class="book-title"><bdi lang={book.lang}>{book.title}</bdi></p>
        <p class="book-meta">
          <bdi lang={book.lang}>{book.author}</bdi>
          {position && `${book.author ? " · " : ""}${Math.round(position.fraction * 100)}%`}
          {book.sample && ` · ${t("sample")}`}
        </p>
      </a>
    );
  };

  return (
    <div
      class="home"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer?.files[0]); }}
    >
      <header>
        <h1><Nuqta />{t("appName")}</h1>
        <button
          lang={lang === "en" ? "ur" : "en"}
          onClick={() => { const next = lang === "en" ? "ur" : "en"; setUiLang(next); setLang(next); }}
        >
          {t("interfaceLanguage")}
        </button>
      </header>

      {current && (
        <section class="continue">
          <h2>{t("continueReading")}</h2>
          <p class="book-title"><bdi lang={current.book!.lang}>{current.book!.title}</bdi></p>
          <p class="book-meta">{Math.round(current.p.fraction * 100)}%</p>
          <a class="button primary" href={href(current.book!.id)}>{t("resume")}</a>
        </section>
      )}

      <section>
        <h2>{t("library")}</h2>
        <ul class="shelf">{books.map((book) => <li key={book.id}>{row(book)}</li>)}</ul>
      </section>

      <section>
        <h2>{t("myBooks")}</h2>
        {own.length === 0 ? <p class="note">{t("noOwn")}</p> : (
          <ul class="shelf">
            {own.map((book) => (
              <li key={book.id}>
                {row(book)}
                <button onClick={() => setDeleting(book)}>{t("remove")}</button>
              </li>
            ))}
          </ul>
        )}
        <div class={over ? "drop over" : "drop"}>
          <label class="button primary">
            {t("openOwn")}
            <input
              class="visually-hidden" type="file" accept=".epub,application/epub+zip" disabled={busy}
              onChange={(e) => { void open(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }}
            />
          </label>
          <p class="note">{t("dropHint")}</p>
          <p class="note">{t("privacy")}</p>
          <div role="status">{busy && <p>{t("opening")}</p>}</div>
          {error && <p class="error" role="alert">{t(error)}</p>}
        </div>
      </section>

      {deleting && (
        <Sheet label={t("removeAsk")} closeLabel={t("close")} onClose={() => setDeleting(null)}>
          <p class="book-title" lang={deleting.lang} dir="auto">{deleting.title}</p>
          <p><button onClick={() => void remove(false)}>{t("removeBookOnly")}</button></p>
          <p><button onClick={() => void remove(true)}>{t("removeAll")}</button></p>
          <p><button class="primary" onClick={() => setDeleting(null)}>{t("cancel")}</button></p>
        </Sheet>
      )}
    </div>
  );
}
