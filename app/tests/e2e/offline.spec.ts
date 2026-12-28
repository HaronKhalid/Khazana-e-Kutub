import { expect, test, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { zipSync, strToU8 } from "fflate";
import ts from "typescript";
import { onScreen, openBook, savedPosition, setSettings } from "./helpers";

const BOOK = "as-a-man-thinketh";
const OTHER = "bazm-e-aakhir";

/** The real lib/offline.ts, run in the page without depending on any button. */
function offlineModule() {
  const source =
    readFileSync("src/pwa/names.ts", "utf8") +
    readFileSync("src/lib/offline.ts", "utf8").replace(/^import .*$/gm, "");
  return ts
    .transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } })
    .outputText.replace(/^export /gm, "")
    .replaceAll("import.meta.env.BASE_URL", '"/repo-name/"');
}
const offline = <T>(page: Page, expression: string) =>
  page.evaluate(`(async () => { ${offlineModule()}; return await (${expression}); })()`) as Promise<T>;
const save = (page: Page, id: string) =>
  offline(page, `saveForOffline(await (await fetch("/repo-name/data/${id}/book.json")).json())`);

/** Opens the home page and waits until the app has been stored and is in charge. */
async function installed(page: Page) {
  await page.goto("./");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((done) => navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }));
    }
  });
}
const reachable = (page: Page, path: string) =>
  page.evaluate((p) => fetch(p).then((r) => r.ok, () => false), `/repo-name/${path}`);

test("the app and a saved book open with the network off; an unsaved book does not", async ({ page, context }) => {
  await installed(page);
  await save(page, BOOK);
  expect(await offline(page, "savedBooks()")).toEqual([BOOK]);
  expect(await offline(page, `isSaved("${BOOK}")`)).toBe(true);
  expect(await offline(page, `isSaved("${OTHER}")`)).toBe(false);

  await context.setOffline(true);
  expect(await reachable(page, `data/${OTHER}/book.json`)).toBe(false);

  await page.reload();
  await expect(page.locator("#app")).not.toBeEmpty();
  await openBook(page, BOOK);
  // Every chapter was stored, not only the ones on screen.
  const chapters = await page.evaluate(async (id) => {
    const book = await (await fetch(`/repo-name/data/${id}/book.json`)).json();
    const found = await Promise.all(
      book.chapters.map((c: { id: string }) => fetch(`/repo-name/data/${id}/${c.id}.json`).then((r) => r.ok)),
    );
    return { total: book.chapters.length, ok: found.filter(Boolean).length };
  }, BOOK);
  expect(chapters.ok).toBe(chapters.total);
  // The Nastaliq font is there for Urdu even though no Urdu page was opened.
  expect(
    await page.evaluate(async () => (await document.fonts.load('22px "Noto Nastaliq Urdu"', "اردو")).length),
  ).toBeGreaterThan(0);

  await page.goto(`read/?b=${OTHER}`);
  await expect(page.locator(".message")).toBeVisible();
  await expect(page.locator(".flow .block")).toHaveCount(0);

  await context.setOffline(false);
  await offline(page, `removeOffline("${BOOK}")`);
  expect(await offline(page, "savedBooks()")).toEqual([]);
  await context.setOffline(true);
  expect(await reachable(page, `data/${BOOK}/book.json`)).toBe(false);
});

test("a saved book that was corrected is refreshed whole", async ({ page }) => {
  await installed(page);
  await save(page, BOOK);
  const stored = () =>
    page.evaluate(async (id) => {
      const cache = await caches.open("kk-books");
      const book = await (await cache.match(`/repo-name/data/${id}/book.json`))!.json();
      return { version: book.textVersion as string, last: !!(await cache.match(`/repo-name/data/${id}/03.json`)) };
    }, BOOK);
  const current = await stored();
  // Make the saved copy look like an older text that is missing a chapter.
  await page.evaluate(async (id) => {
    const cache = await caches.open("kk-books");
    const url = `/repo-name/data/${id}/book.json`;
    const book = await (await cache.match(url))!.json();
    await cache.put(url, new Response(JSON.stringify({ ...book, textVersion: "old" })));
    await cache.delete(`/repo-name/data/${id}/03.json`);
  }, BOOK);
  expect(await reachable(page, `data/${BOOK}/book.json`)).toBe(true);
  await expect.poll(stored).toEqual({ version: current.version, last: true });
});

test("notices stay clear of a page's own bottom navigation", async ({ page, context }) => {
  await installed(page);
  await page.evaluate(() => {
    const nav = document.createElement("nav");
    nav.style.cssText = "position:fixed;left:0;right:0;bottom:0;height:64px";
    document.body.append(nav);
  });
  await context.setOffline(true);
  await expect(page.locator(".kk-banner")).toBeVisible();
  await expect(async () => {
    const dock = await page.locator(".kk-dock").evaluate((d) => d.style.bottom);
    expect(dock).toBe("64px");
  }).toPass();
});

