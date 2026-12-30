import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const server = process.env.INSILCISION_STUDIO_URL || "http://127.0.0.1:8765";
const output = resolve(process.env.INSILCISION_STUDIO_CAPTURE || "../artifacts/organism/intervention-studio");
const benchmark = resolve(process.env.INSILCISION_INTERVENTION_BENCH || "../artifacts/organism/intervention");
const expected = JSON.parse(await readFile(join(benchmark, "pair.json"), "utf8"));
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader"] });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  recordVideo: { dir: output, size: { width: 1280, height: 888 } },
});
const ready = (page) => page.waitForFunction(() => document.querySelector("#pair-connection").dataset.ready === "true", null, { timeout: 180000 });
const status = (page, prefix) => page.waitForFunction((text) => document.querySelector("#pair-status").textContent.startsWith(text), prefix, { timeout: 180000 });
const text = (page, locator, value) => page.waitForFunction(([id, expected]) => document.querySelector(id).textContent === expected, [locator, value]);
const settle = (page) => page.evaluate(() => new Promise((resolve) => {
  let remaining = 12;
  function paint() { if (--remaining) requestAnimationFrame(paint); else resolve(); }
  requestAnimationFrame(paint);
}));

try {
  const page = await context.newPage();
  const video = page.video();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(server + "/organism/intervention");
  await ready(page);
  const baseline = page.locator("#pair-baseline canvas");
  const modified = page.locator("#pair-modified canvas");
  await page.getByRole("button", { name: "Left middle leg" }).click();
  await text(page, "#pair-part", "Left middle leg");
  await baseline.click({ position: { x: 384, y: 225 } });
  await text(page, "#pair-part", "Left front · tibia");
  assert.equal(await page.getByRole("button", { name: "Left front leg" }).getAttribute("aria-pressed"), "true");
  await settle(page);
  await page.screenshot({ path: join(output, "selected-specimen.png") });

  await page.getByRole("button", { name: "Run matched trial", exact: true }).click();
  await status(page, "Running ");
  await page.waitForFunction(() => parseFloat(document.querySelector("#pair-time").textContent) >= 0.16);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await status(page, "Paused between measured batches.");
  const paused = await page.locator("#pair-time").textContent();
  await settle(page);
  assert.equal(await page.locator("#pair-time").textContent(), paused);
  await page.getByRole("button", { name: "Resume matched trial" }).click();
  await status(page, "Pair complete");

  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", { name: "Export pair" }).click(),
  ]);
  const file = join(output, "leg-intervention-studio.json");
  await download.saveAs(file);
  const actual = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(actual, expected);
  assert.ok(actual.frames.slice(0, 41).every((row) => row.baseline.dynamics_sha256 === row.modified.dynamics_sha256));
  assert.equal(actual.frames[41].gain_percent, 25);
  assert.equal(actual.frames[121].gain_percent, 100);
  assert.notEqual(actual.frames[120].baseline.dynamics_sha256, actual.frames[120].modified.dynamics_sha256);

  await page.getByRole("slider", { name: "Matched trial time" }).fill("92");
  await text(page, "#pair-time", "0.92 s");
  await text(page, "#pair-authority", "LF position gain 25%");
  const heading = page.getByRole("row", { name: /Heading change/ });
  assert.match(await heading.innerText(), /-9\.0/);
  await settle(page);
  await page.screenshot({ path: join(output, "matched-intervention.png") });
  await page.waitForTimeout(550);

  const bounds = await baseline.boundingBox();
  const leftBefore = await baseline.screenshot();
  const rightBefore = await modified.screenshot();
  await page.mouse.move(bounds.x + bounds.width * 0.4, bounds.y + bounds.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.59, bounds.y + bounds.height * 0.43, { steps: 10 });
  await page.mouse.up();
  await settle(page);
  assert.ok(!(await baseline.screenshot()).equals(leftBefore), "Baseline orbit did not respond.");
  assert.ok(!(await modified.screenshot()).equals(rightBefore), "Modified view did not track the same orbit.");
  await page.getByRole("button", { name: "Paths from above" }).click();
  await page.getByRole("slider", { name: "Matched trial time" }).fill("160");
  await text(page, "#pair-authority", "LF position gain 100%");
  await settle(page);
  await page.screenshot({ path: join(output, "paired-paths.png") });
  await page.waitForTimeout(650);
  await page.getByRole("button", { name: "Specimens", exact: true }).click();
  await page.getByRole("button", { name: "Play review", exact: true }).click();
  await status(page, "Review complete.");
  await page.getByRole("button", { name: "Restored", exact: true }).click();
  assert.match(await heading.innerText(), /\+2\.2/);
  assert.deepEqual(errors, []);
  await context.close();
  await video.saveAs(join(output, "intervention-demo.webm"));
  await video.delete();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.goto(server + "/organism/intervention");
  await ready(mobile);
  await mobile.getByRole("button", { name: "Right front leg" }).tap();
  await text(mobile, "#pair-part", "Right front leg");
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  const button = await mobile.getByRole("button", { name: "Run matched trial" }).boundingBox();
  assert.ok(button.x >= 0 && button.x + button.width <= 390);
  await mobile.screenshot({ path: join(output, "intervention-mobile.png"), fullPage: true });

  const request = (route, data) => mobile.request.post(server + "/api/organism/pair/" + route, { data });
  const unsupported = await request("reset", { leg: "RF", gain_percent: 10 });
  assert.equal(unsupported.status(), 400);
  const sham = await (await request("reset", { leg: "RF", gain_percent: 100 })).json();
  assert.equal(sham.baseline_reused, true);
  assert.equal((await request("step", { run: sham.run, frame: 1 })).status(), 409);
  const control = [sham.state];
  while (control.at(-1).frame < 160) {
    const part = await request("step", { run: sham.run, frame: control.at(-1).frame });
    assert.ok(part.ok());
    control.push(...(await part.json()).frames);
  }
  assert.deepEqual(control.map((row) => row.baseline), actual.frames.map((row) => row.baseline));
  assert.deepEqual(control.map((row) => row.modified), control.map((row) => row.baseline));
  console.log(`Verified mesh selection, matched intervention, linked cameras, review, mobile and saved-baseline sham at ${output}`);
} finally {
  await browser.close();
}
