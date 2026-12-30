import * as Three from "three";
import { OrbitControls } from "/three/OrbitControls.js";

function decode(encoded, Type) {
  const raw = atob(encoded);
  const bytes = Uint8Array.from(raw, (character) => character.charCodeAt(0));
  return new Type(bytes.buffer);
}

const geometryCache = new WeakMap();

function geometries(asset) {
  if (!geometryCache.has(asset)) geometryCache.set(asset, asset.parts.map((part) => {
    const geometry = new Three.BufferGeometry();
    geometry.setAttribute("position", new Three.BufferAttribute(decode(part.positions, Float32Array), 3));
    geometry.setIndex(new Three.BufferAttribute(decode(part.triangles, Uint32Array), 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }));
  return geometryCache.get(asset);
}

export function createFlyView(container, asset, initial, capacity, options = {}) {
  const scene = new Three.Scene();
  scene.background = new Three.Color("#242e3b");
  const specimenFog = new Three.FogExp2("#242e3b", 0.036);
  scene.fog = specimenFog;
  const camera = new Three.PerspectiveCamera(33, 1, 0.04, 135);
  const renderer = new Three.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, options.compact ? 1.25 : 1.6));
  renderer.outputColorSpace = Three.SRGBColorSpace;
  renderer.toneMapping = Three.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = Three.PCFShadowMap;
  renderer.domElement.setAttribute("aria-label", "Interactive 3D NeuroMechFly in the MuJoCo arena");
  container.append(renderer.domElement);

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.16;
  orbit.minDistance = 2.2;
  orbit.maxDistance = 80;
  orbit.maxPolarAngle = Math.PI * 0.485;
  orbit.enablePan = false;
  let dirty = true;
  let mode = "follow";
  let blend;
  let trailData = [];
  let arenaHistory;
  let lastDraw = -Infinity;
  let gestureUntil = -Infinity;
  let applyingOrbit = false;
  orbit.addEventListener("start", () => { gestureUntil = Infinity; });
  orbit.addEventListener("end", () => { gestureUntil = performance.now() + 320; });
  orbit.addEventListener("change", () => {
    dirty = true;
    if (!applyingOrbit && performance.now() < gestureUntil) {
      options.onOrbit?.(camera.position.clone().sub(orbit.target));
    }
  });

  scene.add(new Three.HemisphereLight(0xc2dafe, 0x61584a, 1.75));
  const key = new Three.DirectionalLight(0xffd7a6, 2.9);
  const rim = new Three.DirectionalLight(0x8fd2f0, 1.45);
  rim.position.set(-5, 3, -6);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(options.compact ? 512 : 1024);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.1, far: 30 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.014;
  key.shadow.bias = -0.0002;
  key.shadow.radius = 3;
  scene.add(key, key.target, rim);

  const floor = new Three.Mesh(new Three.PlaneGeometry(180, 180), new Three.MeshStandardMaterial({
    color: 0x313d4c, metalness: 0.06, roughness: 0.89,
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.008;
  floor.receiveShadow = true;
  scene.add(floor);
  const grid = new Three.GridHelper(100, 100, 0x607481, 0x8092a0);
  grid.position.y = -0.003;
  grid.material.transparent = true;
  grid.material.opacity = 0.15;
  scene.add(grid);

  const basis = new Three.Group();
  basis.rotation.x = -Math.PI / 2;
  scene.add(basis);
  const surfaces = geometries(asset);
  const specimen = asset.parts.map((part, index) => {
    const [r, g, b, alpha] = part.rgba;
    const translucent = alpha < 0.99;
    const compoundEye = part.name.endsWith("_eye");
    const color = new Three.Color().setRGB(r, g, b, Three.SRGBColorSpace);
    const mesh = new Three.Mesh(surfaces[index], new Three.MeshPhysicalMaterial({
      color, opacity: alpha, transparent: translucent, depthWrite: !translucent,
      roughness: compoundEye ? 0.34 : 0.53, clearcoat: compoundEye ? 0.4 : 0.14,
      side: translucent ? Three.DoubleSide : Three.FrontSide,
    }));
    mesh.castShadow = !translucent;
    mesh.userData.name = part.name;
    basis.add(mesh);
    return mesh;
  });

  if (options.onPick) {
    const ray = new Three.Raycaster();
    let down;
    renderer.domElement.addEventListener("pointerdown", (event) => {
      if (event.isPrimary && event.button === 0) down = [event.clientX, event.clientY];
    });
    renderer.domElement.addEventListener("pointercancel", () => { down = undefined; });
    renderer.domElement.addEventListener("pointerup", (event) => {
      const origin = down;
      down = undefined;
      if (!origin || Math.hypot(event.clientX - origin[0], event.clientY - origin[1]) > 6) return;
      const box = renderer.domElement.getBoundingClientRect();
      const point = new Three.Vector2((event.clientX - box.left) / box.width * 2 - 1,
        1 - (event.clientY - box.top) / box.height * 2);
      ray.setFromCamera(point, camera);
      const hit = ray.intersectObjects(specimen, false)[0];
      if (hit) options.onPick(hit.object.userData.name);
    });
  }

  const markers = initial.stance.map((_, index) => {
    const dot = new Three.Mesh(new Three.RingGeometry(0.051, 0.11, 22), new Three.MeshBasicMaterial({
      color: index < 3 ? 0xffbb66 : 0x8fe1d2, side: Three.DoubleSide,
      transparent: true, opacity: 0.88, depthWrite: false,
    }));
    dot.rotation.x = -Math.PI / 2;
    scene.add(dot);
    return dot;
  });
  let footfalls = true;
  const values = new Float32Array(capacity * 3);
  const pathGeometry = new Three.BufferGeometry();
  pathGeometry.setAttribute("position", new Three.BufferAttribute(values, 3).setUsage(Three.DynamicDrawUsage));
  pathGeometry.setDrawRange(0, 0);
  const pathMaterial = new Three.LineBasicMaterial({ color: options.tint ?? 0x90dacf, opacity: 0.84, transparent: true });
  const path = new Three.Line(pathGeometry, pathMaterial);
  path.frustumCulled = false;
  scene.add(path);

  const rule = new Three.Group();
  const ticks = new Three.LineSegments(new Three.BufferGeometry().setFromPoints([
    new Three.Vector3(0, 0, 0), new Three.Vector3(1, 0, 0),
    new Three.Vector3(0, 0, -0.08), new Three.Vector3(0, 0, 0.08),
    new Three.Vector3(1, 0, -0.08), new Three.Vector3(1, 0, 0.08),
  ]), new Three.LineBasicMaterial({ color: 0xd4e2e8 }));
  const label = document.createElement("canvas");
  label.width = 160; label.height = 49;
  const pen = label.getContext("2d");
  pen.fillStyle = "#e5edf3";
  pen.font = "23px monospace";
  pen.textAlign = "center";
  pen.fillText("1 mm", 80, 32);
  const rulerText = new Three.Sprite(new Three.SpriteMaterial({ map: new Three.CanvasTexture(label) }));
  rulerText.position.set(0.5, 0.16, 0.12);
  rulerText.scale.set(0.8, 0.245, 1);
  rule.add(ticks, rulerText);
  scene.add(rule);

  const world = ([x, y, z]) => new Three.Vector3(x, z, -y);
  const center = world(initial.thorax_mm);
  const destination = new Three.Vector3();
  const delta = new Three.Vector3();
  const pose = new Three.Vector3();
  const quat = new Three.Quaternion();
  const applyPose = (mesh, row, alpha) => {
    pose.set(row[0], row[1], row[2]);
    quat.set(row[4], row[5], row[6], row[3]);
    mesh.position.lerp(pose, alpha);
    mesh.quaternion.slerp(quat, alpha);
  };

  function anchor(now) {
    delta.subVectors(now, center);
    center.copy(now);
    if (mode === "follow") {
      camera.position.add(delta);
      orbit.target.add(delta);
    }
    key.target.position.copy(center);
    key.position.copy(center).add(new Three.Vector3(2.8, 6, 4.6));
    rule.position.set(center.x - 1.6, 0.012, center.z + 1.4);
    renderer.shadowMap.needsUpdate = true;
  }

  function fitArena(snap) {
    const extent = new Three.Box3().setFromPoints((arenaHistory ?? trailData).map((row) => world(row.thorax_mm)));
    const size = extent.getSize(new Three.Vector3());
    const focus = extent.getCenter(new Three.Vector3());
    const distance = Math.max(17, Math.max(size.x / Math.min(1, camera.aspect), size.z) * 2.1);
    const offset = snap ? new Three.Vector3(0, distance, 0.1) : camera.position.clone().sub(orbit.target);
    if (!snap && offset.length() < distance) offset.setLength(distance);
    orbit.target.copy(focus);
    camera.position.copy(focus).add(offset);
  }

  function setCamera(value, commonHistory) {
    mode = value;
    arenaHistory = commonHistory;
    scene.fog = value === "follow" ? specimenFog : null;
    pathMaterial.opacity = value === "arena" ? 1 : 0.84;
    if (value === "arena") fitArena(true);
    else {
      orbit.target.copy(center).add(new Three.Vector3(0, -0.18, 0));
      camera.position.copy(center).add(new Three.Vector3(5.1, 2.65, 5.25));
    }
    rule.visible = value === "follow";
    orbit.update();
    dirty = true;
  }

  function update(frame, history, instant = false) {
    trailData = history;
    if (mode === "arena" && !instant && frame.frame % 10 === 0) fitArena(false);
    for (const [i, sample] of history.entries()) {
      const [x, y] = sample.thorax_mm;
      values.set([x, 0.013, -y], i * 3);
    }
    pathGeometry.setDrawRange(0, history.length);
    pathGeometry.attributes.position.needsUpdate = true;
    for (const [i, point] of frame.contacts_mm.entries()) {
      const marker = markers[i];
      marker.visible = Boolean(point) && footfalls;
      if (point) marker.position.set(point[0], 0.016, -point[1]);
    }
    if (instant) {
      blend = undefined;
      frame.poses.forEach((row, index) => applyPose(specimen[index], row, 1));
      anchor(world(frame.thorax_mm));
    } else {
      blend = { start: performance.now(), poses: frame.poses, center: world(frame.thorax_mm) };
    }
    dirty = true;
  }

  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = 33 + Math.max(0, 1.25 - camera.aspect) * 18;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    dirty = true;
  }).observe(container);

  renderer.setAnimationLoop((now) => {
    if (blend) {
      const alpha = now - blend.start > 54 ? 1 : 0.36;
      blend.poses.forEach((row, index) => applyPose(specimen[index], row, alpha));
      anchor(destination.copy(center).lerp(blend.center, alpha));
      if (alpha === 1) blend = undefined;
      dirty = true;
    }
    orbit.update();
    if (dirty && now - lastDraw >= 30) {
      renderer.render(scene, camera);
      dirty = false;
      lastDraw = now;
    }
  });

  update(initial, [initial], true);
  setCamera("follow");
  return {
    update, setCamera,
    syncOrbit: (offset) => {
      applyingOrbit = true;
      camera.position.copy(orbit.target).add(offset);
      orbit.update();
      applyingOrbit = false;
      dirty = true;
    },
    highlight: (leg, active) => {
      for (const mesh of specimen) {
        const selected = mesh.userData.name.startsWith(leg.toLowerCase() + "_");
        mesh.material.emissive.set(selected ? (options.tint ?? 0x49d8e6) : 0x000000);
        mesh.material.emissiveIntensity = selected ? (active ? 0.72 : 0.28) : 0;
      }
      dirty = true;
    },
    setFootfalls: (enabled, frame) => {
      footfalls = enabled;
      markers.forEach((marker, index) => { marker.visible = enabled && frame.stance[index]; });
      dirty = true;
    },
  };
}