test("a save that fails part way leaves nothing marked as saved", async ({ page, context }) => {
  await installed(page);
  const book = await page.evaluate(async (id) => (await fetch(`/repo-name/data/${id}/book.json`)).json(), BOOK);
  book.chapters.push({ id: "99-missing", title: "x", chars: 1 });
  await expect(offline(page, `saveForOffline(${JSON.stringify(book)})`)).rejects.toThrow();
  expect(await offline(page, "savedBooks()")).toEqual([]);
  await context.setOffline(true);
  expect(await reachable(page, `data/${BOOK}/book.json`)).toBe(false);
});

test("a book from this device opens with the network off", async ({ page, context }) => {
  const xhtml = (body: string) =>
    `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title></head><body>${body}</body></html>`;
  const files = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    "book.opf":
      '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Filler</dc:title><dc:language>en</dc:language></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>',
    "a.xhtml": xhtml("<p>Invented filler words for an offline test.</p>"),
  };
  const epub = Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));

  await installed(page);
  await context.setOffline(true);
  // Opening a new file works offline too: the unzip worker is part of the app.
  await page.locator('input[type="file"]').first()
    .setInputFiles({ name: "filler.epub", mimeType: "application/epub+zip", buffer: epub });
  await expect(page.locator(".flow")).toContainText("Invented filler words");
  await page.reload();
  await expect(page.locator(".flow")).toContainText("Invented filler words");
});

test("the offline notice appears, and in the reader it never covers the text", async ({ page, context }) => {
  await installed(page);
  await save(page, BOOK);
  const banner = page.locator(".kk-banner");
  await expect(banner).toBeHidden();
  await context.setOffline(true);
  await expect(banner).toContainText("You are offline. Saved books still open.");
  await context.setOffline(false);
  await expect(banner).toBeHidden();

  await openBook(page, BOOK);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(600);
  const snippet = (await savedPosition(page, BOOK)).snippet as string;
  await context.setOffline(true);
  await expect(banner).toBeVisible();
  await expect(async () => {
    const surface = (await page.locator(".surface").boundingBox())!;
    const notice = (await banner.boundingBox())!;
    expect(surface.y + surface.height).toBeLessThanOrEqual(notice.y + 1);
  }).toPass();
  await page.waitForTimeout(400);
  expect(await onScreen(page, snippet)).toBe(true);
  await banner.getByRole("button", { name: "Close" }).click();
  await expect(banner).toBeHidden();
  await page.waitForTimeout(400);
  expect(await onScreen(page, snippet)).toBe(true);
  expect((await savedPosition(page, BOOK)).snippet).toBe(snippet);
});

test("a new version waits to be accepted and never reloads a reader by itself", async ({ page }) => {
  const worker = `${process.env.OUT_DIR ?? "dist-test"}/sw.js`;
  const original = readFileSync(worker, "utf8");
  await installed(page);
  await openBook(page, BOOK);
  await page.evaluate(() => ((window as unknown as { kept: boolean }).kept = true));
  const kept = () => page.evaluate(() => (window as unknown as { kept?: boolean }).kept);
  try {
    writeFileSync(worker, `${original}\n// a newer build\n`);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
    const notice = page.locator(".kk-update");
    await expect(notice).toContainText("A new version is ready");
    await page.waitForTimeout(1000);
    expect(await kept()).toBe(true);
    const surface = (await page.locator(".surface").boundingBox())!;
    expect(surface.y + surface.height).toBeLessThanOrEqual((await notice.boundingBox())!.y + 1);

    await notice.getByRole("button", { name: "Later" }).click();
    await expect(notice).toHaveCount(0);
    expect(await kept()).toBe(true);

    // On another page it is offered again only in a new visit; clear the "later".
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("./");
    await page.locator(".kk-update").getByRole("button", { name: "Open it now" }).click();
    await page.waitForEvent("load");
    await expect(page.locator(".kk-update")).toHaveCount(0);
    expect(
      await page.evaluate(async () => !(await navigator.serviceWorker.getRegistration())!.waiting),
    ).toBe(true);
  } finally {
    writeFileSync(worker, original);
  }
});

test("the manifest and its icons are served under the base path", async ({ page, request }) => {
  await page.goto("./");
  const href = (await page.locator('link[rel="manifest"]').getAttribute("href"))!;
  expect(href).toBe("/repo-name/manifest.webmanifest");
  const manifest = await (await request.get(new URL(href, page.url()).href)).json();
  expect(manifest.scope).toBe("/repo-name/");
  expect(manifest.start_url).toBe("/repo-name/");
  for (const icon of manifest.icons) {
    expect((await request.get(new URL(icon.src, new URL(href, page.url())).href)).ok()).toBe(true);
  }
  const apple = (await page.locator('link[rel="apple-touch-icon"]').getAttribute("href"))!;
  expect((await request.get(new URL(apple, page.url()).href)).ok()).toBe(true);
});

