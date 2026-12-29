/** The place is never lost, and reading picks up where it stopped. */
import { expect, test, type Page } from "@playwright/test";
import { onScreen, openBook, openChapter, ownBook, savedPosition, setSettings } from "./helpers";

test.use({ serviceWorkers: "block" });

const EN = "as-a-man-thinketh";
const UR = "bazm-e-aakhir";

const settled = (page: Page) => page.waitForTimeout(450);
/** The page comes back to its place: wait for the text, then let fonts land. */
async function ready(page: Page) {
  await expect(page.locator(".flow .block").first()).toBeAttached();
  await expect(page.locator(".message")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await settled(page);
}
const turn = async (page: Page, times = 1, key = "ArrowRight") => {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
    await page.waitForTimeout(250);
  }
};
const shift = (page: Page) => page.locator(".flow").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
const scrollTop = (page: Page) => page.locator(".stage").evaluate((el) => el.scrollTop);
const scrollBy = (page: Page, top: number) => page.locator(".stage").evaluate((el, by) => el.scrollBy(0, by), top);

/** Chapter 3, a few pages in. */
async function readIn(page: Page) {
  await openBook(page, EN);
  await openChapter(page, 2);
  await turn(page, 3);
  await settled(page);
  const position = await savedPosition(page, EN);
  expect(position.chapterId).toBe("03");
  expect(position.block + position.offset).toBeGreaterThan(0);
  return position;
}

async function scrolledIn(page: Page) {
  await openBook(page, EN);
  await setSettings(page, { mode: "scroll" });
  await openChapter(page, 2);
  await scrollBy(page, 900);
  await settled(page);
  return savedPosition(page, EN);
}

test("a page turn is on disk at once, before the browser can kill the tab", async ({ page }) => {
  await openBook(page, EN);
  await openChapter(page, 2);
  // Turn and read the saved place in the same task: no timer can have run.
  const [before, after] = await page.evaluate((key) => {
    const saved = () => localStorage.getItem(key);
    const first = saved();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    return [first, saved()];
  }, `khazana:pos:${EN}`);
  expect(JSON.parse(after!).offset + JSON.parse(after!).block).toBeGreaterThan(0);
  expect(after).not.toBe(before);
});

test("closing the tab right after a page turn keeps the page", async ({ context, page }) => {
  await openBook(page, EN);
  await openChapter(page, 2);
  await page.keyboard.press("ArrowRight");
  await page.close();
  const again = await context.newPage();
  await openBook(again, EN);
  await ready(again);
  const position = await savedPosition(again, EN);
  expect(position.block + position.offset).toBeGreaterThan(0);
  expect(await onScreen(again, position.snippet)).toBe(true);
});

test("a long scroll is saved while it is still moving", async ({ page }) => {
  await openBook(page, EN);
  await setSettings(page, { mode: "scroll" });
  await openChapter(page, 2);
  const start = await savedPosition(page, EN);
  // Never pausing long enough for a "scroll has stopped" timer.
  await page.locator(".stage").evaluate(async (el) => {
    for (let i = 0; i < 25; i++) {
      el.scrollBy(0, 40);
      await new Promise((done) => setTimeout(done, 60));
    }
  });
  const during = await savedPosition(page, EN);
  expect([during.block, during.offset]).not.toEqual([start.block, start.offset]);
});

for (const event of ["pagehide", "visibilitychange"]) {
  test(`scrolling then switching away (${event}) saves at once`, async ({ page }) => {
    await openBook(page, EN);
    await setSettings(page, { mode: "scroll" });
    await openChapter(page, 2);
    const start = await savedPosition(page, EN);
    const after = await page.locator(".stage").evaluate(
      async (el, [type, key]) => {
        el.scrollBy(0, 900);
        // One frame, so the scroll event has arrived.
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        if (type === "pagehide") dispatchEvent(new PageTransitionEvent("pagehide"));
        else {
          Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
          document.dispatchEvent(new Event("visibilitychange"));
        }
        return localStorage.getItem(key!);
      },
      [event, `khazana:pos:${EN}`],
    );
    const position = JSON.parse(after!);
    expect([position.block, position.offset]).not.toEqual([start.block, start.offset]);
  });
}

test("scroll mode: reload, rotation and mode changes keep the sentence", async ({ page }) => {
  const position = await scrolledIn(page);
  await page.reload();
  await ready(page);
  expect(await onScreen(page, position.snippet), "reload").toBe(true);
  const size = page.viewportSize()!;
  for (let i = 0; i < 3; i++) {
    await page.setViewportSize({ width: size.height, height: size.width });
    await page.waitForTimeout(600);
    expect(await onScreen(page, position.snippet), "rotated").toBe(true);
    await page.setViewportSize(size);
    await page.waitForTimeout(600);
  }
  const after = await savedPosition(page, EN);
  expect([after.block, after.offset]).toEqual([position.block, position.offset]);
  await setSettings(page, { mode: "pages" });
  await ready(page);
  expect(await onScreen(page, position.snippet), "pages").toBe(true);
});

