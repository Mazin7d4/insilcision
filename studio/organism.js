import { createFlyView } from "/organism-view.js";

const $ = (id) => document.getElementById(id);
const motors = [...document.querySelectorAll("[data-drive]")];
const cameraButtons = [...document.querySelectorAll("[data-camera]")];
const keyDrive = { ArrowUp: "walk", ArrowDown: "slow", ArrowLeft: "right-drive", ArrowRight: "left-drive" };
const pad = $("fly-gait-chart").getContext("2d");
let trial;
let current;
let view;
let planarModel;
let plan = [];
let frames = [];
let active = null;
let reference = false;
let advancing = false;
let resetting = false;
let reviewing = false;
let reviewIndex = 0;
let cameraMode = "follow";
let paintRequest;

function status(message, error = false) {
  $("fly-status").textContent = message;
  $("fly-status").dataset.error = String(error);
}

async function request(route, body) {
  const response = await fetch("/api/organism" + route, body === undefined ? undefined : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function drive() {
  return active === "reference" ? plan[current.frame] : active;
}

function controls() {
  const complete = !current || current.frame >= trial.config.frame_limit;
  const blocked = complete || reviewing || resetting;
  for (const button of motors) {
    button.disabled = blocked;
    button.setAttribute("aria-pressed", String(drive() === button.dataset.drive));
  }
  for (const button of cameraButtons) button.disabled = !view;
  $("fly-footfalls").disabled = !view;
  $("fly-reference").disabled = !trial || Boolean(active) || advancing || resetting || reviewing;
  $("fly-reference").textContent = active === "reference" ? "Reference running"
    : reference ? "Resume reference" : "Run reference";
  $("fly-pause").disabled = !active || resetting;
  $("fly-reset").disabled = resetting || advancing;
  $("fly-review").disabled = frames.length < 2 || advancing || resetting;
  $("fly-review").textContent = reviewing ? "Return to live" : "Review capture";
  $("fly-review").setAttribute("aria-pressed", String(reviewing));
  $("fly-export").disabled = advancing || resetting || frames.length < 2 || frames[0].frame !== 0;
  $("fly-scrubber").hidden = !reviewing;
  $("fly-mode").textContent = reviewing ? "CAPTURED FRAME"
    : active === "reference" ? "REFERENCE TRIAL" : active ? "LIVE LOCOMOTION" : trial ? "READY" : "INITIALIZING";
  $("fly-mode").parentElement.dataset.active = String(Boolean(active));
}

function gait(frame, history) {
  const { width, height } = pad.canvas;
  const rows = frame.stance.length;
  const row = height / rows;
  pad.clearRect(0, 0, width, height);
  for (let i = 0; i < rows; i++) {
    pad.fillStyle = "#2c3946";
    pad.fillRect(0, i * row + 5, width, row - 10);
  }
  const end = Math.max(1, frame.time_s);
  const start = end - 1;
  const sampleWidth = Math.ceil(width * trial.config.sample_s);
  for (const sample of history) {
    if (sample.time_s < start) continue;
    const x = Math.min(width - 1, Math.round((sample.time_s - start) * width));
    sample.stance.forEach((inContact, index) => {
      if (!inContact) return;
      pad.fillStyle = index < 3 ? "#ecb77d" : "#a8dfd5";
      pad.fillRect(x, index * row + 5, sampleWidth, row - 10);
    });
  }
  for (const [index, cell] of [...$("fly-periods").children].entries()) {
    const period = frame.gait_ms[index];
    cell.textContent = period === null ? "—" : `${period.toFixed(0)} ms`;
  }
}

function show(index, instant = false) {
  const frame = frames[index];
  const history = frames.slice(0, index + 1);
  $("fly-time").textContent = `${frame.time_s.toFixed(2)} s simulated`;
  $("fly-speed").textContent = frame.speed_mm_s.toFixed(1);
  $("fly-distance").textContent = `${frame.distance_mm.toFixed(2)} mm`;
  $("fly-displacement").textContent = `${frame.displacement_mm.toFixed(2)} mm`;
  $("fly-heading").textContent = `${frame.heading_deg.toFixed(1)}°`;
  const values = trial.config.drive[frame.command];
  $("fly-input").textContent = values ? `Left ${values[0].toFixed(2)} / right ${values[1].toFixed(2)}` : "Left / right drive —";
  gait(frame, history);
  view.update(frame, history, instant);
  controls();
}

function showLatest(instant = false) {
  if (instant) {
    if (paintRequest !== undefined) cancelAnimationFrame(paintRequest);
    paintRequest = undefined;
    show(frames.length - 1, true);
  } else if (paintRequest === undefined) {
    paintRequest = requestAnimationFrame(() => {
      paintRequest = undefined;
      show(frames.length - 1);
    });
  }
}

function select(data) {
  if (planarModel.model_sha256 !== data.config.compiled_model_sha256) {
    throw new Error("The compiled fly model changed. Reload the Organism lab.");
  }
  trial = data;
  plan = data.config.reference.flatMap(([command, count]) => Array(count).fill(command));
  current = data.state;
  frames = [current];
  reviewing = false;
  reference = false;
  if (!view) {
    view = createFlyView($("fly-viewport"), planarModel, current, data.config.frame_limit + 1);
    for (const leg of data.config.legs) {
      const label = document.createElement("span");
      label.textContent = leg;
      $("fly-legs").append(label);
      $("fly-periods").append(document.createElement("span"));
    }
  }
  $("fly-message").hidden = true;
  $("fly-connection").dataset.ready = "true";
  $("fly-source").textContent = `MuJoCo ${data.config.mujoco} · FlyGym ${data.config.flygym}`;
  show(0, true);
  view.setCamera(cameraMode);
}

async function reset() {
  resetting = true;
  controls();
  try {
    const state = await request("/reset", {});
    if (!planarModel) planarModel = await request("/model");
    select(state);
    status("Trial reset. Choose a locomotion drive or run the reference.");
    return true;
  } catch (error) {
    $("fly-message").hidden = Boolean(view);
    $("fly-message").textContent = error.message;
    status(error.message, true);
    return false;
  } finally {
    resetting = false;
    controls();
  }
}

async function run() {
  if (advancing) return;
  advancing = true;
  controls();
  try {
    while (active) {
      const command = drive();
      const result = await request("/step", { run: trial.run, frame: current.frame, command });
      current = result.state;
      frames.push(current);
      if (reference && current.frame === plan.length) {
        reference = false;
        active = null;
        status(`Reference complete · ${current.distance_mm.toFixed(2)} mm path in ${current.time_s.toFixed(2)} s.`);
      } else if (current.frame >= trial.config.frame_limit) {
        active = null;
        status("Trial complete. Export the capture or reset to start again.");
      }
      showLatest(!active);
    }
  } catch (error) {
    active = null;
    status(error.message, true);
  } finally {
    advancing = false;
    controls();
  }
}

function manual(command) {
  if (!trial || resetting || reviewing || current.frame >= trial.config.frame_limit) return;
  active = command;
  reference = false;
  status("Live virtual locomotion. Pause to inspect the current pose.");
  controls();
  void run();
}

for (const button of motors) button.addEventListener("click", () => manual(button.dataset.drive));
window.addEventListener("keydown", (event) => {
  if (!keyDrive[event.code] || event.repeat || reviewing || event.metaKey || event.ctrlKey || event.altKey) return;
  event.preventDefault();
  manual(keyDrive[event.code]);
});
$("fly-reference").addEventListener("click", async () => {
  if (!reference && !await reset()) return;
  reference = true;
  active = "reference";
  status("Reference trial · asymmetric drive reverses at 1.00 simulated second.");
  void run();
});
$("fly-pause").addEventListener("click", () => {
  active = null;
  status(reference ? "Reference paused. Resume or take manual control." : "Paused at the current MuJoCo pose.");
  controls();
});
$("fly-reset").addEventListener("click", () => { void reset(); });

$("fly-review").addEventListener("click", () => {
  reviewing = !reviewing;
  reviewIndex = frames.length - 1;
  $("fly-scrub").max = reviewIndex;
  $("fly-scrub").value = reviewIndex;
  show(reviewIndex, true);
  status(reviewing ? "Drag the timeline to inspect recorded poses and footfalls." : "Live pose restored.");
});
$("fly-scrub").addEventListener("input", (event) => {
  reviewIndex = event.target.valueAsNumber;
  event.target.setAttribute("aria-valuetext", `${frames[reviewIndex].time_s.toFixed(2)} seconds simulated`);
  show(reviewIndex, true);
});
$("fly-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ config: trial.config, frames })], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "insilcision-fly-trace.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

for (const button of cameraButtons) button.addEventListener("click", () => {
  cameraMode = button.dataset.camera;
  view.setCamera(cameraMode);
  for (const choice of cameraButtons) choice.setAttribute("aria-pressed", String(choice === button));
});
$("fly-footfalls").addEventListener("click", (event) => {
  const button = event.currentTarget;
  const enabled = button.getAttribute("aria-pressed") !== "true";
  button.setAttribute("aria-pressed", String(enabled));
  view.setFootfalls(enabled, reviewing ? frames[reviewIndex] : current);
});

try {
  resetting = true;
  controls();
  const data = await request("");
  planarModel = await request("/model");
  select(data);
  status(current.frame ? "Reset the shared trial to record from its start." : "Run the reference or choose a locomotion drive.");
} catch (error) {
  $("fly-message").textContent = error.message;
  status(error.message, true);
} finally {
  resetting = false;
  controls();
}
