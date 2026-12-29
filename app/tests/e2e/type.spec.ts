import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { auditPages, onScreen, openBook, openChapter, savedPosition, setSettings } from "./helpers";

test.use({ serviceWorkers: "block" });

const EN = "as-a-man-thinketh";
const UR = "bazm-e-aakhir";
const LONG = 3;
const DEFAULT = { theme: "light", mode: "pages" };
const URDU = ["nastaliq", "gulzar", "naskh", "scheherazade", "amiri", "lateef"];
const ENGLISH = ["literata", "sourceserif", "sourcesans", "atkinson", "sans"];
const OPTIONAL = /\/(gulzar|scheherazade-new|amiri|lateef|source-serif-4|source-sans-3|atkinson-hyperlegible)-[^/]*\.woff2?$/;
/** A real, openly licensed font file, standing in for one of the reader's own. */
const FONT_FILE = readFileSync("node_modules/@fontsource/gulzar/files/gulzar-arabic-400-normal.woff2");

const openAa = async (page: Page) => {
  const box = (await page.locator(".surface").boundingBox())!;
  if (!(await page.locator(".bar").count())) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByRole("button", { name: "Text settings" }).last().click();
  await expect(page.locator("dialog")).toBeVisible();
};
const closeSheet = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toHaveCount(0);
  // Then the controls. The reader may not yet have heard that the sheet is gone, so ask until they go.
  await expect(async () => {
    if (await page.locator(".bar").count()) await page.keyboard.press("Escape");
    await expect(page.locator(".bar")).toHaveCount(0, { timeout: 500 });
  }).toPass();
};
const family = (page: Page) => page.locator(".flow").evaluate((el) => getComputedStyle(el).fontFamily);

async function toMiddle(page: Page, id: string, chapter: number) {
  await openBook(page, id);
  await openChapter(page, chapter);
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press(id === UR ? "ArrowLeft" : "ArrowRight");
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(500);
  return savedPosition(page, id);
}

for (const [name, id, chapter, key, fonts, size] of [
  ["Urdu", UR, LONG, "ur", URDU, 28],
  ["English", EN, 1, "en", ENGLISH, 22],
] as const) {
  for (const font of fonts) {
    test(`every word of ${name} is on exactly one page in ${font}`, async ({ page }, info) => {
      await openBook(page, id);
      await setSettings(page, { ...DEFAULT, [key]: { font, size } });
      await openChapter(page, chapter);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `test-results/shots/${info.project.name}-font-${font}.png` });
      expect(await auditPages(page)).toEqual([]);
    });
  }

  test(`changing the ${name} font keeps the reader at the same sentence`, async ({ page }) => {
    const position = await toMiddle(page, id, chapter);
    await openAa(page);
    for (const font of [...fonts.slice(1), fonts[0]!]) {
      await page.locator(`dialog .fonts button[data-value="${font}"]`).click();
      await expect(page.locator(`dialog .fonts button[data-value="${font}"]`)).toHaveAttribute("aria-pressed", "true");
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      expect(await onScreen(page, position.snippet), font).toBe(true);
    }
    const after = await savedPosition(page, id);
    expect([after.block, after.offset]).toEqual([position.block, position.offset]);
  });
}

test("a font is downloaded only when it is chosen, and nothing leaves the site", async ({ page, baseURL }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await openBook(page, UR);
  await openAa(page);
  await page.waitForTimeout(500);
  expect(asked.filter((url) => OPTIONAL.test(url))).toEqual([]);
  await page.locator('dialog .fonts button[data-value="gulzar"]').click();
  await expect.poll(() => asked.some((url) => /gulzar-arabic/.test(url))).toBe(true);
  expect(asked.filter((url) => OPTIONAL.test(url) && !url.includes("gulzar"))).toEqual([]);
  expect(asked.filter((url) => !url.startsWith(new URL(baseURL!).origin) && !/^(blob|data):/.test(url))).toEqual([]);
});

test("the optional fonts are not part of the offline download", async ({ request }) => {
  const worker = await (await request.get("sw.js")).text();
  expect(worker).toContain("noto-nastaliq-urdu-arabic");
  expect(worker).not.toMatch(/(gulzar|scheherazade-new|amiri|lateef|source-serif-4|source-sans-3|atkinson-hyperlegible)-[a-z]/);
});

test("a font from the device can be added, survives reopening, and be removed", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (message) => /Content Security Policy/i.test(message.text()) && blocked.push(message.text()));
  const position = await toMiddle(page, UR, LONG);
  await openAa(page);
  const input = page.locator('dialog input[type="file"]');

  await input.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a font") });
  await expect(page.locator(".font-error")).toHaveText("Choose a TTF, OTF, WOFF or WOFF2 file.");
  await input.setInputFiles({ name: "broken.ttf", mimeType: "font/ttf", buffer: Buffer.from("x".repeat(500)) });
  await expect(page.locator(".font-error")).toHaveText("This file is damaged or is not a font.");
  // The right first bytes and nothing else: only the browser's own check catches this.
  const hollow = Buffer.concat([Buffer.from([0, 1, 0, 0]), Buffer.alloc(400)]);
  await input.setInputFiles({ name: "hollow.ttf", mimeType: "font/ttf", buffer: hollow });
  await expect(page.locator(".font-error")).toBeVisible();
  await expect(page.locator(".own-fonts li")).toHaveCount(0);

  await input.setInputFiles({ name: "My Nastaleeq.woff2", mimeType: "font/woff2", buffer: FONT_FILE });
  await expect(page.locator(".own-fonts li")).toContainText("My Nastaleeq");
  await expect(page.locator(".font-error")).toHaveCount(0);
  await expect.poll(() => family(page)).toContain("kk-own-");
  await page.waitForTimeout(500);
  expect(await onScreen(page, position.snippet)).toBe(true);

  await page.reload();
  await expect(page.locator(".message")).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await family(page)).toContain("kk-own-");
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.includes("kk-own-") && f.status === "loaded"))).toBe(true);
  expect(await onScreen(page, position.snippet)).toBe(true);

  await openAa(page);
  await page.getByRole("button", { name: "Remove font: My Nastaleeq" }).click();
  await expect(page.locator(".own-fonts li")).toHaveCount(0);
  await expect.poll(() => family(page)).not.toContain("kk-own-");
  await expect(page.locator('dialog .fonts button[data-value="nastaliq"]')).toHaveAttribute("aria-pressed", "true");
  expect(blocked).toEqual([]);
});

