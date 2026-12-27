import { useContext, useState } from "preact/hooks";
import { Backup } from "../components/Backup";
import { Shell } from "../components/Shell";
import { pageText, percent } from "../lib/strings/pages";
import { deleteDeviceBook, type DeviceBook } from "../lib/store";
import { Sheet } from "../reader/Sheet";
import { Logo } from "../ui/Logo";
import { readHref, shelfChanged, useShelf, useUiLang } from "./common";
import { CloseIcon } from "./icons";
import { OpenerContext, OpenStatus } from "./opener";

function Body() {
  const lang = useUiLang();
  const t = pageText(lang);
  const shelf = useShelf();
  const opener = useContext(OpenerContext);
  const [deleting, setDeleting] = useState<DeviceBook | null>(null);

  const remove = async (alsoMarks: boolean) => {
    await deleteDeviceBook(deleting!.id, alsoMarks);
    setDeleting(null);
    shelfChanged();
  };

  return (
    <div class="my-books">
      <h1>{t("myBooks")}</h1>
      <p class="privacy">{t("privacy")}</p>
      <div class="own-columns">
        <div>
          <OpenStatus opener={opener} lang={lang} />
          {shelf && shelf.own.length === 0 && <h2 class="nothing">{t("noOwn")}</h2>}
          <ul class="own-list">
            {shelf?.own.map((book) => {
              const fraction = shelf.positions.find((p) => p.bookId === book.id)?.fraction ?? 0;
              const format = book.format ?? "epub";
              return (
                <li key={book.id}>
                  <span class={`badge badge-${format}`}>{format.toUpperCase()}</span>
                  <div class="own-name">
                    <p><bdi lang={book.lang}>{book.title}</bdi></p>
                    {book.author && <p class="meta"><bdi lang={book.lang}>{book.author}</bdi></p>}
                    <p class="own-progress">
                      <span class="bar-line" aria-hidden="true"><span style={{ width: `${fraction * 100}%` }} /></span>
                      <span class="meta">{percent(lang, fraction)}</span>
                    </p>
                  </div>
                  <a class="button" href={readHref(book.id)} aria-label={`${t("read")}: ${book.title}`}>{t("read")}</a>
                  <button class="icon" aria-label={`${t("remove")}: ${book.title}`} onClick={() => setDeleting(book)}>
                    <CloseIcon />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <div class="drop">
          <Logo size={48} />
          <p class="drop-hint">{t("dropHere")}</p>
          <button class="primary" onClick={opener.pick} disabled={!!opener.busy}>{t("chooseFile")}</button>
          <p class="note">{t("formats")}</p>
        </div>
      </div>

      <Backup />

      {deleting && (
        <Sheet class="ask" label={t("removeAsk")} closeLabel={t("close")} onClose={() => setDeleting(null)}>
          <p class="continue-title"><bdi lang={deleting.lang}>{deleting.title}</bdi></p>
          <p><button onClick={() => void remove(false)}>{t("removeBookOnly")}</button></p>
          <p><button onClick={() => void remove(true)}>{t("removeAll")}</button></p>
          <p><button class="primary" onClick={() => setDeleting(null)}>{t("cancel")}</button></p>
        </Sheet>
      )}
    </div>
  );
}

export const MyBooks = () => (
  <Shell current="my-books">
    <Body />
  </Shell>
);
