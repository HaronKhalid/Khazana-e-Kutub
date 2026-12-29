import { render } from "preact";
import { applyUiLang, uiLang } from "../lib/i18n";
import "../lib/reading-fonts";
import { applyTheme, loadSettings } from "../lib/settings";
import { db, restoreSettings } from "../lib/store";
import { Reader } from "./Reader";

await restoreSettings(["settings", "lang", "words"]);
applyTheme(loadSettings().theme);
applyUiLang(uiLang());
const id = new URLSearchParams(location.search).get("b") ?? "";
const root = document.getElementById("app")!;
const own = id.startsWith("device:") ? await db.books.get(id).catch(() => undefined) : undefined;
if (own?.format === "pdf") {
  // PDF.js is large: it is only downloaded when a PDF is opened.
  const { PdfReader } = await import("../pdf/PdfReader");
  render(<PdfReader bookId={id} />, root);
} else {
  render(<Reader bookId={id} />, root);
}
