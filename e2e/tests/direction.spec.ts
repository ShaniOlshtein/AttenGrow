import { expect, Page, test } from "@playwright/test";
import { addContent, apiLogin } from "./helpers";

/** x positions of the first and last character of `needle` inside the element */
const ends = (page: Page, selector: string, needle: string) =>
  page.locator(selector).first().evaluate((el, n) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = w.nextNode())) {
      const i = node.textContent!.indexOf(n);
      if (i < 0) continue;
      const x = (k: number) => {
        const r = document.createRange();
        r.setStart(node!, k);
        r.setEnd(node!, k + 1);
        return r.getBoundingClientRect().left;
      };
      const box = el.getBoundingClientRect();
      return { first: x(i) - box.left, last: x(i + n.length - 1) - box.left, width: box.width };
    }
    throw new Error("text not found: " + n);
  }, needle);

test("English content reads left to right, Hebrew right to left, also when mixed", async ({ page, request }) => {
  const { token } = await apiLogin(page, request);
  const title = "What is focus?";
  const id = await addContent(request, token, {
    type: "text", title, source: "Focus is a skill. It grows (slowly).\nפסקה בעברית עם המילה focus באמצע.\nAnother English line!",
  });
  await page.goto("/library");
  // the closing "?" must be to the right of the first letter
  let t = await ends(page, ".item-main strong", title);
  expect(t.last).toBeGreaterThan(t.first);

  await page.goto(`/content/${id}`);
  t = await ends(page, "h1", title);
  expect(t.last).toBeGreaterThan(t.first);
  const en = await ends(page, ".reading", "Focus is a skill. It grows (slowly).");
  expect(en.last).toBeGreaterThan(en.first);
  expect(en.first).toBeLessThan(en.width * 0.1); // starts at the left edge
  const he = await ends(page, ".reading", "פסקה בעברית עם המילה focus באמצע.");
  expect(he.last).toBeLessThan(he.first);
  expect(he.first).toBeGreaterThan(he.width * 0.85); // starts at the right edge
  const en2 = await ends(page, ".reading", "Another English line!");
  expect(en2.last).toBeGreaterThan(en2.first);
  await page.screenshot({ path: "screens/direction.png" });
});
