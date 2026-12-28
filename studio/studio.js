import { createViewport } from "/viewport.js";

const element = (id) => document.getElementById(id);
const motionButtons = [...document.querySelectorAll("[data-action]")];
const status = element("status");
const timeline = element("timeline");
const baseline = element("baseline");
const play = element("play");
const reset = element("reset");
const backToLive = element("live");
const exportButton = element("export");

let viewport;
let lab;
let frames = [];
let viewed = 0;
let live = true;
let busy = false;
let baselineRunning = false;
let stopBaseline = false;
let playback;

function message(text, error = false) {
  status.textContent = text;
  status.dataset.error = String(error);
}

async function request(path, body) {
  const response = await fetch(path, body === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function syncControls() {
  const last = frames.at(-1);
  baseline.disabled = !lab || (busy && !baselineRunning);
  baseline.textContent = baselineRunning ? "Stop baseline" : "Run baseline";
  reset.disabled = busy || baselineRunning || !viewport;
  timeline.disabled = frames.length < 2 || busy || baselineRunning;
  play.disabled = timeline.disabled;
  exportButton.disabled = !last || baselineRunning;
  backToLive.hidden = live || !last;
  backToLive.disabled = baselineRunning || busy;
  for (const button of motionButtons) {
    button.disabled = !last || !live || baselineRunning ||
      last.finished || last.frame >= lab.max_frames;
  }
}

function show(index) {
  viewed = index;
  const frame = frames[index];
  viewport.update(frame, frames.slice(0, index + 1));
  const m = frame.measurements;
  element("removed").textContent = m.removed_triangles.toLocaleString("en-US");
  element("remaining").textContent = m.triangles.toLocaleString("en-US");
  element("depth").textContent = m.lowest_surface_z_mm === null
    ? "—" : m.lowest_surface_z_mm.toFixed(2) + " mm";
  element("jaw").textContent = m.jaw_angle_deg.toFixed(1) + "°";
  element("tracking").textContent = m.tracking_error_mm.toFixed(2) + " mm";
  element("time").textContent = frame.time_s.toFixed(2) + " s";
  element("view-mode").textContent = live ? "LIVE SCENE" : "CAPTURED FRAME";
  timeline.max = frames.length - 1;
  timeline.value = index;
  syncControls();
}

function stopPlayback() {
  clearInterval(playback);
  playback = undefined;
  play.textContent = "Replay";
  play.setAttribute("aria-label", "Replay captured frames");
}

function installRun(data) {
  stopPlayback();
  lab = data;
  frames = [data.state];
  live = true;
  viewport.setGuide(data.path);
  show(0);
  element("connection").dataset.ready = "true";
  element("connection-text").textContent = "SOFA connected";
  element("view-message").hidden = true;
}

async function advance(action) {
  const data = await request("/api/step", { run: lab.run, frame: frames.at(-1).frame, action });
  frames.push(data.state);
  show(frames.length - 1);
  return data.state;
}

async function manualStep(action) {
  if (!lab || !live || busy || baselineRunning) return;
  busy = true;
  syncControls();
  try {
    const state = await advance(action);
    if (state.unstable_deformation) {
      message("Upstream instability flag raised. Inspect the trace before interpreting the run.", true);
    } else if (state.finished || state.frame >= lab.max_frames) {
      message("Run complete. Export the trace or reset the scene.");
    } else {
      message("Instrument commands advance five SOFA physics steps.");
    }
  } catch (error) {
    message(error.message, true);
  } finally {
    busy = false;
    syncControls();
  }
}

for (const button of motionButtons) {
  const [x, y, z, jaw] = button.dataset.action.split(",").map(Number);
  const action = [x, y, z, 0, 0, 0, jaw];
  let repeat;
  let holdDelay;
  const release = () => {
    clearTimeout(holdDelay);
    clearInterval(repeat);
    delete button.dataset.held;
  };
  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || button.disabled) return;
    button.setPointerCapture(event.pointerId);
    button.dataset.held = "true";
    void manualStep(action);
    holdDelay = setTimeout(() => {
      repeat = setInterval(() => {
        if (button.disabled) release();
        else void manualStep(action);
      }, 75);
    }, 235);
  });
  button.addEventListener("lostpointercapture", release);
  button.addEventListener("pointercancel", release);
  window.addEventListener("blur", release);
  button.addEventListener("click", (event) => {
    if (event.detail === 0) void manualStep(action);
  });
}

baseline.addEventListener("click", async () => {
  if (baselineRunning) {
    stopBaseline = true;
    return;
  }
  baselineRunning = true;
  stopBaseline = false;
  stopPlayback();
  syncControls();
  message("Running the seeded SOFA baseline…");
  const nextPaint = () => new Promise((resolve) => requestAnimationFrame(resolve));
  try {
    installRun(await request("/api/reset", {}));
    for (const [count, action] of lab.baseline) {
      for (let i = 0; i < count && !stopBaseline; i++) {
        const state = await advance(action);
        if (state.finished || state.unstable_deformation) stopBaseline = true;
        await nextPaint();
      }
    }
    const last = frames.at(-1);
    const removed = last.measurements.removed_triangles;
    if (last.unstable_deformation) {
      message("Baseline stopped after an upstream instability flag.", true);
    } else {
      message(`${stopBaseline ? "Baseline stopped" : "Baseline recorded"}. ${removed} surface triangles removed.`);
    }
  } catch (error) {
    message(error.message, true);
  } finally {
    baselineRunning = false;
    syncControls();
  }
});

reset.addEventListener("click", async () => {
  busy = true;
  stopPlayback();
  syncControls();
  message("Rebuilding the seeded scene…");
  try {
    installRun(await request("/api/reset", {}));
    message("Scene reset. Move the scissors or run the baseline.");
  } catch (error) {
    message(error.message, true);
  } finally {
    busy = false;
    syncControls();
  }
});

timeline.addEventListener("input", () => {
  stopPlayback();
  live = false;
  show(timeline.valueAsNumber);
  message("Viewing a captured frame. Return to live to operate the instrument.");
});

play.addEventListener("click", () => {
  if (playback) {
    stopPlayback();
    return;
  }
  live = false;
  show(viewed === frames.length - 1 ? 0 : viewed);
  message("Replaying measured SOFA frames.");
  play.textContent = "Pause";
  play.setAttribute("aria-label", "Pause replay");
  playback = setInterval(() => {
    if (viewed < frames.length - 1) show(viewed + 1);
    if (viewed === frames.length - 1) stopPlayback();
  }, 75);
});

backToLive.addEventListener("click", () => {
  stopPlayback();
  live = true;
  show(frames.length - 1);
  message("Live scene. Instrument control is enabled.");
});

exportButton.addEventListener("click", () => {
  const data = { config: lab.config, reference_path: lab.path, frames };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "insilcision-precision-trace.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

function toggleOverlay(id, apply) {
  const control = element(id);
  control.addEventListener("click", () => {
    const next = control.getAttribute("aria-pressed") === "false";
    apply(next);
    control.setAttribute("aria-pressed", String(next));
  });
}

try {
  viewport = createViewport(element("viewport"));
  toggleOverlay("guide", viewport.showGuide);
  toggleOverlay("mesh", viewport.showMesh);
  element("home").addEventListener("click", viewport.home);
  syncControls();
  installRun(await request("/api/state"));
  message("Move the scissors or run the baseline.");
} catch (error) {
  syncControls();
  element("view-message").textContent = viewport ? "The SOFA scene could not be loaded." : "WebGL 2 is required.";
  message(error.message, true);
}
