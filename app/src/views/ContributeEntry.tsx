import { render } from "preact";
import { applyUiLang, uiLang } from "../lib/i18n";
import { applyTheme, loadSettings } from "../lib/settings";
import { restoreSettings } from "../lib/store";
import { Contribute } from "./Contribute";
import { ContributeTakedown } from "./ContributeTakedown";

await restoreSettings(["settings", "lang"]);
applyTheme(loadSettings().theme);
applyUiLang(uiLang());
const root = document.getElementById("app")!;
render(root.dataset.page === "takedown" ? <ContributeTakedown /> : <Contribute />, root);
