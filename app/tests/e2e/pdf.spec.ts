import { expect, test, type Page } from "@playwright/test";

/** A 16×16 red JPEG 2000 picture, to exercise the WebAssembly image decoder. */
const JPX =
  "AAAADGpQICANCocKAAAAFGZ0eXBqcDIgAAAAAGpwMiAAAAAtanAyaAAAABZpaGRyAAAAEAAAABAAAwcHAAAAAAAPY29scgEAAAAAABAAAACtanAyY/9P/1EALwAAAAAAEAAAABAAAAAAAAAAAAAAABAAAAAQAAAAAAAAAAAAAwcBAQcBAQcBAf9SAAwAAAABAAQEBAAB/1wAEEBASEhQSEhQSEhQSEhQ/2QAJQABQ3JlYXRlZCBieSBPcGVuSlBFRyB2ZXJzaW9uIDIuNS40/5AACgAAAAAAKQAB/5PPtAgET8+0CAifz7QICJ+AgICAgICAgICAgID/2Q==";

type Options = { pages?: number; title?: string; outline?: boolean; image?: boolean; hostile?: boolean; locked?: boolean };

/** A small but valid PDF with invented filler on each page. */
function pdf({ pages = 6, title = "Invented Notes", outline = true, image = false, hostile = false, locked = false }: Options = {}) {
  const objects: string[] = [];
  const add = (body = "") => objects.push(body);
  const set = (id: number, body: string) => (objects[id - 1] = body);
  const stream = (dict: string, data: string) => `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;

  const catalog = add();
  const tree = add();
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const picture = image
    ? add(stream("/Type /XObject /Subtype /Image /Width 16 /Height 16 /Filter /JPXDecode", Buffer.from(JPX, "base64").toString("latin1")))
    : 0;
  const kids: number[] = [];
  for (let n = 1; n <= pages; n++) {
    const content = add(
      stream(
        "",
        `BT /F1 28 Tf 40 760 Td (Sample page ${n}) Tj /F1 14 Tf 0 -40 Td (Invented filler text for testing.) Tj ET\n` +
          (picture ? "q 300 0 0 300 150 250 cm /Im Do Q" : "0.2 g 40 100 515 8 re f"),
      ),
    );
    const link = hostile
      ? `/Annots [<< /Type /Annot /Subtype /Link /Rect [0 0 595 842] /A << /S /URI /URI (https://evil.example/link) >> >>]` +
        ` /AA << /O << /S /JavaScript /JS (app.alert\\(1\\)) >> >>`
      : "";
    kids.push(
      add(
        `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 595 842] /Contents ${content} 0 R ${link}` +
          ` /Resources << /Font << /F1 ${font} 0 R >> ${picture ? `/XObject << /Im ${picture} 0 R >>` : ""} >> >>`,
      ),
    );
  }
  set(tree, `<< /Type /Pages /Count ${pages} /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] >>`);

  let outlines = 0;
  if (outline) {
    outlines = add();
    const first = add();
    const second = add();
    set(outlines, `<< /Type /Outlines /First ${first} 0 R /Last ${second} 0 R /Count 2 >>`);
    set(first, `<< /Title (Opening part) /Parent ${outlines} 0 R /Next ${second} 0 R /Dest [${kids[0]} 0 R /Fit] >>`);
    set(second, `<< /Title (Later part) /Parent ${outlines} 0 R /Prev ${first} 0 R /Dest [${kids[pages - 2]} 0 R /XYZ 0 842 0] >>`);
  }
  const js = hostile ? "/OpenAction << /S /JavaScript /JS (app.launchURL\\('https://evil.example/open'\\)) >>" : "";
  set(catalog, `<< /Type /Catalog /Pages ${tree} 0 R ${outlines ? `/Outlines ${outlines} 0 R` : ""} ${js} >>`);
  const info = add(`<< /Title (${title}) >>`);
  const key = "0123456789abcdef".repeat(4);
  const lock = locked ? add(`<< /Filter /Standard /V 1 /R 2 /P -4 /O <${key}> /U <${key}> >>`) : 0;

  let out = "%PDF-1.7\n";
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("");
  const id = lock ? `/Encrypt ${lock} 0 R /ID [<${key}> <${key}>]` : "";
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R ${id} >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** Records anything that leaves the site, and anything the security policy blocks. */
async function watch(page: Page) {
  const seen = { outside: [] as string[], dialogs: [] as string[], blocked: [] as string[], errors: [] as string[], files: [] as string[] };
  page.context().on("request", (request) => {
    const url = new URL(request.url());
    seen.files.push(url.pathname);
    if (!["blob:", "data:"].includes(url.protocol) && url.hostname !== "127.0.0.1") seen.outside.push(request.url());
  });
  page.context().on("page", (popup) => seen.outside.push(`popup ${popup.url()}`));
  page.on("dialog", (dialog) => {
    seen.dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) seen.blocked.push(message.text());
    else if (message.type() === "error" || message.type() === "warning") seen.errors.push(message.text());
  });
  page.on("pageerror", (error) => seen.errors.push(String(error)));
  return seen;
}

async function upload(page: Page, buffer: Buffer, name = "Course notes.pdf") {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: "application/pdf", buffer });
}

