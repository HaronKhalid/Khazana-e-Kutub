import { useEffect, useState } from "preact/hooks";
import { Shell } from "../components/Shell";
import { isSaved, removeOffline, saveForOffline } from "../lib/offline";
import { num, pageText } from "../lib/strings/pages";
import type { Book } from "../lib/types";
import { Cover } from "../ui/Cover";
import { chapterNumber, libraryHref, readHref, useShelf, useUiLang } from "./common";
import { BackIcon, CheckIcon, DownloadIcon, PhoneIcon } from "./icons";

const LICENCES: Record<string, string> = { cc0: "CC0", "cc-by": "CC BY", "cc-by-sa": "CC BY-SA" };

function Offline({ book }: { book: Book }) {
  const lang = useUiLang();
  const t = pageText(lang);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"saveFailed" | "removeFailed" | null>(null);

  useEffect(() => {
    isSaved(book.id).then(setSaved, () => setSaved(false));
  }, [book.id]);

  const run = async (save: boolean) => {
    setBusy(true);
    setFailed(null);
    try {
      await (save ? saveForOffline(book) : removeOffline(book.id));
      setSaved(save);
    } catch (error) {
      console.error(error);
      setFailed(save ? "saveFailed" : "removeFailed");
    }
    setBusy(false);
  };

  return (
    <>
      {saved ? (
        <>
          <p class="saved"><CheckIcon />{t("savedOffline")}</p>
          <button class="text-button" disabled={busy} onClick={() => void run(false)}>{t("removeSaved")}</button>
        </>
      ) : (
        <button disabled={busy} onClick={() => void run(true)}>
          <DownloadIcon />
          {busy ? t("saving") : t("saveOffline")}
        </button>
      )}
      {failed && <p class="save-error" role="alert">{t(failed)}</p>}
    </>
  );
}

export function BookPage({ book }: { book: Book }) {
  const lang = useUiLang();
  const t = pageText(lang);
  const position = useShelf()?.positions.find((p) => p.bookId === book.id);
  const at = position ? (chapterNumber(book, position.chapterId) ?? 1) : null;
  const total = book.chapters.reduce((sum, c) => sum + (c.minutes ?? 1), 0);
  const own = { lang: book.lang, dir: book.dir };
  const source = book.source;
  const rights =
    source && (source.rights === "public-domain" ? t("rightsPublic")
      : source.rights === "permission" ? t("rightsPermission")
      : (LICENCES[source.rights] ?? source.rights));
  const comma = lang === "ur" ? "، " : ", ";

  return (
    <Shell current="library">
      <article class="book-page">
        <a class="back" href={libraryHref()}><BackIcon />{t("library")}</a>
        <div class="book-cover">
          <Cover title={book.title} author={book.author} lang={book.lang} />
        </div>
        <div class="book-info">
          <h1><bdi {...own}>{book.title}</bdi></h1>
          {book.titleRoman && book.titleRoman !== book.title && <p class="roman"><bdi lang="en">{book.titleRoman}</bdi></p>}
          <p class="author"><bdi lang={book.lang}>{book.author}</bdi></p>
          {book.description && <p class="description" {...own}>{book.description}</p>}
          <div class="actions">
            <a class="button primary" href={readHref(book.id)}>
              {at ? t("continueFrom", { n: at }) : t("startReading")}
            </a>
            <Offline book={book} />
            <a class="button text-button" href={`${readHref(book.id)}&share=1`}><PhoneIcon />{t("onPhone")}</a>
          </div>

          <div class="chapters-head">
            <h2>{t("chapters")}</h2>
            <p class="meta">{t("chapterTotal", { n: book.chapters.length, m: total })}</p>
          </div>
          <ol class="chapter-list">
            {book.chapters.map((chapter, i) => (
              <li key={chapter.id} aria-current={at === i + 1 ? "true" : undefined}>
                <a href={`${readHref(book.id)}&c=${encodeURIComponent(chapter.id)}`}>
                  <span class="chapter-number">{num(lang, i + 1)}</span>
                  <span class="chapter-title"><bdi {...own}>{chapter.title}</bdi></span>
                  <span class="meta">{t("minutes", { n: chapter.minutes ?? 1 })}</span>
                </a>
              </li>
            ))}
          </ol>

          {source && (
            <div class="provenance">
              <p>
                {t("source")}: <bdi lang="en">{source.edition}</bdi>.{" "}
                <a href={source.url} rel="noreferrer noopener"><bdi>{t("sourceLink")}</bdi></a>
              </p>
              <p>
                {t("rights")}: {rights}
                {book.authorDied && comma + t("authorDied", { n: book.authorDied })}
                {book.firstPublished && comma + t("firstPublished", { n: book.firstPublished })}.
              </p>
              <p>{source.proofread ? t("proofread") : t("notProofread")}</p>
            </div>
          )}
        </div>
      </article>
    </Shell>
  );
}
