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
  // Words already typed into its search box must survive that.
  const boxes = () => [...root.querySelectorAll<HTMLInputElement>('input[type="search"]')];
  const words = boxes().find((box) => box.value)?.value ?? "";
  const focused = boxes().some((box) => box === document.activeElement);
  root.textContent = "";
  render(node, root);
  const box = words || focused ? boxes().find((b) => b.offsetWidth > 0) : undefined;
  if (!box) return;
  if (focused) box.focus();
  if (!words) return;
  box.value = words;
  box.dispatchEvent(new Event("input", { bubbles: true }));
}