async function open(page: Page, buffer: Buffer, name?: string) {
  await page.goto("./");
  await upload(page, buffer, name);
  await expect(page.locator('.pdf-page[data-page="1"] canvas')).toBeVisible();
}

const scroller = (page: Page) => page.locator(".pdf-scroll");
const count = (page: Page) => page.locator(".pdf-count");
/** How far down page `n` the top of the screen is, as a share of its height. */
const placeOn = (page: Page, n: number) =>
  page.evaluate((number) => {
    const stage = document.querySelector(".pdf-scroll")!.getBoundingClientRect();
    const sheet = document.querySelector(`.pdf-page[data-page="${number}"]`)!.getBoundingClientRect();
    return (stage.top - sheet.top) / sheet.height;
  }, n);
const scrollToPlace = (page: Page, n: number, share: number) =>
  page.evaluate(([number, at]) => {
    const sheet = document.querySelector<HTMLElement>(`.pdf-page[data-page="${number}"]`)!;
    document.querySelector(".pdf-scroll")!.scrollTop = sheet.offsetTop + sheet.offsetHeight * at!;
  }, [n, share]);
/** Whether something dark was drawn on the page, so it is not just a white box. */
const inked = (page: Page, n: number) =>
  page.evaluate((number) => {
    const canvas = document.querySelector<HTMLCanvasElement>(`.pdf-page[data-page="${number}"] canvas`)!;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 1]! < 128) dark++;
    return dark;
  }, n);

test("a PDF opens, is drawn, and is stored once", async ({ page }) => {
  const seen = await watch(page);
  const file = pdf();
  await open(page, file);
  await expect(page.locator(".pdf-top h1")).toHaveText("Course notes.pdf");
  await expect(count(page)).toHaveText("Page 1 of 6");
  await expect(page.locator(".pdf-page")).toHaveCount(6);
  expect(await inked(page, 1)).toBeGreaterThan(100);
  // The text used a standard font, which came from this site.
  expect(seen.files.some((f) => /LiberationSans|Foxit/.test(f))).toBe(true);
  await page.screenshot({ path: test.info().outputPath("pdf-open.png") });

  await page.goto("./");
  await upload(page, file, "again.pdf");
  await expect(page.locator(".pdf-top h1")).toHaveText("Course notes.pdf");
  await page.goto("my-books/");
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(1);
  await expect(page.getByText("Invented Notes").first()).toBeVisible();
  expect(seen.blocked).toEqual([]);
  expect(seen.outside).toEqual([]);
  expect(seen.errors).toEqual([]);
});

