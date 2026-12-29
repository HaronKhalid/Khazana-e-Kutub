import { expect, test, type Page } from "@playwright/test";
import { openBook } from "./helpers";

test.use({ serviceWorkers: "block" });

/** Sideways overflow, controls too small for a finger, and words broken in two. */
const audit = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const problems: string[] = [];
    const name = (el: Element) => `${el.tagName}.${el.getAttribute("class")} ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}`;
    if (document.documentElement.scrollWidth > width) problems.push("the page scrolls sideways");
    const root = document.querySelector("dialog[open]") ?? document.body;
    const sheet = root.querySelector(".sheet-body");
    if (sheet && sheet.scrollWidth > sheet.clientWidth) problems.push("the sheet scrolls sideways");
    const clipped = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== "visible") return true;
      return false;
    };
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      if (el.closest(".flow, svg, .visually-hidden, .skip") || !el.checkVisibility({ visibilityProperty: true })) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 2) continue;
      if ((box.right > width + 1 || box.left < -1) && !clipped(el)) problems.push(`off the screen: ${name(el)}`);
      // Links inside a sentence are exempt, and a field is as big as the box drawn round it.
      if (!el.matches("button, a, select, textarea, summary, label.button") || el.closest("p a, .provenance")) continue;
      // A contents row is one target: the button is stretched over it.
      if (el.matches(".list.contents button")) continue;
      if (box.width < 43.5 || box.height < 43.5) problems.push(`small target ${Math.round(box.width)}x${Math.round(box.height)}: ${name(el)}`);
    }
    for (const el of root.querySelectorAll(".cover-title, .tile-title bdi")) {
      const text = el.firstChild as Text | null;
      if (!text || !el.checkVisibility()) continue;
      for (const word of text.data.matchAll(/[^\s-]+/g)) {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
        if (lines.size > 1) problems.push(`word broken: ${word[0]}`);
      }
    }
    return [...new Set(problems)];
  });

async function check(page: Page, where: string) {
  await page.evaluate(() => document.fonts.ready);
  // Sheets rise into place: measure once they have arrived.
  await page.waitForTimeout(300);
  expect.soft(await audit(page), where).toEqual([]);
}

/** A few books in progress, so home shows its cards. */
const seed = (page: Page) =>
  page.addInitScript(() => {
    for (const [i, id] of ["wuthering-heights", "the-adventures-of-sherlock-holmes", "nazir-ahmad-ki-kahani", "dr-jekyll-and-mr-hyde"].entries()) {
      const place = { bookId: id, chapterId: "x", block: 5, offset: 0, snippet: "", fraction: 0.1, textVersion: "1", updatedAt: Date.now() - i };
      localStorage.setItem(`khazana:pos:${id}`, JSON.stringify(place));
    }
  });

for (const lang of ["en", "ur"] as const) {
  test(`every screen fits its width (${lang})`, async ({ page }, info) => {
    test.setTimeout(240_000);
    const phone = info.project.name.includes("phone");
    await seed(page);
    await page.addInitScript((value) => localStorage.setItem("khazana:lang", JSON.stringify(value)), lang);
    const sizes = phone
      ? [[320, 568], [390, 844], [844, 390]]
      : [[768, 1024], [1024, 768], [1440, 900]];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width: width!, height: height! });
      for (const screen of ["./", "library/", "book/wuthering-heights/", "my-books/", "contribute/", "takedown/"]) {
        await page.goto(screen);
        await page.waitForLoadState("networkidle");
        await check(page, `${screen} ${width}`);
      }

      await openBook(page, "as-a-man-thinketh");
      // Shows the reader's controls, if a sheet has not left them up already.
      const controls = async () => {
        const hidden = page.locator("main button.visually-hidden");
        if (await hidden.count()) await hidden.evaluate((button: HTMLElement) => button.click());
      };
      await controls();
      await check(page, `reader controls ${width}`);
      await page.locator(".tile:has(.aa), .bar.top button.aa").filter({ visible: true }).click();
      await check(page, `text settings ${width}`);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !history.state?.sheet);
      await controls();
      await page.getByRole("button", { name: /Word meanings|لفظوں کے معنی/ }).click();
      await check(page, `word meanings ${width}`);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog")).toHaveCount(0);
      // Closing a sheet steps back in history, which arrives later and would close the next one.
      await page.waitForFunction(() => !history.state?.sheet);
      // The controls may still be up: the keys work either way. The key handler is
      // renewed just after a sheet goes, so a press can be a moment too early.
      await expect(async () => {
        await page.keyboard.press("t");
        await expect(page.locator("dialog [role=tab]").first()).toBeVisible({ timeout: 1000 });
      }).toPass();
      for (let tab = 0; tab < 4; tab++) {
        await page.locator("dialog [role=tab]").nth(tab).click();
        await check(page, `panel tab ${tab} ${width}`);
      }
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog")).toHaveCount(0);
    }
  });
}