test("changing the text size straight after scrolling keeps where the scroll ended", async ({ page }) => {
  await scrolledIn(page);
  const bars = await page.locator(".surface").boundingBox();
  await page.mouse.click(bars!.x + bars!.width / 2, bars!.y + bars!.height / 2);
  await page.getByRole("button", { name: "Text settings" }).last().click();
  await scrollBy(page, 700);
  await page.waitForTimeout(40);
  const moved = await scrollTop(page);
  expect(moved).toBeGreaterThan(1200);
  await page.getByRole("button", { name: "Larger text" }).click();
  await page.waitForTimeout(600);
  expect(await scrollTop(page), "not thrown back to the earlier place").toBeGreaterThan(1200);
});

test("returning to a chapter opens it where it was left, with the start one tap away", async ({ page }) => {
  const position = await readIn(page);
  const at = await shift(page);
  await openChapter(page, 4);
  await expect(page.getByRole("button", { name: "Start of chapter" })).toHaveCount(0);
  await openChapter(page, 2);
  expect(await shift(page)).toBe(at);
  expect(await onScreen(page, position.snippet)).toBe(true);
  expect((await savedPosition(page, EN)).offset).toBe(position.offset);
  // Still there after the whole reader has been closed and opened again.
  await openChapter(page, 4);
  await page.reload();
  await ready(page);
  await openChapter(page, 2);
  expect(await onScreen(page, position.snippet)).toBe(true);
  await page.getByRole("button", { name: "Start of chapter" }).click();
  await settled(page);
  expect(await shift(page)).toBe(0);
  expect((await savedPosition(page, EN)).offset).toBe(0);
  await expect(page.getByRole("button", { name: "Start of chapter" })).toHaveCount(0);
});

test("turning forward lands at a chapter's start, turning back at its end", async ({ page }) => {
  await readIn(page);
  await openChapter(page, 1);
  // To the end of chapter 2, then over the edge into chapter 3, which was left in the middle.
  for (let i = 0; i < 80 && (await savedPosition(page, EN)).chapterId === "02"; i++) await turn(page);
  await settled(page);
  expect((await savedPosition(page, EN)).chapterId).toBe("03");
  expect(await shift(page)).toBe(0);
  await turn(page, 1, "ArrowLeft");
  await settled(page);
  expect((await savedPosition(page, EN)).chapterId).toBe("02");
  expect(await shift(page)).toBeLessThan(0);
});

test("scroll mode: next and previous chapter buttons return to the place left", async ({ page }) => {
  const position = await scrolledIn(page);
  await page.getByRole("button", { name: "Next chapter" }).click();
  await expect.poll(async () => (await savedPosition(page, EN)).chapterId).toBe("04");
  expect(await scrollTop(page)).toBe(0);
  await page.getByRole("button", { name: "Previous chapter" }).click();
  await expect.poll(async () => (await savedPosition(page, EN)).chapterId).toBe("03");
  await settled(page);
  expect(await onScreen(page, position.snippet)).toBe(true);
  await page.getByRole("button", { name: "Start of chapter" }).click();
  await settled(page);
  expect(await scrollTop(page)).toBe(0);
});

test("book page: a chapter row opens that chapter and Continue still resumes", async ({ page }) => {
  const position = await readIn(page);
  await page.goto(`book/${EN}/`);
  await page.locator(".chapter-list li").nth(4).getByRole("link").click();
  await ready(page);
  await expect.poll(async () => (await savedPosition(page, EN)).chapterId).toBe("05");
  expect(new URL(page.url()).searchParams.has("c"), "a reload must not jump again").toBe(false);
  await expect(page.getByRole("button", { name: "Back to where you were" })).toBeVisible();
  await turn(page, 2);
  const fifth = await savedPosition(page, EN);
  await page.reload();
  await ready(page);
  expect(await onScreen(page, fifth.snippet)).toBe(true);
  // The row of a chapter read before opens at the place left in it.
  await page.goto(`book/${EN}/`);
  await page.locator(".chapter-list li").nth(2).getByRole("link").click();
  await ready(page);
  expect(await onScreen(page, position.snippet)).toBe(true);
  await expect(page.getByRole("button", { name: "Start of chapter" })).toBeVisible();
  await page.getByRole("button", { name: "Back to where you were" }).click();
  await settled(page);
  expect(await onScreen(page, fifth.snippet)).toBe(true);
  // "Continue from chapter N" from the book page.
  await openChapter(page, 2);
  await page.goto(`book/${EN}/`);
  await page.getByRole("link", { name: "Continue from chapter 3" }).click();
  await ready(page);
  expect(await onScreen(page, position.snippet)).toBe(true);
});

test("a chapter row whose chapter will not load leaves the saved place alone", async ({ page }) => {
  const position = await readIn(page);
  await page.route(`**/data/${EN}/06.json`, (route) => route.abort());
  await page.goto(`read/?b=${EN}&c=06`);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(await savedPosition(page, EN)).toEqual(position);
});

// ---------- Continue reading ----------

