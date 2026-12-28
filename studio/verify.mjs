import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const url = process.env.INSILCISION_STUDIO_URL || "http://127.0.0.1:8765";
const output = resolve(process.env.INSILCISION_STUDIO_CAPTURE || "../artifacts/studio");
await mkdir(output, { recursive: true });

const browser = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});

async function waitText(page, selector, expected) {
  await page.waitForFunction(
    ([target, text]) => document.querySelector(target)?.textContent === text,
    [selector, expected],
    { timeout: 90000 },
  );
}

try {
  const size = { width: 1365, height: 850 };
  const context = await browser.newContext({
    viewport: size,
    recordVideo: { dir: output, size: { width: 1200, height: 748 } },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  page.on("console", (entry) => {
    if (entry.type() === "error") browserErrors.push(entry.text());
  });
  const video = page.video();
  await page.goto(url);
  await waitText(page, "#connection-text", "SOFA connected");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await waitText(page, "#status", "Scene reset. Move the scissors or run the baseline.");
  await waitText(page, "#remaining", "3,042");
  const canvas = page.locator("#viewport canvas");
  const initialPixels = await canvas.screenshot();
  const view = await canvas.boundingBox();
  assert.ok(view);
  await page.mouse.move(view.x + view.width * 0.54, view.y + view.height * 0.52);
  await page.mouse.down();
  await page.mouse.move(view.x + view.width * 0.59, view.y + view.height * 0.44, { steps: 10 });
  await page.mouse.up();
  assert.ok(!initialPixels.equals(await canvas.screenshot()), "Orbit should change the 3D view.");
  const mesh = page.getByRole("button", { name: "Mesh", exact: true });
  await mesh.click();
  assert.equal(await mesh.getAttribute("aria-pressed"), "true");
  await mesh.click();
  await page.getByRole("button", { name: "Home view" }).click();
  await page.screenshot({ path: join(output, "studio-live.png") });

  await page.getByRole("button", { name: "Advance, Y plus" }).click();
  await waitText(page, "#time", "0.05 s");
  assert.ok(parseFloat(await page.locator("#tracking").textContent()) > 0);
  await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
  await waitText(page, "#time", "0.10 s");
  assert.ok(parseFloat(await page.locator("#jaw").textContent()) < 30);

  await page.getByRole("button", { name: "Run baseline" }).click();
  await waitText(page, "#status", "Baseline recorded. 28 surface triangles removed.");
  await waitText(page, "#remaining", "3,014");
  await waitText(page, "#time", "2.45 s");
  await page.screenshot({ path: join(output, "studio-cut.png") });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export trace" }).click(),
  ]);
  const exported = join(output, "studio-trace.json");
  await download.saveAs(exported);
  const trace = JSON.parse(await readFile(exported, "utf8"));
  assert.equal(trace.frames.length, 50);
  assert.equal(trace.frames.at(-1).measurements.removed_triangles, 28);
  assert.equal(trace.frames.at(-1).triangles.length, 3014);
  assert.ok(trace.frames[12].action.every(Number.isFinite));

  await page.getByRole("button", { name: "Replay captured frames" }).click();
  await waitText(page, "#view-mode", "CAPTURED FRAME");
  await page.getByRole("button", { name: "Pause replay" }).click();
  assert.equal(await page.getByRole("button", { name: "Advance, Y plus" }).isEnabled(), false);
  await page.getByRole("slider", { name: "Captured frames" }).press("Home");
  await waitText(page, "#remaining", "3,042");
  await page.getByRole("slider", { name: "Captured frames" }).press("End");
  await waitText(page, "#remaining", "3,014");
  await page.getByRole("button", { name: "Return to live" }).click();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await waitText(page, "#remaining", "3,042");
  await waitText(page, "#status", "Scene reset. Move the scissors or run the baseline.");
  const initial = await page.request.get(url + "/api/state");
  assert.equal((await initial.json()).state.triangles.length, 3042);
  assert.deepEqual(browserErrors, []);
  await context.close();
  await video.saveAs(join(output, "studio-demo.webm"));
  await video.delete();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.goto(url);
  await waitText(mobile, "#connection-text", "SOFA connected");
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await mobile.screenshot({ path: join(output, "studio-mobile.png"), fullPage: true });
  console.log(`Verified live control, baseline, orbit, mesh overlay, trace export, replay, reset and mobile layout. Captures at ${output}`);
} finally {
  await browser.close();
}
