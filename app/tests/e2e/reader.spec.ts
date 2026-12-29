import { expect, test } from "@playwright/test";
import { auditPages, onScreen, openBook, openChapter, ownBook, savedPosition, setSettings } from "./helpers";

// Requests made through the service worker cannot be intercepted by page.route, so the
// reader tests run without it. offline.spec.ts covers the worker.
test.use({ serviceWorkers: "block" });

const EN = "as-a-man-thinketh";
const UR = "bazm-e-aakhir";
/** A chapter of it that runs over several screens. */
const LONG = 3;
const DEFAULT = { theme: "light", mode: "pages" };

async function readToMiddle(page: import("@playwright/test").Page) {
  await openBook(page, EN);
  await openChapter(page, 2);
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(500);
  const position = await savedPosition(page, EN);
  expect(position.chapterId).toBe("03");
  expect(position.block + position.offset).toBeGreaterThan(0);
  expect(await onScreen(page, position.snippet)).toBe(true);
  return position;
}

test("the same sentence stays through settings, rotation and reopening", async ({ page }) => {
  const position = await readToMiddle(page);
  const steps = [
    { ...DEFAULT, en: { size: 30 } },
    { ...DEFAULT, en: { size: 15, margin: 2 }, theme: "black" },
    { ...DEFAULT, mode: "scroll", theme: "sepia" },
    { ...DEFAULT },
  ];
  for (const step of steps) {
    await setSettings(page, step);
    expect(await onScreen(page, position.snippet), JSON.stringify(step)).toBe(true);
  }
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await page.waitForTimeout(600);
  expect(await onScreen(page, position.snippet), "rotated").toBe(true);
  await page.setViewportSize(size);
  await page.waitForTimeout(600);
  expect(await onScreen(page, position.snippet), "rotated back").toBe(true);

  await page.goto("./");
  await page.locator(".continue a.primary").click();
  await expect(page.locator(".message")).toHaveCount(0);
  await page.waitForTimeout(400);
  expect(await onScreen(page, position.snippet), "reopened").toBe(true);
  const after = await savedPosition(page, EN);
  expect([after.block, after.offset]).toEqual([position.block, position.offset]);
});

test("a corrected earlier paragraph does not move the reader", async ({ page }) => {
  const position = await readToMiddle(page);
  await page.route(`**/data/${EN}/03.json`, async (route) => {
    const chapter = await (await route.fetch()).json();
    const added = "This sentence was added by a correction. ".repeat(12);
    chapter.blocks.unshift({ type: "p", html: added, text: added });
    await route.fulfill({ json: chapter });
  });
  await page.reload();
  await expect(page.locator(".message")).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(page.locator(".flow")).toContainText("added by a correction");
  expect(await onScreen(page, position.snippet)).toBe(true);
});

test("Urdu runs right to left, by key, tap and swipe", async ({ page }, info) => {
  // Keep the chapter longer than one screen on desktop.
  if (info.project.name.includes("desktop")) await page.setViewportSize({ width: 1440, height: 560 });
  await openBook(page, UR);
  await openChapter(page, LONG);
  const flow = page.locator(".flow");
  await expect(flow).toHaveAttribute("dir", "rtl");
  const shift = () => flow.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
  const settle = () => page.waitForTimeout(300);

  await page.keyboard.press("ArrowLeft");
  await settle();
  const second = await shift();
  expect(second, "next page lies to the left").toBeGreaterThan(0);
  await page.keyboard.press("ArrowRight");
  await settle();
  expect(await shift()).toBe(0);

  const box = (await page.locator(".surface").boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.08, box.y + box.height / 2);
  await settle();
  expect(await shift(), "left edge is forward").toBe(second);
  await page.mouse.click(box.x + box.width * 0.92, box.y + box.height / 2);
  await settle();

  // Swiping right moves forward.
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await settle();
  const selected = await page.evaluate(() => getSelection()?.toString().length ?? 0);
  if (!selected) expect(await shift(), "swipe right").toBe(second);

  // Progress fills from the right.
  const fill = await page.locator(".quiet-line").evaluate((line) => {
    const span = line.firstElementChild!.getBoundingClientRect();
    return line.getBoundingClientRect().right - span.right;
  });
  expect(Math.abs(fill)).toBeLessThan(1);

  if (info.project.name.includes("desktop")) {
    await page.keyboard.press("ArrowRight");
    await settle();
    const [first, last] = await page.evaluate(() => {
      const rects = [...document.querySelectorAll(".flow .block")].flatMap((b) => [...b.getClientRects()]);
      return [rects[0]!.left, Math.min(...rects.slice(0, 6).map((r) => r.left))];
    });
    expect(first, "first column is the right one").toBeGreaterThan(last);
  }
});

