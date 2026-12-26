import { expect, type Page } from "@playwright/test";

export async function openBook(page: Page, id: string) {
  await page.goto(`read/?b=${id}`);
  await expect(page.locator(".flow .block").first()).toBeAttached();
  await expect(page.locator(".message")).toHaveCount(0);
}

export async function openChapter(page: Page, index: number) {
  await page.keyboard.press("t");
  await page.locator("dialog .list button").nth(index).click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await page.waitForTimeout(400);
}

export const savedPosition = (page: Page, id: string) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), `khazana:pos:${id}`);

/** Is the start of the saved sentence inside the visible page? */
export const onScreen = (page: Page, snippet: string) =>
  page.evaluate((needle) => {
    const surface = document.querySelector(".surface")!.getBoundingClientRect();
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
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          return x >= surface.left && x <= surface.right && y >= surface.top && y <= surface.bottom;
        }
        seen += node.length;
      }
    }
    return false;
  }, snippet);

export async function setSettings(page: Page, patch: Record<string, unknown>) {
  await page.evaluate((p) => localStorage.setItem("khazana:settings", JSON.stringify(p)), patch);
  await page.reload();
  await expect(page.locator(".message")).toHaveCount(0);
  await page.waitForTimeout(400);
}

/** Walks every page of the chapter and reports words that are lost, repeated or cut. */
export async function auditPages(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const problems: string[] = [];
  const seen = new Map<number, number>();
  let total = 0;
  for (let turn = 0; turn < 200; turn++) {
    const result = await page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>(".stage")!;
      const box = stage.getBoundingClientRect();
      const clip = Number(/inset\(\S+ (\d+(\.\d+)?)px/.exec(stage.style.clipPath)?.[1] ?? 0);
      const visible: number[] = [];
      const cut: string[] = [];
      let index = 0;
      for (const block of document.querySelectorAll(".flow .block")) {
        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode as Text;
          for (const match of node.data.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, match.index!);
            range.setEnd(node, match.index! + 1);
            const r = range.getBoundingClientRect();
            const x = r.left + r.width / 2;
            const y = r.top + r.height / 2;
            if (x > box.left + clip && x < box.right - clip) {
              visible.push(index);
              if (y < box.top || y > box.bottom) cut.push(match[0]);
            }
            index++;
          }
        }
      }
      return { visible, cut, total: index };
    });
    total = result.total;
    for (const word of result.visible) seen.set(word, (seen.get(word) ?? 0) + 1);
    problems.push(...result.cut.map((w) => `cut off: ${w}`));
    const before = await page.locator(".flow").getAttribute("style");
    const chapter = await page.locator(".flow .block").first().textContent();
    const rtl = (await page.locator(".flow").getAttribute("dir")) === "rtl";
    await page.keyboard.press(rtl ? "ArrowLeft" : "ArrowRight");
    await page.waitForTimeout(250);
    const changedChapter = (await page.locator(".flow .block").first().textContent()) !== chapter;
    if (changedChapter || (await page.locator(".flow").getAttribute("style")) === before) break;
  }
  const lost = total - seen.size;
  const repeated = [...seen.values()].filter((n) => n > 1).length;
  if (lost) problems.push(`${lost} of ${total} words never shown`);
  if (repeated) problems.push(`${repeated} words shown twice`);
  return problems;
}
