import { expect, test, type Page } from "@playwright/test";
import { onScreen, openBook, openChapter, savedPosition } from "./helpers";

const EN = "as-a-man-thinketh";
const UR = "bazm-e-aakhir";

/** Selects a word of the visible page the way a double click or long press does. */
async function selectWord(page: Page, word: string) {
  const found = await page.evaluate((wanted) => {
    const box = document.querySelector(".surface")!.getBoundingClientRect();
    const walker = document.createTreeWalker(document.querySelector(".flow")!, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      for (let at = node.data.indexOf(wanted); at !== -1; at = node.data.indexOf(wanted, at + 1)) {
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + wanted.length);
        const r = range.getBoundingClientRect();
        if (r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom) continue;
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(range);
        return true;
      }
    }
    return false;
  }, word);
  expect(found, `${word} is on the page`).toBe(true);
}
const visibleWord = (page: Page, pattern: string) =>
  page.evaluate((source) => {
    const box = document.querySelector(".surface")!.getBoundingClientRect();
    const walker = document.createTreeWalker(document.querySelector(".flow")!, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      for (const match of node.data.matchAll(new RegExp(source, "gu"))) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const r = range.getBoundingClientRect();
        if (r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom) return match[0];
      }
    }
    return null;
  }, pattern);

async function openTyped(page: Page) {
  // The reader's own controls, by the button every size of screen has.
  await page.locator("main button.visually-hidden").evaluate((button: HTMLElement) => button.click());
  await page.getByRole("button", { name: /Word meanings|لفظوں کے معنی/ }).click();
  await expect(page.locator(".lookup-sheet")).toBeVisible();
}
const look = async (page: Page, word: string) => {
  await page.locator(".lookup-input").fill(word);
  await page.keyboard.press("Enter");
  await expect(page.locator(".lookup-result")).toHaveAttribute("aria-busy", "false");
};