test.describe("on iPhone Safari", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });

  test("Add to Home Screen is suggested once, after real reading, away from the text", async ({ page }) => {
    const hint = page.locator(".kk-install");
    await page.goto("./");
    await page.waitForTimeout(500);
    await expect(hint).toHaveCount(0);

    await page.evaluate((id) => {
      localStorage.setItem(
        `khazana:pos:${id}`,
        JSON.stringify({ bookId: id, chapterId: "x", block: 0, offset: 0, snippet: "", fraction: 0.4, textVersion: "1", updatedAt: Date.now() }),
      );
    }, BOOK);
    await openBook(page, BOOK);
    await page.waitForTimeout(500);
    await expect(hint).toHaveCount(0);

    // The reader has just saved its own place near the start: put real progress back.
    await page.evaluate((id) => {
      const key = `khazana:pos:${id}`;
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), fraction: 0.4 }));
    }, BOOK);
    await page.goto("./");
    await expect(hint).toContainText("Add to Home Screen");
    await expect(hint).toContainText("Backup download");
    await hint.getByRole("button", { name: "Got it" }).click();
    await expect(hint).toHaveCount(0);
    await page.reload();
    await page.waitForTimeout(500);
    await expect(hint).toHaveCount(0);
  });
});

test("Save for offline on a book page keeps the book, and removing it gives the space back", async ({ page, context }) => {
  await installed(page);
  await page.goto(`book/${BOOK}/`);
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.getByText("Saved for offline")).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Saved for offline")).toBeVisible();
  await expect(page.getByText("You are offline. Saved books still open.")).toHaveCount(1);
  await openBook(page, BOOK);
  await context.setOffline(false);
  await page.goto(`book/${BOOK}/`);
  await page.getByRole("button", { name: /remove/i }).click();
  await expect(page.getByRole("button", { name: "Save for offline" })).toBeVisible();
});

test("a PDF from this device opens again with the network off", async ({ page, context }) => {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length 43 >>\nstream\nBT /F1 24 Tf 30 150 Td (Invented page) Tj ET\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.7\n";
  const at = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  await installed(page);
  await page.locator('input[type="file"]').first()
    .setInputFiles({ name: "filler.pdf", mimeType: "application/pdf", buffer: Buffer.from(out, "latin1") });
  await expect(page.locator(".pdf-page canvas")).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".pdf-page canvas")).toBeVisible();
  await expect(page.locator(".pdf-count")).toHaveText("Page 1 of 1");
});

test("a backup downloaded on My books restores the place on another browser", async ({ page, browser, baseURL }) => {
  await openBook(page, BOOK);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(600);
  await page.keyboard.press("b");
  await page.waitForTimeout(400);
  const before = await savedPosition(page, BOOK);

  await page.goto("my-books/");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Backup download" }).click();
  const path = await (await download).path();

  const fresh = await browser.newContext({ baseURL });
  const other = await fresh.newPage();
  await other.goto("my-books/");
  await other.waitForLoadState("networkidle");
  await other.locator('.backup input[type="file"]').setInputFiles(path);
  await expect(other.getByRole("button", { name: /show/i })).toBeVisible();
  const after = await savedPosition(other, BOOK);
  await fresh.close();
  expect([after.chapterId, after.block, after.offset]).toEqual([before.chapterId, before.block, before.offset]);
});

test("a library book offers to report a mistake, as a filled-in issue", async ({ page }) => {
  await openBook(page, BOOK);
  await page.keyboard.press("t");
  const link = page.getByRole("link", { name: "Report a mistake" });
  await expect(link).toHaveAttribute("href", /^https:\/\/github\.com\/HaronKhalid\/Khazana-e-Kutub\/issues\/new\?template=report-text-error\.yml&.*passage=/);
});

test("an optional font that was chosen still works with the network off", async ({ page, context }) => {
  await installed(page);
  await save(page, OTHER);
  await openBook(page, OTHER);
  await setSettings(page, { theme: "light", mode: "pages", ur: { font: "amiri" } });
  const kept = () =>
    page.evaluate(async () => (await (await caches.open("kk-files")).keys()).map((r) => r.url).filter((u) => u.includes("/amiri-")).length);
  await expect.poll(kept).toBeGreaterThanOrEqual(2);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".message")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => [...document.fonts].some((f) => f.family.includes("Amiri") && f.status === "loaded")))
    .toBe(true);
});
