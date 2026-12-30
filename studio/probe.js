import { createProbeView } from "/probe-view.js";

const $ = (id) => document.getElementById(id);
const instrumentButtons = [...document.querySelectorAll("[data-motion]")];
const directions = { approach: 1, retract: -1, settle: 0 };
const keys = { ArrowDown: "approach", ArrowUp: "retract", Space: "settle" };
const phases = { clear: "Clearance control", approach: "Approach", hold: "Hold", retract: "Retract", release: "Release" };
const chart = $("force-chart").getContext("2d");
let lab;
let current;
let view;
let captured = [];
let baselineRunning = false;
let stopRequested = false;
let busy = false;
let held;

function status(message, error = false) {
  $("probe-status").textContent = message;
  $("probe-status").dataset.error = String(error);
}

async function request(route, payload) {
  const response = await fetch("/api/probe" + route, payload === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

function controls() {
  for (const button of instrumentButtons) {
    button.disabled = !current || baselineRunning || (busy && !held);
    button.toggleAttribute("data-held", held?.motion === button.dataset.motion);
    if (button.hasAttribute("data-held")) button.dataset.held = "true";
  }
  $("probe-baseline").disabled = !lab || (busy && !baselineRunning);
  $("probe-baseline").textContent = baselineRunning ? "Stop cycle" : "Run contact cycle";
  $("probe-reset").disabled = busy || baselineRunning;
  $("probe-export").disabled = !captured.length || baselineRunning;
}

function drawForce() {
  const { width, height } = chart.canvas;
  const window = captured.slice(-160);
  const peak = Math.max(0.1, Math.ceil(Math.max(0, ...window.map((frame) => frame.measurements.reaction_un)) * 10) / 10);
  const left = 7;
  const right = width - 10;
  const top = 8;
  const bottom = height - 8;
  chart.clearRect(0, 0, width, height);
  chart.lineWidth = 1;
  chart.strokeStyle = "#466050";
  chart.beginPath();
  for (const height of [top, (top + bottom) / 2, bottom]) {
    chart.moveTo(left, height);
    chart.lineTo(right, height);
  }
  chart.stroke();
  const start = window[0]?.simulated_time_s || 0;
  const duration = Math.max((window.at(-1)?.simulated_time_s || 0) - start, 0.25);
  chart.beginPath();
  chart.strokeStyle = "#eac17f";
  chart.lineWidth = 3;
  for (const [index, frame] of window.entries()) {
    const x = left + (right - left) * (frame.simulated_time_s - start) / duration;
    const y = bottom - (bottom - top) * frame.measurements.reaction_un / peak;
    if (index === 0) chart.moveTo(x, y);
    else chart.lineTo(x, y);
  }
  chart.stroke();
  $("force-range").textContent = `0–${peak.toFixed(1)} µN · ${duration.toFixed(2)} s`;
}

function show(frame, instant = false) {
  current = frame;
  const m = frame.measurements;
  const contact = m.active_constraints > 0;
  $("probe-contact").textContent = contact ? "CONTACT RESOLVED" : "TIP CLEAR";
  $("probe-contact").parentElement.dataset.contact = String(contact);
  document.querySelector(".probe-metrics").dataset.contact = String(contact);
  $("reaction").textContent = m.reaction_un.toFixed(3);
  $("gap").textContent = m.gap_um.toFixed(1) + " µm";
  $("travel").textContent = m.travel_mm.toFixed(3) + " mm";
  $("deformation").textContent = m.maximum_surface_displacement_um.toFixed(1) + " µm";
  $("contacts").textContent = String(m.active_constraints);
  $("probe-time").textContent = frame.simulated_time_s.toFixed(3) + " s simulated";
  view.update(frame, instant);
  drawForce();
  controls();
}

function selectStudy(data) {
  if (!view) view = createProbeView($("probe-viewport"), data);
  lab = data;
  const { vertices_mm, ...initial } = data.state;
  captured = [initial];
  show(data.state, true);
  $("probe-message").hidden = true;
  $("probe-connection").dataset.ready = "true";
  $("probe-source").textContent = `SOFA connected · ${lab.config.scaffold.spacing_mm * 1000} µm scaffold`;
  $("probe-assumptions").textContent =
    `${lab.config.radius_mm.toFixed(2)} mm tip radius · ${(lab.config.young_modulus_pa / 1000).toFixed(1)} kPa assumed modulus`;
}

async function advance(direction) {
  const data = await request("/step", { run: lab.run, frame: current.frame, direction });
  const { vertices_mm, ...observation } = data.state;
  captured.push(observation);
  show(data.state);
}

function release(token) {
  if (held === token) {
    held = undefined;
    controls();
  }
}

async function control(motion, token, continuous) {
  if (!current || busy || baselineRunning) return;
  busy = true;
  held = token;
  controls();
  try {
    do {
      await advance(directions[motion]);
      if (held === token && continuous) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    } while (held === token && continuous);
    status("Live SOFA scene. Hold a control to advance simulation time.");
  } catch (error) {
    status(error.message, true);
  } finally {
    release(token);
    busy = false;
    controls();
  }
}

for (const button of instrumentButtons) {
  const motion = button.dataset.motion;
  let token;
  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || button.disabled) return;
    token = { motion };
    button.setPointerCapture(event.pointerId);
    void control(motion, token, true);
  });
  button.addEventListener("lostpointercapture", () => release(token));
  button.addEventListener("pointercancel", () => release(token));
  button.addEventListener("click", (event) => {
    if (event.detail === 0) void control(motion, { motion }, false);
  });
}

