import { useContext } from "preact/hooks";
import { Shell } from "../components/Shell";
import { categoryName, pageText, percent } from "../lib/strings/pages";
import type { Book, Bookmark, Position } from "../lib/types";
import { Cover } from "../ui/Cover";
import { Logo } from "../ui/Logo";
import { BookTile } from "./BookTile";
import { base, chapterNumber, libraryHref, readHref, useShelf, useUiLang } from "./common";
import { BookIcon, RibbonIcon, UploadIcon } from "./icons";
import { OpenerContext } from "./opener";
import { SearchField } from "./SearchField";

/** One shelf for each book's first category, in the order the categories are named. */
export function shelves(books: Book[]) {
  const found = new Map<string, Book[]>();
  for (const book of books) {
    const category = book.categories?.[0] ?? "other";
    found.set(category, [...(found.get(category) ?? []), book]);
  }
  // Sample text goes last.
  return [...found].sort(([a], [b]) => Number(a === "sample") - Number(b === "sample") || a.localeCompare(b));
}

function Body({ books }: { books: Book[] }) {
  const lang = useUiLang();
  const t = pageText(lang);
  const shelf = useShelf();
  const opener = useContext(OpenerContext);

  const all: Book[] = [...books, ...(shelf?.own ?? [])];
  const find = (id: string) => all.find((b) => b.id === id);
  const latest = <T extends Position | Bookmark>(list: T[] = []) => {
    for (const item of list) {
      const book = find(item.bookId);
      if (book) return { item, book };
    }
  };
  const current = latest(shelf?.positions);
  const marked = latest(shelf?.bookmarks.filter((b) => b.snippet));
  const chapter = current && chapterNumber(current.book, current.item.chapterId);

  return (
    <div class="home">
      <h1 class="visually-hidden">{t("home")}</h1>
      {(current || marked) && (
        <div class="lead">
          {current && (
            <section class="continue">
              <Cover title={current.book.title} author={current.book.author} lang={current.book.lang} />
              <div class="continue-head">
                <h2>{t("continueReading")}</h2>
                <p class="continue-title"><bdi lang={current.book.lang}>{current.book.title}</bdi></p>
                <p class="meta">
                  {chapter && `${t("chapter", { n: chapter })}${lang === "ur" ? "، " : ", "}`}
                  {percent(lang, current.item.fraction)}
                </p>
                <span class="bar-line" aria-hidden="true">
                  <span style={{ width: `${current.item.fraction * 100}%` }} />
                </span>
              </div>
              <div class="continue-body">
                {current.item.snippet && (
                  <p class="passage" lang={current.book.lang} dir={current.book.dir}>{current.item.snippet.trim()}…</p>
                )}
                <a class="button primary" href={readHref(current.book.id)}>{t("resumeHere")}</a>
              </div>
            </section>
          )}
          {marked && (
            <a class="marked" href={readHref(marked.book.id)}>
              <Logo size={150} />
              <span class="marked-head"><RibbonIcon />{t("fromBookmarks")}</span>
              <span class="passage" lang={marked.book.lang} dir={marked.book.dir}>{marked.item.snippet.trim()}…</span>
              <span class="marked-by">
                <bdi lang={marked.book.lang}>{marked.book.title}</bdi>
                {marked.book.author && <> · <bdi lang={marked.book.lang}>{marked.book.author}</bdi></>}
              </span>
            </a>
          )}
        </div>
      )}

      <SearchField lang={lang} class="phone-only" />

      {shelves(books).map(([category, list]) => (
        <section class="shelf-section" key={category}>
          <div class="shelf-head">
            <h2>{categoryName(lang, category)}</h2>
            <a href={libraryHref(`?category=${encodeURIComponent(category)}`)}>
              {t("seeAll")}
              <span class="visually-hidden"> {categoryName(lang, category)}</span>
            </a>
          </div>
          <ul class="row-shelf">
            {list.map((book) => <li key={book.id}><BookTile book={book} lang={lang} /></li>)}
          </ul>
        </section>
      ))}

      <div class="home-more">
        <button class="button phone-only" onClick={opener.pick} disabled={!!opener.busy}>
          <UploadIcon />
          {t("openOwn")}
        </button>
        <a class="button phone-only" href={`${base}contribute/`}><BookIcon />{t("addBookLong")}</a>
      </div>
    </div>
  );
}

export const Home = ({ books }: { books: Book[] }) => (
  <Shell current="home">
    <Body books={books} />
  </Shell>
);
