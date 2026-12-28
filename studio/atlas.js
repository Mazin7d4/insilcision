import { createAtlasView, REGION_COLORS } from "/atlas-view.js";

const $ = (id) => document.getElementById(id);
const canvas = $("section-canvas");
const slider = $("slice-index");
const planeButtons = [...document.querySelectorAll("[data-plane]")];
const sideButtons = [...document.querySelectorAll("[data-side]")];
const dimensions = {
  coronal: { axis: 0, row: 1, column: 2, names: ["AP", "S", "I", "L", "R"] },
  horizontal: { axis: 1, row: 0, column: 2, names: ["DV", "A", "P", "L", "R"] },
  sagittal: { axis: 2, row: 1, column: 0, names: ["LR", "S", "I", "A", "P"] },
};
const presentation = {
  selected: 382, context: true, plane: false, clip: false, isolate: false, all: false, side: "both",
};
const position = { coronal: 286, horizontal: 135, sagittal: 175 };
let plane = "coronal";
let manifest;
let view;
let section;
let pending;
let sectionSequence = 0;
let cursor;
let sectionRequest;
let response;
let responsePhase = "held";
let responseMode = false;
const regions = new Map();
const labelRegions = new Map();
const display = canvas.getContext("2d");

function announce(message, error = false) {
  $("atlas-status").textContent = message;
  $("atlas-status").dataset.error = String(error);
}

async function resource(path, type, signal) {
  const response = await fetch("/api/atlas" + path, { signal });
  if (!response.ok) {
    const body = await response.json();
    throw new Error(body.error);
  }
  return response[type]();
}

function updatePresentation() {
  $("atlas-context").setAttribute("aria-pressed", String(presentation.context));
  $("atlas-plane").setAttribute("aria-pressed", String(presentation.plane));
  $("atlas-clip").setAttribute("aria-pressed", String(presentation.clip));
  $("atlas-all").setAttribute("aria-pressed", String(presentation.all));
  $("isolate").setAttribute("aria-pressed", String(presentation.isolate));
  $("atlas-context").disabled = presentation.isolate;
  $("atlas-all").disabled = presentation.isolate;
  for (const button of sideButtons) button.setAttribute("aria-pressed", String(button.dataset.side === presentation.side));
  const mode = presentation.clip ? "CUTAWAY" : presentation.isolate ? "ISOLATED REGION" : "ATLAS SURFACES";
  $("scene-mode").textContent = mode;
  view.present(presentation);
}

function selectRegion(id, locate = true) {
  presentation.selected = id;
  const region = regions.get(id);
  for (const button of $("region-list").children) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.region) === id));
  }
  $("region-family").textContent = region.family.toUpperCase();
  $("region-title").textContent = region.name;
  const quality = region.nonmanifold_edges ? ` · ${region.nonmanifold_edges} nonmanifold edges` : "";
  $("region-detail").textContent =
    `${region.acronym}  ·  ALLEN ID ${id}  ·  ${region.sample_spacing_mm * 1000} µm mesh grid${quality}`;
  if (presentation.isolate) view.focus(id);
  updatePresentation();
  if (locate) {
    const { axis } = dimensions[plane];
    const low = region.bounds_mm[0][axis];
    const high = region.bounds_mm[1][axis];
    if (position[plane] * manifest.spacing_mm < low || position[plane] * manifest.spacing_mm > high) {
      position[plane] = Math.round((low + high) / (2 * manifest.spacing_mm));
      syncSectionControls();
      void loadSection();
    }
  }
}

function populateRegions() {
  for (const region of manifest.regions) {
    regions.set(region.id, region);
    for (const label of region.labels) labelRegions.set(label, region.id);
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.region = region.id;
    button.setAttribute("aria-label", region.name);
    const swatch = document.createElement("i");
    swatch.style.setProperty("--swatch", REGION_COLORS[region.id]);
    const name = document.createElement("span");
    name.textContent = region.name;
    const acronym = document.createElement("small");
    acronym.textContent = region.acronym;
    button.append(swatch, name, acronym);
    button.addEventListener("click", () => selectRegion(region.id));
    $("region-list").append(button);
  }
}

