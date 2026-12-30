import { createProbeView } from "/probe-view.js";

const $ = (id) => document.getElementById(id);
const instrumentButtons = [...document.querySelectorAll("[data-motion]")];
const motions = {
  approach: { direction: 1 }, retract: { direction: -1 }, settle: { direction: 0 },
  anterior: { axis: "ap", direction: -1 }, posterior: { axis: "ap", direction: 1 },
  left: { axis: "lr", direction: -1 }, right: { axis: "lr", direction: 1 },
};
const keys = {
  ArrowDown: "approach", ArrowUp: "retract", Space: "settle",
  KeyW: "anterior", KeyS: "posterior", KeyA: "left", KeyD: "right",
};
const phases = { clear: "Clearance control", approach: "Approach", hold: "Hold", retract: "Retract", release: "Release" };
const indentationPhases = { seek: "Seeking contact", load: "Indenting", hold: "Holding indentation", return: "Retracting", recover: "Observing recovery" };
const chart = $("force-chart").getContext("2d");
const FRAME_LIMIT = 1000;
let lab;
let current;
let view;
let captured = [];
let poses = [];
let baselineRunning = false;
let indentationRunning = false;
let reviewing = false;
let stopRequested = false;
let busy = false;
let held;

const running = () => baselineRunning || indentationRunning;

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
  const full = captured.length > FRAME_LIMIT;
  const progress = current?.indentation?.phase;
  for (const button of instrumentButtons) {
    button.disabled = !current || full || reviewing || running() || (busy && !held)
      || (button.hasAttribute("data-transfer") && !current.measurements.can_translate);
    button.toggleAttribute("data-held", held?.motion === button.dataset.motion);
    if (button.hasAttribute("data-held")) button.dataset.held = "true";
  }
  $("probe-baseline").disabled = !lab || reviewing || (busy && !baselineRunning);
  $("probe-baseline").textContent = baselineRunning ? "Stop cycle" : "Run contact cycle";
  $("probe-indentation").disabled = !current || full || reviewing || (busy && !indentationRunning)
    || progress === "complete" || (!progress && !current.measurements.can_translate);
  $("probe-indentation").textContent = indentationRunning ? "Pause indentation"
    : progress && progress !== "complete" ? "Resume indentation" : "Run indentation";
  $("probe-reset").disabled = busy || running();
  $("probe-export").disabled = captured.length < 2 || running();
  $("probe-review").disabled = captured.length < 2 || running() || busy;
  $("probe-review").textContent = reviewing ? "Return to live" : "Review capture";
  $("probe-review").setAttribute("aria-pressed", String(reviewing));
  $("probe-scrub-control").hidden = !reviewing;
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
  const [ap, , lr] = m.offset_mm;
  const offset = (value) => `${value >= 0 ? "+" : ""}${Math.round(value * 1000)} µm`;
  $("probe-offset").textContent = `AP ${offset(ap)} / LR ${offset(lr)}`;
  const indentation = frame.indentation;
  const heldResult = indentation?.held;
  let result = "Record a held reaction 100 µm beyond first contact.";
  if (indentation?.reason) result = indentation.reason;
  else if (heldResult) {
    result = `${heldResult.reaction_un.toFixed(3)} µN held · ${heldResult.maximum_surface_displacement_um.toFixed(1)} µm surface displacement`;
  } else if (indentation?.target_mm != null) {
    result = `Contact at ${indentation.first_contact_mm.toFixed(3)} mm · target ${indentation.target_mm.toFixed(3)} mm`;
  }
  $("indentation-result").textContent = result;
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
  poses = [vertices_mm];
  current = data.state;
  reviewing = false;
  show(data.state, true);
  $("probe-message").hidden = true;
  $("probe-connection").dataset.ready = "true";
  $("probe-source").textContent = `SOFA connected · ${lab.config.scaffold.spacing_mm * 1000} µm scaffold`;
  $("probe-assumptions").textContent =
    `${lab.config.radius_mm.toFixed(2)} mm tip radius · ${(lab.config.young_modulus_pa / 1000).toFixed(1)} kPa assumed modulus`;
}

async function advance(command) {
  if (captured.length > FRAME_LIMIT) throw new Error("Capture limit reached. Export and reset to keep recording.");
  const data = await request("/step", { run: lab.run, frame: current.frame, ...command });
  const { vertices_mm, ...observation } = data.state;
  current = data.state;
  captured.push(observation);
  poses.push(vertices_mm);
  show(data.state);
}

function release(token) {
  if (held === token) {
    held = undefined;
    controls();
  }
}

async function control(motion, token, continuous) {
  if (!current || busy || reviewing || running()) return;
  if (motions[motion].axis && !current.measurements.can_translate) return;
  busy = true;
  held = token;
  controls();
  try {
    do {
      await advance(motions[motion]);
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
  if (!motion || !current || running() || reviewing || event.ctrlKey || event.altKey || event.metaKey) return;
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
        await advance({ direction });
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

$("probe-indentation").addEventListener("click", async () => {
  if (indentationRunning) {
    stopRequested = true;
    return;
  }
  if (captured.length !== current.frame + 1) {
    status("Reset the scene before recording an indentation from an existing live run.", true);
    return;
  }
  indentationRunning = true;
  stopRequested = false;
  busy = true;
  controls();
  try {
    while (!stopRequested) {
      await advance({ automatic: true });
      const { phase, reason } = current.indentation;
      if (phase === "complete") {
        status(reason ? `Indentation ended: ${reason}.` : "Indentation recorded. Probe retracted.", Boolean(reason));
        return;
      }
      status(indentationPhases[phase] + " · live SOFA");
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    status("Indentation paused. Resume or take manual control.");
  } catch (error) {
    status(error.message, true);
  } finally {
    indentationRunning = false;
    busy = false;
    controls();
  }
});

$("probe-review").addEventListener("click", () => {
  reviewing = !reviewing;
  const scrub = $("probe-scrub");
  scrub.max = poses.length - 1;
  scrub.value = scrub.max;
  show(current, true);
  if (reviewing) $("probe-contact").textContent = "CAPTURED FRAME";
  status(reviewing ? "Reviewing captured frames. Move the slider to inspect the run." : "Live SOFA scene.");
});

$("probe-scrub").addEventListener("input", (event) => {
  const index = event.target.valueAsNumber;
  show({ ...captured[index], vertices_mm: poses[index] }, true);
  $("probe-contact").textContent = "CAPTURED FRAME";
  event.target.setAttribute("aria-valuetext", `Captured frame ${captured[index].frame}`);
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

let referenceLoaded = false;
$("atlas-reference").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  if (!view) return;
  const enabled = button.getAttribute("aria-pressed") !== "true";
  button.disabled = true;
  try {
    if (enabled && !referenceLoaded) {
      const response = await fetch("/api/atlas");
      if (!response.ok) throw new Error("Build the local Atlas pack to display its reference surface.");
      const manifest = await response.json();
      if (manifest.pack_sha256 !== lab.config.scaffold.source_manifest_sha256) {
        throw new Error("The local Atlas pack differs from the pack that produced this scaffold.");
      }
      const surface = await fetch("/api/atlas/surface/382");
      if (!surface.ok) throw new Error("The left CA1 reference surface is unavailable.");
      view.atlasReference(await surface.arrayBuffer(), manifest.midline_index * manifest.spacing_mm);
      referenceLoaded = true;
    }
    view.referenceVisible(enabled);
    button.setAttribute("aria-pressed", String(enabled));
    $("reference-caption").hidden = !enabled;
  } catch (error) {
    status(error.message, true);
  } finally {
    button.disabled = false;
  }
});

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