test("zoom changes the size and keeps the place", async ({ page }) => {
  await open(page, pdf());
  await scrollToPlace(page, 3, 0.2);
  await expect(count(page)).toHaveText("Page 3 of 6");
  const width = () => page.locator('.pdf-page[data-page="3"]').evaluate((e) => (e as HTMLElement).offsetWidth);
  const start = await width();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.locator(".pdf-zoom")).toHaveText("125%");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.locator(".pdf-zoom")).toHaveText("150%");
  expect(await width()).toBeGreaterThan(start * 1.45);
  expect(await placeOn(page, 3)).toBeCloseTo(0.2, 2);
  await expect(page.locator('.pdf-page[data-page="3"]')).toHaveAttribute("data-drawn", String(await width()));
  await page.keyboard.press("-");
  await expect(page.locator(".pdf-zoom")).toHaveText("125%");
  await page.locator(".pdf-zoom").click();
  await expect(page.locator(".pdf-zoom")).toHaveText("100%");
  expect(await width()).toBe(start);
  expect(await placeOn(page, 3)).toBeCloseTo(0.2, 2);
});

test("the place on the page is still there after closing and reopening", async ({ page }) => {
  await open(page, pdf());
  const url = page.url();
  await scrollToPlace(page, 4, 0.3);
  await expect(count(page)).toHaveText("Page 4 of 6");
  // Reload at once: the pending save must still land.
  await page.reload();
  await expect(page.locator('.pdf-page[data-page="4"] canvas')).toBeVisible();
  await expect(count(page)).toHaveText("Page 4 of 6");
  expect(await placeOn(page, 4)).toBeCloseTo(0.3, 2);
  const saved = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("khazana:pos:device:"))!;
    return JSON.parse(localStorage.getItem(key)!);
  });
  expect(await saved()).toMatchObject({ chapterId: "pdf", block: 3 });

  // A different window size and repeated reopening must not move it.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await page.waitForTimeout(400);
  expect(await placeOn(page, 4)).toBeCloseTo(0.3, 2);
  await page.setViewportSize(size);
  await page.goto("./");
  await page.goto(url);
  await expect(page.locator('.pdf-page[data-page="4"] canvas')).toBeVisible();
  expect(await placeOn(page, 4)).toBeCloseTo(0.3, 2);
  expect((await saved()).block).toBe(3);
});

test("contents, bookmarks, keys and the Back button", async ({ page }) => {
  await open(page, pdf());
  const url = page.url();
  await page.keyboard.press("t");
  await expect(page.locator("dialog .list button")).toHaveText(["Opening part", "Later part"]);
  await page.goBack();
  await expect(page.locator("dialog")).toHaveCount(0);
  expect(page.url()).toBe(url);

  await page.getByRole("button", { name: "Contents" }).click();
  await page.getByRole("button", { name: "Later part" }).click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await expect(count(page)).toHaveText("Page 5 of 6");
  await page.getByRole("button", { name: "Back to where you were" }).click();
  await expect(count(page)).toHaveText("Page 1 of 6");

  await scrollToPlace(page, 2, 0.2);
  await expect(count(page)).toHaveText("Page 2 of 6");
  await page.keyboard.press("b");
  await expect(page.getByRole("button", { name: "Remove bookmark" })).toHaveAttribute("aria-pressed", "true");
  await scrollToPlace(page, 5, 0);
  await expect(page.getByRole("button", { name: "Add bookmark" })).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("t");
  await page.getByRole("tab", { name: "Bookmarks" }).click();
  await page.getByRole("button", { name: "Page 2", exact: true }).click();
  await expect(count(page)).toHaveText("Page 2 of 6");
  expect(await placeOn(page, 2)).toBeCloseTo(0.2, 2);
  await page.getByRole("button", { name: "Remove bookmark" }).click();
  await expect(page.getByRole("button", { name: "Add bookmark" })).toBeVisible();

  await page.keyboard.press("t");
  await expect(page.locator("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toHaveCount(0);
  const top = () => scroller(page).evaluate((e) => e.scrollTop);
  const before = await top();
  await page.keyboard.press("ArrowDown");
  expect(await top()).toBeGreaterThan(before);
  await page.keyboard.press("Space");
  expect(await top()).toBeGreaterThan(before + 200);
});

test("a long file only keeps the pages near the screen", async ({ page }) => {
  await open(page, pdf({ pages: 500, outline: false }));
  await expect(count(page)).toHaveText("Page 1 of 500");
  const canvases = page.locator(".pdf-page canvas");
  expect(await canvases.count()).toBeLessThan(8);
  await scrollToPlace(page, 400, 0.2);
  await expect(page.locator('.pdf-page[data-page="400"] canvas')).toBeVisible();
  await expect(page.locator('.pdf-page[data-page="1"] canvas')).toHaveCount(0);
  expect(await canvases.count()).toBeLessThan(8);
  await page.keyboard.press("t");
  await expect(page.locator("dialog")).toContainText("no table of contents");
});

test("a compressed picture is decoded under the security policy", async ({ page }) => {
  const seen = await watch(page);
  await open(page, pdf({ pages: 1, image: true }));
  const red = () => page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(".pdf-page canvas")!;
    const [r, g] = canvas.getContext("2d")!.getImageData(canvas.width / 2, canvas.height * 0.52, 1, 1).data;
    return r! > 150 && g! < 80;
  });
  await expect.poll(red).toBe(true);
  expect(seen.files.some((f) => /openjpeg.*\.wasm$/.test(f))).toBe(true);
  expect(seen.blocked).toEqual([]);
  expect(seen.errors).toEqual([]);
});

