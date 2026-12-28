/** The books in progress: the newest large, the others as compact cards. */
import { hideFromList, showOnList, untouched } from "../lib/continue";
import type { UiLang } from "../lib/i18n";
import { pageText, percent } from "../lib/strings/pages";
import type { Book, Position } from "../lib/types";
import { Cover } from "../ui/Cover";
import { chapterNumber, readHref, shelfChanged } from "./common";
import { CloseIcon } from "./icons";

export type Reading = { book: Book; position: Position };

/** Listed positions joined to their books. A book that is gone, or not yet started, is left out. */
export const inProgress = (positions: Position[], find: (id: string) => Book | undefined): Reading[] =>
  positions.flatMap((position) => {
    const book = find(position.bookId);
    return book && !untouched(position, book) ? [{ book, position }] : [];
  });

/** "Chapter 3, 40%", or for a PDF "Page 12, 40%". */
export function whereText(lang: UiLang, { book, position }: Reading) {
  const t = pageText(lang);
  const chapter = chapterNumber(book, position.chapterId);
  const where = position.chapterId === "pdf" ? t("pageNumber", { n: position.block + 1 }) : chapter && t("chapter", { n: chapter });
  return `${where ? `${where}${lang === "ur" ? "، " : ", "}` : ""}${percent(lang, position.fraction)}`;
}

const Bar = ({ fraction }: { fraction: number }) => (
  <span class="bar-line" aria-hidden="true">
    <span style={{ width: `${fraction * 100}%` }} />
  </span>
);

function Unlist({ item, lang, onRemoved }: { item: Reading; lang: UiLang; onRemoved: (item: Reading) => void }) {
  return (
    <button
      class="icon unlist" aria-label={`${pageText(lang)("unlist")}: ${item.book.title}`} title={pageText(lang)("unlist")}
      onClick={() => {
        hideFromList(item.book.id);
        onRemoved(item);
        shelfChanged();
      }}
    >
      <CloseIcon />
    </button>
  );
}

type Props = { item: Reading; lang: UiLang; onRemoved: (item: Reading) => void };

export function LatestCard({ item, lang, onRemoved }: Props) {
  const t = pageText(lang);
  const { book, position } = item;
  return (
    <section class="continue" data-book={book.id}>
      <a class="continue-cover" href={readHref(book.id)} tabIndex={-1} aria-hidden="true">
        <Cover title={book.title} author={book.author} lang={book.lang} />
      </a>
      <div class="continue-head">
        <h2>{t("continueReading")}</h2>
        <p class="continue-title"><bdi lang={book.lang}>{book.title}</bdi></p>
        <p class="meta">{whereText(lang, item)}</p>
        <Bar fraction={position.fraction} />
      </div>
      <div class="continue-body">
        {position.snippet && <p class="passage" lang={book.lang} dir={book.dir}>{position.snippet.trim()}…</p>}
        <a class="button primary" href={readHref(book.id)}>{t("resumeHere")}</a>
      </div>
      <Unlist item={item} lang={lang} onRemoved={onRemoved} />
    </section>
  );
}

export function MoreReading({ items, lang, onRemoved }: { items: Reading[]; lang: UiLang; onRemoved: (item: Reading) => void }) {
  if (!items.length) return null;
  return (
    <section class="more-reading">
      <h2>{pageText(lang)("moreReading")}</h2>
      <ul class="resume-row">
        {items.map((item) => (
          <li key={item.book.id} data-book={item.book.id}>
            <a href={readHref(item.book.id)}>
              <Cover title={item.book.title} author={item.book.author} lang={item.book.lang} />
              <span class="resume-text">
                <bdi class="resume-title" lang={item.book.lang}>{item.book.title}</bdi>
                <span class="meta">{whereText(lang, item)}</span>
                <Bar fraction={item.position.fraction} />
              </span>
            </a>
            <Unlist item={item} lang={lang} onRemoved={onRemoved} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Said after a book is taken off the list, with the way back. */
export function Removed({ item, lang, onUndo }: { item: Reading | null; lang: UiLang; onUndo: () => void }) {
  const t = pageText(lang);
  return (
    <div role="status">
      {item && (
        <p class="removed">
          <span>{t("unlisted")}</span>
          <button
            class="text-button"
            onClick={() => {
              showOnList(item.book.id);
              onUndo();
              shelfChanged();
            }}
          >
            {t("undo")}
          </button>
        </p>
      )}
    </div>
  );
}