/** A small valid PDF with invented text. */
function pdf(pages = 8) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids: number[] = [];
  for (let n = 1; n <= pages; n++) {
    const data = `BT /F1 28 Tf 40 760 Td (Sample page ${n}) Tj ET`;
    objects.push(`<< /Length ${data.length} >>\nstream\n${data}\nendstream`);
    kids.push(objects.length + 1);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${objects.length} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
  }
  objects[1] = `<< /Type /Pages /Count ${pages} /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] >>`;
  let out = "%PDF-1.7\n";
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

async function openFile(page: Page, name: string, buffer: Buffer) {
  await page.goto("my-books/");
  await page.locator('input[type="file"][accept*=".epub"]').setInputFiles({
    name, mimeType: name.endsWith("pdf") ? "application/pdf" : "application/epub+zip", buffer,
  });
  await page.waitForURL(/read\/\?b=device/);
}
const idOf = (page: Page) => new URL(page.url()).searchParams.get("b")!;
const pdfReady = (page: Page) => expect(page.locator(".pdf-page canvas").first()).toBeVisible();

test("a PDF saves while it scrolls, and comes back to the page", async ({ page }) => {
  await openFile(page, "long.pdf", pdf(20));
  await pdfReady(page);
  const id = idOf(page);
  await page.locator(".pdf-scroll").evaluate(async (el) => {
    for (let i = 0; i < 25; i++) {
      el.scrollBy(0, 200);
      await new Promise((done) => setTimeout(done, 60));
    }
  });
  expect((await savedPosition(page, id))?.block, "saved without ever stopping").toBeGreaterThan(1);
  await settled(page);
  const position = await savedPosition(page, id);
  // The count names the page filling most of the screen, which may be the one after the saved line.
  const shown = await page.locator(".pdf-count").textContent();
  await page.reload();
  await pdfReady(page);
  await settled(page);
  await expect(page.locator(".pdf-count")).toHaveText(shown!);
  expect((await savedPosition(page, id))?.block).toBe(position.block);
});

const cards = (page: Page) => page.locator("[data-book]");

test("home lists every book in progress, newest first; hiding one keeps its place", async ({ page }) => {
  await page.setViewportSize(page.viewportSize()!.width < 900 ? { width: 360, height: 740 } : { width: 1440, height: 560 });
  // A book opened and not read is not in progress.
  await openBook(page, "the-prophet");
  const file = ownBook();
  await openFile(page, "own.epub", file.buffer);
  await ready(page);
  await turn(page, 2);
  await openFile(page, "notes.pdf", pdf());
  await pdfReady(page);
  const pdfId = idOf(page);
  await page.locator(".pdf-scroll").evaluate((el) => el.scrollBy(0, 2000));
  await settled(page);
  await openBook(page, UR);
  await openChapter(page, 3);
  await turn(page, 2, "ArrowLeft");
  const position = await readIn(page);
  await page.keyboard.press("b");
  await settled(page);

  await page.goto("./");
  const ids = () => cards(page).evaluateAll((list) => list.map((el) => (el as HTMLElement).dataset.book));
  await expect.poll(ids).toEqual([EN, UR, pdfId, file.id]);
  await expect(cards(page).nth(0)).toContainText("Chapter 3");
  await expect(cards(page).nth(2)).toContainText(/Page \d/);
  await expect(cards(page).locator(".bar-line")).toHaveCount(4);
  await expect(cards(page).locator(".cover")).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const wide = page.viewportSize()!.width >= 900;
  if (wide) await expect(page.locator(".reading-now li")).toHaveCount(4);
  else {
    // The library is not pushed far away: the first shelf begins about one screen down, however many books there are.
    expect((await page.locator(".shelf-section").first().boundingBox())!.y).toBeLessThan(740 * 1.2);
  }
  const project = test.info().project.name;
  await page.screenshot({ path: `test-results/shots/${project}-continue-en.png` });

  await page.getByRole("button", { name: /Remove from this list: As a Man/ }).click();
  await expect.poll(ids).toEqual([UR, pdfId, file.id]);
  if (wide) await expect(page.locator(".reading-now li")).toHaveCount(3);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(ids).toEqual([EN, UR, pdfId, file.id]);
  await page.getByRole("button", { name: /Remove from this list: As a Man/ }).click();
  await page.reload();
  await expect.poll(ids).toEqual([UR, pdfId, file.id]);
  expect(await savedPosition(page, EN), "the place is kept").toEqual(position);
  await expect(page.locator(".marked")).toContainText("As a Man");

  // Opening it again, without turning a page, brings it back to the top at the same place.
  await openBook(page, EN);
  await ready(page);
  expect(await onScreen(page, position.snippet)).toBe(true);
  await page.goto("./");
  await expect.poll(ids).toEqual([EN, UR, pdfId, file.id]);

  // One tap resumes, and opening an older book moves it first.
  await cards(page).nth(1).getByRole("link").first().click();
  await ready(page);
  await page.goto("./");
  await expect.poll(ids).toEqual([UR, EN, pdfId, file.id]);

  await page.getByRole("button", { name: "اردو" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: `test-results/shots/${project}-continue-ur.png` });
});
