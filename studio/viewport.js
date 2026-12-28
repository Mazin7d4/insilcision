import * as Three from "three";
import { OrbitControls } from "/three/OrbitControls.js";

const vertical = new Three.Vector3(0, 1, 0);

function line(color, opacity = 1) {
  return new Three.Line(
    new Three.BufferGeometry(),
    new Three.LineBasicMaterial({ color, opacity, transparent: opacity < 1 }),
  );
}

function setLine(object, coordinates) {
  object.geometry.dispose();
  object.geometry = new Three.BufferGeometry().setFromPoints(
    coordinates.map((point) => new Three.Vector3(...point)),
  );
  object.computeLineDistances();
}

function fitRod(object, start, end) {
  const direction = end.clone().sub(start);
  object.position.copy(start).addScaledVector(direction, 0.5);
  object.scale.y = direction.length();
  object.quaternion.setFromUnitVectors(vertical, direction.normalize());
}

function makeScale(scene) {
  const ruler = line(0xbcd0bd);
  setLine(ruler, [[-43, -45, -12], [-43, -45, -14], [-33, -45, -14], [-33, -45, -12]]);
  scene.add(ruler);
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 60;
  const context = canvas.getContext("2d");
  context.font = "28px Consolas, monospace";
  context.fillStyle = "#c7dbc9";
  context.textAlign = "center";
  context.fillText("10 mm", 80, 38);
  const map = new Three.CanvasTexture(canvas);
  map.colorSpace = Three.SRGBColorSpace;
  const caption = new Three.Sprite(new Three.SpriteMaterial({ map }));
  caption.scale.set(16, 6, 1);
  caption.position.set(-38, -48, -14);
  scene.add(caption);
}

export function createViewport(container) {
  const scene = new Three.Scene();
  const camera = new Three.PerspectiveCamera(34, 1, 1, 600);
  camera.up.set(0, 0, 1);
  const renderer = new Three.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.toneMapping = Three.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.domElement.setAttribute("aria-label", "Interactive 3D view of the SOFA sheet and scissors");
  container.append(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  let needsRender = true;
  controls.addEventListener("change", () => { needsRender = true; });
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.minDistance = 57;
  controls.maxDistance = 310;
  controls.maxPolarAngle = 1.48;
  controls.enablePan = true;
  const home = () => {
    camera.position.set(86, -116, 118);
    controls.target.set(0, -7, -5);
    controls.update();
  };
  home();

  const grid = new Three.GridHelper(170, 17, 0x52695b, 0x536a5a);
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -17;
  grid.material.transparent = true;
  grid.material.opacity = 0.25;
  scene.add(grid);
  makeScale(scene);

  const ambient = new Three.HemisphereLight(0xd3f4da, 0x455c59, 2.3);
  ambient.position.set(0, 0, 1);
  scene.add(ambient);
  const key = new Three.DirectionalLight(0xf3ffed, 2.5);
  key.position.set(-55, -20, 105);
  scene.add(key);
  const fill = new Three.DirectionalLight(0x79bbff, 1);
  fill.position.set(60, 40, 30);
  scene.add(fill);

  const surface = new Three.Mesh(new Three.BufferGeometry(), new Three.MeshStandardMaterial({
    color: 0x64a98e, roughness: 0.62, metalness: 0.13, side: Three.DoubleSide,
  }));
  const wire = new Three.Mesh(surface.geometry, new Three.MeshBasicMaterial({
    color: 0x132e27, wireframe: true, opacity: 0.44, transparent: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  }));
  wire.visible = false;
  scene.add(surface, wire);

  const guide = new Three.Line(new Three.BufferGeometry(), new Three.LineDashedMaterial({
    color: 0xffcf81, dashSize: 1.75, gapSize: 0.82, opacity: 0.8, transparent: true,
    depthTest: false,
  }));
  guide.renderOrder = 3;
  const trail = line(0xa1d8e2, 0.7);
  scene.add(guide, trail);

  const steel = new Three.MeshStandardMaterial({ color: 0xcde0da, metalness: 0.52, roughness: 0.27 });
  const shaft = new Three.Mesh(new Three.CylinderGeometry(2, 2.4, 1, 20), steel);
  const sleeve = new Three.Mesh(
    new Three.CylinderGeometry(2.55, 2.55, 1, 20),
    new Three.MeshStandardMaterial({ color: 0x4e756f, metalness: 0.4, roughness: 0.37 }),
  );
  const hinge = new Three.Mesh(new Three.SphereGeometry(1.7, 20, 16), steel);
  const jaws = [0, 1].map(() => new Three.Mesh(new Three.CylinderGeometry(0.28, 1, 1, 12), steel));
  const tool = new Three.Group();
  tool.add(shaft, sleeve, hinge, ...jaws);
  scene.add(tool);

  const resize = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = 34 + Math.max(0, 1.4 - camera.aspect) * 20;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    needsRender = true;
  });
  resize.observe(container);
  renderer.setAnimationLoop(() => {
    controls.update();
    if (needsRender) {
      renderer.render(scene, camera);
      needsRender = false;
    }
  });

  function update(frame, history) {
    const positions = frame.vertices.flat();
    const indices = frame.triangles.flat();
    const existing = surface.geometry.getAttribute("position");
    if (!existing || existing.array.length !== positions.length ||
        surface.geometry.index.array.length !== indices.length) {
      surface.geometry.dispose();
      const newGeometry = new Three.BufferGeometry();
      newGeometry.setAttribute("position", new Three.Float32BufferAttribute(positions, 3));
      newGeometry.setIndex(indices);
      surface.geometry = newGeometry;
      wire.geometry = newGeometry;
    } else {
      existing.array.set(positions);
      existing.needsUpdate = true;
      surface.geometry.index.array.set(indices);
      surface.geometry.index.needsUpdate = true;
    }
    surface.geometry.computeVertexNormals();
    surface.geometry.computeBoundingSphere();

    const [x, y, z, a, b, c, w] = frame.tool_pose;
    const origin = new Three.Vector3(x, y, z);
    const backward = new Three.Vector3(0, 0, -1).applyQuaternion(new Three.Quaternion(a, b, c, w));
    fitRod(shaft, origin.clone().addScaledVector(backward, 39), origin);
    fitRod(sleeve, origin.clone().addScaledVector(backward, 39), origin.clone().addScaledVector(backward, 28));
    hinge.position.copy(origin);
    jaws.forEach((jaw, index) => fitRod(jaw, origin, new Three.Vector3(...frame.jaw_tips[index])));
    setLine(trail, history.map(({ tool_pose }) => tool_pose.slice(0, 3)));
    needsRender = true;
  }

  return {
    home,
    update,
    setGuide: (points) => {
      setLine(guide, points);
      needsRender = true;
    },
    showGuide: (visible) => {
      guide.visible = visible;
      needsRender = true;
    },
    showMesh: (visible) => {
      wire.visible = visible;
      needsRender = true;
    },
  };
}
