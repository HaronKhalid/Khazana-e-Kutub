/** App frame around every page except the readers: header and navigation. */
import type { ComponentChildren, FunctionComponent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { translator, type UiLang } from "../lib/i18n";
import { loadSettings, saveSettings, THEMES, type Settings, type Theme } from "../lib/settings";
import { pageText, percent } from "../lib/strings/pages";
import { typeStrings } from "../lib/strings/type";
import { findBook } from "../reader/content";
import { Cover } from "../ui/Cover";
import { Logo } from "../ui/Logo";
import { base, readHref, switchLang, useShelf, useUiLang } from "../views/common";
import { BookIcon, FolderIcon, HomeIcon, LibraryIcon, UploadIcon } from "../views/icons";
import { OpenerContext, OpenStatus, useOpener } from "../views/opener";
import { inProgress, whereText, type Reading } from "../views/ContinueReading";
import { SearchField } from "../views/SearchField";

export type Section = "home" | "library" | "my-books" | "contribute";

const ACCEPT = ".epub,.pdf,application/epub+zip,application/pdf";

const LINKS = [
  { id: "home", path: "", label: "home", Icon: HomeIcon },
  { id: "library", path: "library/", label: "library", Icon: LibraryIcon },
  { id: "my-books", path: "my-books/", label: "myBooks", Icon: FolderIcon },
  { id: "contribute", path: "contribute/", label: "addBook", Icon: BookIcon },
] as const;

function ReadingNow({ lang }: { lang: UiLang }) {
  const shelf = useShelf();
  const [items, setItems] = useState<Reading[]>([]);
  useEffect(() => {
    if (!shelf) return;
    let live = true;
    const listed = shelf.reading.slice(0, 10);
    void Promise.all(listed.map((p) => findBook(p.bookId).catch(() => undefined))).then((books) => {
      if (live) setItems(inProgress(listed, (id) => books.find((b) => b?.id === id)).slice(0, 5));
    });
    return () => void (live = false);
  }, [shelf]);
  if (!items.length) return null;
  return (
    <section class="reading-now">
      <h2>{pageText(lang)("readingNow")}</h2>
      <ul>
        {items.map((item) => {
          const { book, position } = item;
          return (
          <li key={book.id}>
            <a href={readHref(book.id)}>
              <Cover title={book.title} author={book.author} lang={book.lang} />
              <span>
                <bdi lang={book.lang}>{book.title}</bdi>
                <span class="meta">{whereText(lang, item)}</span>
                <span class="bar-line" role="img" aria-label={percent(lang, position.fraction)}>
                  <span style={{ width: `${position.fraction * 100}%` }} />
                </span>
              </span>
            </a>
          </li>
          );
        })}
      </ul>
    </section>
  );
}

const Brand = ({ lang }: { lang: UiLang }) => (
  <a class="brand" href={base}>
    <Logo size={40} />
    <span>{translator(lang)("appName")}</span>
  </a>
);

function LangButton({ lang }: { lang: UiLang }) {
  return (
    <button class="lang-button" lang={lang === "en" ? "ur" : "en"} onClick={switchLang}>
      {translator(lang)("interfaceLanguage")}
    </button>
  );
}

function SettingsButton({ lang, onClick, text }: { lang: UiLang; onClick: () => void; text?: boolean }) {
  const label = typeStrings(lang)("appearance");
  return (
    <button class="appearance-button" aria-haspopup="dialog" aria-label={label} title={label} onClick={onClick}>
      <span class="aa" aria-hidden="true">Aa</span>
      {text && <span aria-hidden="true">{label}</span>}
    </button>
  );
}

export function Shell(props: {
  current: Section;
  /** Replaces the search field at the top of wide screens. */
  search?: ComponentChildren;
  children: ComponentChildren;
}) {
  const lang = useUiLang();
  const t = pageText(lang);
  const names = translator(lang);
  const input = useRef<HTMLInputElement>(null);
  const opener = useOpener(input);
  const [theme, setTheme] = useState<Theme>(() => loadSettings().theme);
  const [over, setOver] = useState(false);
  // The settings, with every reading font's details, are only fetched when asked for.
  const [Appearance, setAppearance] = useState<FunctionComponent<{ lang: UiLang; onClose: () => void; onChange: (next: Settings) => void }> | null>(null);
  const openAppearance = () => void import("../views/Appearance").then((m) => setAppearance(() => m.default), console.error);

  useEffect(() => {
    const onShow = () => setTheme(loadSettings().theme);
    addEventListener("pageshow", onShow);
    return () => {
      removeEventListener("pageshow", onShow);
    };
  }, []);

  const links = (ids: readonly string[]) =>
    LINKS.filter((l) => ids.includes(l.id)).map(({ id, path, label, Icon }) => (
      <li key={id}>
        <a href={base + path} aria-current={props.current === id ? "page" : undefined}>
          <span class="nav-icon"><Icon /></span>
          <span>{t(label)}</span>
        </a>
      </li>
    ));

  return (
    <OpenerContext.Provider value={opener}>
      <div
        class={over ? "shell over" : "shell"}
        onDragOver={(e) => {
          if (!e.dataTransfer?.types.includes("Files")) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!(e.currentTarget as Node).contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          opener.open(e.dataTransfer?.files[0]);
        }}
      >
        <a class="skip" href="#main">{t("skip")}</a>
        <header class="top-bar">
          <Brand lang={lang} />
          <span class="top-actions">
            <SettingsButton lang={lang} onClick={openAppearance} />
            <LangButton lang={lang} />
          </span>
        </header>

        <div class="side">
          <Brand lang={lang} />
          <nav aria-label={t("mainNav")}><ul>{links(["home", "library", "my-books", "contribute"])}</ul></nav>
          <ReadingNow lang={lang} />
          <div class="side-foot">
            <div class="theme-dots" role="group" aria-label={t("themeGroup")}>
              {THEMES.map((id) => (
                <button
                  key={id} class={`dot dot-${id}`} aria-label={names(id)} title={names(id)}
                  aria-pressed={theme === id}
                  onClick={() => {
                    saveSettings({ ...loadSettings(), theme: id });
                    setTheme(id);
                  }}
                />
              ))}
            </div>
            <SettingsButton lang={lang} onClick={openAppearance} text />
            <LangButton lang={lang} />
          </div>
        </div>

        <main id="main" tabIndex={-1}>
          <div class="toolbar">
            {props.search ?? <SearchField lang={lang} />}
            <button class="open-own" onClick={opener.pick} disabled={!!opener.busy}>
              <UploadIcon />
              {t("openOwn")}
            </button>
          </div>
          {/* The offline notice is put here by pwa/client.ts. */}
          <div data-notices />
          {/* My books shows it under its own heading. */}
          {props.current !== "my-books" && <OpenStatus opener={opener} lang={lang} />}
          {props.children}
        </main>

        <input
          ref={input} class="visually-hidden" type="file" accept={ACCEPT} tabIndex={-1} aria-hidden="true"
          onChange={(e) => {
            opener.open(e.currentTarget.files?.[0]);
            e.currentTarget.value = "";
          }}
        />

        <nav class="bottom-nav" aria-label={t("mainNav")}><ul>{links(["home", "library", "my-books"])}</ul></nav>
      </div>
      {/* Outside .shell, so its button styles do not reach into the panel. */}
      {Appearance && <Appearance lang={lang} onClose={() => setAppearance(null)} onChange={(next) => setTheme(next.theme)} />}
    </OpenerContext.Provider>
  );
}
