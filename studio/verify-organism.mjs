import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const server = process.env.INSILCISION_STUDIO_URL || "http://127.0.0.1:8765";
const output = resolve(process.env.INSILCISION_STUDIO_CAPTURE || "../artifacts/organism/studio");
const benchmark = resolve(process.env.INSILCISION_ORGANISM_BENCH || "../artifacts/organism/reference");
const expected = (await readFile(join(benchmark, "trace.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader"] });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: output, size: { width: 1280, height: 800 } },
});
const status = (page, expected) => page.waitForFunction((text) => document.querySelector("#fly-status").textContent.startsWith(text), expected, { timeout: 120000 });
const state = async (page) => (await page.request.get(server + "/api/organism")).json();
const settle = (page) => page.evaluate(() => new Promise((resolve) => {
  let frames = 12;
  function advance() { if (--frames) requestAnimationFrame(advance); else resolve(); }
  requestAnimationFrame(advance);
}));

try {
  const page = await context.newPage();
  const video = page.video();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(server + "/organism");
  await page.waitForFunction(() => document.querySelector("#fly-connection").dataset.ready === "true", null, { timeout: 90000 });
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await status(page, "Trial reset.");
  const model = await (await page.request.get(server + "/api/organism/model")).json();
  assert.equal(model.parts.length, 69);
  assert.equal(model.triangles, 115158);
  assert.equal(model.model_sha256, (await state(page)).config.compiled_model_sha256);
  const canvas = page.locator("#fly-viewport canvas");
  const rest = await canvas.screenshot();
  await page.screenshot({ path: join(output, "fly-specimen.png") });

  await page.getByRole("button", { name: /^Turn left/ }).click();
  await page.waitForFunction(() => parseFloat(document.querySelector("#fly-heading").textContent) > 8);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await status(page, "Paused at");
  await page.waitForFunction(() => !document.querySelector("#fly-reset").disabled);
  const paused = await state(page);
  assert.equal(paused.state.command, "right-drive");
  assert.ok(paused.state.distance_mm > 0.1);
  assert.notDeepEqual(paused.state.poses, expected[0].poses);
  await settle(page);
  assert.ok(!rest.equals(await canvas.screenshot()), "Manual locomotion must change the rendered fly.");
  const stale = await page.request.post(server + "/api/organism/step", {
    data: { run: paused.run, frame: 0, command: "walk" },
  });
  assert.equal(stale.status(), 409);
  const unsupported = await page.request.post(server + "/api/organism/step", {
    data: { run: paused.run, frame: paused.state.frame, command: "flight" },
  });
  assert.equal(unsupported.status(), 400);
  assert.equal((await state(page)).state.frame, paused.state.frame);
  await page.waitForTimeout(450);

  await page.getByRole("button", { name: "Run reference", exact: true }).click();
  await page.waitForFunction(() => parseFloat(document.querySelector("#fly-time").textContent) > 0.25);
  await page.screenshot({ path: join(output, "fly-locomotion.png") });
  await status(page, "Reference complete");
  assert.equal((await state(page)).state.frame, 200);
  await page.getByRole("button", { name: "Track from above" }).click();
  await settle(page);
  await page.screenshot({ path: join(output, "fly-path.png") });
  await page.waitForTimeout(800);

  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", { name: "Export trace" }).click(),
  ]);
  const trace = join(output, "fly-studio-trace.json");
  await download.saveAs(trace);
  const capture = JSON.parse(await readFile(trace, "utf8"));
  assert.deepEqual(capture.frames, expected);
  await page.getByRole("button", { name: "Review capture" }).click();
  await page.getByRole("button", { name: "Follow fly" }).click();
  await page.getByRole("slider", { name: "Captured frame" }).fill("74");
  await page.waitForFunction(() => document.querySelector("#fly-time").textContent === "0.74 s simulated");
  const bounds = await canvas.boundingBox();
  const beforeOrbit = await canvas.screenshot();
  await page.mouse.move(bounds.x + bounds.width * 0.49, bounds.y + bounds.height * 0.46);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.57, bounds.y + bounds.height * 0.48, { steps: 12 });
  await page.mouse.up();
  await settle(page);
  assert.ok(!beforeOrbit.equals(await canvas.screenshot()), "Orbit should change the captured viewpoint.");
  await page.screenshot({ path: join(output, "fly-review.png") });
  await page.waitForTimeout(750);
  assert.equal((await state(page)).state.frame, 200, "Recorded review must not step the solver.");
  assert.deepEqual(errors, []);
  await context.close();
  await video.saveAs(join(output, "fly-demo.webm"));
  await video.delete();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.goto(server + "/organism");
  await mobile.waitForFunction(() => document.querySelector("#fly-connection").dataset.ready === "true");
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  for (const name of ["Track from above", "Turn right", "Export trace"]) {
    const box = await mobile.getByRole("button", { name: new RegExp(`^${name}`) }).boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390, `${name} clipped on mobile.`);
  }
  await mobile.getByRole("button", { name: /^Walk / }).tap();
  await mobile.waitForFunction(() => parseFloat(document.querySelector("#fly-time").textContent) > 2.1);
  await mobile.getByRole("button", { name: "Pause", exact: true }).tap();
  await mobile.screenshot({ path: join(output, "fly-mobile.png"), fullPage: true });
  assert.ok((await state(mobile)).state.frame > 210);
  console.log(`Verified live steering, 201-frame reference, review, orbit and mobile at ${output}`);
} finally {
  await browser.close();
}
