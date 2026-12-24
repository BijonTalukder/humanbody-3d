// The animated exercise demo: a rigged figure (human-muscle-rig, CC BY 4.0) that performs a movement in a
// small stage of its own inside the panel, with the working muscles coloured. The body sculpts of the
// main view have no skeleton, so they cannot do this.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BASE = [146, 149, 154];
export const ROLE_COLORS = { drives: [240, 100, 0], assists: [250, 180, 80], holds: [250, 245, 40] };
const FINISH = {
  steel: { color: 0xb9bec6, metalness: 0.7, roughness: 0.35 },
  concrete: { color: 0x4a4c50, metalness: 0, roughness: 0.9 },
  wood: { color: 0x8a6a45, metalness: 0, roughness: 0.7 },
  tape: { color: 0xdddddd, metalness: 0, roughness: 0.8 },
};

let renderer, scene, camera, canvas;
const figures = {}; // sex -> Promise<{ root, bones, meta, paint }>
const clips = new Map(); // `${sex}/${name}` -> Promise<clip>
let current = null; // { figure, clip, props, time }
let playing = true, speed = 1, token = 0;

function init(el) {
  canvas = el;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 4 / 3, 0.05, 40);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2622, 1.5));
  const sun = new THREE.DirectionalLight(0xfff2e6, 2.2);
  sun.position.set(-1.5, 3, 2.5);
  camera.add(sun, sun.target);
  scene.add(camera);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.7, 64), new THREE.MeshStandardMaterial({ color: 0x232427, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.68, 1.7, 64), new THREE.MeshBasicMaterial({ color: 0x3a3c40 }));
  ring.rotation.x = -Math.PI / 2;
  scene.add(floor, ring);
}

