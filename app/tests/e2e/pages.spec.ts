import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { openBook, openChapter } from "./helpers";

/** Every book in the library, so adding one does not break these tests. */
const BOOKS = readdirSync("../books").flatMap((author) =>
  readdirSync(`../books/${author}`)
    .map((book) => `../books/${author}/${book}/book.json`)
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, "utf8")) as { lang: string; author: string }),
);

const EN = "as-a-man-thinketh";
const wide = (page: Page) => page.viewportSize()!.width >= 900;
/** The search box that is on screen: wide screens and phones each have their own. */
const search = (page: Page) => page.getByRole("searchbox");

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// page.route cannot see requests made through the service worker.
test.use({ serviceWorkers: "block" });

test("home: shelves, search, theme and language, with nothing sideways", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator(".continue")).toHaveCount(0);
  await expect(page.locator(".marked")).toHaveCount(0);
  const shelves = page.locator(".shelf-section h2");
  await expect(shelves.filter({ hasText: "Improve yourself" })).toHaveCount(1);
  await expect(page.locator(".cover[data-spine='left']").first()).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);

  if (wide(page)) {
    await page.getByRole("button", { name: "Night" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  }
  await page.getByRole("button", { name: "اردو" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(shelves.filter({ hasText: "خود کو بہتر بنائیں" })).toHaveCount(1);
  expect(await noSidewaysScroll(page)).toBe(true);
  await page.getByRole("button", { name: "English" }).click();

  await search(page).fill("kahlil");
  await search(page).press("Enter");
  await expect(page).toHaveURL(/library\/\?q=kahlil$/);
  await expect(page.locator(".grid .tile")).toHaveCount(1);
});

test("home: continue reading and the latest bookmark", async ({ page }) => {
  await openBook(page, EN);
  await openChapter(page, 1);
  await page.keyboard.press("b");
  await page.waitForTimeout(500);
  await page.goto("./");
  const card = page.locator(".continue");
  await expect(card).toContainText("As a Man Thinketh");
  await expect(card).toContainText(/Chapter 2, \d+%/);
  await expect(card.locator(".passage")).not.toBeEmpty();
  await expect(card.getByRole("link", { name: "Resume here" })).toHaveAttribute("href", /read\/\?b=as-a-man-thinketh$/);
  await expect(page.locator(".marked")).toContainText("From your bookmarks");
  if (wide(page)) await expect(page.locator(".reading-now li")).toHaveCount(1);
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("library: filters, typos, Urdu letter forms and no results", async ({ page }) => {
  await page.goto("library/");
  // The built page is redrawn once its script runs: start typing after that.
  await page.waitForLoadState("networkidle");
  const tiles = page.locator(".grid .tile");
  const first = tiles.first();
  await expect(tiles).toHaveCount(BOOKS.length);
  // Arabic heh typed for the Urdu one, and one vowel where the title has two.
  for (const query of ["بزم اخر", "bazm e akhir"]) {
    await search(page).fill(query);
    await expect(first).toContainText("بزم آخر");
  }
  await search(page).fill("thinkith");
  await expect(first).toContainText("As a Man Thinketh");

  await search(page).fill("xyzzyq");
  await expect(tiles).toHaveCount(0);
  await expect(page.getByText("No book found")).toBeVisible();
  await expect(page.getByRole("link", { name: "Suggest a book" })).toHaveAttribute("href", /contribute\/$/);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(tiles).toHaveCount(BOOKS.length);

  await page.getByRole("button", { name: "Urdu", exact: true }).click();
  await expect(tiles).toHaveCount(BOOKS.filter((b) => b.lang === "ur").length);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByLabel("Category", { exact: true }).selectOption("self-help");
  await expect(tiles.filter({ hasText: "As a Man Thinketh" })).toHaveCount(1);
  const chosen = await tiles.count();
  await page.reload();
  await expect(tiles).toHaveCount(chosen);
  await page.getByLabel("Category", { exact: true }).selectOption("");
  await page.getByLabel("Author", { exact: true }).selectOption("James Allen");
  await expect(tiles).toHaveCount(BOOKS.filter((b) => b.author === "James Allen").length);
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("book page: facts, reading, chapter to continue from, offline", async ({ page }) => {
  await page.goto("library/");
  await page.waitForLoadState("networkidle");
  await page.locator(".grid .tile", { hasText: "As a Man Thinketh" }).click();
  await expect(page).toHaveURL(new RegExp(`book/${EN}/$`));
  await expect(page.locator("h1")).toHaveText("As a Man Thinketh");
  await expect(page.locator(".chapter-list li")).toHaveCount(8);
  await expect(page.locator(".provenance")).toContainText("public domain, author died 1912");
  await expect(page.locator(".provenance")).toContainText("Not yet proofread");
  await expect(page.getByRole("link", { name: "Continue on phone" })).toHaveAttribute("href", /read\/\?b=as-a-man-thinketh&share=1$/);

  // Whatever saving does, the page says so: saved, or why not.
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.getByText("Saved for offline").or(page.getByRole("alert"))).toBeVisible();

  await page.getByRole("link", { name: "Start reading" }).click();
  await expect(page.locator(".flow .block").first()).toBeAttached();
  await expect(page.locator(".message")).toHaveCount(0);
  await openChapter(page, 2);
  await page.waitForTimeout(500);
  await page.goto(`book/${EN}/`);
  await expect(page.getByRole("link", { name: "Continue from chapter 3" })).toBeVisible();
  await expect(page.locator(".chapter-list [aria-current]")).toContainText("3");
  expect(await noSidewaysScroll(page)).toBe(true);
});

test("my books: empty state, dropping a file, and a full device", async ({ page }) => {
  await page.addInitScript(() => {
    // On the prototype: WebKit ignores a replacement put on the object itself.
    StorageManager.prototype.estimate = async () => ({ quota: 13 * 1048576, usage: 1048576 });
  });
  await page.goto("my-books/");
  await expect(page.getByText("Yeh file sirf aap ke device par hai. Kahin upload nahi hoti.")).toBeVisible();
  await expect(page.getByText("No books here yet")).toBeVisible();
  await page.locator(".shell").evaluate((shell) => {
    const data = new DataTransfer();
    const bytes = new Uint8Array(5 * 1048576);
    bytes.set([0x50, 0x4b]);
    data.items.add(new File([bytes], "large.epub"));
    shell.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
  });
  const card = page.getByRole("alert");
  await expect(card).toContainText("Not enough space on this device");
  await expect(card).toContainText("large.epub");
  await expect(card).toContainText("about 20 MB and 12 MB is free");
});

test("my books: opening can be cancelled and leaves nothing behind", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*unzip.worker*", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("my-books/");
  await page.locator('input[type="file"][accept*=".epub"]').setInputFiles({
    name: "slow.epub", mimeType: "application/epub+zip", buffer: Buffer.from("PK not really"),
  });
  await expect(page.locator(".opening")).toContainText("slow.epub");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".opening")).toHaveCount(0);
  release();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/my-books\/$/);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("No books here yet")).toBeVisible();
});

test("no page reports an error or contacts another site", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (!["blob:", "data:"].includes(url.protocol) && url.hostname !== "127.0.0.1") problems.push(r.url());
  });
  for (const path of ["./", "library/", `book/${EN}/`, "my-books/"]) {
    await page.goto(path);
    await expect(page.locator(".shell main h1")).toBeAttached();
    await page.waitForLoadState("networkidle");
  }
  expect(problems).toEqual([]);
});

test("words typed before the page's script arrives are not thrown away", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/_astro/*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("library/", { waitUntil: "commit" });
  const box = page.getByRole("searchbox");
  await box.fill("bazm");
  release();
  await expect(page.locator(".grid .tile")).toHaveCount(1);
  await expect(box).toHaveValue("bazm");
});