window.addEventListener("blur", () => release(held));
window.addEventListener("keydown", (event) => {
  const motion = keys[event.code];
  if (!motion || !current || baselineRunning || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.code === "Space" && document.activeElement?.tagName === "BUTTON") return;
  event.preventDefault();
  if (!event.repeat) void control(motion, { motion, code: event.code }, true);
});
window.addEventListener("keyup", (event) => {
  if (held?.code === event.code) release(held);
});

$("probe-baseline").addEventListener("click", async () => {
  if (baselineRunning) {
    stopRequested = true;
    return;
  }
  baselineRunning = true;
  stopRequested = false;
  busy = true;
  controls();
  status("Initializing the contact cycle…");
  try {
    selectStudy(await request("/reset", {}));
    for (const [phase, direction, count] of lab.baseline) {
      status(phases[phase] + " · live SOFA");
      for (let step = 0; step < count && !stopRequested; step++) {
        await advance(direction);
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      if (stopRequested) break;
    }
    if (stopRequested) status("Cycle paused. Manual control is available.");
    else status(`Cycle recorded · peak reaction ${current.measurements.peak_reaction_un.toFixed(3)} µN.`);
  } catch (error) {
    status(error.message, true);
  } finally {
    baselineRunning = false;
    busy = false;
    controls();
  }
});

$("probe-reset").addEventListener("click", async () => {
  busy = true;
  controls();
  status("Rebuilding the solver and restoring the atlas rest geometry…");
  try {
    selectStudy(await request("/reset", {}));
    status("Scene reset. Move the probe or run the contact cycle.");
  } catch (error) {
    status(error.message, true);
  } finally {
    busy = false;
    controls();
  }
});

$("probe-export").addEventListener("click", () => {
  const payload = { config: lab.config, frames: captured };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "insilcision-ca1-probe-trace.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

function toggle(id, apply) {
  $(id).addEventListener("click", () => {
    if (!view) return;
    const enabled = $(id).getAttribute("aria-pressed") === "false";
    $(id).setAttribute("aria-pressed", String(enabled));
    apply(enabled);
  });
}

toggle("rest", (enabled) => view.outline(enabled));
toggle("heat", (enabled) => {
  view.heating(enabled);
  document.querySelector(".probe-legend").hidden = !enabled;
});
$("probe-home").addEventListener("click", () => view?.home());

try {
  busy = true;
  controls();
  selectStudy(await request(""));
  status("Move the virtual probe or run the contact cycle.");
} catch (error) {
  $("probe-message").textContent = error.message;
  status(error.message, true);
} finally {
  busy = false;
  controls();
}
