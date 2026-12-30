import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const server = process.env.INSILCISION_STUDIO_URL || "http://127.0.0.1:8765";
const output = resolve(process.env.INSILCISION_STUDIO_CAPTURE || "../artifacts/m4-studio");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: "msedge",
  args: ["--enable-unsafe-swiftshader"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: output, size: { width: 1280, height: 800 } },
});
const waitText = (page, selector, text, timeout = 30000) => page.waitForFunction(
  ([selector, expected]) => document.querySelector(selector)?.textContent === expected,
  [selector, text],
  { timeout },
);
const settleCamera = (page) => page.evaluate(() => new Promise((resolve) => {
  let frames = 24;
  function next() {
    if (--frames) requestAnimationFrame(next);
    else resolve();
  }
  requestAnimationFrame(next);
}));
// Give each verified scene a readable beat in the recorded demonstration.
const holdCapture = (page) => page.waitForTimeout(1150);

try {
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => {
    if (entry.type() === "error") errors.push(entry.text());
  });
  const video = page.video();
  await page.goto(server + "/atlas");
  await waitText(page, "#atlas-source", "CCFv3 · Native 25 µm labels");
  await waitText(page, "#region-title", "Field CA1");
  assert.equal(await page.locator("#region-list button").count(), 8);
  await settleCamera(page);
  await page.screenshot({ path: join(output, "atlas-overview.png") });
  await holdCapture(page);

  const canvas = page.locator("#atlas-viewport canvas");
  const before = await canvas.screenshot();
  const window = await canvas.boundingBox();
  await page.mouse.move(window.x + window.width * 0.5, window.y + window.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(window.x + window.width * 0.58, window.y + window.height * 0.43, { steps: 10 });
  await page.mouse.up();
  assert.ok(!before.equals(await canvas.screenshot()), "Orbit did not change the 3D view.");

  await page.getByRole("button", { name: "Field CA3", exact: true }).click();
  await waitText(page, "#region-title", "Field CA3");
  await page.getByRole("button", { name: "Field CA1", exact: true }).click();
  const isolate = page.getByRole("button", { name: "Isolate", exact: true });
  await isolate.click();
  await waitText(page, "#scene-mode", "ISOLATED REGION");
  const left = page.getByRole("button", { name: "Left", exact: true });
  await left.click();
  assert.equal(await left.getAttribute("aria-pressed"), "true");
  await settleCamera(page);
  await page.screenshot({ path: join(output, "atlas-isolation.png") });
  await holdCapture(page);
  await page.getByRole("button", { name: "Both", exact: true }).click();
  await isolate.click();
  await page.getByRole("button", { name: "Home", exact: true }).click();

  const slider = page.getByRole("slider", { name: "Slice index" });
  const previous = Number(await slider.inputValue());
  await slider.press("ArrowRight");
  const index = Number(await slider.inputValue());
  assert.equal(index, previous + 1);
  await waitText(page, "#slice-position", `AP ${(index * 0.025).toFixed(3)} mm`);
  const section = page.locator("#section-canvas");
  const labels = await page.request.get(server + `/api/atlas/section/coronal/${index}`);
  const data = await labels.body();
  const manifest = await (await page.request.get(server + "/api/atlas")).json();
  assert.equal(data.length, 456 * 320 * 4);
  const known = await page.request.get(server + "/api/atlas/section/coronal/248");
  assert.equal((await known.body()).readUInt32LE((120 * 456 + 150) * 4), 672);
  const horizontal = await page.request.get(server + "/api/atlas/section/horizontal/120");
  assert.equal((await horizontal.body()).readUInt32LE((248 * 456 + 150) * 4), 672);
  const sagittal = await page.request.get(server + "/api/atlas/section/sagittal/150");
  assert.equal((await sagittal.body()).readUInt32LE((120 * 528 + 248) * 4), 672);
  const bounds = await section.boundingBox();
  const sample = Array.from({ length: 110 }, (_, i) => 100 + i)
    .map((x) => ({ x, id: data.readUInt32LE((120 * 456 + x) * 4) }))
    .find(({ id }) => id > 0);
  assert.ok(sample);
  await page.mouse.move(bounds.x + (sample.x + 0.5) * bounds.width / 456,
    bounds.y + 120.5 * bounds.height / 320);
  await waitText(page, "#voxel-label", manifest.structures[sample.id].name);
  const readout = await page.locator("#voxel-position").textContent();
  await section.press("ArrowRight");
  assert.notEqual(await page.locator("#voxel-position").textContent(), readout);

  for (const [name, axes] of [["Horizontal", "DV"], ["Sagittal", "LR"], ["Coronal", "AP"]]) {
    await page.getByRole("button", { name, exact: true }).click();
    const frame = Number(await slider.inputValue());
    await waitText(page, "#slice-position", `${axes} ${(frame * 0.025).toFixed(3)} mm`);
  }
  const intact = await canvas.screenshot();
  await page.getByRole("button", { name: "Cutaway", exact: true }).click();
  await waitText(page, "#scene-mode", "CUTAWAY");
  await settleCamera(page);
  assert.ok(!intact.equals(await canvas.screenshot()), "Cutaway did not change the rendered surface.");
  await page.screenshot({ path: join(output, "atlas-cutaway.png") });
  await holdCapture(page);
  if (manifest.elastic_response) {
    await page.getByRole("button", { name: "SOFA load test", exact: true }).click();
    await waitText(page, "#scene-mode", "SOFA LOAD TEST");
    const response = await (await page.request.get(server + "/api/atlas/response")).json();
    await waitText(page, "#response-displacement", (response.held_displacement_mm * 1000).toFixed(1) + " µm");
    await settleCamera(page);
    const held = await canvas.screenshot();
    await page.screenshot({ path: join(output, "atlas-load-test.png") });
    await holdCapture(page);
    await page.getByRole("button", { name: "Rest", exact: true }).click();
    await waitText(page, "#response-load", "0 µN");
    await settleCamera(page);
    assert.ok(!held.equals(await canvas.screenshot()), "Recorded SOFA deformation did not change the viewport.");
    await page.getByRole("button", { name: "Released", exact: true }).click();
    await waitText(page, "#response-displacement", (response.released_displacement_mm * 1000).toFixed(1) + " µm");
    await page.getByRole("button", { name: "Back to atlas", exact: true }).click();
    await waitText(page, "#scene-mode", "CUTAWAY");
  }
  assert.deepEqual(errors, []);
  const badIndex = await page.request.get(server + "/api/atlas/section/coronal/528");
  assert.equal(badIndex.status(), 400);
  await page.getByRole("link", { name: "Mechanics", exact: true }).click();
  await waitText(page, "#connection-text", "SOFA connected", 90000);
  await context.close();
  await video.saveAs(join(output, "atlas-demo.webm"));
  await video.delete();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.goto(server + "/atlas");
  await waitText(mobile, "#atlas-source", "CCFv3 · Native 25 µm labels");
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await mobile.getByRole("button", { name: "Isolate", exact: true }).tap();
  await waitText(mobile, "#scene-mode", "ISOLATED REGION");
  await settleCamera(mobile);
  await mobile.screenshot({ path: join(output, "atlas-mobile.png"), fullPage: true });
  console.log(`Verified atlas orbit, selection, isolation, hemisphere, lossless slices, cutaway and mobile at ${output}`);
} finally {
  await browser.close();
}
