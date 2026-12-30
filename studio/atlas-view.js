import * as Three from "three";
import { OrbitControls } from "/three/OrbitControls.js";

export function decodeAtlasSurface(buffer) {
  const binary = new DataView(buffer);
  const count = binary.getUint32(0, true);
  const faces = binary.getUint32(4, true);
  if (!count || !faces || buffer.byteLength !== 8 + (count + faces) * 12) {
    throw new Error("The atlas surface has an invalid payload.");
  }
  return {
    positions: new Float32Array(buffer, 8, count * 3),
    indices: new Uint32Array(buffer, 8 + count * 12, faces * 3),
  };
}

export const REGION_COLORS = {
  382: "#ff9f79", 463: "#b996e7", 726: "#73d4c1", 672: "#99b8eb",
  549: "#c2c57f", 1097: "#d59ebc", 512: "#a4b89b", 776: "#d5c4ab",
};

export function createAtlasView(container, manifest, onPick) {
  const scene = new Three.Scene();
  const camera = new Three.PerspectiveCamera(33, 1, 0.07, 150);
  const renderer = new Three.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.localClippingEnabled = true;
  renderer.toneMapping = Three.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-label", "Interactive 3D Allen mouse brain");
  container.append(canvas);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.14;
  controls.minDistance = 1.8;
  controls.maxDistance = 54;
  const center = manifest.shape.map((count) => (count - 1) * manifest.spacing_mm / 2);
  const world = (ap, dv, lr) => new Three.Vector3(lr - center[2], center[1] - dv, ap - center[0]);
  const homeDirection = new Three.Vector3(0.85, 0.56, -1).normalize();
  const meshes = new Map();
  const familyById = new Map(manifest.regions.map(({ id, family }) => [id, family]));
  let dirty = true;
  let sectionNormal = new Three.Vector3(0, 0, 1);
  let sectionOrigin = new Three.Vector3();
  let sectionAvailable = false;
  let responseMode = false;
  let transition;
  let state = {};

  const fill = new Three.HemisphereLight(0xdbeee5, 0x4a6865, 1.75);
  scene.add(fill);
  const key = new Three.DirectionalLight(0xffedcb, 2.1);
  key.position.set(-8, 12, -9);
  const rim = new Three.DirectionalLight(0x9ad9fc, 2.05);
  rim.position.set(10, 5, 9);
  const bounce = new Three.DirectionalLight(0x84baad, 0.75);
  bounce.position.set(6, -4, -3);
  scene.add(key, rim, bounce);

  const grid = new Three.GridHelper(23, 23, 0x526d62, 0x3f5a4d);
  grid.position.y = -center[1] - 0.7;
  grid.material.transparent = true;
  grid.material.opacity = 0.31;
  scene.add(grid);

  const sectionMesh = new Three.Mesh(
    new Three.BufferGeometry(),
    new Three.MeshBasicMaterial({ transparent: true, opacity: 0.9, side: Three.DoubleSide, depthWrite: false }),
  );
  sectionMesh.renderOrder = 4;
  sectionMesh.visible = false;
  scene.add(sectionMesh);
  const responseGroup = new Three.Group();
  scene.add(responseGroup);
  const responseMaterial = new Three.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.54, side: Three.DoubleSide,
  });
  const fixedMaterial = new Three.PointsMaterial({ color: 0x83d3fc, size: 0.045 });
  const loadedMaterial = new Three.PointsMaterial({ color: 0xffe182, size: 0.045 });

  controls.addEventListener("start", () => { transition = undefined; });
  controls.addEventListener("change", () => { dirty = true; });
  renderer.setAnimationLoop(() => {
    if (transition) {
      controls.target.lerp(transition.target, 0.17);
      camera.position.lerp(transition.position, 0.17);
      if (camera.position.distanceToSquared(transition.position) < 0.0002) transition = undefined;
      dirty = true;
    }
    controls.update();
    if (dirty) {
      renderer.render(scene, camera);
      dirty = false;
    }
  });
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = 33 + Math.max(0, 1.26 - camera.aspect) * 17;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    dirty = true;
  }).observe(container);

  function aim(target, distance, animate = true) {
    const position = target.clone().addScaledVector(homeDirection, distance);
    if (animate) transition = { target, position };
    else {
      controls.target.copy(target);
      camera.position.copy(position);
      controls.update();
    }
  }
  const home = (animate = true) => aim(new Three.Vector3(0, 0.05, -0.25), 25, animate);
  home(false);

  function addSurface(id, buffer) {
    const { positions: source, indices } = decodeAtlasSurface(buffer);
    const points = new Float32Array(source.length);
    const bounds = { left: new Three.Box3(), right: new Three.Box3() };
    const point = new Three.Vector3();
    for (let j = 0; j < source.length; j += 3) {
      points[j] = source[j + 2] - center[2];
      points[j + 1] = center[1] - source[j + 1];
      points[j + 2] = source[j] - center[0];
      point.fromArray(points, j);
      bounds[point.x < 0 ? "left" : "right"].expandByPoint(point);
    }
    const geometry = new Three.BufferGeometry();
    geometry.setAttribute("position", new Three.BufferAttribute(points, 3));
    geometry.setIndex(new Three.BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const mesh = new Three.Mesh(geometry, new Three.MeshPhysicalMaterial({
      color: REGION_COLORS[id] || "#9fb9aa",
      roughness: id === 0 ? 0.74 : 0.46,
      clearcoat: id === 0 ? 0 : 0.32,
      clearcoatRoughness: 0.53,
      side: id === 0 ? Three.FrontSide : Three.DoubleSide,
    }));
    mesh.userData.region = id;
    mesh.userData.bounds = bounds;
    mesh.renderOrder = id === 0 ? 2 : 0;
    meshes.set(id, mesh);
    scene.add(mesh);
    present(state);
  }

  function present(next) {
    state = next;
    const hemisphere = state.side === "left"
      ? new Three.Plane(new Three.Vector3(-1, 0, 0), 0)
      : new Three.Plane(new Three.Vector3(1, 0, 0), 0);
    const planes = [];
    if (state.side && state.side !== "both") planes.push(hemisphere);
    if (state.clip && sectionAvailable) {
      planes.push(new Three.Plane().setFromNormalAndCoplanarPoint(sectionNormal, sectionOrigin));
    }
    for (const [id, mesh] of meshes) {
      const selected = id === state.selected;
      const related = familyById.get(id) === familyById.get(state.selected);
      mesh.visible = responseMode ? false : id === 0
        ? state.context !== false && !state.isolate
        : selected || (!state.isolate && (state.all || related));
      mesh.material.clippingPlanes = planes;
      mesh.material.opacity = id === 0 ? 0.17 : selected ? 1 : state.all ? 0.48 : 0.36;
      mesh.material.transparent = id === 0 || !selected;
      mesh.material.depthWrite = selected;
      mesh.material.needsUpdate = true;
    }
    sectionMesh.visible = !responseMode && sectionAvailable && (state.plane || state.clip);
    sectionMesh.material.clippingPlanes = state.side && state.side !== "both" ? [hemisphere] : [];
    sectionMesh.material.needsUpdate = true;
    dirty = true;
  }

  function setSection(plane, index, image) {
    const s = manifest.spacing_mm;
    const [ap, dv, lr] = manifest.shape.map((count) => (count - 0.5) * s);
    const min = -0.5 * s;
    const at = index * s;
    let corners;
    if (plane === "coronal") {
      corners = [[at, min, min], [at, min, lr], [at, dv, min], [at, dv, lr]];
      sectionNormal = new Three.Vector3(0, 0, 1);
    } else if (plane === "horizontal") {
      corners = [[min, at, min], [min, at, lr], [ap, at, min], [ap, at, lr]];
      sectionNormal = new Three.Vector3(0, -1, 0);
    } else {
      corners = [[min, min, at], [ap, min, at], [min, dv, at], [ap, dv, at]];
      sectionNormal = new Three.Vector3(1, 0, 0);
    }
    const points = corners.map((point) => world(...point));
    sectionOrigin = points[0];
    sectionMesh.geometry.dispose();
    sectionMesh.geometry = new Three.BufferGeometry();
    sectionMesh.geometry.setAttribute("position", new Three.Float32BufferAttribute(points.flatMap((p) => p.toArray()), 3));
    sectionMesh.geometry.setAttribute("uv", new Three.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
    sectionMesh.geometry.setIndex([0, 2, 1, 1, 2, 3]);
    sectionMesh.material.map?.dispose();
    const texture = new Three.CanvasTexture(image);
    texture.colorSpace = Three.SRGBColorSpace;
    texture.magFilter = Three.NearestFilter;
    sectionMesh.material.map = texture;
    sectionAvailable = true;
    present(state);
  }

  function focus(id) {
    const mesh = meshes.get(id);
    if (!mesh) return;
    const clipped = mesh.userData.bounds[state.side];
    const bounds = clipped && !clipped.isEmpty() ? clipped : mesh.geometry.boundingBox;
    const point = bounds.getCenter(new Three.Vector3());
    const dimensions = bounds.getSize(new Three.Vector3());
    const scale = Math.max(dimensions.x, dimensions.y, dimensions.z);
    aim(point, Math.max(6.5, scale * 2.6));
  }

  function setResponse(data, phase, refocus) {
    for (const object of [...responseGroup.children]) object.geometry.dispose();
    responseGroup.clear();
    responseMode = data !== null;
    if (data) {
      const locations = data[phase + "_mm"];
      const positions = locations.map((point) => world(...point));
      const colors = [];
      const low = new Three.Color("#70948a");
      const high = new Three.Color("#f0b875");
      const color = new Three.Color();
      for (const [i, p] of locations.entries()) {
        const delta = Math.hypot(...p.map((value, axis) => value - data.rest_mm[i][axis]));
        color.copy(low).lerp(high, Math.sqrt(Math.min(1, delta / data.held_displacement_mm)));
        colors.push(color.r, color.g, color.b);
      }
      const body = new Three.BufferGeometry().setFromPoints(positions);
      body.setIndex(data.boundary.flat());
      body.setAttribute("color", new Three.Float32BufferAttribute(colors, 3));
      body.computeVertexNormals();
      body.computeBoundingBox();
      responseGroup.add(new Three.Mesh(body, responseMaterial));
      for (const [indices, material] of [[data.fixed, fixedMaterial], [data.loaded, loadedMaterial]]) {
        const markers = new Three.BufferGeometry().setFromPoints(indices.map((i) => positions[i]));
        responseGroup.add(new Three.Points(markers, material));
      }
      if (refocus) aim(body.boundingBox.getCenter(new Three.Vector3()), 11.5);
    } else {
      home();
    }
    present(state);
  }

  const ray = new Three.Raycaster();
  let down;
  canvas.addEventListener("pointerdown", (event) => { down = [event.clientX, event.clientY]; });
  canvas.addEventListener("pointerup", (event) => {
    if (!down || event.button !== 0 || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return;
    const bounds = canvas.getBoundingClientRect();
    ray.setFromCamera(new Three.Vector2(
      2 * (event.clientX - bounds.left) / bounds.width - 1,
      1 - 2 * (event.clientY - bounds.top) / bounds.height,
    ), camera);
    const candidates = [...meshes.values()].filter((mesh) => mesh.visible && mesh.userData.region);
    const hit = ray.intersectObjects(candidates).find(({ point, object }) =>
      object.material.clippingPlanes.every((plane) => plane.distanceToPoint(point) >= -1e-6));
    if (hit) onPick(hit.object.userData.region);
  });
  return { addSurface, setSection, present, focus, home, setResponse };
}