test.describe("without the service worker", () => {
  test.use({ serviceWorkers: "block" });

  test("a selected English word shows its meaning, and the page stays", async ({ page }) => {
    const outside: string[] = [];
    page.on("request", (r) => new URL(r.url()).hostname !== "127.0.0.1" && !/^(data|blob):/.test(r.url()) && outside.push(r.url()));
    await openBook(page, EN);
    await openChapter(page, 2);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(700);
    const before = await savedPosition(page, EN);

    const word = (await visibleWord(page, "\\b[a-z]{6,}\\b"))!;
    // Half the word is enough.
    await selectWord(page, word.slice(0, 4));
    const files: string[] = [];
    page.on("request", (r) => r.url().includes("/dictionary/") && files.push(r.url()));
    await page.getByRole("button", { name: "Meaning", exact: true }).click();
    const sheet = page.locator(".lookup-sheet");
    await expect(sheet.locator(".lookup-entry li").first()).toBeVisible();
    await expect(sheet.locator(".lookup-yours")).toContainText(word);
    expect(files.length, files.join()).toBeLessThanOrEqual(3);
    expect(files.join()).not.toContain("words.json");

    // The browser's Back closes the sheet, not the book.
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await page.waitForTimeout(500);
    const after = await savedPosition(page, EN);
    expect([after.chapterId, after.block, after.offset]).toEqual([before.chapterId, before.block, before.offset]);
    expect(await onScreen(page, before.snippet)).toBe(true);
    expect(outside).toEqual([]);
  });

  test("an Urdu word opens with English meanings", async ({ page }) => {
    await openBook(page, UR);
    await openChapter(page, 3);
    const word = (await visibleWord(page, "(?<![\\p{L}\\p{M}])(بادشاہ|بات|دن|لوگ|سب|ایک|ہیں|ہے)(?![\\p{L}\\p{M}])"))!;
    await selectWord(page, word);
    await page.getByRole("button", { name: "Meaning", exact: true }).click();
    await expect(page.locator(".lookup-entry h3").first()).toHaveAttribute("lang", "ur");
    await expect(page.locator(".lookup-entry li").first()).toBeVisible();
  });

  test("a long passage or no selection offers nothing", async ({ page }) => {
    await openBook(page, EN);
    await openChapter(page, 2);
    await page.evaluate(() => getSelection()!.selectAllChildren(document.querySelector(".flow .block-p")!));
    await page.waitForTimeout(400);
    await expect(page.getByRole("toolbar")).toBeVisible();
    await expect(page.locator(".hl-meaning")).toHaveCount(0);
  });

  test("typing: old forms, Urdu meaning, close words, and the list of words", async ({ page }) => {
    await openBook(page, EN);
    await openTyped(page);
    const result = page.locator(".lookup-result");

    await look(page, "carrieth");
    await expect(result.locator(".lookup-how")).toContainText("is a form of");
    await expect(result.locator("h3").first()).toHaveText("carry");

    await look(page, "water");
    await expect(result.locator(".lookup-urdu")).toContainText("پانی");
    await result.locator(".lookup-urdu button", { hasText: "پانی" }).first().click();
    await expect(result.locator("h3").first()).toHaveAttribute("lang", "ur");
    await expect(result).toContainText("water");

    await look(page, "solicitoud");
    await expect(result).toContainText("No meaning found");
    await expect(result.locator(".lookup-words")).toContainText("solicitous");

    const yours = page.locator(".lookup-yours");
    await expect(yours.locator("li")).toHaveCount(3);
    await expect(yours).not.toContainText("solicitoud");
    await page.getByRole("button", { name: "Remove water from the list" }).click();
    await expect(yours.locator("li")).toHaveCount(2);

    await page.reload();
    await openBook(page, EN);
    await openTyped(page);
    await expect(yours.locator("li")).toHaveCount(2);
    await page.getByRole("button", { name: "Clear the list" }).click();
    await expect(yours.locator("li")).toHaveCount(0);
  });

  test("a failed download says so and can be tried again", async ({ page }) => {
    await openBook(page, EN);
    await page.route("**/dictionary/**", (route) => route.abort());
    await openTyped(page);
    await page.locator(".lookup-input").fill("virtue");
    await page.keyboard.press("Enter");
    await expect(page.locator(".lookup-result")).toContainText("did not load");
    await page.unroute("**/dictionary/**");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator(".lookup-entry").first()).toBeVisible();
  });

  test("nothing is wider than a 320px phone, in either language and every theme", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const lang of ["en", "ur"]) {
      for (const theme of ["light", "black"]) {
        await page.goto("./");
        await page.evaluate(([l, t]) => {
          localStorage.setItem("khazana:lang", JSON.stringify(l));
          localStorage.setItem("khazana:settings", JSON.stringify({ theme: t }));
        }, [lang, theme]);
        await openBook(page, EN);
        await page.locator("main button.visually-hidden").evaluate((button: HTMLElement) => button.click());
        const cut = await page.locator(".tile").evaluateAll((tiles) => tiles.filter((t) => t.scrollWidth > t.clientWidth || t.getBoundingClientRect().right > innerWidth).length);
        expect(cut, `${lang}: control names are cut off`).toBe(0);
        await page.getByRole("button", { name: /Word meanings|لفظوں کے معنی/ }).click();
        for (const word of ["condescension", "کرنا"]) {
          await look(page, word);
          await expect(page.locator(".lookup-entry").first()).toBeVisible();
          const over = await page.evaluate(() => {
            const sheet = document.querySelector(".lookup-sheet")!;
            const body = sheet.querySelector(".sheet-body")!;
            return [sheet.getBoundingClientRect().width - innerWidth, body.scrollWidth - body.clientWidth];
          });
          expect(Math.max(...over), `${lang} ${theme} ${word}`).toBeLessThanOrEqual(0);
        }
      }
    }
  });
});

test("a word looked up once, and a kept dictionary, work without internet", async ({ page, context }) => {
  test.setTimeout(120_000);
  await openBook(page, EN);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await caches.keys()).some((k) => k.startsWith("kk-shell-")));
  await page.reload();
  await openTyped(page);
  await look(page, "virtue");
  await expect(page.locator(".lookup-entry").first()).toBeVisible();
  // The dictionary is not part of what the app saves by itself.
  const kept = () => page.evaluate(async () => (await (await caches.open("kk-dictionary")).keys()).length);
  expect(await kept()).toBeLessThan(5);

  await look(page, "پانی");
  await page.getByRole("button", { name: /Keep the Urdu dictionary/ }).click();
  await expect(page.getByText("The Urdu dictionary is on this device.")).toBeVisible({ timeout: 60_000 });

  // The book itself, as "Save for offline" would keep it.
  await page.evaluate(async (id) => {
    const cache = await caches.open("kk-books");
    const book = await (await fetch(`../data/${id}/book.json`)).json();
    await cache.addAll([`../data/${id}/book.json`, ...book.chapters.map((c: { id: string }) => `../data/${id}/${c.id}.json`)]);
  }, EN);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".flow .block").first()).toBeAttached();
  await openTyped(page);
  await look(page, "virtue");
  await expect(page.locator(".lookup-entry").first()).toBeVisible();
  await look(page, "کتابوں");
  await expect(page.locator(".lookup-entry").first()).toBeVisible();
  await look(page, "zebra");
  await expect(page.locator(".lookup-result")).toContainText("did not load");
});
