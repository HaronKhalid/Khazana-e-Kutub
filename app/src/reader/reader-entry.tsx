import { render } from "preact";
import { applyUiLang, uiLang } from "../lib/i18n";
import { applyTheme, loadSettings } from "../lib/settings";
import { restoreSettings } from "../lib/store";
import { Reader } from "./Reader";

await restoreSettings(["settings", "lang"]);
applyTheme(loadSettings().theme);
applyUiLang(uiLang());
const id = new URLSearchParams(location.search).get("b") ?? "";
render(<Reader bookId={id} />, document.getElementById("app")!);
