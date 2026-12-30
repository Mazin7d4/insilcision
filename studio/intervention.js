import { createFlyView } from "/organism-view.js";

const $ = (id) => document.getElementById(id);
const legButtons = [...document.querySelectorAll("[data-leg]")];
const names = { LF: "Left front", LM: "Left middle", LH: "Left hind", RF: "Right front", RM: "Right middle", RH: "Right hind" };
const labels = { before: "Before", reduced: "Reduced gain", restored: "Restored" };
const colors = ["#8cdddd", "#f5bc78"];
const keys = ["baseline", "modified"];
const plot = $("pair-trace").getContext("2d");
let selected = "LF";
let targetNote = "Left front leg";
let views;
let trial;
let preview;
let frames = [];
let results;
let index = 0;
let working = false;
let running = false;
let playing = false;
let playVersion = 0;
let camera = "follow";
let outcome = "reduced";

function status(message, error = false) {
  $("pair-status").textContent = message;
  $("pair-status").dataset.error = String(error);
}

async function api(path, body) {
  const response = await fetch("/api/organism" + path, body === undefined ? undefined : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

const tail = () => frames.at(-1);
const gain = () => Number($("pair-gain").value);
const resumable = () => trial && !results && tail().frame < trial.config.frame_limit
  && trial.config.leg === selected && trial.config.gain_percent === gain();

function controls() {
  for (const button of legButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.leg === selected));
    button.disabled = !views || working || playing;
  }
  $("pair-part").textContent = targetNote;
  $("pair-gain").disabled = !views || working || playing;
  $("pair-run").disabled = !views || working || playing;
  $("pair-run").textContent = running ? "Running both trials" : resumable() ? "Resume matched trial" : "Run matched trial";
  $("pair-pause").disabled = !running;
  $("pair-play").disabled = !results || working;
  $("pair-play").textContent = playing ? "Pause review" : "Play review";
  $("pair-scrub").disabled = working || playing || frames.length < 2;
  $("pair-export").disabled = !results || working;
  $("pair-follow").disabled = !views;
  $("pair-arena").disabled = !views;
  $("pair-follow").setAttribute("aria-pressed", String(camera === "follow"));
  $("pair-arena").setAttribute("aria-pressed", String(camera === "arena"));
}

function select(leg, note = `${names[leg]} leg`) {
  if (!views || working || playing) return;
  if (leg) selected = leg;
  targetNote = note;
  emphasize();
  controls();
}

function pick(part) {
  const prefix = part.split("_")[0].toUpperCase();
  if (prefix in names) {
    const segment = part.split("_").slice(1).join(" ").replace("trochanterfemur", "trochanter–femur");
    select(prefix, `${names[prefix]} · ${segment}`);
  } else {
    select(null, `Viewing ${part.replace(/^[clr]_/, "").replaceAll("_", " ")}`);
  }
}

function emphasize() {
  if (!views) return;
  const frame = frames[index];
  for (const key of keys) {
    views[key].highlight(selected, key === "modified" && frame?.gain_percent < 100 && trial.config.leg === selected);
  }
}

function setCamera(mode) {
  if (!views) return;
  camera = mode;
  const history = frames.length ? frames.flatMap((frame) => [frame.baseline, frame.modified]) : [preview];
  for (const view of Object.values(views)) view.setCamera(mode, history);
  controls();
}

function paintPlot() {
  const { width, height } = plot.canvas;
  plot.clearRect(0, 0, width, height);
  if (!trial) return;
  const total = trial.config.frame_limit;
  const [, start, end] = trial.config.phase_frames[1];
  const pad = 27;
  const span = width - pad - 6;
  const x = (sample) => pad + sample / total * span;
  const top = 10;
  const range = height - top - 2;
  const values = frames.flatMap((row) => keys.map((key) => row[key].heading_deg));
  const ceiling = Math.max(10, Math.ceil(Math.max(...values) / 10) * 10);
  const floor = Math.min(0, Math.floor(Math.min(...values) / 10) * 10);
  const project = (degrees) => top + range * (ceiling - degrees) / (ceiling - floor);
  plot.fillStyle = "#71533553";
  plot.fillRect(x(start), top, x(end) - x(start), range);
  plot.font = "12px monospace";
  plot.fillStyle = "#b1c7d2";
  plot.fillText(String(ceiling), 1, top + 6);
  plot.fillText(String(floor), 1, height - 3);
  plot.strokeStyle = "#435765";
  plot.lineWidth = 1;
  for (const y of new Set([top, project(0), height - 2])) {
    plot.beginPath(); plot.moveTo(pad, y); plot.lineTo(width - 6, y); plot.stroke();
  }
  keys.forEach((key, series) => {
    plot.strokeStyle = colors[series];
    plot.lineWidth = 2;
    plot.beginPath();
    for (const [i, row] of frames.entries()) {
      const y = project(row[key].heading_deg);
      if (i) plot.lineTo(x(row.frame), y); else plot.moveTo(x(row.frame), y);
    }
    plot.stroke();
  });
  plot.strokeStyle = "#f3eaf1";
  plot.lineWidth = 1;
  plot.beginPath(); plot.moveTo(x(frames[index].frame), top); plot.lineTo(x(frames[index].frame), height - 2); plot.stroke();
}

function phaseButtons() {
  const root = $("pair-outcome-phases");
  root.replaceChildren();
  for (const name of Object.keys(labels)) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.phase = name;
    button.textContent = labels[name];
    button.disabled = !results;
    button.setAttribute("aria-pressed", String(name === outcome));
    button.addEventListener("click", () => { outcome = name; phaseButtons(); paintOutcome(); });
    root.append(button);
  }
}

