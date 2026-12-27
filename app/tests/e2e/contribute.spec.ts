import { expect, test, type Page } from "@playwright/test";

const REPOSITORY = "https://github.com/HaronKhalid/Khazana-e-Kutub";

/** Records every request that leaves the site, and answers GitHub locally. */
async function watchOutside(page: Page) {
  const outside: string[] = [];
  await page.route("https://github.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>stub</title>" }),
  );
  page.on("request", (request) => {
    if (!request.url().startsWith("http://127.0.0.1")) outside.push(request.url());
  });
  return outside;
}

const useUrdu = (page: Page) => page.addInitScript(() => localStorage.setItem("khazana:lang", '"ur"'));

test("a suggestion opens a pre-filled GitHub issue, and nothing leaves before that", async ({ page }) => {
  const outside = await watchOutside(page);
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("contribute/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add a book to the library");

  await page.getByRole("button", { name: "Send suggestion" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("Book name")).toBeFocused();
  expect(outside).toEqual([]);

  await page.getByLabel("Book name").fill("نیلی کیتلی & more");
  await page.getByLabel("Author", { exact: true }).fill("A. Nobody");
  await page.getByLabel(/Where can it be found/).fill("https://example.org/?a=1&b=2");
  expect(outside).toEqual([]);
  // Enter sends too.
  await page.getByLabel("Author", { exact: true }).press("Enter");
  await page.waitForURL(`${REPOSITORY}/**`);
  const url = new URL(page.url());
  expect(url.pathname).toBe("/HaronKhalid/Khazana-e-Kutub/issues/new");
  expect(url.searchParams.get("template")).toBe("suggest-a-book.yml");
  expect(url.searchParams.get("book")).toBe("نیلی کیتلی & more");
  expect(url.searchParams.get("author")).toBe("A. Nobody");
  expect(url.searchParams.get("source")).toBe("https://example.org/?a=1&b=2");
  expect(errors).toEqual([]);
});

test("the takedown page is one link away and leads to the rights complaint form", async ({ page }) => {
  const outside = await watchOutside(page);
  await page.goto("contribute/");
  await page.getByRole("link", { name: /Ask for removal/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ask us to remove a book");
  await expect(page.getByRole("link", { name: "Open the rights complaint form" })).toHaveAttribute(
    "href",
    `${REPOSITORY}/issues/new?template=rights-complaint.yml`,
  );
  expect(outside).toEqual([]);
});

for (const path of ["contribute/", "takedown/"]) {
  test(`${path} works in Urdu, fits the screen and has large enough targets`, async ({ page }) => {
    await useUrdu(page);
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("کتاب");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const small = await page.locator(".contribute :is(a, button, input)").evaluateAll((elements) =>
      elements.map((e) => e.getBoundingClientRect().height).filter((height) => height < 44),
    );
    expect(small).toEqual([]);

    // The language button, wherever the frame puts it, changes the html element.
    await page.evaluate(() => (document.documentElement.lang = "en"));
    await expect(page.getByRole("heading", { level: 1 })).toContainText("book");
  });
}
