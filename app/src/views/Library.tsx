import { useEffect, useLayoutEffect, useMemo, useState } from "preact/hooks";
import { Shell } from "../components/Shell";
import { loadIndex, searchBooks } from "../lib/search";
import { categoryName, pageText } from "../lib/strings/pages";
import type { Book } from "../lib/types";
import { Logo } from "../ui/Logo";
import { BookTile } from "./BookTile";
import { base, useUiLang } from "./common";
import { SearchField } from "./SearchField";

export function Library({ books, index }: { books: Book[]; index: string }) {
  const lang = useUiLang();
  const t = pageText(lang);
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("");
  const [category, setCategory] = useState("");
  const [author, setAuthor] = useState("");
  const [ready, setReady] = useState(false);
  const search = useMemo(() => loadIndex(index), [index]);

  // The filters live in the address, so Back returns to the same results.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setQuery((typed) => params.get("q") ?? typed);
    setLanguage(params.get("lang") ?? "");
    setCategory(params.get("category") ?? "");
    setAuthor(params.get("author") ?? "");
    setReady(true);
  }, []);
  useLayoutEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ q: query, lang: language, category, author })) {
      if (value) params.set(key, value);
    }
    const text = params.toString();
    history.replaceState(history.state, "", location.pathname + (text ? `?${text}` : ""));
  }, [ready, query, language, category, author]);

  const found = query.trim()
    ? searchBooks(search, query).flatMap((id) => books.find((b) => b.id === id) ?? [])
    : books;
  const shown = found.filter(
    (b) =>
      (!language || b.lang === language) &&
      (!category || b.categories?.includes(category)) &&
      (!author || b.author === author),
  );

  const languages = [...new Set(books.map((b) => b.lang))].sort().reverse();
  const categories = [...new Set(books.flatMap((b) => b.categories ?? []))].sort();
  const authors = [...new Set(books.map((b) => b.author))].sort((a, b) => a.localeCompare(b));
  const clear = () => {
    setQuery("");
    setLanguage("");
    setCategory("");
    setAuthor("");
  };

  return (
    <Shell current="library" search={<SearchField lang={lang} value={query} onInput={setQuery} />}>
      <div class="library">
        <h1>{t("library")}</h1>
        <p class="meta" role="status">
          {shown.length === 1 ? t("oneBook") : t("manyBooks", { n: shown.length })}
        </p>
        <SearchField lang={lang} class="phone-only" value={query} onInput={setQuery} />
        <p class="hint">{t("searchHint")}</p>
        <div class="filters">
          <div class="chips" role="group" aria-label={t("language")}>
            {["", ...languages].map((id) => (
              <button key={id} class="chip-button" aria-pressed={language === id} onClick={() => setLanguage(id)}>
                {id === "" ? t("all") : id === "ur" ? t("urdu") : id === "en" ? t("english") : id}
              </button>
            ))}
          </div>
          <select aria-label={t("category")} value={category} onChange={(e) => setCategory(e.currentTarget.value)}>
            <option value="">{t("allCategories")}</option>
            {categories.map((id) => <option key={id} value={id}>{categoryName(lang, id)}</option>)}
          </select>
          <select aria-label={t("author")} value={author} onChange={(e) => setAuthor(e.currentTarget.value)}>
            <option value="">{t("allAuthors")}</option>
            {authors.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>

        {shown.length ? (
          <ul class="grid">
            {shown.map((book) => <li key={book.id}><BookTile book={book} lang={lang} /></li>)}
          </ul>
        ) : (
          <div class="empty">
            <Logo size={80} />
            <h2>{t("noneTitle")}</h2>
            <p>{t("noneText")}</p>
            <div class="actions">
              <button onClick={clear}>{t("clearSearch")}</button>
              <a class="button primary" href={`${base}contribute/`}>{t("suggest")}</a>
            </div>
          </div>
        )}
        <p class="home-more phone-only"><a class="button" href={`${base}contribute/`}>{t("addBookLong")}</a></p>
      </div>
    </Shell>
  );
}