test("paragraphs, and the black and white theme", async ({ page }, info) => {
  await openBook(page, EN);
  await openChapter(page, 2);
  await openAa(page);
  const paragraph = page.locator(".flow .block-p").nth(1);
  const look = () => paragraph.evaluate((el) => [getComputedStyle(el).textIndent, getComputedStyle(el).marginBottom]);
  expect((await look())[1]).toBe("0px");
  await page.getByRole("button", { name: "Spaced apart" }).click();
  await expect.poll(async () => (await look())[0]).toBe("0px");
  expect((await look())[1]).not.toBe("0px");
  await page.getByRole("button", { name: "Black & white" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "bw");
  const colours = await page.locator(".flow").evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el.closest(".reader")!).backgroundColor]);
  expect(colours).toEqual(["rgb(0, 0, 0)", "rgb(255, 255, 255)"]);
  await page.screenshot({ path: `test-results/shots/${info.project.name}-bw-aa.png` });
  await closeSheet(page);
  const box = (await page.locator(".surface").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.screenshot({ path: `test-results/shots/${info.project.name}-bw-controls.png` });
});

test("focused reading hides everything, is reached by one tap, and is easy to leave", async ({ page }, info) => {
  const position = await toMiddle(page, EN, 2);
  await openAa(page);
  await page.getByRole("group", { name: "Focused reading" }).getByRole("button", { name: "On" }).click();
  await closeSheet(page);
  await expect(page.locator(".bar")).toHaveCount(0);
  await expect(page.locator(".running-title")).toHaveCount(0);
  await expect(page.locator(".footer-progress")).toBeHidden();
  await page.waitForTimeout(500);
  expect(await onScreen(page, position.snippet)).toBe(true);
  await page.screenshot({ path: `test-results/shots/${info.project.name}-focus.png` });

  await page.keyboard.press("Escape");
  await expect(page.locator(".bar")).not.toHaveCount(0);
  await page.getByRole("button", { name: "Leave focused reading" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".running-title")).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("khazana:settings")!).focus)).toBe(false);
});

test("the screen is kept awake only while focused", async ({ page }) => {
  await page.addInitScript(() => {
    const log: string[] = [];
    Object.assign(window, { wakeLog: log });
    const request = async () => {
      log.push("request");
      const lock = { released: false, release: async () => void ((lock.released = true), log.push("release")) };
      return lock;
    };
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
  });
  const log = () => page.evaluate(() => (window as unknown as { wakeLog: string[] }).wakeLog);
  await openBook(page, EN);
  expect(await log()).toEqual([]);
  await openAa(page);
  const focus = page.getByRole("group", { name: "Focused reading" });
  await focus.getByRole("button", { name: "On" }).click();
  await expect.poll(log).toEqual(["request"]);
  await focus.getByRole("button", { name: "Off" }).click();
  await expect.poll(log).toEqual(["request", "release"]);
});

for (const [id, chapter, key] of [[EN, 2, "ArrowRight"], [UR, LONG, "ArrowLeft"]] as const) {
  test(`the reading guide keeps the place in the clear band: ${id}`, async ({ page }, info) => {
    await openBook(page, id);
    await setSettings(page, { ...DEFAULT, mode: "scroll", focus: true, guide: true });
    await openChapter(page, chapter);
    const clear = () =>
      page.evaluate(() => {
        const [a, b] = [...document.querySelectorAll(".reading-guide i")].map((el) => el.getBoundingClientRect());
        return { top: a!.bottom, bottom: b!.top, above: a!.height };
      });
    expect((await clear()).above, "the first lines are not dimmed").toBe(0);
    await page.keyboard.press(key);
    await page.keyboard.press(key);
    await page.keyboard.press(key);
    await page.waitForTimeout(900);
    expect((await clear()).above).toBeGreaterThan(0);
    const position = await savedPosition(page, id);
    expect(position.block + position.offset).toBeGreaterThan(0);
    const inBand = async () => {
      const { top, bottom } = await clear();
      const y = await page.evaluate((needle) => {
        for (const block of document.querySelectorAll(".flow .block")) {
          const at = block.textContent!.indexOf(needle);
          if (at === -1) continue;
          const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
          let seen = 0;
          while (walker.nextNode()) {
            const node = walker.currentNode as Text;
            if (at < seen + node.length) {
              const range = document.createRange();
              range.setStart(node, at - seen);
              range.setEnd(node, at - seen + 1);
              const r = range.getBoundingClientRect();
              return r.top + r.height / 2;
            }
            seen += node.length;
          }
        }
        return -1;
      }, position.snippet);
      return y > top - 2 && y < bottom + 2;
    };
    expect(await inBand(), "after scrolling").toBe(true);
    await page.reload();
    await expect(page.locator(".message")).toHaveCount(0);
    await page.waitForTimeout(600);
    expect(await inBand(), "after reopening").toBe(true);
    await page.screenshot({ path: `test-results/shots/${info.project.name}-guide-${id}.png` });
  });
}
