import { expect, test } from "@playwright/test";

const ROUTE = "/?from=Main+Gate+(Gate+2)&to=Gymkhana&profile=walk";
const cached = (page: import("@playwright/test").Page, name: RegExp) =>
  page.evaluate(async (source) => {
    const names = (await caches.keys()).filter((n) => new RegExp(source).test(n));
    let n = 0;
    for (const name of names) n += (await (await caches.open(name)).keys()).length;
    return n;
  }, name.source);

test("after one visit, the app, directions and the QR page work offline", async ({ page, context }) => {
  await page.goto("/");
  // the worker installs the app's files; the map's first idle starts the background save of the campus
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => cached(page, /shell/), { timeout: 60_000 }).toBeGreaterThan(10);
  await expect.poll(() => cached(page, /tiles/), { timeout: 90_000, intervals: [2_000] }).toBeGreaterThan(400);

  await context.setOffline(true);
  await page.goto(ROUTE);
  await expect(page.locator("#announcer")).toContainText(/route.*from Main Gate \(Gate 2\) to Gymkhana/);
  await expect(page.locator("#map canvas")).toBeVisible();
  await page.goto("/qr/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("/reach/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