test("English stays left to right inside the Urdu interface", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "اردو" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await openBook(page, EN);
  await openChapter(page, 2);
  await expect(page.locator(".flow")).toHaveAttribute("dir", "ltr");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  expect(await page.locator(".flow").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41)).toBeLessThan(0);
});

for (const [name, id, chapter, key] of [
  ["English", EN, 1, "en"],
  ["Urdu", UR, LONG, "ur"],
] as const) {
  for (const size of key === "ur" ? [18, 22, 36] : [15, 30]) {
    test(`every word of ${name} is on exactly one page at ${size}px`, async ({ page }, info) => {
      await openBook(page, id);
      await setSettings(page, { ...DEFAULT, [key]: { size } });
      await openChapter(page, chapter);
      await page.screenshot({ path: `test-results/shots/${info.project.name}-${key}-${size}.png` });
      expect(await auditPages(page)).toEqual([]);
    });
  }
}

test("resting screen is only text; Back closes a sheet before leaving", async ({ page }) => {
  await page.goto("./");
  await openBook(page, EN);
  await expect(page.locator(".bar")).toHaveCount(0);
  const box = (await page.locator(".surface").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator(".bar")).toHaveCount(2);
  await page.getByRole("button", { name: "Text settings" }).last().click();
  await expect(page.locator("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Sepia" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "sepia");
  await page.goBack();
  await expect(page.locator("dialog")).toHaveCount(0);
  expect(page.url()).toContain("read/");
  await page.goBack();
  await expect(page.locator(".home")).toBeVisible();
});

test("bookmarks and search jump, and offer the way back", async ({ page }) => {
  await openBook(page, EN);
  await openChapter(page, 1);
  await page.keyboard.press("b");
  await openChapter(page, 4);
  await page.keyboard.press("t");
  await page.getByRole("tab", { name: "Bookmarks" }).click();
  await page.locator("dialog .list li button").first().click();
  await page.waitForTimeout(500);
  await expect(page.getByRole("button", { name: "Back to where you were" })).toBeVisible();

  await page.keyboard.press("/");
  await page.locator(".search-input").fill("calmness");
  await page.locator("dialog .list button").first().click();
  await page.waitForTimeout(500);
  expect(await onScreen(page, "ALMNESS of mind")).toBe(true);
});


test("a book that fails to load can be retried without losing the place", async ({ page }) => {
  const position = await readToMiddle(page);
  let fail = true;
  await page.route(`**/data/${EN}/03.json`, (route) => (fail ? route.abort() : route.continue()));
  await page.reload();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  expect((await savedPosition(page, EN)).offset).toBe(position.offset);
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".message")).toHaveCount(0);
  await page.waitForTimeout(400);
  expect(await onScreen(page, position.snippet)).toBe(true);
});

test("pinned contents sit beside the text and leave the keyboard working", async ({ page }, info) => {
  test.skip(!info.project.name.includes("desktop"), "wide screens only");
  await page.setViewportSize({ width: 1440, height: 560 });
  await openBook(page, UR);
  await setSettings(page, { ...DEFAULT, pinned: true });
  await page.locator("aside.pinned .list button").nth(LONG).click();
  await page.waitForTimeout(400);
  const aside = (await page.locator("aside.pinned").boundingBox())!;
  expect(aside.x, "on the right for Urdu").toBeGreaterThan(700);
  await page.keyboard.press("t");
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(300);
  expect(await page.locator(".flow").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41)).toBeGreaterThan(0);
});

for (const id of [EN, UR]) {
  test(`the text is centred on the screen: ${id}`, async ({ page }) => {
    await openBook(page, id);
    const flow = (await page.locator(".flow").boundingBox())!;
    const surface = (await page.locator(".surface").boundingBox())!;
    const left = flow.x - surface.x;
    const right = surface.x + surface.width - (flow.x + flow.width);
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
    expect(left).toBeGreaterThanOrEqual(14);
  });
}

/** The link the QR code carries for the place on screen. */
async function shareLink(page: import("@playwright/test").Page, id: string) {
  await page.goto(`read/?b=${id}&share=1`);
  const url = await page.locator("dialog svg.qr").getAttribute("data-url");
  expect(page.url()).not.toContain("share=");
  return url!;
}

