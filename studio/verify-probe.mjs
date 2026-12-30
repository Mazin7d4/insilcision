import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const server = process.env.INSILCISION_STUDIO_URL || "http://127.0.0.1:8765";
const output = resolve(process.env.INSILCISION_STUDIO_CAPTURE || "../artifacts/m5-studio");
const benchmark = resolve(process.env.INSILCISION_PROBE_BENCH || "../artifacts/m5/probe-bench");
const bench = JSON.parse(await readFile(join(benchmark, "result.json"), "utf8"));
const expected = (await readFile(join(benchmark, "trace.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader"] });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: output, size: { width: 1280, height: 800 } },
});
const waitText = (page, selector, text) => page.waitForFunction(
  ([selector, expected]) => document.querySelector(selector)?.textContent === expected,
  [selector, text],
);
const settleView = (page) => page.evaluate(() => new Promise((resolve) => {
  let frames = 22;
  function next() {
    if (--frames) requestAnimationFrame(next);
    else resolve();
  }
  requestAnimationFrame(next);
}));
const apiState = async (page) => (await page.request.get(server + "/api/probe")).json();

try {
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => {
    if (entry.type() === "error" && !entry.text().includes("status of 409") &&
        !entry.text().includes("status of 400")) errors.push(entry.text());
  });
  const video = page.video();
  await page.goto(server + "/probe");
  await waitText(page, "#probe-source", "SOFA connected · 225 µm scaffold");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await waitText(page, "#probe-status", "Scene reset. Move the probe or run the contact cycle.");
  await waitText(page, "#reaction", "0.000");
  await settleView(page);
  await page.screenshot({ path: join(output, "probe-clear.png") });
  await page.waitForTimeout(650);

  const canvas = page.locator("#probe-viewport canvas");
  const before = await canvas.screenshot();
  await page.getByRole("button", { name: /^Approach/ }).press("Enter");
  await waitText(page, "#travel", "0.025 mm");
  await page.keyboard.down("ArrowDown");
  await waitText(page, "#probe-contact", "CONTACT RESOLVED");
  await page.waitForFunction(() => parseFloat(document.querySelector("#deformation").textContent) > 35);
  await page.keyboard.up("ArrowDown");
  await settleView(page);
  assert.ok(!before.equals(await canvas.screenshot()), "Manual contact did not change the viewport.");
  assert.ok((await apiState(page)).state.measurements.reaction_un > 0);
  await page.getByRole("button", { name: "Rest outline" }).click();
  assert.equal(await page.getByRole("button", { name: "Rest outline" }).getAttribute("aria-pressed"), "true");
  await page.screenshot({ path: join(output, "probe-manual.png") });
  await page.waitForTimeout(950);
  await page.getByRole("button", { name: "Rest outline" }).click();

  const viewport = await canvas.boundingBox();
  const preOrbit = await canvas.screenshot();
  await page.mouse.move(viewport.x + viewport.width * 0.52, viewport.y + viewport.height * 0.41);
  await page.mouse.down();
  await page.mouse.move(viewport.x + viewport.width * 0.60, viewport.y + viewport.height * 0.47, { steps: 9 });
  await page.mouse.up();
  await settleView(page);
  assert.ok(!preOrbit.equals(await canvas.screenshot()), "Orbit did not change the camera.");
  await page.getByRole("button", { name: "Home view" }).click();

  await page.getByRole("button", { name: "Run contact cycle" }).click();
  await waitText(page, "#probe-status", "Hold · live SOFA");
  await waitText(page, "#travel", "0.600 mm");
  await waitText(page, "#probe-contact", "CONTACT RESOLVED");
  await settleView(page);
  await page.screenshot({ path: join(output, "probe-contact.png") });
  await waitText(page, "#probe-status", `Cycle recorded · peak reaction ${bench.summary.hold.peak_reaction_un.toFixed(3)} µN.`);
  await waitText(page, "#reaction", "0.000");
  await waitText(page, "#deformation", bench.summary.release.maximum_surface_displacement_um.toFixed(1) + " µm");
  await page.screenshot({ path: join(output, "probe-release.png") });
  await page.waitForTimeout(1150);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export trace" }).click(),
  ]);
  const file = join(output, "studio-probe-trace.json");
  await download.saveAs(file);
  const trace = JSON.parse(await readFile(file, "utf8"));
  assert.equal(trace.config.scaffold_sha256, bench.config.scaffold_sha256);
  assert.equal(trace.frames.length, expected.length + 1);
  for (const row of expected) {
    const actual = trace.frames[row.frame];
    assert.equal(actual.command, row.action);
    assert.equal(actual.simulated_time_s, row.time_s);
    assert.equal(actual.measurements.active_constraints, row.active_constraints);
    assert.ok(Math.abs(actual.measurements.reaction_un - row.reaction_un) < 1e-9);
    assert.ok(Math.abs(actual.measurements.maximum_surface_displacement_um -
      row.maximum_surface_displacement_um) < 1e-8);
  }
  const released = await apiState(page);
  const stale = await page.request.post(server + "/api/probe/step", {
    data: { run: released.run, frame: 0, direction: 1 },
  });
  assert.equal(stale.status(), 409);
  const invalid = await page.request.post(server + "/api/probe/step", {
    data: { run: released.run, frame: released.state.frame, direction: 2 },
  });
  assert.equal(invalid.status(), 400);
  assert.equal((await apiState(page)).state.frame, released.state.frame);

  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await waitText(page, "#deformation", "0.0 µm");
  await waitText(page, "#travel", "0.000 mm");
  await page.getByRole("link", { name: "Anatomy", exact: true }).click();
  await waitText(page, "#atlas-source", "CCFv3 · Native 25 µm labels");
  assert.deepEqual(errors, []);
  await context.close();
  await video.saveAs(join(output, "probe-demo.webm"));
  await video.delete();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.goto(server + "/probe");
  await waitText(mobile, "#probe-source", "SOFA connected · 225 µm scaffold");
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  await mobile.getByRole("button", { name: /^Approach/ }).tap();
  await waitText(mobile, "#travel", "0.025 mm");
  await settleView(mobile);
  await mobile.screenshot({ path: join(output, "probe-mobile.png"), fullPage: true });
  console.log(`Verified live controls, measured contact, reproducible browser trace, orbit, reset, and mobile at ${output}`);
} finally {
  await browser.close();
}
