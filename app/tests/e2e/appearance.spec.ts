import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openBook } from "./helpers";

test.use({ serviceWorkers: "block" });

const FONT_FILE = readFileSync("node_modules/@fontsource/gulzar/files/gulzar-arabic-400-normal.woff2");
const SCREENS = ["./", "library/", "my-books/", "contribute/", "book/bazm-e-aakhir/"];
const NAME = { en: "Reading settings", ur: "پڑھنے کی ترتیبات" };

for (const lang of ["en", "ur"] as const) {
  test(`reading settings are on every screen at every width (${lang})`, async ({ page }, info) => {
    const phone = info.project.name.includes("phone");
    await page.addInitScript((value) => localStorage.setItem("khazana:lang", JSON.stringify(value)), lang);
    for (const width of phone ? [320, 360, 390] : [900, 1440]) {
      await page.setViewportSize({ width, height: phone ? 700 : 900 });
      for (const screen of SCREENS) {
        await page.goto(screen);
        const button = page.getByRole("button", { name: NAME[lang] }).filter({ visible: true });
        await expect(button, `${screen} ${width}`).toHaveCount(1);
        // The page swaps its placeholder for the real header, so measure until a button is there.
        await expect.poll(async () => {
          const box = await button.boundingBox();
          return box ? Math.min(box.width, box.height) : 0;
        }, { message: `${screen} ${width}` }).toBeGreaterThanOrEqual(44);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${screen} ${width}`).toBeLessThanOrEqual(0);
      }
      await page.goto("./");
      await page.screenshot({ path: `test-results/shots/${info.project.name}-home-${lang}-${width}.png` });
      await page.getByRole("button", { name: NAME[lang] }).filter({ visible: true }).click();
      const dialog = page.locator("dialog.appearance");
      await expect(dialog).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await dialog.locator(".sheet-body").evaluate((el) => el.scrollWidth - el.clientWidth), `panel ${width}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/shots/${info.project.name}-appearance-${lang}-${width}.png`, animations: "disabled" });
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
  });
}

test("settings chosen on the home screen are the ones the reader uses", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: NAME.en }).filter({ visible: true }).click();
  const dialog = page.locator("dialog.appearance");
  const sample = dialog.locator(".preview-text");
  const style = (name: "fontFamily" | "fontSize") => sample.evaluate((el, key) => getComputedStyle(el)[key], name);

  for (const theme of ["Sepia", "Night", "Black", "Light", "Black & white"]) {
    await dialog.getByRole("button", { name: theme, exact: true }).click();
    await expect(dialog.getByRole("button", { name: theme, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  await expect(page.locator("html")).toHaveAttribute("data-theme", "bw");

  await dialog.getByRole("button", { name: "Urdu books" }).click();
  await dialog.getByRole("button", { name: "Gulzar" }).click();
  await expect.poll(() => style("fontFamily")).toContain("Gulzar");
  await dialog.getByRole("button", { name: "Larger text" }).click();
  await expect.poll(() => style("fontSize")).toBe("23px");

  await dialog.getByRole("button", { name: "English books" }).click();
  await dialog.locator('input[type="file"]').setInputFiles({ name: "Mine.woff2", mimeType: "font/woff2", buffer: FONT_FILE });
  await expect(dialog.locator(".own-fonts li")).toContainText("Mine");
  await expect.poll(() => style("fontFamily")).toContain("kk-own-");
  await dialog.getByRole("button", { name: "Atkinson Hyperlegible" }).click();
  await expect.poll(() => style("fontFamily")).toContain("Atkinson");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();

  await openBook(page, "bazm-e-aakhir");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "bw");
  const flow = page.locator(".flow");
  await expect(flow).toHaveCSS("font-family", /Gulzar/);
  await expect(flow).toHaveCSS("font-size", "23px");
  await openBook(page, "as-a-man-thinketh");
  await expect(flow).toHaveCSS("font-family", /Atkinson/);
});