test("scripts and links inside a PDF do nothing", async ({ page }) => {
  const seen = await watch(page);
  await open(page, pdf({ hostile: true }));
  const url = page.url();
  await page.locator('.pdf-page[data-page="1"]').click();
  await page.waitForTimeout(800);
  expect(page.url()).toBe(url);
  await expect(page.locator(".pdf a[href*='evil']")).toHaveCount(0);
  expect(seen.outside).toEqual([]);
  expect(seen.dialogs).toEqual([]);
  expect(seen.blocked).toEqual([]);
});

test("damaged and password-protected files are explained", async ({ page }) => {
  const seen = await watch(page);
  await page.goto("./");
  await upload(page, Buffer.from("%PDF-1.7 test"), "a.pdf");
  await expect(page.getByRole("alert")).toContainText("PDF file is damaged");
  await upload(page, pdf({ locked: true }), "b.pdf");
  await expect(page.getByRole("alert")).toContainText("password");
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  expect(seen.outside).toEqual([]);
});

test("the Urdu interface lays the controls out right to left", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => localStorage.setItem("khazana:lang", '"ur"'));
  await open(page, pdf());
  await expect(count(page)).toHaveText("صفحہ ۱ / ۶");
  const x = async (selector: string) => (await page.locator(selector).boundingBox())!.x;
  expect(await x(".pdf-top a")).toBeGreaterThan(await x(".pdf-top button"));
  await page.screenshot({ path: test.info().outputPath("pdf-urdu.png") });
});

test("continue on phone carries the place, to a phone with or without the file", async ({ page, browser, baseURL }) => {
  const file = pdf();
  await open(page, file);
  await scrollToPlace(page, 4, 0.3);
  await expect(count(page)).toHaveText("Page 4 of 6");
  await page.getByRole("button", { name: "Contents" }).click();
  await page.getByRole("tab", { name: "Continue on phone" }).click();
  const url = (await page.locator("dialog svg.qr").getAttribute("data-url"))!;
  expect(url).toContain("#c=pdf&b=3&");

  // Another device that does not have the file: the place waits for it.
  const other = await browser.newContext({ baseURL, serviceWorkers: "block" });
  const phone = await other.newPage();
  await phone.goto(url);
  await expect(phone.locator(".message")).toBeVisible();
  await phone.goto("./");
  await upload(phone, file);
  await expect(count(phone)).toHaveText("Page 4 of 6");
  expect(await placeOn(phone, 4)).toBeCloseTo(0.3, 2);

  // A device already somewhere else is asked, and keeps its place unless told otherwise.
  await scrollToPlace(phone, 2, 0.1);
  await expect(count(phone)).toHaveText("Page 2 of 6");
  await phone.waitForTimeout(400);
  await phone.goto(url);
  await expect(phone.locator(".choice .place")).toHaveCount(2);
  await phone.locator(".choice .place").first().click();
  await expect(count(phone)).toHaveText("Page 2 of 6");
  await phone.goto("./");
  await phone.goto(url);
  await phone.locator(".choice .place").nth(1).click();
  await expect(count(phone)).toHaveText("Page 4 of 6");
  expect(await placeOn(phone, 4)).toBeCloseTo(0.3, 2);
  await other.close();
});
