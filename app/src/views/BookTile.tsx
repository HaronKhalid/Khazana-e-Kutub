import type { UiLang } from "../lib/i18n";
import { pageText } from "../lib/strings/pages";
import type { Book } from "../lib/types";
import { Cover } from "../ui/Cover";
import { bookHref } from "./common";

export function BookTile({ book, lang }: { book: Book; lang: UiLang }) {
  return (
    <a class="tile" href={bookHref(book.id)}>
      <Cover title={book.title} author={book.author} lang={book.lang} />
      <span class="tile-title"><bdi lang={book.lang}>{book.title}</bdi></span>
      <span class="tile-author"><bdi lang={book.lang}>{book.author}</bdi></span>
      {book.sample && <span class="tile-author">{pageText(lang)("sample")}</span>}
    </a>
  );
}
