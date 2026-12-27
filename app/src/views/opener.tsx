/** Opening the reader's own file: progress, cancel and a card for each way it can fail. */
import { createContext } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { translator, type Key, type UiLang } from "../lib/i18n";
import { pageText, type PageKey } from "../lib/strings/pages";
import { db, deleteDeviceBook } from "../lib/store";
import { readHref, shelfChanged } from "./common";
import { AlertIcon } from "./icons";

type Failure = { file: string; key: Key; need?: number; free?: number };

export type Opener = {
  pick: () => void;
  open: (file?: File) => void;
  cancel: () => void;
  busy: string | null;
  failure: Failure | null;
};

export const OpenerContext = createContext<Opener>({ pick() {}, open() {}, cancel() {}, busy: null, failure: null });

export function useOpener(input: { current: HTMLInputElement | null }): Opener {
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const job = useRef(0);
  const running = useRef(false);

  // Coming back with the Back button must not leave "Opening" on the screen.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      running.current = false;
      setBusy(null);
    };
    addEventListener("pageshow", reset);
    return () => removeEventListener("pageshow", reset);
  }, []);

  const open = async (file?: File) => {
    if (!file || running.current) return;
    running.current = true;
    const mine = ++job.current;
    setFailure(null);
    setBusy(file.name);
    try {
      const before = new Set(await db.books.toCollection().primaryKeys().catch(() => []));
      // Loaded only when a file is opened, to keep the first visit light.
      const { importFile } = await import("../epub/import");
      const id = await importFile(file);
      if (mine !== job.current) {
        // Cancelled while it was being read: a book that was not here before is not kept.
        if (!before.has(id)) await deleteDeviceBook(id, false);
        shelfChanged();
        return;
      }
      shelfChanged();
      location.href = readHref(id);
    } catch (error) {
      console.error(error);
      if (mine !== job.current) return;
      const { errorKey } = await import("../epub/errors");
      const key = errorKey(error);
      const sizes: { need?: number; free?: number } = {};
      if (key === "errFull") {
        const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
        // importFile asks for four times the file size.
        const need = file.size * 4;
        const free = estimate?.quota ? estimate.quota - (estimate.usage ?? 0) : NaN;
        if (free < need) {
          sizes.need = Math.max(1, Math.ceil(need / 1048576));
          sizes.free = Math.max(0, Math.floor(free / 1048576));
        }
      }
      setFailure({ file: file.name, key, ...sizes });
      setBusy(null);
      running.current = false;
    }
  };

  return {
    pick: () => input.current?.click(),
    open: (file) => void open(file),
    cancel: () => {
      job.current++;
      running.current = false;
      setBusy(null);
    },
    busy,
    failure,
  };
}

const CARDS: Partial<Record<Key, [title: PageKey, body: PageKey]>> = {
  errDrm: ["drmTitle", "drmText"],
  errDamaged: ["failTitle", "damagedText"],
  errFull: ["fullTitle", "fullText"],
};

export function OpenStatus({ opener, lang }: { opener: Opener; lang: UiLang }) {
  const t = pageText(lang);
  const { busy, failure } = opener;
  const card = failure && CARDS[failure.key];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (failure) ref.current?.scrollIntoView({ block: "nearest" });
  }, [failure]);
  return (
    <div class="open-status" ref={ref}>
      <div role="status">
        {busy && (
          <div class="opening">
            <div class="opening-text">
              <strong>{t("opening")}</strong>
              <bdi>{busy}</bdi>
            </div>
            <button class="text-button" onClick={opener.cancel}>{t("cancel")}</button>
            <span class="working" aria-hidden="true"><span /></span>
          </div>
        )}
      </div>
      {failure && (
        <div class="error-card" role="alert">
          <AlertIcon />
          <div>
            <strong>{t(card ? card[0] : "failTitle")}</strong>
            <p class="file-name"><bdi>{failure.file}</bdi></p>
            <p>
              {failure.need !== undefined && `${t("fullSizes", { need: failure.need, free: failure.free! })} `}
              {card ? t(card[1]) : translator(lang)(failure.key)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
