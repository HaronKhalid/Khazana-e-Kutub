import { expect, test, type Page } from "@playwright/test";
import { onScreen, openBook, openChapter, ownBook, savedPosition } from "./helpers";

test.use({ serviceWorkers: "block" });

const EN = "as-a-man-thinketh";
const UR = "bazm-e-aakhir";

/** Selects `length` characters of a block, `from` characters in. Returns the words. */
const select = (page: Page, block: number, from: number, length: number, endBlock = block) =>
  page.evaluate(
    ([block, from, length, endBlock]) => {
      const at = (index: number, offset: number): [Text, number] => {
        const walker = document.createTreeWalker(document.querySelector(`.flow [data-b="${index}"]`)!, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode() as Text;
        while (offset > node.length) {
          offset -= node.length;
          node = walker.nextNode() as Text;
        }
        return [node, offset];
      };
      const range = document.createRange();
      range.setStart(...at(block!, from!));
      range.setEnd(...at(endBlock!, from! + length!));
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
      return range.toString().trim();
    },
    [block, from, length, endBlock],
  );

/** What is drawn, by colour. */
const drawn = (page: Page, colour: string) =>
  page.evaluate((name) => [...((CSS.highlights.get(name) as Set<Range> | undefined) ?? [])].map((r) => r.toString()), `hl-${colour}`);

/** The first block that begins on the screen and is long enough to mark. */
const visibleBlock = (page: Page) =>
  page.evaluate(() => {
    const surface = document.querySelector(".surface")!.getBoundingClientRect();
    const found = [...document.querySelectorAll<HTMLElement>(".flow .block-p")].find((b) => {
      const r = b.getClientRects()[0]!;
      return r.left >= surface.left && r.right <= surface.right && r.top >= surface.top && r.top < surface.top + 300 && b.textContent!.length > 80;
    });
    return Number(found!.dataset.b);
  });

/** Taps the middle of the first few letters of a block's marked words. */
const tapWords = async (page: Page, block: number, from: number) => {
  const point = await page.evaluate(
    ([block, from]) => {
      const walker = document.createTreeWalker(document.querySelector(`.flow [data-b="${block}"]`)!, NodeFilter.SHOW_TEXT);
      const node = walker.nextNode() as Text;
      const range = document.createRange();
      range.setStart(node, from!);
      range.setEnd(node, from! + 4);
      const r = range.getClientRects()[0]!;
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    [block, from],
  );
  await page.mouse.click(point.x, point.y);
};

const layoutOf = (page: Page) =>
  page.evaluate(() => [
    document.querySelector(".flow")!.getAttribute("style"),
    ...[...document.querySelectorAll(".flow .block")].map((b) => [...b.getClientRects()].map((r) => `${r.x},${r.y},${r.width},${r.height}`).join(" ")),
  ]);

const bar = (page: Page) => page.getByRole("toolbar", { name: "Selected words" });

/** Chromium can be given the real clipboard. WebKit cannot, so it gets a stand-in. */
async function clipboard(page: Page, browser: string) {
  if (browser === "chromium") return page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    let held = "";
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => void (held = text), readText: async () => held },
    });
  });
}

/** The notes as they are stored, to know a write has finished before reloading. */
const storedNotes = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((done, fail) => {
        const open = indexedDB.open("khazana");
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction("highlights").objectStore("highlights").getAll();
          all.onsuccess = () => {
            open.result.close();
            done((all.result as { note: string }[]).map((row) => row.note));
          };
        };
      }),
  );

async function start(page: Page) {
  await openBook(page, EN);
  await openChapter(page, 2);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return visibleBlock(page);
}

