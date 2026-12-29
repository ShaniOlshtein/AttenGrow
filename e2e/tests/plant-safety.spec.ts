import { expect, Page, test } from "@playwright/test";
import { addContent, apiLogin, fakeCamArgs } from "./helpers";

/* The plant survives a closed tab and a session that ends without a network. */
test.use({ launchOptions: { args: fakeCamArgs("face.y4m") } });

async function measure(page: Page, id: string) {
  await page.goto(`/content/${id}`);
  await page.getByRole("button", { name: "התחל סשן" }).click();
  const saved = page.waitForResponse((r) => r.url().endsWith("/readings") && r.status() === 201, { timeout: 40_000 });
  await page.getByRole("button", { name: "אני מסכים" }).click();
  await saved;
}

test("closing the tab plants the plant", async ({ page, request, context }) => {
  const { token } = await apiLogin(page, request);
  const id = await addContent(request, token, { type: "text", title: "נסגר באמצע", source: "טקסט. ".repeat(100) });
  await measure(page, id);
  await page.close({ runBeforeUnload: true });
  await expect(async () => {
    const g = await (await context.request.get("/api/garden")).json();
    expect(g.total_plants).toBe(1);
  }).toPass({ timeout: 10_000 });
});

test("ending offline: the plant appears in the garden once the network is back", async ({ page, request, context }) => {
  const { token } = await apiLogin(page, request);
  const id = await addContent(request, token, { type: "text", title: "בלי רשת", source: "טקסט. ".repeat(100) });
  await measure(page, id);
  await context.setOffline(true);
  await expect(page.getByTestId("offline")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "סיים סשן" }).click();
  await expect(page.getByTestId("saved-for-later")).toBeVisible();
  await context.setOffline(false);
  await page.goto("/history");
  await expect(page.getByRole("link", { name: /בלי רשת/ }).first()).toBeVisible();
  expect((await (await context.request.get("/api/garden")).json()).total_plants).toBe(1);
});