function syncSectionControls() {
  const { axis, names } = dimensions[plane];
  slider.max = manifest.shape[axis] - 1;
  slider.value = position[plane];
  slider.setAttribute("aria-valuetext", `${names[0]} ${(position[plane] * manifest.spacing_mm).toFixed(3)} millimetres`);
  for (const [index, side] of ["top", "bottom", "left", "right"].entries()) {
    $("section-" + side).textContent = names[index + 1];
  }
  for (const button of planeButtons) button.setAttribute("aria-pressed", String(button.dataset.plane === plane));
}

async function loadSection() {
  const sequence = ++sectionSequence;
  sectionRequest?.abort();
  sectionRequest = new AbortController();
  const sourcePlane = plane;
  const index = position[plane];
  const { column, row, names } = dimensions[plane];
  const width = manifest.shape[column];
  const height = manifest.shape[row];
  try {
    const bytes = await resource(`/section/${plane}/${index}`, "arrayBuffer", sectionRequest.signal);
    if (sequence !== sectionSequence) return;
    if (bytes.byteLength !== width * height * 4) throw new Error("Atlas slice dimensions do not match the manifest.");
    const labels = new Uint32Array(bytes);
    const image = document.createElement("canvas");
    image.width = width;
    image.height = height;
    const context = image.getContext("2d");
    const pixels = context.createImageData(width, height);
    for (let voxel = 0; voxel < labels.length; voxel++) {
      const rgb = manifest.structures[labels[voxel]]?.rgb;
      if (rgb) {
        const offset = voxel * 4;
        pixels.data[offset] = rgb[0];
        pixels.data[offset + 1] = rgb[1];
        pixels.data[offset + 2] = rgb[2];
        pixels.data[offset + 3] = 255;
      }
    }
    context.putImageData(pixels, 0, 0);
    section = { plane: sourcePlane, index, labels, image, width, height };
    cursor = undefined;
    $("voxel-label").textContent = "Point to inspect a label";
    $("voxel-position").textContent = "Source annotation · 25 µm";
    $("voxel-color").style.removeProperty("--swatch");
    canvas.width = width;
    canvas.height = height;
    display.drawImage(image, 0, 0);
    $("slice-position").textContent = `${names[0]} ${(index * manifest.spacing_mm).toFixed(3)} mm`;
    view.setSection(sourcePlane, index, image);
  } catch (error) {
    if (error.name !== "AbortError") announce(error.message, true);
  }
}

function voxelAt(column, row) {
  if (!section || section.plane !== plane) return;
  const x = Math.max(0, Math.min(section.width - 1, column));
  const y = Math.max(0, Math.min(section.height - 1, row));
  const id = section.labels[y * section.width + x];
  if (cursor?.x === x && cursor.y === y) return id;
  cursor = { x, y };
  const name = manifest.structures[id];
  $("voxel-label").textContent = name ? name.name : "Background";
  const d = dimensions[section.plane];
  const axes = ["AP", "DV", "LR"];
  const indices = [];
  indices[d.axis] = section.index;
  indices[d.row] = y;
  indices[d.column] = x;
  const coordinates = indices.map((i, axis) => `${axes[axis]} ${(i * manifest.spacing_mm).toFixed(2)}`).join(" · ");
  $("voxel-position").textContent = `ID ${id} · ${coordinates} mm`;
  $("voxel-color").style.setProperty("--swatch", name ? `rgb(${name.rgb.join(",")})` : "#688176");
  display.clearRect(0, 0, canvas.width, canvas.height);
  display.drawImage(section.image, 0, 0);
  display.lineWidth = 1;
  display.strokeStyle = "#f6faf2";
  display.beginPath();
  display.arc(x + 0.5, y + 0.5, 4, 0, Math.PI * 2);
  display.stroke();
  return id;
}

function pointerVoxel(event) {
  const bounds = canvas.getBoundingClientRect();
  return voxelAt(
    Math.floor((event.clientX - bounds.x) * canvas.width / bounds.width),
    Math.floor((event.clientY - bounds.y) * canvas.height / bounds.height),
  );
}

