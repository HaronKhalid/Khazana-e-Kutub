import { useContext, useState } from "preact/hooks";
import { Shell } from "../components/Shell";
import { categoryName, pageText } from "../lib/strings/pages";
import type { Book } from "../lib/types";
import { Logo } from "../ui/Logo";
import { BookTile } from "./BookTile";
import { base, libraryHref, readHref, useShelf, useUiLang } from "./common";
import { inProgress, LatestCard, MoreReading, Removed, type Reading } from "./ContinueReading";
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
  return [...found].sort(([a], [b]) => a.localeCompare(b));
}

function Body({ books }: { books: Book[] }) {
  const lang = useUiLang();
  const t = pageText(lang);
  const shelf = useShelf();
  const opener = useContext(OpenerContext);

  const all: Book[] = [...books, ...(shelf?.own ?? [])];
  const find = (id: string) => all.find((b) => b.id === id);
  const [removed, setRemoved] = useState<Reading | null>(null);
  const [current, ...others] = inProgress(shelf?.reading ?? [], find);
  const mark = shelf?.bookmarks.find((b) => b.snippet && find(b.bookId));
  const marked = mark && { item: mark, book: find(mark.bookId)! };

  return (
    <div class="home">
      <h1 class="visually-hidden">{t("home")}</h1>
      <Removed item={removed} lang={lang} onUndo={() => setRemoved(null)} />
      {(current || marked) && (
        <div class="lead">
          {current && <LatestCard item={current} lang={lang} onRemoved={setRemoved} />}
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
          <MoreReading items={others} lang={lang} onRemoved={setRemoved} />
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
