import { expect, test, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

const xhtml = (body: string) =>
  `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title></head><body>${body}</body></html>`;

function epub(first: string, extra: Record<string, string> = {}, lang = "en") {
  const files: Record<string, string> = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    "OEBPS/book.opf": `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Test Book</dc:title><dc:creator>Tester</dc:creator><dc:language>${lang}</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>`,
    "OEBPS/nav.xhtml": xhtml(
      '<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><ol><li><a href="a.xhtml#one">Part One</a></li><li><a href="a.xhtml#two">Part Two</a></li></ol></nav>',
    ),
    "OEBPS/a.xhtml": xhtml(first),
    ...extra,
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));
}

const BODY = '<h1 id="one">Part One</h1><p>A plain sentence in <em>the first</em> part.</p><h1 id="two">Part Two</h1><p>Words of the second part.</p>';

async function upload(page: Page, buffer: Buffer, name = "book.epub") {
  await page.locator('input[type="file"][accept*=".epub"]').setInputFiles({ name, mimeType: "application/epub+zip", buffer });
}

function watch(page: Page) {
  const outside: string[] = [];
  const dialogs: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (!["blob:", "data:"].includes(url.protocol) && url.hostname !== "127.0.0.1") outside.push(r.url());
  });
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  return { outside, dialogs };
}

test("a normal EPUB opens, is split by its contents and is stored once", async ({ page }) => {
  const file = epub(BODY);
  await page.goto("./");
  await upload(page, file);
  await expect(page.locator(".flow")).toContainText("A plain sentence");
  await page.keyboard.press("t");
  await expect(page.locator("dialog .list button")).toHaveText(["Part One", "Part Two"]);
  await page.goto("./");
  await upload(page, file);
  await expect(page.locator(".flow")).toContainText("A plain sentence");
  // Own books are listed and deleted on their own page.
  await page.goto("my-books/");
  await expect(page.locator("main").getByText("Test Book")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(1);
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete book, bookmarks and position" }).click();
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
});

test("a hostile EPUB runs no script and contacts nobody", async ({ page }) => {
  const seen = watch(page);
  const hostile = `<h1 id="one">Part One</h1>
    <script>window.parent.__pwned = 1; alert("x")</script>
    <p onclick="window.__pwned=2" style="background:url(https://evil.example/a)">Safe words here.</p>
    <img src="https://evil.example/pixel.png" alt="x"/><img src="missing.png" alt=""/>
    <iframe src="https://evil.example/"></iframe>
    <form action="https://evil.example/"><input name="p"/></form>
    <svg xmlns="http://www.w3.org/2000/svg" onload="window.__pwned=3"><script>window.__pwned=4</script></svg>
    <p><a href="javascript:window.__pwned=5">tap me</a> <a href="https://evil.example/">out</a></p>
    <link rel="stylesheet" href="https://evil.example/x.css"/>
    <h1 id="two">Part Two</h1><p>End.</p>`;
  await page.goto("./");
  await upload(page, epub(hostile));
  await expect(page.locator(".flow")).toContainText("Safe words here.");
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  const markup = await page.locator(".flow").innerHTML();
  expect(markup).not.toMatch(/<script|<iframe|<form|<input|onclick|onload|evil\.example|javascript:/i);
  expect(seen.outside).toEqual([]);
  expect(seen.dialogs).toEqual([]);
});

test("locked, damaged and fixed-layout files are explained", async ({ page }) => {
  const seen = watch(page);
  await page.goto("./");
  const drm = epub(BODY, {
    "META-INF/encryption.xml":
      '<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#"><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes256-cbc"/></EncryptedData></encryption>',
  });
  await upload(page, drm);
  await expect(page.getByRole("alert")).toContainText("locked (DRM)");
  await upload(page, Buffer.from("this is not a zip file at all"));
  await expect(page.getByRole("alert")).toContainText("damaged");
  await upload(page, epub(BODY).subarray(0, 200));
  await expect(page.getByRole("alert")).toContainText("damaged");
  await upload(page, Buffer.from("%PDF-1.7 test"), "a.pdf");
  await expect(page.getByRole("alert")).toContainText("PDF");
  expect(seen.outside).toEqual([]);
});

test("font obfuscation alone is not treated as DRM, and Urdu is detected", async ({ page }) => {
  await page.goto("./");
  const body = '<h1 id="one">پہلا حصہ</h1><p>یہ ایک جانچ کا جملہ ہے جس میں English لفظ بھی ہے۔</p><h1 id="two">دوسرا</h1><p>ختم۔</p>';
  await upload(page, epub(body, {
    "META-INF/encryption.xml":
      '<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#"><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></EncryptedData></encryption>',
  }));
  await expect(page.locator(".flow")).toHaveAttribute("dir", "rtl");
  await expect(page.locator(".flow bdi[lang='en']")).toHaveText("English");
});
