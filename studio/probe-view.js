import * as Three from "three";
import { OrbitControls } from "/three/OrbitControls.js";
import { decodeAtlasSurface } from "/atlas-view.js";

const cool = new Three.Color("#649d84");
const warm = new Three.Color("#e7c178");
const hot = new Three.Color("#ec8865");
const colour = new Three.Color();

export function createProbeView(container, study) {
  const scene = new Three.Scene();
  const camera = new Three.PerspectiveCamera(34, 1, 0.04, 90);
  const renderer = new Three.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.toneMapping = Three.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.localClippingEnabled = true;
  renderer.domElement.setAttribute("aria-label", "Live SOFA probe and deforming CA1 surface");
  container.append(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.16;
  controls.minDistance = 3.4;
  controls.maxDistance = 26;
  let dirty = true;
  let heating = true;
  let blend;
  let reference;
  controls.addEventListener("change", () => { dirty = true; });

  const raw = new Three.Box3().setFromPoints(study.rest_mm.map((point) => new Three.Vector3(...point)));
  const center = raw.getCenter(new Three.Vector3());
  const world = ([ap, dv, lr]) => new Three.Vector3(lr - center.z, center.y - dv, ap - center.x);
  const restPoints = study.rest_mm.map(world);
  const initialProbe = world(study.config.home_mm);
  const shownProbe = initialProbe.clone();
  const target = initialProbe.clone();
  const bounds = new Three.Box3().setFromPoints(restPoints);

  const ambient = new Three.HemisphereLight(0xc7f0e1, 0x314c45, 1.9);
  scene.add(ambient);
  const key = new Three.DirectionalLight(0xffeccf, 2.2);
  key.position.set(-3, 8, -6);
  const rim = new Three.DirectionalLight(0x8bcafa, 2.1);
  rim.position.set(5, 3, 6);
  scene.add(key, rim);
  const grid = new Three.GridHelper(15, 15, 0x627b70, 0x465f54);
  grid.position.y = bounds.min.y - 0.48;
  grid.material.transparent = true;
  grid.material.opacity = 0.27;
  scene.add(grid);

  const vertices = new Float32Array(restPoints.flatMap((point) => point.toArray()));
  const restVertices = vertices.slice();
  const targetVertices = vertices.slice();
  const geometry = new Three.BufferGeometry();
  geometry.setAttribute("position", new Three.BufferAttribute(vertices, 3).setUsage(Three.DynamicDrawUsage));
  const colors = new Float32Array(vertices.length);
  geometry.setAttribute("color", new Three.BufferAttribute(colors, 3).setUsage(Three.DynamicDrawUsage));
  geometry.setIndex(study.faces.flat());
  const material = new Three.MeshStandardMaterial({
    vertexColors: true, roughness: 0.55, metalness: 0.07, side: Three.DoubleSide,
  });
  const scaffold = new Three.Mesh(geometry, material);
  scaffold.frustumCulled = false;
  const wireGeometry = geometry.clone();
  wireGeometry.setAttribute("position", new Three.BufferAttribute(restVertices, 3));
  const outline = new Three.Mesh(wireGeometry, new Three.MeshBasicMaterial({
    color: 0x91c8df, wireframe: true, transparent: true, opacity: 0.22, depthWrite: false,
  }));
  outline.visible = false;
  const anchors = new Three.Points(
    new Three.BufferGeometry().setFromPoints(study.support.map((index) => restPoints[index])),
    new Three.PointsMaterial({ color: 0x9bd9f4, size: 0.023 }),
  );
  scene.add(scaffold, outline, anchors);

  const tool = new Three.Group();
  const alloy = new Three.MeshStandardMaterial({ color: 0xd5e1dc, metalness: 0.52, roughness: 0.34 });
  const collar = new Three.MeshStandardMaterial({ color: 0x788f82, metalness: 0.42, roughness: 0.4 });
  const radius = study.config.radius_mm;
  const tip = new Three.Mesh(new Three.SphereGeometry(radius, 40, 24), alloy);
  const shank = new Three.Mesh(new Three.CylinderGeometry(0.128, 0.105, 1.65, 24), alloy);
  shank.position.y = 0.96;
  const handle = new Three.Mesh(new Three.CylinderGeometry(0.192, 0.192, 0.52, 24), collar);
  handle.position.y = 1.90;
  tool.add(tip, shank, handle);
  scene.add(tool);

  const guideEnd = initialProbe.clone().add(new Three.Vector3(0, -study.config.travel_limit_mm - radius, 0));
  const guide = new Three.Line(new Three.BufferGeometry().setFromPoints([initialProbe, guideEnd]),
    new Three.LineDashedMaterial({ color: 0xc0c6a5, dashSize: 0.042, gapSize: 0.047, transparent: true, opacity: 0.55 }));
  guide.computeLineDistances();
  scene.add(guide);
  const transfer = new Three.LineLoop(new Three.BufferGeometry().setFromPoints(
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => initialProbe.clone().add(
      new Three.Vector3(x * study.config.lateral_limit_mm, 0, z * study.config.lateral_limit_mm),
    )),
  ), new Three.LineBasicMaterial({ color: 0x9cbaaf, transparent: true, opacity: 0.55 }));
  scene.add(transfer);

  const arrow = new Three.ArrowHelper(new Three.Vector3(0, 1, 0), initialProbe, 0.72, 0xf5cc83, 0.16, 0.085);
  const marker = new Three.Mesh(
    new Three.SphereGeometry(0.045, 14, 12),
    new Three.MeshBasicMaterial({ color: 0xffdf9e }),
  );
  scene.add(arrow, marker);
  arrow.visible = false;
  marker.visible = false;

  const scaleStart = new Three.Vector3(bounds.min.x - 0.25, grid.position.y + 0.02, bounds.min.z - 0.55);
  const scaleEnd = scaleStart.clone().add(new Three.Vector3(1, 0, 0));
  const ruler = new Three.Line(new Three.BufferGeometry().setFromPoints([
    scaleStart.clone().add(new Three.Vector3(0, 0.14, 0)), scaleStart,
    scaleEnd, scaleEnd.clone().add(new Three.Vector3(0, 0.14, 0)),
  ]), new Three.LineBasicMaterial({ color: 0xbbcfc5 }));
  const label = document.createElement("canvas");
  label.width = 128;
  label.height = 44;
  const labelContext = label.getContext("2d");
  labelContext.font = "21px Consolas, monospace";
  labelContext.textAlign = "center";
  labelContext.fillStyle = "#c5d9cd";
  labelContext.fillText("1 mm", 64, 29);
  const rulerText = new Three.Sprite(new Three.SpriteMaterial({ map: new Three.CanvasTexture(label) }));
  rulerText.position.copy(scaleStart).add(new Three.Vector3(0.5, 0.16, -0.12));
  rulerText.scale.set(1.2, 0.42, 1);
  scene.add(ruler, rulerText);

  function paint() {
    for (let index = 0; index < vertices.length; index += 3) {
      const amount = heating ? Math.min(1, Math.hypot(
        vertices[index] - restVertices[index],
        vertices[index + 1] - restVertices[index + 1],
        vertices[index + 2] - restVertices[index + 2],
      ) / 0.5) : 0;
      if (amount <= 0.6) colour.copy(cool).lerp(warm, amount / 0.6);
      else colour.copy(warm).lerp(hot, (amount - 0.6) / 0.4);
      colour.toArray(colors, index);
    }
    geometry.getAttribute("position").needsUpdate = true;
    geometry.getAttribute("color").needsUpdate = true;
    geometry.computeVertexNormals();
  }

  function home() {
    camera.position.set(7.4, 4.07, -8.0);
    controls.target.set(0.02, 1.05, -0.23);
    controls.update();
    dirty = true;
  }
  home();
  paint();
  tool.position.copy(initialProbe);

  let tightView;
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!height || !width) return;
    camera.aspect = width / height;
    const compact = camera.aspect < 1.05;
    camera.fov = compact ? 41 : 34;
    if (tightView !== undefined && compact !== tightView) home();
    tightView = compact;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    dirty = true;
  }).observe(container);

  renderer.setAnimationLoop((now) => {
    if (blend) {
      const t = Math.max(0, Math.min(1, (now - blend.time) / 43));
      for (let i = 0; i < vertices.length; i++) {
        vertices[i] = blend.from[i] + t * (targetVertices[i] - blend.from[i]);
      }
      shownProbe.lerpVectors(blend.previousProbe, target, t);
      tool.position.copy(shownProbe);
      if (arrow.visible) arrow.position.copy(shownProbe);
      paint();
      if (t === 1) blend = undefined;
      dirty = true;
    }
    controls.update();
    if (dirty) {
      renderer.render(scene, camera);
      dirty = false;
    }
  });

  function update(frame, instant = false) {
    for (const [i, point] of frame.vertices_mm.entries()) {
      world(point).toArray(targetVertices, i * 3);
    }
    target.copy(world(frame.center_mm));
    guide.position.set(target.x - initialProbe.x, 0, target.z - initialProbe.z);
    const contact = frame.measurements.active_constraints > 0;
    marker.visible = contact;
    marker.position.copy(world(frame.nearest_mm));
    tip.material = contact ? collar : alloy;
    const [ap, dv, lr] = frame.measurements.reaction_vector_un;
    const direction = new Three.Vector3(lr, -dv, ap);
    arrow.visible = contact && direction.lengthSq() > 1e-14;
    if (arrow.visible) {
      arrow.setDirection(direction.normalize());
      arrow.position.copy(shownProbe);
    }
    if (instant) {
      blend = undefined;
      vertices.set(targetVertices);
      shownProbe.copy(target);
      tool.position.copy(target);
      paint();
      dirty = true;
    } else {
      blend = { from: vertices.slice(), previousProbe: shownProbe.clone(), time: performance.now() };
    }
  }

  function atlasReference(buffer, midline) {
    const source = decodeAtlasSurface(buffer);
    const positions = new Float32Array(source.positions.length);
    for (let i = 0; i < positions.length; i += 3) {
      world(source.positions.subarray(i, i + 3)).toArray(positions, i);
    }
    const geometry = new Three.BufferGeometry();
    geometry.setAttribute("position", new Three.BufferAttribute(positions, 3));
    geometry.setIndex(new Three.BufferAttribute(source.indices, 1));
    geometry.computeVertexNormals();
    reference = new Three.Mesh(geometry, new Three.MeshStandardMaterial({
      color: 0x7ec8dc, roughness: 0.51, transparent: true, opacity: 0.19, depthWrite: false,
      clippingPlanes: [new Three.Plane(new Three.Vector3(-1, 0, 0), midline - center.z)],
    }));
    reference.renderOrder = 2;
    scene.add(reference);
    dirty = true;
  }

  return {
    update,
    home,
    atlasReference,
    referenceVisible: (value) => { reference.visible = value; dirty = true; },
    heating: (value) => { heating = value; paint(); dirty = true; },
    outline: (value) => { outline.visible = value; dirty = true; },
  };
}