test("continue on phone: the link opens the same sentence on a device with no place", async ({ page, browser }, info) => {
  const position = await readToMiddle(page);
  const url = await shareLink(page, EN);
  const parsed = new URL(url);
  // Only the book id goes to the server; the place stays in the fragment.
  expect([...parsed.searchParams.keys()]).toEqual(["b"]);
  expect(parsed.hash).toContain("c=03");

  const context = await browser.newContext({ viewport: info.project.use.viewport });
  const phone = await context.newPage();
  await phone.goto(url);
  await expect(phone.locator(".message")).toHaveCount(0);
  await expect.poll(async () => (await savedPosition(phone, EN))?.block).toBe(position.block);
  expect(await onScreen(phone, position.snippet)).toBe(true);
  await expect.poll(() => new URL(phone.url()).hash).toBe("");
  await expect(phone.locator("dialog")).toHaveCount(0);
  await context.close();
});

test("continue on phone: a different place on this device is never replaced unasked", async ({ page }) => {
  await readToMiddle(page);
  const url = await shareLink(page, EN);
  await openBook(page, EN);
  await openChapter(page, 4);
  await page.waitForTimeout(500);
  const mine = await savedPosition(page, EN);

  await page.goto("./");
  await page.goto(url);
  await expect(page.getByRole("dialog", { name: "Which place do you want to keep?" })).toBeVisible();
  expect((await savedPosition(page, EN)).chapterId, "nothing changes before the answer").toBe(mine.chapterId);
  await page.getByRole("button", { name: "Keep the place on this device" }).click();
  await expect(page.locator("dialog")).toHaveCount(0);
  expect(await savedPosition(page, EN)).toEqual(mine);
  expect(new URL(page.url()).hash).toBe("");

  await page.goto("./");
  await page.goto(url);
  await page.getByRole("button", { name: "Go to the place from the link" }).click();
  await expect.poll(async () => (await savedPosition(page, EN)).chapterId).toBe("03");
  await expect(page.getByRole("button", { name: "Back to where you were" })).toBeVisible();
});

test("continue on phone: a place in your own book waits for the same file", async ({ page }) => {
  const file = ownBook();
  const snippet = "Filler paragraph number 30 was invented";
  const place = `c=CHAPTER&b=30&o=0&f=0.75&v=x&s=${encodeURIComponent(snippet.slice(0, 24))}`;
  await page.goto(`read/?b=${file.id}#${place}`);
  await expect(page.locator(".message")).toContainText("A link cannot carry a file");

  await page.goto("./");
  await page.locator('input[type="file"]').setInputFiles({ name: "own.epub", mimeType: "application/epub+zip", buffer: file.buffer });
  await expect(page.locator(".flow")).toContainText("Filler paragraph");
  await expect.poll(async () => (await savedPosition(page, file.id))?.block).toBe(30);
  expect(await onScreen(page, snippet)).toBe(true);

  // Applied once: opening it again asks nothing.
  await page.reload();
  await expect(page.locator(".flow")).toContainText("Filler paragraph");
  await expect(page.locator(".message")).toHaveCount(0);
  await expect(page.locator("dialog")).toHaveCount(0);
  // Mistakes can only be reported in library books.
  await page.keyboard.press("t");
  await expect(page.getByRole("button", { name: "Continue on phone" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Report a mistake" })).toHaveCount(0);
});

test("a chapter that will not open keeps the controls and the way back", async ({ page }) => {
  await openBook(page, EN);
  await page.route(`**/data/${EN}/06.json`, (route) => route.abort());
  await openChapter(page, 5);
  await expect(page.getByRole("heading", { name: "This chapter did not open" })).toBeVisible();
  await expect(page.locator(".bar.top .subtitle")).toContainText("Chapter 6");
  const before = await savedPosition(page, EN);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(500);
  expect(await savedPosition(page, EN), "hidden pages are not turned").toEqual(before);
  await expect(page.getByRole("button", { name: "Add bookmark" })).toBeDisabled();
  await page.keyboard.press("t");
  await page.locator("dialog .list button").nth(1).click();
  await expect(page.locator(".message")).toHaveCount(0);
});

test("the bookmark ribbon and the empty list", async ({ page }) => {
  await openBook(page, EN);
  await openChapter(page, 1);
  await page.keyboard.press("b");
  await page.keyboard.press("t");
  await page.getByRole("tab", { name: "Bookmarks" }).click();
  await expect(page.locator("dialog .list li")).toHaveCount(1);
  await page.locator("dialog").getByRole("button", { name: "Remove bookmark" }).click();
  await expect(page.getByText("No bookmarks yet")).toBeVisible();
});
