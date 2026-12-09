import { test } from "@playwright/test";
test.setTimeout(300_000);
test("dbg", async ({ page }) => {
  const bad: string[] = [];
  page.on("response", (r) => { if (!r.ok() && r.status() !== 404) bad.push(`${r.status()} ${r.url()}`); });
  page.on("requestfailed", (r) => bad.push(`FAIL ${r.failure()?.errorText} ${r.url()}`));
  await page.goto("/");
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(10_000);
    const n = await page.evaluate(async () => (await (await caches.open("iitb-campus-map-tiles-v1")).keys()).length);
    console.log(i, n, bad.length);
  }
  await page.getByRole("button", { name: "Settings" }).click();
  const st = page.locator("[data-phase]");
  console.log("phase", await st.getAttribute("data-phase"), JSON.stringify(await st.textContent()));
});
