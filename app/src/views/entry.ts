/** What every page does before it draws: saved settings, theme and language. */
import { render, type ComponentChild } from "preact";
import { applyUiLang, uiLang } from "../lib/i18n";
import { applyTheme, loadSettings } from "../lib/settings";
import { restoreSettings } from "../lib/store";

export async function mount(view: (data: (name: string) => string) => ComponentChild) {
  await restoreSettings(["settings", "lang"]);
  applyTheme(loadSettings().theme);
  applyUiLang(uiLang());
  const root = document.getElementById("app")!;
  const node = view((name) => root.dataset[name] ?? "");
  // The page was also written out at build time; draw it again for this reader.
  root.textContent = "";
  render(node, root);
}