function loadFigure(sex) {
  return (figures[sex] ||= (async () => {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const [gltf, meta] = await Promise.all([loader.loadAsync(`/rig/${sex}/figure.glb`), fetch(`/rig/${sex}/meta.json`).then((r) => r.json())]);
    const { cellPixels, rows, width, height, shadeMin } = meta.palette;
    const data = new Uint8Array(width * height * 4);
    const palette = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    palette.colorSpace = THREE.SRGBColorSpace;
    palette.flipY = false;
    palette.minFilter = palette.magFilter = THREE.LinearFilter;
    palette.generateMipmaps = false;
    const paintCell = (cell, [r, g, b]) => {
      for (let row = 0; row < rows; row++) {
        const f = shadeMin + (1 - shadeMin) * (row / (rows - 1));
        for (let px = 0; px < cellPixels; px++) data.set([Math.round(r * f), Math.round(g * f), Math.round(b * f), 255], (row * width + cell * cellPixels + px) * 4);
      }
    };
    const material = new THREE.MeshStandardMaterial({ map: palette, roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
    const bones = {};
    gltf.scene.traverse((o) => {
      if (o.isSkinnedMesh) { o.material = material; o.frustumCulled = false; }
      if (o.isBone) bones[o.name] = o;
    });
    const rest = Object.fromEntries(Object.entries(bones).map(([n, b]) => [n, b.position.clone()]));
    /** use: { drives: { structure: weight }, … } or groups: { drives: [group], … } */
    const paint = (use, groups) => {
      for (let c = 0; c < meta.palette.cells; c++) paintCell(c, BASE);
      for (const role of ['holds', 'assists', 'drives']) { // the stronger role is painted last and wins
        let structures = use?.[role] ? Object.keys(use[role]) : [];
        for (const g of groups?.[role] || []) structures = structures.concat(meta.groups[g] || []);
        for (const s of structures) for (const cell of meta.cells[s] || []) paintCell(cell, ROLE_COLORS[role]);
      }
      palette.needsUpdate = true;
    };
    return { root: gltf.scene, bones, rest, meta, paint };
  })());
}

function loadClip(sex, name) {
  const key = `${sex}/${name}`;
  if (!clips.has(key)) {
    clips.set(key, (async () => {
      const res = await fetch(`/rig/${sex}/${name}.deflate`);
      if (!res.ok) throw new Error(`clip ${name}: ${res.status}`);
      // raw DEFLATE of JSON: per joint a quaternion for every frame, and the root's translation
      return new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).json();
    })());
  }
  return clips.get(key);
}

function buildProps(list) {
  const g = new THREE.Group();
  for (const p of list || []) {
    const f = FINISH[p.finish];
    if (!f) continue;
    let geo;
    if (p.kind === 'cylinder') {
      geo = new THREE.CylinderGeometry(p.radius, p.radius, p.length, 20);
      if (p.axis === 'x') geo.rotateZ(Math.PI / 2);
      else if (p.axis === 'z') geo.rotateX(Math.PI / 2);
    } else if (p.kind === 'box') geo = new THREE.BoxGeometry(...p.size);
    else continue;
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(f));
    m.position.fromArray(p.at);
    g.add(m);
  }
  return g;
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
function pose(figure, clip, time) {
  const at = THREE.MathUtils.clamp(time, 0, clip.duration) * clip.fps;
  const frame = Math.min(Math.floor(at), clip.frames - 1), next = Math.min(frame + 1, clip.frames - 1), t = at - frame;
  for (const name in figure.bones) {
    const b = figure.bones[name], q = clip.rotations[name];
    if (q) b.quaternion.slerpQuaternions(qa.fromArray(q[frame]), qb.fromArray(q[next]), t);
    else b.quaternion.identity();
  }
  const a = clip.rootTranslation[frame], c = clip.rootTranslation[next], root = figure.bones.root;
  if (root) root.position.copy(figure.rest.root).add(new THREE.Vector3(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t));
}

function frameCamera(figure, clip) {
  const box = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i <= 8; i++) {
    pose(figure, clip, (clip.duration * i) / 8);
    figure.root.updateMatrixWorld(true);
    for (const n in figure.bones) box.expandByPoint(figure.bones[n].getWorldPosition(v));
  }
  box.expandByScalar(0.1);
  box.min.y = Math.max(box.min.y, 0);
  const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
  // look across the figure's shorter side, a little from the front and from above
  let az = (size.x > size.z * 1.15 ? 0 : Math.PI / 2) + 0.5;
  // never from behind a wall: from the side, a little towards the open end
  const wall = (figure.meta.setups[figure.meta.clips[clip.name]?.setup] || []).find((q) => q.kind === 'box' && q.size[1] > 1.5);
  if (wall) az = Math.PI / 2 + (wall.at[2] > centre.z ? 0.5 : -0.5);
  const dir = new THREE.Vector3(Math.sin(az), 0.2, Math.cos(az)).normalize();
  // far enough that every corner of the box is inside the picture
  const right = new THREE.Vector3(dir.z, 0, -dir.x).normalize(), up = new THREE.Vector3().crossVectors(dir, right).normalize();
  const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), th = tv * camera.aspect;
  let dist = 0;
  for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(centre);
    dist = Math.max(dist, Math.abs(v.dot(right)) / th + v.dot(dir), Math.abs(v.dot(up)) / tv + v.dot(dir));
  }
  camera.position.copy(centre).addScaledVector(dir, dist * 1.04);
  camera.lookAt(centre);
}

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return false;
  const pr = renderer.getPixelRatio();
  if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (current) frameCamera(current.figure, current.clip);
  }
  return true;
}

/** Shows `clipName` done by the figure of `sex` on `el` (a canvas). Resolves once it plays. */
export async function showDemo(el, sex, clipName) {
  if (!renderer || canvas !== el) {
    renderer?.dispose();
    init(el);
  }
  const mine = ++token;
  const [figure, clip] = await Promise.all([loadFigure(sex), loadClip(sex, clipName)]);
  if (mine !== token) return false;
  if (current) scene.remove(current.figure.root, current.props);
  const info = figure.meta.clips[clipName] || {};
  figure.paint(info.use, info.groups);
  const props = buildProps(figure.meta.setups[info.setup]);
  scene.add(figure.root, props);
  current = { figure, clip, props, time: 0 };
  playing = true;
  resize();
  frameCamera(figure, clip);
  return true;
}

export function stopDemo() {
  token++;
  if (current) scene.remove(current.figure.root, current.props);
  current = null;
}
export const setDemoPlaying = (on) => { playing = on; };
export const setDemoSpeed = (k) => { speed = k; };
export const demoState = () => ({ playing, speed, active: !!current, time: current?.time ?? 0, duration: current?.clip.duration ?? 0 });

/** Call every frame. */
export function updateDemo(dt) {
  if (!current || !canvas.isConnected || !resize()) return;
  const { figure, clip } = current;
  if (playing) {
    current.time += dt * speed;
    const rest = clip.loop ? 0 : 0.9; // a movement that ends stays there a moment, then starts again
    if (current.time > clip.duration + rest) current.time = 0;
  }
  pose(figure, clip, current.time);
  renderer.render(scene, camera);
}
