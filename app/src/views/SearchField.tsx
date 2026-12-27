import type { UiLang } from "../lib/i18n";
import { pageText } from "../lib/strings/pages";
import { libraryHref } from "./common";
import { SearchIcon } from "./icons";

/** Without `onInput` it takes the query to the library. */
export function SearchField(props: { lang: UiLang; class?: string; value?: string; onInput?: (value: string) => void }) {
  const t = pageText(props.lang);
  return (
    <form
      class={`search-field ${props.class ?? ""}`}
      role="search"
      onSubmit={(event) => {
        // The security policy forbids sending forms: the page moves itself.
        event.preventDefault();
        const input = event.currentTarget.elements.namedItem("q") as HTMLInputElement;
        if (props.onInput) input.blur();
        else location.href = libraryHref(input.value.trim() ? `?q=${encodeURIComponent(input.value.trim())}` : "");
      }}
    >
      <SearchIcon />
      <input
        type="search" name="q" dir="auto" autocomplete="off" enterkeyhint="search"
        aria-label={t("searchLabel")} placeholder={t("searchLabel")}
        value={props.value}
        onInput={(event) => props.onInput?.(event.currentTarget.value)}
      />
    </form>
  );
}