test("mark, note, recolour, list, copy, jump and remove", async ({ page, browserName }, info) => {
  await clipboard(page, browserName);
  const block = await start(page);
  const before = await layoutOf(page);
  const position = await savedPosition(page, EN);
  await expect(bar(page)).toHaveCount(0);

  const words = await select(page, block, 8, 30);
  await expect(bar(page)).toBeVisible();
  await page.screenshot({ path: info.outputPath("bar.png") });
  await bar(page).getByRole("button", { name: "Highlight: Green" }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect.poll(() => drawn(page, "green")).toEqual([words]);
  expect(await layoutOf(page), "drawing moves nothing").toEqual(before);
  const after = await savedPosition(page, EN);
  expect([after.block, after.offset]).toEqual([position.block, position.offset]);

  await page.reload();
  await expect(page.locator(".message")).toHaveCount(0);
  await expect.poll(() => drawn(page, "green")).toEqual([words]);

  await tapWords(page, block, 10);
  const sheet = page.locator("dialog.mark-sheet");
  await expect(sheet).toContainText(words);
  await sheet.getByRole("button", { name: "Pink" }).click();
  await sheet.getByPlaceholder("Write your note").fill("A thought to keep");
  await page.screenshot({ path: info.outputPath("sheet.png") });
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => drawn(page, "pink")).toEqual([words]);
  await expect.poll(() => drawn(page, "green")).toEqual([]);
  await expect.poll(() => drawn(page, "note")).toEqual([words]);
  await page.screenshot({ path: info.outputPath("page.png") });

  await openChapter(page, 0);
  await page.keyboard.press("t");
  await page.getByRole("tab", { name: "Highlights" }).click();
  const panel = page.locator("dialog");
  await expect(panel).toContainText("A thought to keep");
  await page.screenshot({ path: info.outputPath("list.png") });
  await panel.getByRole("button", { name: "Copy all" }).click();
  await expect(panel).toContainText("Copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.replace(/\r/g, "")).toContain(`“${words}”\nNote: A thought to keep`);
  await panel.locator(".hl-list li > button:first-child").click();
  await expect(panel).toHaveCount(0);
  await expect.poll(() => drawn(page, "pink")).toEqual([words]);
  expect(await onScreen(page, words.slice(0, 12))).toBe(true);
  await expect(page.getByRole("button", { name: "Back to where you were" })).toBeVisible();

  await tapWords(page, block, 10);
  await sheet.getByRole("button", { name: "Remove highlight" }).click();
  await sheet.getByRole("button", { name: "Yes, remove" }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => drawn(page, "pink")).toEqual([]);
  await page.reload();
  await expect(page.locator(".message")).toHaveCount(0);
  await page.waitForTimeout(400);
  await expect.poll(() => drawn(page, "pink")).toEqual([]);
});

test("a selection over two paragraphs is one highlight, and marking over it joins", async ({ page }) => {
  const block = await start(page);
  await select(page, block, 20, -10, block + 1);
  await bar(page).getByRole("button", { name: "Highlight: Yellow" }).click();
  await expect.poll(() => drawn(page, "yellow")).toHaveLength(2);
  await select(page, block, 5, 30);
  await bar(page).getByRole("button", { name: "Highlight: Blue" }).click();
  await expect.poll(() => drawn(page, "yellow")).toEqual([]);
  await expect.poll(() => drawn(page, "blue")).toHaveLength(2);
  await page.keyboard.press("t");
  await page.getByRole("tab", { name: "Highlights" }).click();
  await expect(page.locator("dialog .hl-list li")).toHaveCount(1);
});

test("copy, add note, and a selection leaves taps and page turns alone", async ({ page, browserName }) => {
  await clipboard(page, browserName);
  const block = await start(page);
  const shift = () => page.locator(".flow").getAttribute("style");
  const still = await shift();

  const words = await select(page, block, 0, 25);
  await bar(page).getByRole("button", { name: "Copy" }).click();
  await expect(bar(page)).toContainText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(words);

  // A tap with words selected only drops the selection.
  const box = (await page.locator(".surface").boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.9, box.y + box.height * 0.5);
  await expect(bar(page)).toHaveCount(0);
  expect(await shift()).toBe(still);
  await expect(page.locator(".bar.top")).toHaveCount(0);

  await select(page, block, 0, 25);
  await bar(page).getByRole("button", { name: "Add note" }).click();
  const field = page.getByPlaceholder("Write your note");
  await expect(field).toBeFocused();
  await field.pressSequentially("kept as typed b t /");
  await expect.poll(() => storedNotes(page)).toEqual(["kept as typed b t /"]);
  await page.goBack();
  await expect(page.locator("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".message")).toHaveCount(0);
  // The key only works once the reader is listening.
  await expect(async () => {
    await page.keyboard.press("t");
    await expect(page.getByRole("tab", { name: "Highlights" })).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.getByRole("tab", { name: "Highlights" }).click();
  await expect(page.locator("dialog")).toContainText("kept as typed b t /");
  // The list alone is enough to change or remove one, without a pointer.
  await page.getByRole("button", { name: "Change or remove" }).press("Enter");
  await expect(page.locator("dialog.mark-sheet textarea")).toHaveValue("kept as typed b t /");
});

test("dragging the mouse selects and offers colours", async ({ page }, info) => {
  test.skip(!info.project.name.includes("desktop"), "mouse only");
  const block = await start(page);
  const rect = (await page.locator(`.flow [data-b="${block}"]`).evaluate((el) => el.getClientRects()[0]!.toJSON())) as DOMRect;
  await page.mouse.move(rect.x + 80, rect.y + 12);
  await page.mouse.down();
  await page.mouse.move(rect.x + 300, rect.y + 12, { steps: 6 });
  await page.mouse.up();
  await bar(page).getByRole("button", { name: "Highlight: Yellow" }).click();
  await expect.poll(async () => (await drawn(page, "yellow")).join("").length).toBeGreaterThan(5);
});

test("after a correction the words are found again, and changed words are not marked", async ({ page }) => {
  const block = await start(page);
  const words = await select(page, block, 8, 30);
  await bar(page).getByRole("button", { name: "Highlight: Yellow" }).click();
  await expect.poll(() => drawn(page, "yellow")).toEqual([words]);

  let replace = false;
  await page.route(`**/data/${EN}/book.json`, async (route) => {
    const book = await (await route.fetch()).json();
    await route.fulfill({ json: { ...book, textVersion: "corrected" } });
  });
  await page.route(`**/data/${EN}/03.json`, async (route) => {
    const chapter = await (await route.fetch()).json();
    if (replace) chapter.blocks = chapter.blocks.map((b: { type: string }) => ({ ...b, html: "Different words now.", text: "Different words now." }));
    else chapter.blocks.unshift({ type: "p", html: "An added line.", text: "An added line." });
    await route.fulfill({ json: chapter });
  });
  await page.reload();
  await expect(page.locator(".flow")).toContainText("An added line.");
  await expect.poll(() => drawn(page, "yellow")).toEqual([words]);

  replace = true;
  await page.reload();
  await expect(page.locator(".flow")).toContainText("Different words now.");
  await page.waitForTimeout(400);
  await expect.poll(() => drawn(page, "yellow")).toEqual([]);
});

test("scroll mode and every theme draw the highlight", async ({ page }, info) => {
  const block = await start(page);
  const words = await select(page, block, 8, 60);
  await bar(page).getByRole("button", { name: "Highlight: Yellow" }).click();
  await expect.poll(() => drawn(page, "yellow")).toEqual([words]);
  for (const theme of ["sepia", "night", "black", "light"]) {
    await page.evaluate((t) => localStorage.setItem("khazana:settings", JSON.stringify({ theme: t, mode: "scroll" })), theme);
    await page.reload();
    await expect(page.locator(".message")).toHaveCount(0);
    await expect.poll(() => drawn(page, "yellow"), theme).toEqual([words]);
    await page.screenshot({ path: info.outputPath(`${theme}.png`) });
  }
});

test("Urdu book in the Urdu interface, on a narrow phone too", async ({ page }, info) => {
  await page.goto("./");
  await page.getByRole("button", { name: "اردو" }).click();
  if (info.project.name.includes("phone")) await page.setViewportSize({ width: 320, height: 640 });
  await openBook(page, UR);
  await openChapter(page, 3);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  const block = await visibleBlock(page);
  const words = await select(page, block, 6, 30);
  const tools = page.getByRole("toolbar");
  await expect(tools).toBeVisible();
  const fits = () => tools.evaluate((el) => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth);
  expect(await fits()).toBe(true);
  await page.screenshot({ path: info.outputPath("ur-bar.png") });
  await tools.getByRole("button", { name: "نوٹ لکھیں" }).click();
  await page.locator("dialog textarea").fill("یہ میرا نوٹ ہے");
  await page.screenshot({ path: info.outputPath("ur-sheet.png") });
  await page.locator("dialog").getByRole("button", { name: "ٹھیک ہے" }).click();
  await expect.poll(() => drawn(page, "yellow")).toEqual([words]);
  await page.screenshot({ path: info.outputPath("ur-page.png") });
  await page.keyboard.press("t");
  await page.getByRole("tab", { name: "ہائی لائٹ" }).click();
  const tabsFit = await page.locator("dialog .tabs").evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(tabsFit, "all four tabs show").toBe(true);
  await page.screenshot({ path: info.outputPath("ur-list.png") });
});

test("English tabs fit a narrow phone", async ({ page }, info) => {
  if (info.project.name.includes("phone")) await page.setViewportSize({ width: 320, height: 640 });
  await openBook(page, EN);
  await page.keyboard.press("t");
  await page.getByRole("tab", { name: "Highlights" }).click();
  await expect(page.locator("dialog")).toContainText("No highlights yet");
  expect(await page.locator("dialog .tabs").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath("empty.png") });
});

test("browsers without CSS highlights get boxes over the words", async ({ page }, info) => {
  await page.addInitScript(() => Object.defineProperty(window, "Highlight", { value: undefined }));
  const block = await start(page);
  const before = await layoutOf(page);
  await select(page, block, 8, 60);
  await bar(page).getByRole("button", { name: "Highlight: Yellow" }).click();
  await expect(page.locator(".hl-box").first()).toBeVisible();
  expect(await layoutOf(page)).toEqual(before);
  const under = () =>
    page.evaluate((block) => {
      const text = document.querySelector(`.flow [data-b="${block}"]`)!.getClientRects()[0]!;
      const box = document.querySelector(".hl-box")!.getBoundingClientRect();
      return box.top >= text.top - 4 && box.left >= text.left - 4 && box.right <= text.right + 4;
    }, block);
  expect(await under()).toBe(true);
  await page.screenshot({ path: info.outputPath("boxes.png") });
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(400);
  expect(await under(), "after turning away and back").toBe(true);
});

/** How many rows each table has for any book. */
const counts = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number[]>((done) => {
        const open = indexedDB.open("khazana");
        open.onsuccess = () => {
          const names = ["highlights", "chapterPlaces"];
          const transaction = open.result.transaction(names);
          const found = names.map((name) => transaction.objectStore(name).count());
          transaction.oncomplete = () => {
            open.result.close();
            done(found.map((r) => r.result));
          };
        };
      }),
  );

test("a backup carries highlights and notes to another browser", async ({ page, browser, baseURL }) => {
  const block = await start(page);
  const words = await select(page, block, 8, 30);
  await bar(page).getByRole("button", { name: "Add note" }).click();
  await page.getByPlaceholder("Write your note").fill("travels with me");
  await page.getByRole("button", { name: "Done" }).click();
  await page.goto("my-books/");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Backup download" }).click();
  const path = await (await download).path();

  const fresh = await browser.newContext({ baseURL, serviceWorkers: "block" });
  const other = await fresh.newPage();
  await other.goto("my-books/");
  await other.locator('.backup input[type="file"]').setInputFiles(path);
  await expect(other.locator(".backup-status")).toHaveText("Backup restored.");
  await openBook(other, EN);
  await expect.poll(() => drawn(other, "yellow")).toEqual([words]);
  await expect.poll(() => drawn(other, "note")).toEqual([words]);
  await fresh.close();
});

test("deleting a device book with its marks deletes its highlights", async ({ page }) => {
  await page.goto("./");
  await page.locator('input[type="file"][accept*=".epub"]').setInputFiles({ name: "own.epub", mimeType: "application/epub+zip", buffer: ownBook().buffer });
  await expect(page.locator(".flow")).toContainText("Filler paragraph number 0");
  await page.waitForTimeout(400);
  const words = await select(page, 1, 0, 20);
  await bar(page).getByRole("button", { name: "Highlight: Yellow" }).click();
  await expect.poll(() => drawn(page, "yellow")).toEqual([words]);
  expect((await counts(page))[0]).toBe(1);
  await page.goto("my-books/");
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete book, bookmarks and position" }).click();
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await expect.poll(() => counts(page)).toEqual([0, 0]);
});
