import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const server = process.env.INSILCISION_STUDIO_URL || "http://127.0.0.1:8765";
const output = resolve(process.env.INSILCISION_STUDIO_CAPTURE || "../artifacts/ca1-indentation-studio");
const benchmark = resolve(process.env.INSILCISION_INDENTATION_BENCH || "../artifacts/m5/indentation");
const site = (await readFile(join(benchmark, "anterior-left.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader"] });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: output, size: { width: 1280, height: 800 } },
});

function waitText(page, selector, expected) {
  return page.waitForFunction(([selector, expected]) => document.querySelector(selector).textContent === expected,
    [selector, expected], { timeout: 90000 });
}

const settle = (page) => page.evaluate(() => new Promise((resolve) => {
  let frames = 12;
  function frame() { if (--frames) requestAnimationFrame(frame); else resolve(); }
  requestAnimationFrame(frame);
}));

try {
  const page = await context.newPage();
  const video = page.video();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(server + "/probe");
  await waitText(page, "#probe-source", "SOFA connected · 225 µm scaffold");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await waitText(page, "#probe-status", "Scene reset. Move the probe or run the contact cycle.");
  const canvas = page.locator("#probe-viewport canvas");
  await settle(page);
  const before = await canvas.screenshot();
  const reference = page.getByRole("button", { name: "Atlas reference" });
  await reference.click();
  await page.waitForFunction(() => !document.querySelector("#reference-caption").hidden);
  await settle(page);
  assert.ok(!before.equals(await canvas.screenshot()), "The registered Atlas reference should change the view.");
  await page.screenshot({ path: join(output, "ca1-atlas-reference.png") });
  await page.waitForTimeout(650);

  const anterior = page.getByRole("button", { name: /^Anterior/ });
  const left = page.getByRole("button", { name: /^Left / });
  for (let i = 1; i <= 4; i++) {
    await anterior.press("Enter");
    await waitText(page, "#probe-offset", `AP -${i * 25} µm / LR +0 µm`);
  }
  for (let i = 1; i <= 4; i++) {
    await left.press("Enter");
    await waitText(page, "#probe-offset", `AP -100 µm / LR -${i * 25} µm`);
  }
  await page.getByRole("button", { name: "Run indentation", exact: true }).click();
  await page.waitForFunction(() => Number(document.querySelector("#travel").textContent.split(" ")[0]) >= 0.1);
  await page.getByRole("button", { name: "Pause indentation", exact: true }).click();
  await waitText(page, "#probe-status", "Indentation paused. Resume or take manual control.");
  const paused = await (await page.request.get(server + "/api/probe")).json();
  await settle(page);
  await page.waitForTimeout(550);
  const stillPaused = await (await page.request.get(server + "/api/probe")).json();
  assert.equal(stillPaused.state.frame, paused.state.frame);
  await page.getByRole("button", { name: "Resume indentation", exact: true }).click();
  await waitText(page, "#probe-contact", "CONTACT RESOLVED");
  assert.equal(await left.isDisabled(), true);
  await waitText(page, "#probe-status", "Holding indentation · live SOFA");
  await page.waitForFunction(() => Number(document.querySelector("#travel").textContent.split(" ")[0]) >= 0.575
    && Number(document.querySelector("#reaction").textContent) > 0.25
    && document.querySelector("#probe-contact").textContent === "CONTACT RESOLVED");
  await page.screenshot({ path: join(output, "ca1-indentation-contact.png") });
  await waitText(page, "#probe-status", "Indentation recorded. Probe retracted.");
  await waitText(page, "#reaction", "0.000");
  await waitText(page, "#travel", "0.000 mm");
  const held = site.at(-1).indentation.held;
  await waitText(page, "#indentation-result",
    `${held.reaction_un.toFixed(3)} µN held · ${held.maximum_surface_displacement_um.toFixed(1)} µm surface displacement`);
  await page.screenshot({ path: join(output, "ca1-indentation-result.png") });
  await page.waitForTimeout(850);

  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", { name: "Export trace" }).click(),
  ]);
  const file = join(output, "ca1-indentation-export.json");
  await download.saveAs(file);
  const capture = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(capture.frames, site.map(({ surface_sha256, ...state }) => state));

  await page.getByRole("button", { name: "Review capture" }).click();
  const scrub = page.getByRole("slider", { name: "Captured frame" });
  await scrub.press("Home");
  await waitText(page, "#probe-time", "0.000 s simulated");
  await waitText(page, "#probe-contact", "CAPTURED FRAME");
  await scrub.fill(String(site.findIndex((frame) => frame.indentation?.phase === "hold")));
  await waitText(page, "#probe-contact", "CAPTURED FRAME");
  await settle(page);
  await page.screenshot({ path: join(output, "ca1-indentation-review.png") });
  await page.waitForTimeout(700);
  const live = await (await page.request.get(server + "/api/probe")).json();
  assert.equal(live.state.frame, site.at(-1).frame, "Review must not advance the simulator.");
  await page.getByRole("button", { name: "Return to live" }).click();
  assert.deepEqual(errors, []);
  await context.close();
  await video.saveAs(join(output, "ca1-indentation-demo.webm"));
  await video.delete();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.goto(server + "/probe");
  await waitText(mobile, "#probe-source", "SOFA connected · 225 µm scaffold");
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  for (const name of ["Home view", "Retract", "Export trace"]) {
    const button = await mobile.getByRole("button", { name: new RegExp(`^${name}`) }).boundingBox();
    assert.ok(button.x + button.width <= 390 && button.x >= 0, `${name} is clipped on mobile.`);
  }
  await mobile.getByRole("button", { name: /^Approach/ }).tap();
  await waitText(mobile, "#travel", "0.025 mm");
  const extended = await (await mobile.request.get(server + "/api/probe")).json();
  const transfer = await mobile.request.post(server + "/api/probe/step", {
    data: { run: extended.run, frame: extended.state.frame, axis: "ap", direction: 1 },
  });
  assert.equal(transfer.status(), 400);
  const rejected = await (await mobile.request.get(server + "/api/probe")).json();
  assert.equal(rejected.state.frame, extended.state.frame);
  await mobile.getByRole("button", { name: /^Retract/ }).tap();
  await waitText(mobile, "#travel", "0.000 mm");
  await mobile.getByRole("button", { name: /^Right/ }).tap();
  await waitText(mobile, "#probe-offset", "AP -100 µm / LR -75 µm");
  await mobile.screenshot({ path: join(output, "ca1-indentation-mobile.png"), fullPage: true });
  console.log(`Verified registered anatomy, three axes, feedback indentation, replay review and mobile at ${output}`);
} finally {
  await browser.close();
}
