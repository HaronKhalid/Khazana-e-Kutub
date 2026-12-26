import { render } from "preact";
import { applyUiLang, uiLang } from "../lib/i18n";
import { applyTheme, loadSettings } from "../lib/settings";
import { restoreSettings } from "../lib/store";
import type { Book } from "../lib/types";
import { Home } from "./Home";

await restoreSettings(["settings", "lang"]);
applyTheme(loadSettings().theme);
applyUiLang(uiLang());
const root = document.getElementById("app")!;
const books = JSON.parse(root.dataset.books ?? "[]") as Book[];
render(<Home books={books} />, root);
