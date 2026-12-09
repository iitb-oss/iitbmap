import { expect, test } from "@playwright/test";

const ROUTE = "/?from=Main+Gate+(Gate+2)&to=Gymkhana&profile=walk";
const cached = (page: import("@playwright/test").Page, name: RegExp) =>
  page.evaluate(async (source) => {
    const names = (await caches.keys()).filter((n) => new RegExp(source).test(n));
    let n = 0;
    for (const name of names) n += (await (await caches.open(name)).keys()).length;
    return n;
  }, name.source);

test.setTimeout(300_000);

test("after one visit, the app, directions and the QR page work offline", async ({ page, context }) => {
  await page.goto("/");
  // the worker installs the app's files; the map's first idle starts the background save of the campus
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => cached(page, /shell/), { timeout: 60_000 }).toBeGreaterThan(10);
  // done, however slow the network: CI's runners took over 90 s
  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(60_000);
  console.log("BG:", await page.locator('[role=status][data-phase]').getAttribute("data-phase"), "tiles", await cached(page, /tiles/));
  await page.getByRole("button", { name: "Save map for offline use" }).click();
  await expect(page.locator('[data-phase="saved"],[data-phase="failed"]')).toBeAttached({ timeout: 120_000 });
  console.log("EXPLICIT:", await page.locator('[role=status][data-phase]').textContent(), "tiles", await cached(page, /tiles/));
  expect(await cached(page, /tiles/)).toBeGreaterThan(100);

  await context.setOffline(true);
  await page.goto(ROUTE);
  await expect(page.locator("#announcer")).toContainText(/route.*from Main Gate \(Gate 2\) to Gymkhana/);
  await expect(page.locator("#map canvas")).toBeVisible();
  await page.goto("/qr/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/reach/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