function paintOutcome() {
  const root = $("pair-outcomes");
  root.replaceChildren();
  if (!results) {
    const cell = root.insertRow().insertCell();
    cell.colSpan = 4;
    cell.textContent = "Run a matched trial to compare measurements.";
    return;
  }
  const data = results[outcome];
  const metrics = [["speed_mm_s", "Mean speed (mm/s)", 1, 1],
    ["heading_change_deg", "Heading change (°)", 1, 1],
    ["stance_fraction", `${trial.config.leg} stance (%)`, 100, 1]];
  for (const [key, label, scale, decimals] of metrics) {
    const row = root.insertRow();
    row.insertCell().textContent = label;
    for (const slot of [...keys, "difference"]) {
      const value = data[slot][key] * scale;
      row.insertCell().textContent = `${slot === "difference" && value > 0 ? "+" : ""}${value.toFixed(decimals)}`;
    }
  }
}

function show(value, instant = false) {
  index = value;
  const frame = frames[index];
  for (const key of keys) {
    views[key].update(frame[key], frames.slice(0, index + 1).map((row) => row[key]), instant);
    $(`pair-${key}-speed`).textContent = `${frame[key].speed_mm_s.toFixed(1)} mm/s`;
  }
  $("pair-time").textContent = `${frame.baseline.time_s.toFixed(2)} s`;
  $("pair-scrub").value = index;
  $("pair-scrub").setAttribute("aria-valuetext", `${frame.baseline.time_s.toFixed(2)} seconds simulated`);
  $("pair-authority").textContent = `${trial.config.leg} position gain ${frame.gain_percent}%`;
  $("pair-authority").dataset.active = String(frame.gain_percent < 100);
  emphasize();
  paintPlot();
}

$("pair-run").addEventListener("click", async () => {
  if (!views || working || playing) return;
  const resume = resumable();
  working = running = true;
  controls();
  try {
    if (!resume) {
      status("Resetting both flies from the same seed…");
      trial = await api("/pair/reset", { leg: selected, gain_percent: gain() });
      frames = [trial.state];
      results = null;
      phaseButtons();
      paintOutcome();
      $("pair-phases").replaceChildren(...trial.config.phase_frames.map(([name, start, end]) => {
        const label = document.createElement("span");
        label.textContent = labels[name];
        label.title = `${(start * trial.config.sample_s).toFixed(2)}–${(end * trial.config.sample_s).toFixed(2)} s`;
        return label;
      }));
      setCamera(camera);
      show(0, true);
    }
    status(trial.baseline_reused ? "Running the intervention against the saved native baseline…" : "Running both native trials…");
    while (running && tail().frame < trial.config.frame_limit) {
      const data = await api("/pair/step", { run: trial.run, frame: tail().frame });
      if (!data.frames.length) throw new Error("The native pair did not advance.");
      frames.push(...data.frames);
      $("pair-scrub").max = frames.length - 1;
      if (data.outcomes) {
        results = data.outcomes;
        outcome = "reduced";
        phaseButtons();
        paintOutcome();
      }
      if (camera === "arena") setCamera(camera);
      show(frames.length - 1);
      if (running) await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    status(results ? "Pair complete. Scrub both trials on the shared timeline." : "Paused between measured batches.");
  } catch (error) {
    status(error.message, true);
  } finally {
    working = running = false;
    controls();
  }
});

$("pair-pause").addEventListener("click", () => {
  running = false;
  status("Finishing the current simulation batch…");
  controls();
});
$("pair-scrub").addEventListener("input", (event) => show(event.target.valueAsNumber, true));
$("pair-play").addEventListener("click", () => {
  if (playing) {
    playing = false;
    playVersion++;
    controls();
    status("Review paused.");
    return;
  }
  const first = index === frames.length - 1 ? 0 : index;
  const started = performance.now();
  const version = ++playVersion;
  playing = true;
  controls();
  status("Reviewing recorded simulation frames at 0.4× speed.");
  function playback(now) {
    if (!playing || playVersion !== version) return;
    const next = Math.min(frames.length - 1, first + Math.floor((now - started) * 0.0004 / trial.config.sample_s));
    if (next !== index) show(next, true);
    if (next < frames.length - 1) requestAnimationFrame(playback);
    else {
      playing = false;
      controls();
      status("Review complete.");
    }
  }
  requestAnimationFrame(playback);
});
$("pair-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ config: trial.config, frames })], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "insilcision-leg-intervention.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
for (const button of legButtons) button.addEventListener("click", () => select(button.dataset.leg));
$("pair-gain").addEventListener("change", controls);
$("pair-follow").addEventListener("click", () => setCamera("follow"));
$("pair-arena").addEventListener("click", () => setCamera("arena"));

controls();
try {
  const study = await api("");
  const asset = await api("/model");
  if (asset.model_sha256 !== study.config.compiled_model_sha256) throw new Error("The displayed fly differs from the native model.");
  preview = study.state;
  views = {};
  for (const [i, key] of keys.entries()) {
    views[key] = createFlyView($(`pair-${key}`), asset, preview, study.config.frame_limit + 1, {
      compact: true, onPick: pick, onOrbit: (offset) => views[keys[1 - i]]?.syncOrbit(offset),
      tint: i ? 0xf5a45e : 0x79cfe2,
    });
  }
  emphasize();
  phaseButtons();
  $("pair-connection").dataset.ready = "true";
  $("pair-source").textContent = `MuJoCo ${study.config.mujoco} · FlyGym ${study.config.flygym}`;
  status("Select a leg and run the matched trial.");
} catch (error) {
  status(error.message, true);
} finally {
  controls();
}