function installControls() {
  function toggle(element, key) {
    $(element).addEventListener("click", () => {
      presentation[key] = !presentation[key];
      updatePresentation();
    });
  }
  toggle("atlas-plane", "plane");
  toggle("atlas-clip", "clip");
  toggle("atlas-context", "context");
  toggle("atlas-all", "all");
  $("isolate").addEventListener("click", () => {
    presentation.isolate = !presentation.isolate;
    updatePresentation();
    if (presentation.isolate) view.focus(presentation.selected);
    else view.home();
  });
  $("atlas-home").addEventListener("click", () => view.home());
  for (const button of sideButtons) {
    button.addEventListener("click", () => {
      presentation.side = button.dataset.side;
      updatePresentation();
      if (presentation.isolate) view.focus(presentation.selected);
    });
  }
  for (const button of planeButtons) {
    button.addEventListener("click", () => {
      plane = button.dataset.plane;
      clearTimeout(pending);
      syncSectionControls();
      void loadSection();
    });
  }
  slider.disabled = false;
  slider.addEventListener("input", () => {
    position[plane] = slider.valueAsNumber;
    clearTimeout(pending);
    syncSectionControls();
    pending = setTimeout(loadSection, 65);
  });
  canvas.addEventListener("pointermove", pointerVoxel);
  canvas.addEventListener("click", (event) => {
    const region = labelRegions.get(pointerVoxel(event));
    if (region !== undefined) selectRegion(region, false);
  });
  canvas.addEventListener("keydown", (event) => {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!direction || !section) return;
    event.preventDefault();
    voxelAt((cursor?.x ?? Math.floor(section.width / 2)) + direction[0],
      (cursor?.y ?? Math.floor(section.height / 2)) + direction[1]);
  });
  if (manifest.elastic_response) {
    $("response-toggle").hidden = false;
    $("response-toggle").addEventListener("click", async () => {
      $("response-toggle").disabled = true;
      try {
        if (responseMode) {
          responseMode = false;
          view.setResponse(null);
          renderResponseMode();
          selectRegion(presentation.selected, false);
          announce("Inspect the reference anatomy and original atlas labels.");
        } else {
          response ??= await resource("/response", "json");
          responseMode = true;
          renderResponseMode();
          showResponse(true);
          announce("Captured SOFA states under assumed elastic properties.");
        }
      } catch (error) {
        announce(error.message, true);
      } finally {
        $("response-toggle").disabled = false;
      }
    });
    for (const button of document.querySelectorAll("[data-response-frame]")) {
      button.addEventListener("click", () => {
        responsePhase = button.dataset.responseFrame;
        showResponse(false);
      });
    }
  }
}

function renderResponseMode() {
  document.querySelector(".atlas-console").dataset.response = String(responseMode);
  document.querySelector(".atlas-stage .view-controls").hidden = responseMode;
  $("response-panel").hidden = !responseMode;
  $("response-toggle").setAttribute("aria-pressed", String(responseMode));
  $("response-toggle").textContent = responseMode ? "Back to atlas" : "SOFA load test";
}

function showResponse(refocus) {
  const title = { rest: "Rest", held: "Load held", released: "Load released" }[responsePhase];
  view.setResponse(response, responsePhase, refocus);
  $("scene-mode").textContent = "SOFA LOAD TEST";
  $("region-family").textContent = "LEFT FIELD CA1 / ELASTIC MODEL";
  $("region-title").textContent = title;
  $("region-detail").textContent = `SIMULATED SCAFFOLD · ${response.spacing_mm * 1000} µm SAMPLE GRID`;
  const displacement = response[responsePhase + "_displacement_mm"];
  $("response-displacement").textContent = (displacement * 1000).toFixed(1) + " µm";
  $("response-load").textContent = (responsePhase === "held" ? response.load_micro_newtons : 0) + " µN";
  $("response-modulus").textContent = (response.young_modulus_pa / 1000).toFixed(1) + " kPa";
  $("response-elements").textContent = response.tetrahedra.toLocaleString("en-US");
  for (const button of document.querySelectorAll("[data-response-frame]")) {
    button.setAttribute("aria-pressed", String(button.dataset.responseFrame === responsePhase));
  }
}

try {
  manifest = await resource("", "json");
  view = createAtlasView($("atlas-viewport"), manifest, selectRegion);
  populateRegions();
  await Promise.all([0, ...regions.keys()].map(async (id) => view.addSurface(id, await resource(`/surface/${id}`, "arrayBuffer"))));
  installControls();
  selectRegion(presentation.selected, false);
  syncSectionControls();
  await loadSection();
  $("atlas-message").hidden = true;
  $("atlas-source").textContent = "CCFv3 · Native 25 µm labels";
  $("atlas-connection").dataset.ready = "true";
  announce("Select a region in the list or 3D view. Inspect source labels in the slice.");
} catch (error) {
  $("atlas-message").textContent = error.message;
  announce(error.message, true);
}
