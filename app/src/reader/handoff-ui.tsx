import qrcode from "qrcode-generator";
import type { UiLang } from "../lib/i18n";
import { percentText, readerStrings } from "../lib/strings/reader";
import type { Book } from "../lib/types";
import type { Place } from "./handoff";

/** Drawn here, on this device. Always black on white, so any camera can read it. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();
  const size = qr.getModuleCount();
  const quiet = 4;
  let path = "";
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
  }
  const side = size + quiet * 2;
  return (
    <svg class="qr" viewBox={`0 0 ${side} ${side}`} role="img" aria-label={label} shape-rendering="crispEdges" data-url={value}>
      <rect width={side} height={side} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

type Shared = Pick<Book, "lang" | "dir" | "origin" | "chapters">;

/** What is waiting under this book's name on a phone that does not have the file yet. */
export const waitingKey = (bookId: string) => `handoff:${bookId}`;

export function SharePanel({ url, book, snippet, lang }: { url: string; book: Shared; snippet: string; lang: UiLang }) {
  const t = readerStrings(lang);
  return (
    <div class="share">
      <QrCode value={url} label={t("qrLabel")} />
      <p>{t("scan")}</p>
      {snippet && <p class="book-text" lang={book.lang} dir={book.dir}>{snippet.trimEnd()}…</p>}
      {book.origin === "device" && <p class="note">{t("noFile")}</p>}
    </div>
  );
}

export function PlaceChoice(props: {
  book: Shared;
  lang: UiLang;
  /** Names a place where the book has no chapter titles. */
  where?: (place: Place) => string;
  mine: Place;
  theirs: Place;
  onMine: () => void;
  onTheirs: () => void;
}) {
  const { book, lang } = props;
  const t = readerStrings(lang);
  const option = (label: string, place: Place, pick: () => void) => (
    <button class="place" onClick={pick}>
      <strong>{label}</strong>
      <small>
        {props.where?.(place) ?? <bdi lang={book.lang}>{book.chapters.find((c) => c.id === place.chapterId)?.title}</bdi>}
        {" · "}
        {percentText(lang, Math.round(place.fraction * 100))}
      </small>
      {place.snippet && <span class="book-text" lang={book.lang} dir={book.dir}>{place.snippet.trimEnd()}…</span>}
    </button>
  );
  return (
    <div class="choice">
      {option(t("thisDevice"), props.mine, props.onMine)}
      {option(t("fromLink"), props.theirs, props.onTheirs)}
    </div>
  );
}
