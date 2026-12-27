import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BODIES } from './bodies.js';
import { GROUP_BY_ID, groupOf, parseName, partOf } from './groups.js';
import { bodyUniforms, colourParts, lightGroups, lightPart, loadBody, setBodyTone, withBodyIdle } from './body.js';
import { buildFitted, decodeFit, UNDER } from './fitted.js';
import { exercisesFor, muscleOf } from './muscles.js';
import { SHOWN } from './shown.js';
import { loopAt, vPose, warmupAt } from './warmup.js';
import { equipmentLabel, groupsOf, listFor, loadExercises, weightsFor } from './workouts.js';
import { ROLE_COLORS, demoState, setDemoPlaying, setDemoSpeed, showDemo, stopDemo, updateDemo } from './demo.js';

const $ = (id) => document.getElementById(id);
const HEIGHT = 1.75; // metres, the male figure
const FEMALE_SCALE = 0.94;
const FOV = 35;

// ---------------------------------------------------------------- renderer
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0d12);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.4;

const camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 50);
camera.position.set(0, 1.0, 4.2);

const key = new THREE.DirectionalLight(0xfff1e6, 1.9);
const fill = new THREE.DirectionalLight(0xa9c4ff, 0.5);
const rim = new THREE.DirectionalLight(0xffffff, 1.3);
// Lights ride on the camera so a muscle is lit the same from every side.
key.position.set(-1.4, 1.8, 2.2);
fill.position.set(2.2, 0.2, 1.4);
rim.position.set(0.6, 1.6, -2.6);
camera.add(key, fill, rim, key.target, fill.target, rim.target);
const kick = new THREE.DirectionalLight(0xbfd4ff, 0); // second edge light, Body view only
camera.add(kick, kick.target);
const sky = new THREE.HemisphereLight(0xffffff, 0x1a1410, 0.25);
scene.add(camera, sky);
// The anatomy view is lit evenly so every structure reads. The gym body is lit from the side and from behind,
// with little fill: light that rakes across the surface is what shows the cut of a muscle.
const RIGS = {
  muscles: { key: [-1.4, 1.8, 2.2, 1.9, 0xfff1e6], fill: [2.2, 0.2, 1.4, 0.5, 0xa9c4ff], rim: [0.6, 1.6, -2.6, 1.3, 0xffffff], kick: [-2, 1, -2, 0, 0xffffff], sky: 0.25 },
  // gym mood: a warm lamp from the front left, an amber edge from behind on one side, a cold one on the other
  body: { key: [-2.7, 2.3, 1.15, 3.1, 0xffe8d0], fill: [2.4, -0.3, 1.6, 0.3, 0x9db8ff], rim: [2.6, 1.5, -1.9, 3.0, 0xffa25e], kick: [-2.4, 0.6, -2.3, 2.3, 0x6f9dff], sky: 0.07 },
};
// The stage of the Body view: a dark backdrop that is lighter behind the figure, and a pool of warm light
// on the floor with the figure's shadow in it.
function paint(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const backdrop = paint(512, (g, n) => {
  const r = g.createRadialGradient(n / 2, n * 0.42, 0, n / 2, n * 0.42, n * 0.75);
  r.addColorStop(0, '#2b2f38'); r.addColorStop(0.45, '#15171c'); r.addColorStop(1, '#050608');
  g.fillStyle = r; g.fillRect(0, 0, n, n);
});
const flat = new THREE.Color(0x0a0d12);
const stage = new THREE.Mesh(
  new THREE.CircleGeometry(2.2, 64),
  new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    map: paint(512, (g, n) => {
      const h = n / 2;
      let r = g.createRadialGradient(h, h, 0, h, h, h);
      r.addColorStop(0, 'rgba(255,176,120,0.30)'); r.addColorStop(0.35, 'rgba(255,150,90,0.12)'); r.addColorStop(1, 'rgba(255,140,80,0)');
      g.fillStyle = r; g.fillRect(0, 0, n, n);
      r = g.createRadialGradient(h, h, 0, h, h, h * 0.2);
      r.addColorStop(0, 'rgba(0,0,0,0.75)'); r.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.translate(h, h); g.scale(1.6, 1); g.translate(-h, -h); g.fillStyle = r; g.fillRect(0, 0, n, n); g.restore();
    }),
  }),
);
stage.rotation.x = -Math.PI / 2;
stage.position.y = 0.002;
stage.renderOrder = -1;
scene.add(stage);
function applyRig(name) {
  const R = RIGS[name], L = { key, fill, rim, kick };
  for (const k in L) { L[k].position.set(R[k][0], R[k][1], R[k][2]); L[k].intensity = R[k][3]; L[k].color.set(R[k][4]); }
  sky.intensity = R.sky;
}

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.22;
controls.maxDistance = 6.5;
controls.zoomSpeed = 0.9;
controls.target.set(0, 0.9, 0);

// ---------------------------------------------------------------- idle motion (vertex shader)
// The model has no skeleton to animate, so breathing and the small head movement are done on the
// world position of every vertex: a few millimetres, so clicks still land where the eye sees them.
const idle = {
  uTime: { value: 0 },
  uIdle: { value: 1 },
  uChest: { value: new THREE.Vector4(1.1, 1.42, -0.02, 0.17) }, // y0, y1, pivot z, half width
  uNeck: { value: new THREE.Vector4(1.47, 1.58, 0.0, 0.1) }, // y0, y1, pivot z, half width
  uArm: { value: new THREE.Vector4(0.2, 0.24, 0.94, 1.12) }, // where the arm begins beside ribs, beside hips; the heights between which that changes
  uShoulder: { value: new THREE.Vector2(1.42, 0.0) }, // pivot y, z
  uElbow: { value: new THREE.Vector2(1.1, 0.0) }, // pivot y, z
};
const IDLE_GLSL = /* glsl */ `
uniform float uTime; uniform float uIdle; uniform vec4 uChest; uniform vec4 uNeck; uniform vec4 uArm; uniform vec2 uShoulder; uniform vec2 uElbow;
vec3 idleDeform(vec3 p) {
  // arms: a loose swing from the shoulder and a slow bend of the elbow, each side in its own time,
  // like someone shaking out between sets
  float side = p.x < 0.0 ? -1.0 : 1.0;
  float ax = abs(p.x);
  float armFrom = mix(uArm.y, uArm.x, smoothstep(uArm.z, uArm.w, p.y));
  float aw = smoothstep(armFrom * 0.92, armFrom * 1.08, ax) * (1.0 - smoothstep(uShoulder.x - 0.04, uShoulder.x + 0.05, p.y)) * uIdle;
  float ph = uTime * 0.85 + side * 0.9;
  float bend = -(0.11 + 0.11 * sin(ph + 1.1)) * aw * (1.0 - smoothstep(uElbow.x - 0.035, uElbow.x + 0.035, p.y));
  vec2 a = vec2(p.y - uElbow.x, p.z - uElbow.y);
  float ca = cos(bend), sa = sin(bend);
  a = vec2(ca * a.x - sa * a.y, sa * a.x + ca * a.y);
  p.y = uElbow.x + a.x; p.z = uElbow.y + a.y;
  float swing = 0.055 * sin(ph) * aw;
  a = vec2(p.y - uShoulder.x, p.z - uShoulder.y);
  ca = cos(swing); sa = sin(swing);
  a = vec2(ca * a.x - sa * a.y, sa * a.x + ca * a.y);
  p.y = uShoulder.x + a.x; p.z = uShoulder.y + a.y;

  float e = 0.5 + 0.5 * sin(uTime * 1.5);
  // breathing: the ribcage widens forward, the shoulders and head ride up a little
  float wy = smoothstep(uChest.x - 0.14, uChest.x + 0.05, p.y) * (1.0 - smoothstep(uChest.y, uChest.y + 0.09, p.y));
  float wx = 1.0 - smoothstep(uChest.w * 0.85, uChest.w * 1.25, abs(p.x));
  float w = wy * wx * uIdle;
  p.z = uChest.z + (p.z - uChest.z) * (1.0 + 0.040 * e * w);
  p.x *= 1.0 + 0.012 * e * w;
  p.y += 0.0045 * e * smoothstep(uChest.x - 0.05, uChest.y, p.y) * uIdle;
  // head and neck: slow look left/right and a slight nod
  float inNeck = 1.0 - smoothstep(uNeck.y - 0.05, uNeck.y + 0.01, p.y);
  float hw = smoothstep(uNeck.x, uNeck.y, p.y) * (1.0 - inNeck * smoothstep(uNeck.w, uNeck.w * 1.6, abs(p.x))) * uIdle;
  float yaw = (0.11 * sin(uTime * 0.37) + 0.05 * sin(uTime * 0.83 + 1.3)) * hw;
  float pitch = 0.035 * sin(uTime * 0.51 + 0.7) * hw;
  vec2 q = p.xz - vec2(0.0, uNeck.z);
  float c = cos(yaw), s = sin(yaw);
  p.xz = vec2(c * q.x + s * q.y, -s * q.x + c * q.y) + vec2(0.0, uNeck.z);
  vec2 r = vec2(p.y - uNeck.x, p.z - uNeck.z);
  c = cos(pitch); s = sin(pitch);
  r = vec2(c * r.x - s * r.y, s * r.x + c * r.y);
  p.y = uNeck.x + r.x; p.z = uNeck.z + r.y;
  // the whole body shifts its weight very slightly
  p.x += 0.0035 * sin(uTime * 0.6) * p.y * uIdle;
  return p;
}`;
function withIdle(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, idle);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${IDLE_GLSL}`)
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4( transformed, 1.0 );
         vec4 idleWorld = modelMatrix * mvPosition;
         idleWorld.xyz = idleDeform( idleWorld.xyz );
         mvPosition = viewMatrix * idleWorld;
         gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  return material;
}

// ---------------------------------------------------------------- materials
const mat = (color, roughness, extra = {}) => withIdle(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra }));
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });
// The chosen structure also glows faintly through whatever covers it, so a deep muscle can be found.
const GLOW = withIdle(new THREE.MeshBasicMaterial({ color: 0xffc04a, transparent: true, opacity: 0.2, depthTest: false, depthWrite: false }));
const glows = [];
const KINDS = {
  muscle: { label: 'Muscle', base: mat(0xb03b25, 0.44), on: mat(0xdf9a22, 0.42) },
  tendon: { label: 'Tendon', base: mat(0xbfa695, 0.5), on: mat(0xecc56a, 0.45) },
  ligament: { label: 'Ligament', base: mat(0xb3ab9c, 0.6), on: mat(0xecc56a, 0.45) },
  cartilage: { label: 'Cartilage', base: mat(0x9fb0ba, 0.5), on: mat(0xecc56a, 0.45) },
  bone: { label: 'Bone', base: mat(0xc4b9a2, 0.62), on: mat(0xe2aa3c, 0.5) },
  teeth: { label: 'Tooth', base: mat(0xd8d3c6, 0.3), on: mat(0xe2aa3c, 0.4) },
};
// Two looks: "clay" is a grey sculpt with the chosen muscle in orange, "color" is the anatomy atlas look.
const LOOKS = {
  clay: {
    background: 0x151517, exposure: 1.08, env: 0.5, glow: 0xff7a3c,
    muscle: [0x8b8e93, 0xf2622a], tendon: [0x9c9fa3, 0xf79a63], ligament: [0x9c9fa3, 0xf79a63],
    cartilage: [0x95989c, 0xf79a63], bone: [0xa9abae, 0xf2853f], teeth: [0xb9babc, 0xf2853f],
  },
  color: {
    background: 0x0a0d12, exposure: 1.0, env: 0.4, glow: 0xffc04a,
    muscle: [0xb03b25, 0xdf9a22], tendon: [0xbfa695, 0xecc56a], ligament: [0xb3ab9c, 0xecc56a],
    cartilage: [0x9fb0ba, 0xecc56a], bone: [0xc4b9a2, 0xe2aa3c], teeth: [0xd8d3c6, 0xe2aa3c],
  },
};
let look = localStorage.getItem('h3d-look') === 'color' ? 'color' : 'clay';
let view = 'body'; // 'body': the sculpted gym body, 'muscles': every muscle and bone (Z-Anatomy)
function applyLook() {
  const L = LOOKS[view === 'body' ? 'clay' : look];
  scene.background = view === 'body' ? backdrop : flat.set(L.background);
  stage.visible = view === 'body';
  renderer.toneMappingExposure = view === 'body' ? 0.98 : L.exposure;
  scene.environmentIntensity = view === 'body' ? 0.12 : L.env;
  applyRig(view === 'body' ? 'body' : 'muscles');
  for (const k in KINDS) {
    KINDS[k].base.color.set(L[k][0]);
    KINDS[k].on.color.set(L[k][1]);
  }
  GLOW.color.set(L.glow);
  document.documentElement.dataset.look = view === 'body' ? 'clay' : look;
  $('btn-look').textContent = look === 'clay' ? 'Look: Clay' : 'Look: Color';
}
const MATERIAL_KIND = {
  'Internal rotator': 'muscle', Trapezius: 'muscle', Diaphragm: 'muscle',
  Tendon: 'tendon', Ligament: 'ligament', 'Articular capsule': 'ligament', Cartilage: 'cartilage',
  Fascia: null, Bursa: null, // sheets and sacs that would cover the muscles
};

// ---------------------------------------------------------------- model state
const root = new THREE.Group();
scene.add(root);
const records = []; // one per drawn mesh
const structures = new Map(); // key -> { key, title, side, kind, system, parts:Set, records:[] }
let definitions = {};
let loaded = false;
let sex = 'male';
let selected = null; // structure
let selectedPart = null; // part name, or null for the whole structure
let isolated = false;
const show = { muscular: true, skeletal: true };
let pickables = [];
root.visible = false;

// The "Body" view and the workouts
const bodies = {}; // sex -> promise of the loaded sculpt
let body = null; // the one shown
let ready = false; // the current view can be clicked
let selGroup = null, selSide = 0; // chosen muscle group in the Body view, and on which side it was clicked
let hoverGroup = null;
let place = localStorage.getItem('h3d-place') === 'gym' ? 'gym' : 'home';
let exercises = null; // the list, once loaded
let exercise = null; // the one that is open
let listLimit = 30;
const figureHeight = () => (view === 'body' ? BODIES[sex].height : HEIGHT * (sex === 'female' ? FEMALE_SCALE : 1));

function addSystem(gltfScene, system) {
  root.add(gltfScene);
  gltfScene.traverse((o) => {
    if (!o.isMesh) return;
    const raw = o.userData.za_name || o.userData.name || o.parent?.userData.za_name || o.parent?.userData.name || o.name;
    const matName = o.material?.name || '';
    let kind;
    if (system === 'skeletal') kind = /teeth|dentine/i.test(matName) ? 'teeth' : /cartilage/i.test(matName) ? 'cartilage' : 'bone';
    else kind = matName in MATERIAL_KIND ? MATERIAL_KIND[matName] : 'muscle';
    o.frustumCulled = false; // the idle motion moves vertices on the GPU
    if (!kind) {
      o.material = HIDDEN;
      return;
    }
    const { side, part, group } = parseName(raw);
    const keyName = `${system}|${group}|${side}`;
    let s = structures.get(keyName);
    if (!s) structures.set(keyName, (s = { key: keyName, title: group, side, kind, system, parts: new Set(), records: [] }));
    if (kind === 'muscle') s.kind = 'muscle';
    s.parts.add(part);
    const rec = { mesh: o, kind, part, structure: s, peeled: false, male: o.geometry, female: null };
    o.userData.rec = rec;
    s.records.push(rec);
    records.push(rec);
  });
}

// Scale to a known height, stand on the floor, face +Z.
function normalise() {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const s = HEIGHT / size.y;
  const c = box.getCenter(new THREE.Vector3());
  root.scale.setScalar(s);
  root.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  root.updateMatrixWorld(true);
  const nose = structureBox(findStructure(/^(Nasalis|Nasal bone|Procerus)/i));
  if (nose && nose.getCenter(new THREE.Vector3()).z < 0) {
    root.rotation.y = Math.PI;
    root.position.x *= -1;
    root.position.z *= -1;
    root.updateMatrixWorld(true);
  }
}

function findStructure(re, side) {
  for (const s of structures.values()) if (re.test(s.title) && (!side || s.side === side)) return s;
  return null;
}

const _box = new THREE.Box3();
function structureBox(s, part = null) {
  if (!s) return null;
  const box = new THREE.Box3();
  for (const r of s.records) {
    if (part && r.part !== part) continue;
    const g = r.mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    box.union(_box.copy(g.boundingBox).applyMatrix4(r.mesh.matrixWorld));
  }
  return box.isEmpty() ? null : box;
}

// Where the chest and the neck are, read from the model itself, for the idle motion.
function measureLandmarks() {
  root.updateMatrixWorld(true);
  const pec = structureBox(findStructure(/^Pectoralis major/i));
  const scm = structureBox(findStructure(/^Sternocleidomastoid/i));
  const h = HEIGHT * (sex === 'female' ? FEMALE_SCALE : 1);
  if (pec) {
    const c = pec.getCenter(new THREE.Vector3());
    idle.uChest.value.set(pec.min.y, pec.max.y, c.z - 0.1 * (h / HEIGHT), Math.max(Math.abs(pec.min.x), Math.abs(pec.max.x)) * 0.8);
  } else idle.uChest.value.set(0.66 * h, 0.82 * h, -0.02, 0.17);
  if (scm) {
    const c = scm.getCenter(new THREE.Vector3());
    idle.uNeck.value.set(scm.min.y + 0.01, scm.max.y, c.z - 0.02, 0.075 * (h / HEIGHT));
  } else idle.uNeck.value.set(0.84 * h, 0.9 * h, 0, 0.075);
  const k = sex === 'female' ? 0.9 * FEMALE_SCALE : 1;
  idle.uArm.value.set(armStart * k, handStart * k, 0.54 * h, 0.64 * h);
  const hum = structureBox(findStructure(/^Humerus/i));
  if (hum) {
    const c = hum.getCenter(new THREE.Vector3());
    idle.uShoulder.value.set(hum.max.y - 0.03, c.z);
    idle.uElbow.value.set(hum.min.y + 0.02, c.z);
  }
}

// ---------------------------------------------------------------- female body
// No open, complete female muscle model exists; this reshapes the same anatomy: narrower shoulders
// and waist, wider hips, slimmer overall. Heights are fractions of the figure's height.
const PROFILE = [
  // [height, width, depth]
  [0.0, 0.96, 0.96], [0.28, 0.97, 0.97], [0.43, 1.03, 1.02], [0.535, 1.06, 1.05],
  [0.64, 0.9, 0.92], [0.74, 0.91, 0.94], [0.83, 0.9, 0.95], [0.885, 0.9, 0.9], [0.94, 0.96, 0.96], [1.0, 0.96, 0.96],
];
function profileAt(t) {
  for (let i = 1; i < PROFILE.length; i++) {
    if (t <= PROFILE[i][0]) {
      const a = PROFILE[i - 1], b = PROFILE[i];
      let u = (t - a[0]) / (b[0] - a[0]);
      u = u * u * (3 - 2 * u);
      return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    }
  }
  return [0.96, 0.96];
}
let armStart = 0.2; // metres from the midline where the hanging arm begins beside the ribs (measured from the model)
let handStart = 0.24; // the same beside the hips, where the hand hangs
let armTop = 0.82; // fraction of height: above this the "arm" rule no longer applies (shoulders, head)
function buildFemale() {
  // done in world space, with the figure at its male size and place
  root.scale.setScalar(baseScale);
  root.position.copy(basePos);
  root.updateMatrixWorld(true);
  const back = new THREE.Matrix4(), v = new THREE.Vector3();
  for (const r of records) {
    const world = r.mesh.matrixWorld;
    back.copy(world).invert();
    const src = r.male.attributes.position;
    const out = new Float32Array(src.count * 3);
    for (let i = 0; i < src.count; i++) {
      v.fromBufferAttribute(src, i).applyMatrix4(world);
      const t = THREE.MathUtils.clamp(v.y / HEIGHT, 0, 1);
      const [sx, sz] = profileAt(t);
      const ax = Math.abs(v.x);
      // Beyond the trunk the arms hang: move them in with the shoulders instead of bending them.
      const start = THREE.MathUtils.lerp(handStart, armStart, THREE.MathUtils.smoothstep(t, 0.54, 0.64));
      const armW = THREE.MathUtils.smoothstep(ax, start * 0.9, start * 1.1)
        * THREE.MathUtils.smoothstep(t, 0.3, 0.37) * (1 - THREE.MathUtils.smoothstep(t, armTop - 0.05, armTop + 0.02));
      v.x = Math.sign(v.x) * THREE.MathUtils.lerp(ax * sx, ax - armStart * 0.1, armW);
      v.z *= THREE.MathUtils.lerp(sz, 0.95, armW);
      v.applyMatrix4(back);
      out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(r.male.index);
    for (const name in r.male.attributes) if (name !== 'position') g.setAttribute(name, r.male.attributes[name]);
    g.setAttribute('position', new THREE.BufferAttribute(out, 3));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    r.female = g;
  }
}

let baseScale = 1, basePos = new THREE.Vector3();
/** The world matrix of every record with the figure at its male size and place (what the fit is made from). */
function fitBase() {
  const s = root.scale.x, p = root.position.clone();
  root.scale.setScalar(baseScale); root.position.copy(basePos); root.updateMatrixWorld(true);
  const out = records.map((r) => r.mesh.matrixWorld.clone());
  root.scale.setScalar(s); root.position.copy(p); root.updateMatrixWorld(true);
  return out;
}
function applySex() {
  const female = sex === 'female';
  if (female && !records[0].female) buildFemale();
  for (const r of records) r.mesh.geometry = female ? r.female : r.male;
  const k = female ? FEMALE_SCALE : 1;
  root.scale.setScalar(baseScale * k);
  root.position.set(basePos.x * k, basePos.y * k, basePos.z * k);
  root.updateMatrixWorld(true);
  measureLandmarks();
  $('sex-label').textContent = female ? 'Female' : 'Male';
}

// ---------------------------------------------------------------- muscles under the skin (Body view)
// The anatomy fitted inside each body (src/fit.js, baked to models/new/<sex>.fit.bin). It is a group of its own
// in the scene: not part of `root`, `records` or the picking of the Muscles view, and not a child of the body
// (whose picking draws the body with its children). It is loaded when the skin is first faded.
const fits = {}; // sex -> promise of the group (null if it could not be made)
let skinAlpha = 1;
// The look of the muscles under the skin (not that of the Muscles view, which has LOOKS): the flesh of an anatomy
// plate rather than raw red, with tendons and sheets of fascia in a pinkish beige of the same family. The model
// has no textures: the fibres are sculpted, and it is the shading that shows them.
const FIT_LOOK = {
  muscle: 0xaa6858, tendon: 0xc08f7c, roughness: 0.6, // (tendon: pale flesh, not bone-white - white ends beside coloured bellies read as broken pieces)
  edge: 0x6a2c24, edgeWidth: 0.8, // form: a surface that turns away from the eye goes towards `edge` (as a colour it is multiplied by)
  glow: 0x3a1610, // a floor under the shadows: flesh is never black
};
const fitLook = {
  uMuscle: { value: new THREE.Color(FIT_LOOK.muscle) }, uTendon: { value: new THREE.Color(FIT_LOOK.tendon) },
  uEdge: { value: new THREE.Color(FIT_LOOK.edge) }, uEdgeWidth: { value: FIT_LOOK.edgeWidth },
  uSweep: { value: new THREE.Vector2(-1, 0) }, // the light that runs along the lit muscles: where it is, 0..1 along each piece, and how bright
  uPuff: { value: 0 }, // how far a belly swells into the gaps round it, metres (as far as the room under the skin allows). Off: along the crumpled normals of the pieces a swell came out rough
  uRev: bodyUniforms.uRev, // the skin opening from the tapped point (body.js): a piece rises into place as its front passes
  uFitUnit: { value: 1 }, // units of the pieces in a metre
  uFlex: { value: new THREE.Vector2(0, 0) }, // x: how tensed the lit muscles are, 0..1 (they swell and brighten); y: the swell at 1, in the units of the pieces
};
/**
 * The material of the fitted pieces, one for all of them (the colour is per vertex: aTone, fitted.js). It leaves out
 * what lies under skin that stays solid (aUnder): face, hand, foot.
 */
function fittedLook(m) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, fitLook);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aUnder; attribute float aTone; attribute vec4 aTint; attribute float aRoom; attribute float aEdge; uniform float uFitUnit; uniform vec4 uRev; uniform vec2 uFlex; uniform float uPuff; varying float vUnder; varying float vTone; varying vec4 vTint; varying float fitOpen;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUnder = aUnder; vTone = aTone; vTint = aTint;\n// a belly swells a little into the gaps round it (the figure the pieces come from is slim; a gym body has them packed), never past the skin: at most the room under it less half a millimetre\ntransformed += normalize(objectNormal) * (min(uPuff * (1.0 - aTone), max(aRoom * 0.0255 - 0.0005, 0.0)) + uFlex.x * uFlex.y * (1.0 - aTone));\n// the open edge of a piece (frayed by the fit) sinks under the painted body behind it, a tendon a little under the bellies beside it: their ragged borders are hidden by flesh of the same colour\ntransformed -= normalize(objectNormal) * uFitUnit * (0.004 * (1.0 - aEdge) * (1.0 - aEdge) + 0.0012 * aTone);\n// the skin opening from the tapped point: ahead of its front a piece lies a centimetre deeper, and rises into place as it passes\nfitOpen = smoothstep(uRev.w - 0.1, uRev.w - 0.01, distance((modelMatrix * vec4(transformed, 1.0)).xyz, uRev.xyz));\ntransformed -= normalize(objectNormal) * uFitUnit * 0.01 * fitOpen;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUnder; varying float vTone; varying vec4 vTint; varying float fitOpen; uniform vec2 uFlex; uniform vec2 uSweep; uniform vec3 uMuscle; uniform vec3 uTendon; uniform vec3 uEdge; uniform float uEdgeWidth;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n  if (vUnder < ${UNDER.toFixed(3)} || fitOpen > 0.97) discard; // (and ahead of the skin's opening front: not there yet)`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = mix(vTint.r + vTint.g + vTint.b > 0.0 ? vTint.rgb : uMuscle, uTendon, vTone * 0.55);' /* aTint: the colour of its muscle while its group is lit (showInside); a piece without it is flesh-coloured */)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * ((0.1 + 0.38 * uFlex.x) * (1.0 - vTone));\n  float fitRun = (vTint.a - uSweep.x) / 0.085;\n  totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0), 0.15) * (uSweep.y * exp(-fitRun * fitRun) * (1.0 - vTone)); /* the light that runs along the muscle */')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  float fitFace = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  normal = normalize(mix(normal, normalize(vViewPosition), 0.3)); // a wrap of the light: living tissue, not chipped stone
  diffuseColor.rgb *= mix(uEdge / max(uMuscle, vec3(0.001)), vec3(1.0), smoothstep(0.0, uEdgeWidth, fitFace));`);
  };
  m.customProgramCacheKey = () => 'h3d-fitted';
  return m;
}
function makeFitted(which, buf, b) {
  const base = fitBase(), pieces = [];
  const material = withBodyIdle(fittedLook(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: FIT_LOOK.roughness, metalness: 0, emissive: FIT_LOOK.glow })), b.uniforms);
  records.forEach((r, m) => {
    if (r.structure.system !== 'muscular') return;
    pieces.push({ name: r.mesh.name, kind: r.kind, index: r.male.index, count: r.male.attributes.position.count, mirrored: base[m].determinant() < 0, material, data: { rec: r } });
  });
  const fitData = decodeFit(buf);
  const g = buildFitted(fitData, pieces, b.fadeAt);
  g.userData.size = fitData.size; fitLook.uFitUnit.value = 1 / fitData.size;
  g.userData.swell = 0.0012 / fitData.size; // 1.2 mm (more and they come through the skin in specks), in the units of the pieces
  g.name = `fit-${which}`;
  g.userData.material = material;
  // the same look drawn over whatever is before it: for a muscle of the lit group that lies under another of them
  // (rhomboid under trapezius), which would otherwise be named and never seen
  g.userData.through = withBodyIdle(fittedLook(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: FIT_LOOK.roughness, metalness: 0, emissive: FIT_LOOK.glow, depthTest: false, depthWrite: false, transparent: true, opacity: 0.62 })), b.uniforms); // (not solid: it lies under what it is drawn through)

  g.visible = false;
  scene.add(g);
  return g;
}
async function loadFitted(which) {
  const [buf, b] = await Promise.all([
    fetch(`/models/new/${which}.fit.bin`).then((r) => { if (!r.ok) throw new Error(`no fitted anatomy for the ${which} body`); return r.arrayBuffer(); }),
    bodies[which],
    (loading ||= loadAll()),
  ]);
  return makeFitted(which, buf, b);
}
const fitThere = {}; // sex -> the group, once it is loaded
// The slider no longer fades the skin over these pieces: it turns the skin itself into the muscle look (body.js:
// uMuscle, painted from models/new/<sex>.paint.bin). The fitted pieces are the source of that paint (tools/paint-dev.js)
// and are only loaded and drawn for comparison, after __h3d.fittedDebug(true).
let fitDebug = false;
// What is lit on the body is a window in the skin: under it the real anatomy pieces of the lit groups are drawn, in
// the colour of the group, and the skin over them is see-through. Until the pieces are loaded the skin is painted instead.
let insideOn = false, litNow = {};
/** The colours of the muscles of the chosen group, by title: shades around the colour of the group, well apart. */
let muscleTints = new Map();
const coveredOf = new Map();
let throughTitles = new Set(); // muscles of the lit group that lie under another of them: drawn through it
function tintsFor(id, titles, parts = false) {
  const base = new THREE.Color(GROUP_COLOUR[id] || 0xff5a36).getHSL({}), out = new Map();
  // hue, lightness: far enough apart to be told from one another under the skin. The parts of one muscle (upper,
  // mid, lower chest) touch along their whole length, so theirs are further apart still.
  const steps = parts ? [[0.1, 0.06], [0, 0], [-0.09, -0.06], [0.18, 0.1]] : [[0, 0], [0.075, 0.08], [-0.07, -0.08], [0.14, 0.12]];
  if (id === 'abs') steps.splice(0, 4, ...(parts ? [[0.025, 0.1], [0, -0.02], [-0.03, -0.1], [0.04, 0.14]] : [[0, 0], [0.03, 0.1], [-0.03, -0.09], [0.04, 0.15]])); // the abs: all reds (asked for), told apart by lightness
  titles.forEach((t, i) => { const [h, l] = steps[i % steps.length]; out.set(t, new THREE.Color().setHSL((base.h + h + 1) % 1, Math.min(Math.max(base.s, 0.55), 0.68), THREE.MathUtils.clamp(base.l + l, 0.36, 0.58))); });
  return out;
}
const pieceGroup = new Map(), tmpTint = new THREE.Color(), tmpTint2 = new THREE.Color();
/** One colour on every vertex of a fitted piece (one material draws them all, so the colour is in the geometry). */
function paintPiece(m, c) {
  const hex = c.getHex();
  if (m.userData.tintHex === hex) return;
  m.userData.tintHex = hex;
  const geo = m.geometry, n = geo.attributes.position.count;
  let a = geo.attributes.aTint;
  if (!a) {
    geo.setAttribute('aTint', (a = new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true)));
    // the fourth: how far along the piece each vertex lies, 0..1, for the light that runs through it (its long axis:
    // the direction in which its points are spread most, found from a sample of them)
    const P = geo.attributes.position, v = new THREE.Vector3(), mean = new THREE.Vector3(), step = Math.max(1, Math.floor(n / 400)), pts = [];
    for (let i = 0; i < n; i += step) { pts.push(v.fromBufferAttribute(P, i).clone()); mean.add(v); }
    mean.divideScalar(pts.length);
    const axis = new THREE.Vector3(0.3, 1, 0.2).normalize(), acc = new THREE.Vector3();
    for (let it = 0; it < 14; it++) { acc.set(0, 0, 0); for (const q of pts) { v.copy(q).sub(mean); acc.addScaledVector(v, v.dot(axis)); } if (acc.lengthSq() > 0) axis.copy(acc).normalize(); }
    if (axis.y < 0) axis.negate(); // from the top down
    let lo = Infinity, hi = -Infinity; const t = new Float32Array(n);
    for (let i = 0; i < n; i++) { t[i] = v.fromBufferAttribute(P, i).sub(mean).dot(axis); if (t[i] < lo) lo = t[i]; if (t[i] > hi) hi = t[i]; }
    for (let i = 0; i < n; i++) a.array[i * 4 + 3] = Math.round(255 * (1 - (t[i] - lo) / Math.max(hi - lo, 1e-9)));
  }
  const r = Math.max(1, Math.round(c.r * 255)), g = Math.round(c.g * 255), b = Math.round(c.b * 255);
  for (let i = 0, d = a.array; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; }
  a.needsUpdate = true;
}
/**
 * A piece of a group trained in parts (upper, mid, lower chest) in the colours of those parts, vertex by vertex: each
 * vertex takes the part of the skin nearest it, blended across the borders as the skin's bands are. With one part
 * picked, that part is in its colour and the rest of the piece is dim. base: the flesh the colours are laid over.
 */
const partTmp = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
function paintParts(m, shown, pick, base, k, mul = 1) {
  const id = shown.id, parts = shown.parts, borders = parts.slice(1).map((q) => q.range[0]);
  const cols = parts.map((q, i) => partTmp[i].copy(base).lerp(muscleTints.get(`${id}/${q.id}`) || base, k));
  const at = pick ? parts.findIndex((q) => q.id === pick) : -1, hex = `${id}|${pick}|${mul}|${cols.map((c) => c.getHexString()).join()}`;
  if (m.userData.tintHex === hex) return;
  paintPiece(m, base); // makes the attribute (and its fourth, the place along the piece)
  m.userData.tintHex = hex;
  let pm = m.userData.partM;
  if (!pm || pm.id !== id) {
    const P = m.geometry.attributes.position, n = P.count, w = new Float32Array(n * 3), v = new THREE.Vector3();
    m.updateWorldMatrix(true, false);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); w[i * 3] = v.x; w[i * 3 + 1] = v.y; w[i * 3 + 2] = v.z; }
    pm = m.userData.partM = { id, t: body.partsAt(id, w) };
  }
  const ss = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, S = 0.04;
  const d = m.geometry.attributes.aTint.array, c = new THREE.Color(), dim = new THREE.Color(), hsl = {};
  for (let i = 0; i < pm.t.length; i++) {
    const t = pm.t[i];
    // how much of each part, lowest first
    const s1 = ss(borders[0] - S, borders[0] + S, t), s2 = borders.length > 1 ? ss(borders[1] - S, borders[1] + S, t) : 0;
    const wt = [1 - s1, s1 * (1 - s2), s2];
    c.copy(cols[0]).lerp(cols[1] || cols[0], s1);
    if (cols[2]) c.lerp(cols[2], s2);
    if (at >= 0) { c.getHSL(hsl); dim.setHSL(hsl.h, hsl.s * 0.45, hsl.l * 0.66); c.copy(dim).lerp(cols[at], wt[at]); }
    c.multiplyScalar(mul);
    d[i * 4] = Math.max(1, Math.round(c.r * 255)); d[i * 4 + 1] = Math.round(c.g * 255); d[i * 4 + 2] = Math.round(c.b * 255);
  }
  m.geometry.attributes.aTint.needsUpdate = true;
}
/**
 * Flesh behind the pieces: the body itself drawn once more in the colour of flesh, a little inside the skin and - in
 * the depth test only - three centimetres further from the eye along the ray (more where the surface is seen edge on:
 * there a muscle 1.5 cm under the skin lies 4 cm behind it on the ray, and the side of the shoulder was hidden), so that every piece near the surface is before it and
 * wherever no piece is (between two muscles, where a group has none) one looks at flesh and not into an empty body.
 */
const shells = {};
function makeShell(b) {
  const m = withBodyIdle(new THREE.MeshStandardMaterial({ color: 0x6e3a30, roughness: 0.82, metalness: 0, emissive: 0x2a100b }), b.uniforms);
  const idle = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    idle(shader, r);
    // under a lit group the flesh takes that group's colour (or its parts' colours): where the skin's group reaches
    // further than the fitted muscle under it (the front of a gym body's broad shoulder) the window still shows it
    Object.assign(shader.uniforms, { uW: bodyUniforms.uW, uHi: bodyUniforms.uHi, uPT: bodyUniforms.uPT, uPC: bodyUniforms.uPC, uPart: bodyUniforms.uPart });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFa; attribute vec4 aFb; attribute vec4 aGa; attribute vec4 aGb; attribute float aPart; varying float sLit; varying float sPart;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  sLit = dot(aFa, vec4(uW[int(aGa.x + 0.5)], uW[int(aGa.y + 0.5)], uW[int(aGa.z + 0.5)], uW[int(aGa.w + 0.5)])) + dot(aFb, vec4(uW[int(aGb.x + 0.5)], uW[int(aGb.y + 0.5)], uW[int(aGb.z + 0.5)], uW[int(aGb.w + 0.5)])); sPart = aPart;\n  transformed -= normalize(objectNormal) * 0.003;')
      .replace('gl_Position = projectionMatrix * mvPosition;', 'gl_Position = projectionMatrix * mvPosition;\n       float shK = 0.03 / max(abs(dot(normalize(transformedNormal), normalize(-mvPosition.xyz))), 0.25); vec4 shDeep = projectionMatrix * (mvPosition + vec4(normalize(mvPosition.xyz) * shK, 0.0)); gl_Position.z = shDeep.z / shDeep.w * gl_Position.w;');
  };
  m.onBeforeCompile = ((before) => (shader, r) => {
    before(shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uHi; uniform vec4 uPT; uniform vec3 uPC[3]; uniform vec3 uPart; varying float sLit; varying float sPart;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 sCol = uHi;
  if (uPT.z > 0.5) sCol = mix(mix(uPC[0], uPC[1], smoothstep(uPT.x - 0.04, uPT.x + 0.04, sPart)), uPC[2], smoothstep(uPT.y - 0.04, uPT.y + 0.04, sPart));
  float sOn = smoothstep(0.3, 0.9, sLit);
  if (uPart.x > 0.5) sOn *= mix(0.3, 1.0, smoothstep(uPart.y - 0.04, uPart.y + 0.04, sPart) * (1.0 - smoothstep(uPart.z - 0.04, uPart.z + 0.04, sPart)));
  diffuseColor.rgb *= mix(1.0, 0.66, sOn); // darker under a lit group (no hue: that was a haze of the colour round the abs), so the gaps between the pieces read as the crevices between muscles`);
  })(m.onBeforeCompile);
  m.customProgramCacheKey = () => 'h3d-shell';
  const sh = new THREE.Mesh(b.mesh.geometry, m);
  sh.name = 'flesh'; sh.frustumCulled = false; sh.renderOrder = 0.1; sh.raycast = () => {};
  b.mesh.parent.add(sh);
  sh.position.copy(b.mesh.position); sh.quaternion.copy(b.mesh.quaternion); sh.scale.copy(b.mesh.scale);
  return sh;
}
/**
 * The fit crumples the coarse pieces a little, and each facet then catches the light on its own: the normals of a piece
 * are averaged with those of their neighbours along its edges, so it is shaded as one rounded mass.
 */
function softenNormals(geo, passes = 2) {
  const N = geo.attributes.normal, ix = geo.index;
  if (!N || !ix) return;
  const a = N.array, idx = ix.array, acc = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    acc.set(a);
    for (let f = 0; f < idx.length; f += 3) for (let e = 0; e < 3; e++) {
      const i = idx[f + e] * 3, j = idx[f + ((e + 1) % 3)] * 3;
      acc[i] += a[j]; acc[i + 1] += a[j + 1]; acc[i + 2] += a[j + 2]; acc[j] += a[i]; acc[j + 1] += a[i + 1]; acc[j + 2] += a[i + 2];
    }
    for (let i = 0; i < a.length; i += 3) { const l = Math.hypot(acc[i], acc[i + 1], acc[i + 2]) || 1; a[i] = acc[i] / l; a[i + 1] = acc[i + 1] / l; a[i + 2] = acc[i + 2] / l; }
  }
  N.needsUpdate = true;
}
/**
 * aEdge: how far a vertex of a piece lies from the piece's open edge, 0 on it, 1 from EDGE_IN on (along the surface).
 * The fit stretched the thin edges of the coarse pieces into frayed strips; the material sinks them a few millimetres
 * under the painted body behind the pieces, which then gives each piece a clean, soft border. Vertices at one place
 * count as one (loose triangles would be all edge otherwise).
 */
const EDGE_IN = 0.006; // metres
function edgeFalloff(geo, size) {
  const P = geo.attributes.position.array, idx = geo.index.array, n = P.length / 3, slot = new Map(), at = new Uint32Array(n);
  for (let i = 0; i < n; i++) { const key = P[i * 3] * 4294967296 + P[i * 3 + 1] * 65536 + P[i * 3 + 2]; let k = slot.get(key); if (k === undefined) slot.set(key, (k = slot.size)); at[i] = k; }
  const m = slot.size, rep = new Uint32Array(m); for (let i = 0; i < n; i++) rep[at[i]] = i;
  const uses = new Map(), adj = Array.from({ length: m }, () => []);
  for (let f = 0; f < idx.length; f += 3) for (let e = 0; e < 3; e++) {
    const a = at[idx[f + e]], b = at[idx[f + ((e + 1) % 3)]]; if (a === b) continue;
    const key = a < b ? a * m + b : b * m + a; const u = uses.get(key);
    if (u === undefined) { uses.set(key, 1); adj[a].push(b); adj[b].push(a); } else uses.set(key, u + 1);
  }
  const d = new Float32Array(m).fill(Infinity), k = size / 65535, q = [];
  for (const [key, u] of uses) if (u === 1) { const a = Math.floor(key / m), b = key % m; d[a] = 0; d[b] = 0; }
  for (let i = 0; i < m; i++) if (d[i] === 0) q.push(i);
  // a few sweeps of relaxation from the edge inward (distances along the mesh edges, in metres; cut at EDGE_IN)
  for (let it = 0; it < 40 && q.length; it++) {
    const next = [];
    for (const a of q) { const ia = rep[a] * 3; for (const b of adj[a]) { const ib = rep[b] * 3;
      const l = d[a] + k * Math.hypot(P[ia] - P[ib], P[ia + 1] - P[ib + 1], P[ia + 2] - P[ib + 2]);
      if (l < d[b] && l < EDGE_IN) { d[b] = l; next.push(b); } } }
    q.length = 0; q.push(...new Set(next));
  }
  const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = Math.round(255 * Math.min(d[at[i]] / EDGE_IN, 1));
  geo.setAttribute('aEdge', new THREE.BufferAttribute(out, 1, true));
}
// The anatomy pieces under a window in the skin read as a separate layer stuck under it, ragged where they were
// stretched to a gym body. Off: what is lit is the sculpt itself, painted as muscle (its forms are the gym body's own).
let usePieces = true; // the anatomy pieces of what is lit, with the painted body behind them (the user asked for these pieces); false: the painted sculpt alone under glass
function showInside(w = litNow) {
  litNow = w;
  if (fitDebug) return;
  const lit = view === 'body' && Object.values(w).some((v) => v > 0.1), any = usePieces && lit;
  if (!usePieces) { // the painted sculpt under a window of glass
    for (const k in fitThere) if (fitThere[k]) fitThere[k].visible = false;
    for (const k in shells) shells[k].visible = false;
    insideOn = lit;
    if (body && view === 'body') body.fade(1, lit, true);
    return;
  }
  if (any && !fits[sex] && bodies[sex]) { const which = sex; fits[which] = loadFitted(which).then((g) => { fitThere[which] = g; showInside(); return g; }, (err) => { console.error(err); return null; }); }
  for (const k in fitThere) {
    const g = fitThere[k]; if (!g) continue;
    g.visible = any && k === sex;
    if (!g.visible) continue;
    for (const m of g.children) {
      const r = m.userData.rec;
      if (!pieceGroup.has(m)) pieceGroup.set(m, groupOf(r.structure.title, r.part) || (/^Linea alba/i.test(r.structure.title) ? 'abs' : null)); // (the white line between the two columns of the abs: without it there is a slit)
      m.visible = !m.userData.under && w[pieceGroup.get(m)] > 0.1 && !rowFor(m)?.hide;
      if (m.visible && !m.userData.soft) { m.userData.soft = true; softenNormals(m.geometry); edgeFalloff(m.geometry, g.userData.size); }
      if (m.visible) { const rid = rowId(m), own = muscleTints.get(rid), c = own || tmpTint.set(GROUP_COLOUR[pieceGroup.get(m)] || 0xff5a36);
        // (a piece of a group shown by its muscles that has no dot: flesh, hardly tinted, so the named ones stand out)
        // a tendon: the colour of its own belly a step darker (its shader makes it paler again), so that where the two
        // meet - the ragged bands across the abs, the ends of biceps and quads - no edge of colour stands out, only the form
        const tend = r.kind !== 'muscle' || /^Linea alba/i.test(r.structure.title);
        paintPiece(m, tmpTint2.set(FIT_LOOK.muscle).lerp(c, own || !muscleTints.size || partsShown ? (selMuscle && rid === selMuscle.title ? 0.82 : 0.66) : 0.45)); // (a piece without a dot: of the group's colour too, a step quieter, so the group reads as one packed mass and not as named muscles with brown gaps between them)
        if (tend) paintPiece(m, pieceGroup.get(m) === 'abs' ? tmpTint2.set(0xffffff) : tmpTint2.multiplyScalar(0.8)); // the abs: the bands across it and the line down its middle white, as asked (they are what draws the six-pack)
        // (over the red of the flesh, so its fibres and form stay; a piece without a name: of the same mass, a step quieter)
        if (r.kind === 'muscle' && !own && muscleTints.size && !partsShown) paintPiece(m, tmpTint2.multiplyScalar(0.92)); // nearly the pure colour: the same as its dot, its line and its name
        // one muscle picked: the window in the skin stays that of its group, the same as before the tap; the other muscles in it go grey
        if (selMuscle && rid !== selMuscle.title && r.kind === 'muscle') { const hsl = tmpTint2.getHSL({}); paintPiece(m, tmpTint2.setHSL(hsl.h, hsl.s * 0.45, hsl.l * 0.66)); } // the others: still flesh, dim and dull (grey would read as dead)
        if (partsShown && partsShown.id === pieceGroup.get(m) && !selMuscle && !(tend && partsShown.id === 'abs')) paintParts(m, partsShown, selPart, tmpTint.set(FIT_LOOK.muscle), 0.66, tend ? 0.8 : 1); // the parts of the muscle, each in the colour of its dot
        const thru = throughTitles.has(rid) && !(selMuscle && rid !== selMuscle.title);
        m.material = thru ? g.userData.through : g.userData.material; m.renderOrder = thru ? 0.2 : 0; }
    }
  }
  insideOn = any && !!fitThere[sex];
  for (const k in shells) shells[k].visible = false; // (the painted inner body is behind the pieces instead: their gaps and ragged edges show muscle)
  if (body && view === 'body') body.fade(1, insideOn, 'under');
}
function syncFitted() {
  const want = fitDebug && view === 'body' && skinAlpha < 1;
  if (want && !fits[sex] && bodies[sex]) {
    const which = sex;
    fits[which] = loadFitted(which).catch((err) => { console.error(err); fits[which] = null; return null; });
  }
  for (const k in fits) fits[k]?.then((g) => { fitThere[k] = g; if (g) g.visible = fitDebug && view === 'body' && k === sex && skinAlpha < 1; applySkin(); if (!fitDebug) showInside(); });
  applySkin();
  return (fitDebug && fits[sex]) || Promise.resolve(null);
}
/** Puts the slider's value on the body that is shown: how much of the muscle look its skin has. */
function applySkin() {
  const there = fitDebug && !!fitThere[sex];
  bodyUniforms.uMuscle.value = fitDebug ? 0 : 1 - skinAlpha;
  if (body && view === 'body') body.fade(there ? skinAlpha : 1, insideOn, usePieces ? 'under' : true); // (debug: see-through skin over the fitted pieces, once they are there)
  const el = $('skin-slider');
  el.classList.toggle('busy', fitDebug && view === 'body' && skinAlpha < 1 && !there && !!fits[sex]);
  el.style.setProperty('--v', skinAlpha.toFixed(4));
  el.setAttribute('aria-valuenow', Math.round(skinAlpha * 100));
  el.setAttribute('aria-valuetext', skinAlpha > 0.98 ? 'Skin' : skinAlpha < 0.02 ? 'Muscles' : `Skin ${Math.round(skinAlpha * 100)}%`);
}
/** The slider: 1 is the skin, 0 the muscle look, between them a blend. Resolves once it shows. */
function skinOpacity(v) {
  skinAlpha = THREE.MathUtils.clamp(+v || 0, 0, 1);
  if (skinAlpha > 0.985) skinAlpha = 1; else if (skinAlpha < 0.015) skinAlpha = 0; // the ends of the slider: the plain skin, the muscles
  return syncFitted().then(() => skinAlpha);
}
// The slider at the right edge: skin at the top, muscles at the bottom. Nothing is kept between visits.
{
  const el = $('skin-slider'), track = el.querySelector('.ss-track');
  let held = false;
  const at = (e) => { const r = track.getBoundingClientRect(); skinOpacity(1 - (e.clientY - r.top) / r.height); };
  el.addEventListener('pointerdown', (e) => { if (e.button) return; held = true; el.setPointerCapture(e.pointerId); el.classList.add('held'); at(e); });
  el.addEventListener('pointermove', (e) => { if (held) at(e); });
  const up = () => { held = false; el.classList.remove('held'); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  el.addEventListener('keydown', (e) => {
    const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05, PageUp: 0.2, PageDown: -0.2 }[e.key];
    if (step) skinOpacity(Math.round((skinAlpha + step) * 20) / 20); else if (e.key === 'Home') skinOpacity(1); else if (e.key === 'End') skinOpacity(0); else return;
    e.preventDefault();
  });
}

// ---------------------------------------------------------------- what is drawn
function refresh() {
  pickables = [];
  for (const g of glows) g.removeFromParent();
  glows.length = 0;
  for (const r of records) {
    const s = r.structure;
    const on = selected === s && (!selectedPart || selectedPart === r.part);
    let visible = show[s.system] && !r.peeled;
    if (isolated && selected && s.system === 'muscular' && s !== selected) visible = false;
    if (on) visible = true;
    r.mesh.material = !visible ? HIDDEN : on ? KINDS[r.kind].on : KINDS[r.kind].base;
    if (visible) pickables.push(r.mesh);
    if (on) {
      const g = new THREE.Mesh(r.mesh.geometry, GLOW);
      g.frustumCulled = false;
      g.renderOrder = 5;
      r.mesh.add(g);
      glows.push(g);
    }
  }
  const peeled = records.some((r) => r.peeled);
  $('btn-showall').classList.toggle('hidden', !peeled);
  $('btn-muscles').classList.toggle('active', show.muscular);
  $('btn-bones').classList.toggle('active', show.skeletal);
}

// ---------------------------------------------------------------- camera moves
const tween = { active: false, t: 0, dur: 0.9, p0: new THREE.Vector3(), p1: new THREE.Vector3(), t0: new THREE.Vector3(), t1: new THREE.Vector3() };
function flyTo(target, position, dur = 0.9) {
  tween.p0.copy(camera.position); tween.t0.copy(controls.target);
  tween.p1.copy(position); tween.t1.copy(target);
  tween.t = 0; tween.dur = dur; tween.active = true;
}
/** The distance at which a sphere fits into the part of the screen the panel leaves free. */
function fitDistance(radius, room = 0) {
  const t = Math.tan(THREE.MathUtils.degToRad(FOV) / 2), H = window.innerHeight;
  const v = Math.atan(t * Math.max(0.3, (H - sheetInset()) / H));
  // room: pixels kept free at the sides (the group's name and the meeting point of its lines go there, off the body)
  const h = Math.atan(t * Math.max(0.2, (window.innerWidth - panelInset() - room) / H));
  return radius / Math.sin(Math.min(v, h));
}
/** Width the panel takes at the right (desktop), height it takes at the bottom (phone). */
function panelInset() {
  return !$('panel').classList.contains('hidden') && window.innerWidth > 760 ? 364 : 0;
}
function sheetInset() {
  return !$('panel').classList.contains('hidden') && window.innerWidth <= 760 ? $('panel').offsetHeight + 8 : 0;
}
function resetView(dur = 1.0) {
  const h = figureHeight();
  const target = new THREE.Vector3(0, h * 0.52, 0);
  let d = fitDistance(h * 0.56) * 1.02;
  if (view === 'body' && body) {
    // the sculpt is framed by its own height and arm span, so it fills a tall phone screen as well
    const bb = body.mesh.geometry.boundingBox, t = Math.tan(THREE.MathUtils.degToRad(FOV) / 2), H = window.innerHeight;
    const half = Math.max(-bb.min.x, bb.max.x) * 1.06;
    d = Math.max((h * 0.55) / (t * Math.max(0.3, (H - sheetInset()) / H)), half / (t * Math.max(0.3, (window.innerWidth - panelInset()) / H))) + 0.2;
  }
  flyTo(target, new THREE.Vector3(0, h * 0.56, d), dur);
}
function focusOn(s, part, normal) {
  focusBox(structureBox(s, part), normal);
}
function focusBox(box, normal, from = null, room = 0) {
  if (!box) return;
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const dir = camera.position.clone().sub(controls.target).normalize();
  if (from) dir.copy(from).setY(0.14);
  else if (normal) dir.multiplyScalar(0.55).addScaledVector(normal, 0.45);
  else {
    // no click to go by (chosen from a list): look at it from outside the body
    const out = new THREE.Vector3(sphere.center.x, 0, sphere.center.z);
    if (out.length() > 0.03) dir.multiplyScalar(0.3).addScaledVector(out.normalize(), 0.7);
  }
  dir.y = THREE.MathUtils.clamp(dir.y, -0.25, 0.45);
  dir.normalize();
  const dist = THREE.MathUtils.clamp(fitDistance(sphere.radius, room) * 1.3, 0.36, 3.4);
  flyTo(sphere.center, sphere.center.clone().addScaledVector(dir, dist));
}

// ---------------------------------------------------------------- detail panel
// "Clavicular head of pectoralis major muscle" -> "Clavicular head"
const shortPart = (p) => { const m = p.match(/^(.+?\b(?:parts?|head|belly|layer|portion)) of /i); return m ? m[1] : p; };
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function describe(s, part) {
  const tries = [part, part && `(${part})`, s.title, `${s.title} muscle`, `${s.title} muscles`, ...s.parts];
  let text = '';
  for (const k of tries) if (k && definitions[k]) { text = definitions[k]; break; }
  if (!text) return '<p class="muted">No description available for this structure yet.</p>';
  let link = '';
  text = text.replace(/\s*(https?:\/\/\S+)\s*$/, (_, u) => { link = u; return ''; });
  const html = text
    .split(/\s*={2,4}\s*([^=]+?)\s*={2,4}\s*/)
    .map((chunk, i) => (i % 2 ? `<h3>${esc(chunk)}</h3>` : chunk.trim() && `<p>${esc(chunk.trim()).replace(/\s+-(?=\S)/g, '<br>• ')}</p>`))
    .join('');
  return html + (link ? `<p class="muted">Source: <a href="${esc(link)}" target="_blank" rel="noopener">Wikipedia</a> (CC BY-SA)</p>` : '');
}
/** The gym group of what is chosen, in either view. */
function currentGroup() {
  if (view === 'body') return selGroup;
  if (!selected || selected.system !== 'muscular') return null;
  return groupOf(selected.title, selectedPart || [...selected.parts][0]);
}
// The gym's parts of a group, and the muscle (or the head or fibres of it) each part is: shown when a part is picked.
const PART_ANATOMY = {
  chest: {
    upper: ['Pectoralis major · clavicular head', 'The fibres that run down from the collar bone. They lift the arm forward and up, so presses and flyes on an incline work them most.'],
    mid: ['Pectoralis major · sternocostal head, middle fibres', 'The fibres that run straight across from the breastbone. They bring the arm across the body: flat presses, push-ups and flyes.'],
    lower: ['Pectoralis major · sternocostal head, lower fibres', 'The fibres that run upward from the lower ribs. They pull the arm down and in: dips, decline presses and high-to-low cable flyes.'],
  },
  shoulders: {
    front: ['Deltoid · front (clavicular) part', 'Lifts the arm forward. Every press already works it.'],
    side: ['Deltoid · middle (acromial) part', 'Lifts the arm out to the side; it gives the shoulder its width. Lateral raises.'],
    rear: ['Deltoid · rear (spinal) part', 'Pulls the arm back. Reverse flyes and face pulls; the part most often left behind.'],
  },
  biceps: {
    long: ['Biceps brachii · long head', 'The outer head, which makes the peak. Worked most with the elbows behind the body: incline curls.'],
    short: ['Biceps brachii · short head', 'The inner head, which gives the arm its thickness. Worked most with the elbows in front: preacher and concentration curls.'],
  },
  triceps: {
    long: ['Triceps brachii · long head', 'The head on the inner back of the arm; it also crosses the shoulder, so it works most with the arms overhead.'],
    lateral: ['Triceps brachii · lateral head (the medial head lies under it)', 'The outer head, the "horseshoe". Push-downs, dips and close-grip presses.'],
  },
  abs: {
    upper: ['Rectus abdominis · upper segments', 'One muscle from ribs to pelvis. Curling the ribs towards the hips (crunches) is felt most in its upper part.'],
    lower: ['Rectus abdominis · lower segments', 'The same muscle. Curling the hips towards the ribs (leg and knee raises) is felt most in its lower part.'],
  },
};
function renderPanel() {
  const s = selected, has = view === 'body' ? !!selGroup : !!s;
  document.body.classList.toggle('has-panel', has);
  $('panel').classList.toggle('hidden', !has);
  $('pin').classList.toggle('hidden', !has);
  if (!has) return;
  const g = GROUP_BY_ID[currentGroup()];
  if (view === 'body') {
    // one muscle of the group picked out by a second tap: its own name and what it does; the group is one tap back
    const m = selMuscle, info = m && muscleOf(m.title, m.part), name = m && (m.name || info?.name || (m.part && m.part !== m.title ? shortPart(m.part) : m.title));
    const part = !m && selPart ? g.parts?.find((q) => q.id === selPart) : null, anat = part && PART_ANATOMY[g.id]?.[part.id];
    if (part) {
      // a part of the group, as the gym names it: its title, and under it the muscle that it is
      const title = /\(|head/i.test(part.label) ? part.label : `${part.label} ${g.label.toLowerCase()}`;
      $('p-kind').textContent = `Part of ${g.label.toLowerCase()}`;
      $('p-title').textContent = title;
      $('p-sub').textContent = anat ? `Muscle: ${anat[0]}` : g.muscles;
      $('p-about').textContent = anat ? anat[1] : g.about;
      $('p-parts').innerHTML = `<button class="chip" data-part-back="1">‹ All of ${esc(g.label.toLowerCase())}</button>`;
      $('p-desc').innerHTML = '';
      $('pin').lastElementChild.textContent = title;
    } else {
    $('p-kind').textContent = m ? `Muscle · ${g.label}` : 'Muscle group';
    $('p-title').textContent = m ? name : g.label;
    $('p-sub').textContent = m ? [name !== m.title && m.title, m.side && `${m.side} side`].filter(Boolean).join(' · ') : g.muscles;
    $('p-about').textContent = m ? [[].concat(info?.does || []).join('. '), info?.cue || info?.tip].filter(Boolean).map((t) => t.replace(/\.?$/, '.')).join(' ') || g.about : g.about;
    $('p-parts').innerHTML = m ? `<button class="chip" data-group-back="1">‹ All of ${esc(g.label.toLowerCase())}</button>` : '';
    $('p-desc').innerHTML = '';
    $('pin').lastElementChild.textContent = m ? name : g.label;
    }
  } else {
    $('p-kind').textContent = [KINDS[s.kind].label, s.side && `${s.side} side`, g && g.label].filter(Boolean).join(' · ');
    $('p-title').textContent = s.title;
    const parts = [...s.parts];
    $('p-sub').textContent = selectedPart && selectedPart !== s.title ? selectedPart : parts.length > 1 ? `${parts.length} parts` : '';
    $('p-parts').innerHTML = parts.length > 1
      ? [`<button class="chip ${selectedPart ? '' : 'on'}" data-part="">Whole</button>`, ...parts.map((p) => `<button class="chip ${selectedPart === p ? 'on' : ''}" data-part="${esc(p)}">${esc(shortPart(p))}</button>`)].join('')
      : '';
    $('p-about').textContent = '';
    $('p-desc').innerHTML = describe(s, selectedPart);
    $('btn-isolate').classList.toggle('on', isolated);
    $('btn-isolate').disabled = s.system !== 'muscular';
    $('btn-twin').disabled = !twinOf(s);
    $('pin').lastElementChild.textContent = s.title;
  }
  $('p-workouts').classList.toggle('hidden', !g);
  if (g) renderWorkouts(g);
  $('p-main').classList.toggle('hidden', !!exercise);
  $('p-exercise').classList.toggle('hidden', !exercise);
  if (!exercise) $('panel').scrollTop = 0;
}

// ---------------------------------------------------------------- workouts
let shownList = [];
let selPart = null; // one part of the chosen group ("upper"), or all of it
function renderWorkouts(g) {
  $('w-head').textContent = `${g.label} workouts`;
  for (const b of $('w-place').children) b.classList.toggle('on', b.dataset.place === place);
  if (!exercises) {
    $('w-list').innerHTML = '<p class="muted">Loading exercises…</p>';
    loadExercises().then(
      (list) => { exercises = list; if (currentGroup()) renderPanel(); },
      (err) => { console.error(err); $('w-list').innerHTML = '<p class="muted">Could not load the exercise list.</p>'; },
    );
    return;
  }
  $('w-note').classList.add('hidden');
  if (view === 'body' && selMuscle) {
    // one muscle: its own exercises when the trainer's table has enough of them, else those of its group, and a line saying so
    const r = exercisesFor(selMuscle.title, selMuscle.part, place, exercises);
    $('w-head').textContent = `${$('p-title').textContent} workouts`;
    $('w-parts').classList.add('hidden');
    for (const b of $('w-place').children) b.innerHTML = `${b.dataset.place === 'home' ? 'Home' : 'Gym'}<small>${exercisesFor(selMuscle.title, selMuscle.part, b.dataset.place, exercises).list.length || listFor(exercises, g.id, b.dataset.place).length}</small>`;
    shownList = r.list.length ? r.list : listFor(exercises, g.id, place);
    const note = r.note || (r.list.length ? '' : `These are the ${g.label.toLowerCase()} exercises.`);
    $('w-note').textContent = note; $('w-note').classList.toggle('hidden', !note);
    return void listRows();
  }
  if (selPart && !g.parts?.some((p) => p.id === selPart)) selPart = null;
  $('w-parts').classList.toggle('hidden', !g.parts);
  if (g.parts) {
    const count = (id) => listFor(exercises, g.id, place, id).length;
    $('w-parts').innerHTML = [{ id: '', label: 'All' }, ...g.parts.slice().sort((a, b) => b.range[0] - a.range[0])]
      .map((p) => `<button data-part="${p.id}" class="${(selPart || '') === p.id ? 'on' : ''}">${esc(p.label)}<small>${count(p.id || null)}</small></button>`).join('');
  }
  for (const b of $('w-place').children) {
    const n = listFor(exercises, g.id, b.dataset.place, selPart).length;
    b.innerHTML = `${b.dataset.place === 'home' ? 'Home' : 'Gym'}<small>${n}</small>`;
  }
  shownList = listFor(exercises, g.id, place, selPart);
  listRows();
}
function listRows() {
  const rows = shownList.slice(0, listLimit).map(({ ex, note }, i) =>
    `<button class="ex" data-i="${i}"><b>${esc(ex.n)}</b><span>${esc(equipmentLabel(ex))}${ex.l ? ` · ${esc(ex.l)}` : ''}${note ? ` · <em>${esc(note)}</em>` : ''}</span>${ex.d ? '<i>3D demo</i>' : ''}</button>`);
  if (shownList.length > listLimit) rows.push(`<button class="more" data-more="1">Show all ${shownList.length}</button>`);
  $('w-list').innerHTML = rows.join('') || `<p class="muted">No ${place === 'home' ? 'home' : 'gym'} exercises listed for this muscle group. Try the other tab.</p>`;
}
// Each group has its own colour (neighbours never the same hue), as on a muscle chart: it is the colour its flesh takes when lit.
const GROUP_COLOUR = {
  chest: 0xe2483c, shoulders: 0x22aab8 /* teal: the opposite of the skin, so the deltoid is seen through it (orange melted into it) */, biceps: 0x3f8fe8, triceps: 0x44a6e6, forearms: 0x9a6be0, abs: 0xd8343c /* a deep red (asked for: the six-pack reads as muscle, its white bands between) */, obliques: 0x35b392,
  lats: 0x3e86e0, traps: 0x9460dd, midback: 0xe0554a, lowerback: 0x5cba4a, glutes: 0x9b5fdb, abductors: 0xdc6aa6, adductors: 0xc95bb5,
  quads: 0xf08a2c, hamstrings: 0x57be4c, calves: 0x3fb876,
};
// The lit muscle opens from the point that was tapped (bodyUniforms.uRev): a front that runs out over the body.
const reveal = { t0: -1 }, REVEAL_WAIT = 0.25, REVEAL_RUN = 1.2; // seconds
const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function openFrom(point) {
  if (!point || lessMotion.matches) { reveal.t0 = -1; bodyUniforms.uRev.value.w = 9; return; }
  bodyUniforms.uRev.value.set(point.x, point.y, point.z, 0);
  reveal.t0 = performance.now();
}
function stepReveal(now) {
  if (reveal.t0 < 0) return;
  // the camera goes in first (a quarter of a second, the skin still whole), then the skin opens from the tapped point
  // at a pace the eye can follow, the muscles rising into place behind its front; the front eases out over the group
  // and then leaves the body
  const t = (dev.hold?.rev ?? (now - reveal.t0) / 1000) - REVEAL_WAIT, k = THREE.MathUtils.clamp(t / REVEAL_RUN, 0, 1);
  bodyUniforms.uRev.value.w = t > REVEAL_RUN + 0.7 ? 9 : t < 0 ? 0 : 0.6 * (1 - (1 - k) ** 1.5) + Math.max(0, t - REVEAL_RUN) * 4; // (a group's half width, a quarter of a metre, in about half a second)
  if (t > REVEAL_RUN + 0.7 && dev.hold?.rev === undefined) reveal.t0 = -1; // (checks: hold.rev, seconds since the tap)
}
/** The fitted anatomy of the body that is shown, loaded if it is not yet: a promise of its group (null if it cannot be had). */
function ensureFit() {
  const which = sex;
  if (!fits[which] && bodies[which]) fits[which] = loadFitted(which).then((g) => { fitThere[which] = g; showInside(); return g; }, (err) => { console.error(err); return null; });
  return fits[which] || Promise.resolve(null);
}
/**
 * The muscles of a group as the anatomy pieces have them: the same pieces that are drawn in the window of the skin, so
 * what is named, what is coloured and what a tap picks are one thing, on both bodies. Largest first, at most `most`:
 * [{ title, at (on the skin, in the world), meshes }]. On the side of x.
 */
/** The row of the table (shown.js) a piece belongs to, or null: what it is shown and named as. */
function rowFor(m) {
  if (m.userData.row !== undefined) return m.userData.row;
  const r = m.userData.rec;
  if (!pieceGroup.has(m)) pieceGroup.set(m, groupOf(r.structure.title, r.part));
  const rows = SHOWN[pieceGroup.get(m)];
  return (m.userData.row = (Array.isArray(rows) && rows.find((q) => q.t.test(r.structure.title) && (!q.p || q.p.test(r.part || '')))) || null);
}
/** The name a piece goes by: that of its row, else the title of its structure. */
const rowId = (m) => { const q = rowFor(m); return q ? q.label || q.key : m.userData.rec.structure.title; };
function groupMuscles(id, x = 1) {
  const fit = fitThere[sex];
  if (!fit || !body || !Array.isArray(SHOWN[id])) return [];
  const by = new Map(), v = new THREE.Vector3();
  for (const m of fit.children) {
    const r = m.userData.rec, row = rowFor(m);
    if (m.userData.under || r.kind !== 'muscle' || pieceGroup.get(m) !== id || !row || row.hide) continue;
    const pos = m.geometry.attributes.position, c = new THREE.Vector3(), step = Math.max(1, Math.floor(pos.count / 300)); let n = 0;
    for (let i = 0; i < pos.count; i += step) { c.add(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrix)); n++; }
    c.divideScalar(n);
    const t = rowId(m);
    let e = by.get(t); if (!e) by.set(t, (e = { title: t, name: row.label || muscleOf(row.key)?.name || row.key, key: row.key, dot: row.dot !== false, covered: !!row.through && row.dot !== false, order: SHOWN[id].indexOf(row), n: 0, c: new THREE.Vector3(), meshes: [], all: [] }));
    e.all.push(m); // (both sides: what a tap is tried against)
    if (c.x * x < 0) continue;
    e.c.addScaledVector(c, pos.count); e.n += pos.count; e.meshes.push(m);
  }
  const out = [...by.values()].filter((e) => e.n).sort((a, b) => a.order - b.order);
  for (const e of out) { e.c.divideScalar(e.n); e.at = body.skinNear(id, e.c); }
  // Where each is seen, by looking in from the skin at points spread over it (each from the skin nearest to it).
  // covered: at most of them another muscle of the group is met first; it is then drawn through the others.
  // And its dot goes where it is the one seen: the place nearest its middle where no other muscle is in front of it,
  // nor one drawn through it. Worked out once for a group and side.
  const key = `${sex}/${id}/${x}`;
  if (!coveredOf.has(key)) {
    const all2 = out.flatMap((e) => e.meshes), ray = new THREE.Raycaster(), p = new THREE.Vector3(), found = new Map();
    fit.updateMatrixWorld(true);
    const ownerOf = (o) => out.find((e) => e.meshes.includes(o));
    if (out.length > 1) {
      for (const e of out) {
        e.tries = [];
        for (const m of e.meshes) {
          const pos = m.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 40));
          for (let i = 0; i < pos.count; i += step) {
            p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
            const skin = body.skinNear(id, p); if (!skin) continue;
            const dir = p.clone().sub(skin); if (dir.lengthSq() < 1e-8) continue; dir.normalize();
            ray.set(skin.clone().addScaledVector(dir, -0.03), dir);
            const hits = ray.intersectObjects(all2, false); if (!hits.length) continue;
            e.tries.push({ skin, out: dir.clone().negate(), first: ownerOf(hits[0].object), all: new Set(hits.map((h) => ownerOf(h.object))), d: skin.distanceToSquared(e.c) });
          }
        }
      }
      for (const e of out) {
        const clear = e.tries.filter((t) => (e.covered ? true : t.first === e) && ![...t.all].some((o) => o !== e && o.covered));
        // (the middle of where it is seen, not of the whole muscle: much of a large one may lie outside this group)
        const from = clear.length ? clear : e.tries, mid = new THREE.Vector3();
        e.cands = from.map((t) => ({ at: t.skin, n: t.out }));
        for (const t of from) mid.add(t.skin);
        mid.divideScalar(from.length || 1);
        const best = from.reduce((a, b) => (a && a.skin.distanceToSquared(mid) <= b.skin.distanceToSquared(mid) ? a : b), null);
        found.set(e.title, { at: best ? best.skin : null, cands: e.cands });
        delete e.tries;
      }
    }
    coveredOf.set(key, found);
  }
  for (const e of out) { const f = coveredOf.get(key).get(e.title); if (f?.at) e.at = f.at.clone(); e.cands = f?.cands || []; }
  return out;
}
/** A dot or its name was tapped: that part of the group, or that muscle. */
function pickRow(m) {
  if (partsShown) { const pid = m.title.split('/')[1]; selPart = selPart === pid ? null : pid; listLimit = 30; renderPanel(); relight(); return; }
  selectMuscle({ id: 0, title: m.title, name: m.name, part: m.key, side: '', kind: 'muscle', at: m.at.clone() });
}
// A group is several muscles: when it is chosen, a dot starts on each of them, with its name, and they wind in
// to the pin of the group, where they become one. So it is seen that the exercises listed are for all of them.
const gather = { t0: -1, dots: [] };
let partsShown = null; // { id, parts (lowest first) } while the parts of a one-muscle group are coloured
function startGather(id, side) {
  if (id && body && !fitThere[sex]) ensureFit().then((g) => { if (g && selGroup === id && !selMuscle) startGather(id, side); }); // its muscles are read from the anatomy pieces
  $('gather').innerHTML = ''; gather.t0 = -1; gather.dots = []; gather.side = 0; muscleTints = new Map(); throughTitles = new Set(); $('pin').classList.remove('wait', 'pulse', 'lefty');
  if (!id || !body || lessMotion.matches) return;
  // One rule for every group and both bodies. A group the gym trains in parts (chest: upper, mid, lower) shows those
  // parts first; a tap on one then says which muscle it is. Any other group shows its own muscles, read from the anatomy
  // pieces that are drawn under the skin there (groupMuscles); one muscle alone needs no gathering.
  const g = GROUP_BY_ID[id];
  let list = [];
  partsShown = null;
  if (g.parts) {
    const parts = g.parts.slice().sort((a, b) => a.range[0] - b.range[0]);
    const at = body.partsIn(id, side || 1, parts.map((q) => q.range));
    list = parts.map((q, i) => at[i] && { title: `${g.id}/${q.id}`, name: q.label, at: at[i].at, cands: at[i].cands }).filter(Boolean);
    if (list.length >= 2) partsShown = { id, parts }; else list = [];
  }
  if (!list.length) list = groupMuscles(id, side || 1).filter((m) => m.dot);
  if (list.length < 2) return;
  const colour = `#${(GROUP_COLOUR[id] || 0xff5a36).toString(16).padStart(6, '0')}`;
  muscleTints = tintsFor(id, list.map((m) => m.title), !!partsShown);
  throughTitles = new Set(list.filter((m) => m.covered).map((m) => m.title));
  showInside();
  relight();
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); $('gather').append(svg);
  $('pin').classList.add('wait'); // the name of the group comes when the lines have met
  gather.trunk = document.createElementNS('http://www.w3.org/2000/svg', 'path'); gather.trunk.style.stroke = colour; svg.append(gather.trunk);
  gather.knot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); gather.knot.setAttribute('r', '3'); gather.knot.style.fill = '#fff'; gather.knot.style.stroke = colour; gather.knot.style.strokeWidth = '1.5'; svg.append(gather.knot);
  gather.dots = list.map((m, i) => {
    const own = `#${muscleTints.get(m.title).getHexString()}`; // its own colour: on its flesh, its dot, its line and its name
    const el = document.createElement('div'); el.className = 'g-dot'; el.style.setProperty('--c', own);
    el.innerHTML = `<i></i><span>${esc(m.name || muscleOf(m.title)?.name || m.title)}</span>`;
    // the dot and the name are the muscle: a tap on either picks it, whatever lies under the finger on the body
    for (const k of el.children) { k.addEventListener('pointerdown', (ev) => ev.stopPropagation()); k.addEventListener('click', (ev) => { ev.stopPropagation(); pickRow(m); }); }
    $('gather').append(el);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path'); line.style.stroke = own; line.setAttribute('pathLength', '1'); svg.append(line);
    const mark = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); mark.setAttribute('r', '0'); mark.setAttribute('class', 'mark'); mark.style.fill = own; svg.append(mark);
    return { el, line, mark, at: m.at.clone(), cands: m.cands || [], n: null, seen: 1, turn: (i % 2 ? -1 : 1) * (1.1 + 0.35 * i), delay: i * 0.09 };
  });
  $('gather').append(svg); // over the names: a dot is never hidden under the name of its neighbour
  gather.t0 = performance.now() + 450; // after the muscle has opened
  gather.from = null; // where the dots were last placed from (placeDots)
}
const gPos = new THREE.Vector3();
/**
 * Each frame while a group of several muscles is chosen. A line leaves each muscle, they run together at a point
 * beside the body, and one line goes on from there to the name of the group, which stands clear of the body.
 * Returns where the pin (the name) is to be, or null when there is nothing to gather.
 */
/**
 * Each dot goes where its muscle is seen from where the camera is (or is flying to): of the points spread over it,
 * those whose skin faces the camera, and of these the one nearest their middle. Again when the view has turned far.
 */
const gView = new THREE.Vector3(), gTo = new THREE.Vector3();
function placeDots() {
  const eye = tween.active ? tween.p1 : camera.position, aim = tween.active ? tween.t1 : controls.target;
  gView.copy(eye).sub(aim).normalize();
  if (gather.from && gather.from.dot(gView) > 0.92) return;
  gather.from = gView.clone();
  for (const d of gather.dots) {
    const facing = d.cands.filter((c) => c.n.dot(gTo.copy(eye).sub(c.at).normalize()) > 0.3);
    if (!facing.length) { // seen from nowhere here: it stays where it was, and is hidden while it faces away
      if (!d.n && d.cands.length) d.n = d.cands.reduce((a, b) => (a.at.distanceToSquared(d.at) <= b.at.distanceToSquared(d.at) ? a : b)).n;
      continue;
    }
    const mid = new THREE.Vector3();
    for (const c of facing) mid.add(c.at);
    mid.divideScalar(facing.length);
    const best = facing.reduce((a, b) => (a.at.distanceToSquared(mid) <= b.at.distanceToSquared(mid) ? a : b));
    d.at.copy(best.at); d.n = best.n;
  }
}
function stepGather(now) {
  if (gather.t0 < 0 || !gather.dots.length) return null;
  const t = (now - gather.t0) / 1000, SHOW = 1.0, FLY = 0.7, TRUNK = 0.3;
  placeDots();
  // a dot whose place on the skin faces away from the eye is not shown, nor its line: it would point at nothing
  for (const d of gather.dots) { const to = d.n ? (d.n.dot(gTo.copy(camera.position).sub(d.at).normalize()) > 0.08 ? 1 : 0) : 1; d.seen += (to - d.seen) * 0.2; }
  let mx = 0, my = 0, lo = Infinity, hi = -Infinity;
  for (const d of gather.dots) { gPos.copy(d.at).project(camera); d.x0 = (gPos.x * 0.5 + 0.5) * window.innerWidth; d.y0 = (-gPos.y * 0.5 + 0.5) * window.innerHeight; mx += d.x0; my += d.y0; lo = Math.min(lo, d.x0); hi = Math.max(hi, d.x0); }
  mx /= gather.dots.length; my /= gather.dots.length;
  // outwards: away from the middle of the body (its axis on the screen); in the middle, to the left, clear of the panel
  gPos.set(0, controls.target.y, 0).project(camera);
  const cx = (gPos.x * 0.5 + 0.5) * window.innerWidth;
  // Outwards, on the side the muscles are on: what is on the left of the body is named to the left of it, never across
  // it. (Kept while the group is chosen, so the name does not jump as the view turns.)
  // beyond the outline of the body there, not just beyond the dots: the outermost point of the group's own box on the screen
  const box = body.boxOf(selGroup, selSide);
  const right = window.innerWidth - (document.body.classList.contains('has-panel') && window.innerWidth > 700 ? 380 : 0) - 150, left = 150;
  const nameAt = (sd) => {
    let edge = sd > 0 ? hi : lo;
    if (box) for (const bx of [box.min.x, box.max.x]) for (const by of [box.min.y, box.max.y]) for (const bz of [box.min.z, box.max.z]) { gPos.set(bx, by, bz).project(camera); const sx = (gPos.x * 0.5 + 0.5) * window.innerWidth; edge = sd > 0 ? Math.max(edge, sx) : Math.min(edge, sx); }
    return Math.min(right, Math.max(left, edge + sd * 96)); // ... but on the screen, and clear of the panel
  };
  const roomy = (sd) => { const jx = nameAt(sd) - sd * 44; return sd > 0 ? jx >= hi + 30 : jx <= lo - 30; };
  // the side the muscles are on; if there is no room beside the body there (the panel takes it), the other side,
  // so the name stands beside the group and not above it on the next one (the abs were named on the chest)
  if (!gather.side || t < SHOW) { const pref = mx - cx >= 0 ? 1 : -1; gather.side = roomy(pref) || !roomy(-pref) ? pref : -pref; } // (settled when the lines start: until then the view may still be turning to the group)
  const side = gather.side;
  let lx = nameAt(side);
  let jx = lx - side * 44, jy = my, ly = my;
  // Zoomed in, there may be no room beside the muscles: the meeting point would fall among the dots and the lines
  // run back across them. Then the lines go up instead (down, if there is no room above), and the name sits there.
  const lo2 = Math.min(...gather.dots.map((d) => d.y0)), hi2 = Math.max(...gather.dots.map((d) => d.y0));
  const up = side > 0 ? jx < hi + 30 : jx > lo - 30;
  if (up) {
    jx = Math.min(right, Math.max(left, mx));
    const above = lo2 - 64 > 120;
    jy = above ? lo2 - 64 : Math.min(window.innerHeight - 90, hi2 + 64);
    lx = jx; ly = jy + (above ? -40 : 40);
  }
  // Each name sits right beside its own dot, on the side away from the lines; one that would lie on another name or on
  // another dot is moved down until it is clear (by their real boxes on the screen).
  const placed = [], shown = gather.dots.filter((d) => d.seen > 0.5);
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  for (const d of [...gather.dots].sort((a, b) => a.y0 - b.y0)) {
    const lab = d.el.lastElementChild, w = d.w || (d.w = lab.offsetWidth || 90);
    const x1 = gather.side > 0 ? d.x0 - 20 - w : d.x0 + 20, box = (y) => [x1 - 3, y - 13, x1 + w + 3, y + 13];
    let y = d.y0, moved = true, n = 0;
    while (moved && n++ < 12) {
      moved = false;
      for (const q of placed) if (hit(box(y), q)) { y = q[3] + 13; moved = true; }
      for (const o of shown) if (o !== d && hit(box(y), [o.x0 - 10, o.y0 - 10, o.x0 + 10, o.y0 + 10])) { y = o.y0 + 24; moved = true; }
    }
    lab.style.marginTop = `${(y - d.y0).toFixed(1)}px`;
    if (d.seen > 0.5) placed.push(box(y));
  }
  let landed = 0, latest = 0;
  for (const d of gather.dots) {
    const k = Math.min(1, Math.max(0, (t - SHOW - d.delay) / FLY)), e = k * k * (3 - 2 * k);
    latest = Math.max(latest, SHOW + d.delay + FLY);
    // a curve that leaves the muscle sideways and comes in to the meeting point level
    const u = 1 - e; let ax, ay, bx, by;
    if (up) { const h = (jy - d.y0) * 0.4; ax = d.x0; ay = d.y0 + h; bx = jx; by = jy - h; } // leaves upwards, comes in upright
    else { const w = Math.abs(jx - d.x0) * 0.4; ax = d.x0 + side * w; ay = d.y0; bx = jx - side * w; by = jy; }
    const x = u * u * u * d.x0 + 3 * u * u * e * ax + 3 * u * e * e * bx + e * e * e * jx;
    const y = u * u * u * d.y0 + 3 * u * u * e * ay + 3 * u * e * e * by + e * e * e * jy;
    d.line.setAttribute('d', `M${d.x0.toFixed(1)} ${d.y0.toFixed(1)}C${ax.toFixed(1)} ${ay.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)} ${jx.toFixed(1)} ${jy.toFixed(1)}`);
    d.line.style.strokeDashoffset = (1 - e).toFixed(4); d.line.style.opacity = k > 0 ? 0.9 * d.seen : 0;
    const back = k >= 1; // landed: the dot is back on its muscle, at the far end of its line
    d.el.style.transform = `translate(${(back ? d.x0 : x).toFixed(1)}px, ${(back ? d.y0 : y).toFixed(1)}px)`;
    d.el.style.opacity = t < 0 ? 0 : Math.min(1, (t - d.delay) / 0.25) * d.seen;
    d.mark.setAttribute('cx', d.x0.toFixed(1)); d.mark.setAttribute('cy', d.y0.toFixed(1)); d.mark.style.opacity = back ? d.seen : 0;
    d.el.classList.toggle('fly', k > 0);
    d.el.classList.toggle('left', side > 0);
 // the names on the side away from the lines
    if (back) landed++;
  }
  const q = Math.min(1, Math.max(0, (t - latest) / TRUNK));
  gather.trunk.setAttribute('d', `M${jx.toFixed(1)} ${jy.toFixed(1)}L${(jx + (lx - jx) * q).toFixed(1)} ${(jy + (ly - jy) * q).toFixed(1)}`);
  gather.trunk.style.opacity = landed === gather.dots.length ? 0.9 : 0;
  gather.knot.setAttribute('cx', jx.toFixed(1)); gather.knot.setAttribute('cy', jy.toFixed(1)); gather.knot.style.opacity = landed ? 1 : 0;
  $('pin').classList.toggle('wait', q < 1);
  $('pin').classList.toggle('lefty', side < 0);
  $('pin').classList.toggle('pulse', q >= 1 && t < latest + TRUNK + 0.5);
  return [lx, ly];
}
// What is lit comes and goes gradually (bodyUniforms.uLitK): nothing snaps on or off. Going out, the old groups stay
// lit while they fade, and are only then let go.
const litFade = { k: 0, to: 0, held: null };
// The lit muscles tense: two beats as they come (a flex, as if shown off), then a slow breath while they stay lit.
const flex = { t0: -1 };
function stepFlex(now) {
  const u = fitLook.uFlex.value, w = fitLook.uSweep.value, g = fitThere[sex];
  u.y = g ? g.userData.swell : 0;
  if (!insideOn || lessMotion.matches || flex.t0 < 0) { u.x = 0; w.y = 0; return; }
  const t = (now - flex.t0) / 1000 - 0.55; // after the skin has opened
  const beat = (at, len) => { const k = (t - at) / len; return k > 0 && k < 1 ? Math.sin(Math.PI * k) ** 2 : 0; };
  // a light runs down each muscle as it comes, and again every few seconds while it stays lit
  const run = t < 0 ? -1 : t < 1 ? t : ((t - 1) % 3.4) - 2.4, k = run >= 0 && run <= 1 ? run : -1;
  w.set(k < 0 ? -1 : -0.15 + 1.3 * k, k < 0 ? 0 : 0.6 * Math.sin(Math.PI * k) ** 0.6);
  const d = exercise ? demoState() : null;
  if (d && d.active && d.duration > 0) { u.x = 0.9 * Math.sin(Math.PI * ((d.time % d.duration) / d.duration)) ** 2; return; } // an exercise is shown: the muscles tense with each rep of it
  u.x = Math.max(beat(0, 0.5), 0.75 * beat(0.6, 0.5)) + (t > 1.4 ? 0.1 * (0.5 - 0.5 * Math.cos((t - 1.4) * 1.7)) * Math.min(1, (t - 1.4) / 1.5) : 0);
}
function stepLit(dt) {
  if (litFade.k === litFade.to) return;
  const step = dt / (litFade.to ? 0.45 : 0.38);
  litFade.k = litFade.to ? Math.min(1, litFade.k + step) : Math.max(0, litFade.k - step);
  bodyUniforms.uLitK.value = litFade.k * litFade.k * (3 - 2 * litFade.k);
  if (!litFade.k && litFade.held) { litFade.held = null; relight(); }
}
function relight() {
  let w = exercise ? weightsFor(exercise) : selGroup ? { [selGroup]: 1 } : {};
  const some = Object.keys(w).length > 0;
  const key = Object.keys(w).sort().join();
  if (some) { if (litFade.held || !litFade.to || key !== litFade.key) { litFade.k = 0; flex.t0 = performance.now(); } litFade.key = key; litFade.to = 1; litFade.held = null; litFade.last = w; bodyUniforms.uLitK.value = litFade.k * litFade.k * (3 - 2 * litFade.k); if (lessMotion.matches) { litFade.k = 1; bodyUniforms.uLitK.value = 1; } }
  else if (litFade.k > 0 && litFade.last && !lessMotion.matches) { litFade.to = 0; litFade.held = litFade.last; w = { ...litFade.last }; }
  else { litFade.to = 0; litFade.k = 0; litFade.last = null; }
  const main = litFade.held ? null : exercise ? Object.keys(w).find((id) => w[id] === 1) : selGroup;
  if (GROUP_COLOUR[main]) {
    // the one muscle picked inside the group: a neighbouring hue, lighter, so it stands apart from the rest of its group
    const hsl = bodyUniforms.uHi2.value.set(GROUP_COLOUR[main]).getHSL({});
    bodyUniforms.uHi2.value.setHSL((hsl.h + 0.11) % 1, Math.min(1, hsl.s * 1.1), Math.min(0.72, hsl.l + 0.16));
    if (selMuscle && muscleTints.has(selMuscle.title)) bodyUniforms.uHi2.value.copy(muscleTints.get(selMuscle.title)); // the colour it has among the others of its group
  }
  if (GROUP_COLOUR[main]) { bodyUniforms.uHi.value.set(GROUP_COLOUR[main]); $('pin').firstElementChild.style.background = `#${GROUP_COLOUR[main].toString(16).padStart(6, '0')}`; }
  if (hoverGroup && !exercise && !w[hoverGroup]) w[hoverGroup] = 0.05;
  lightGroups(w);
  // a part of the chosen group: the one picked, or the one the open exercise is aimed at
  const g = GROUP_BY_ID[selGroup];
  const aimed = exercise && g && w[g.id] === 1 ? partOf(g, exercise) : null;
  const pid = exercise ? aimed : selPart;
  // the parts in their colours while none of them is picked out
  const coloured = partsShown && partsShown.id === g?.id && !pid && !exercise && !litFade.held;
  if (coloured) { lightPart(g.id, [-1, 2]); colourParts(partsShown.parts.slice(1).map((q) => q.range[0]), partsShown.parts.map((q) => muscleTints.get(`${g.id}/${q.id}`))); }
  else { colourParts(null); lightPart(g?.id, g?.parts?.find((p) => p.id === pid)?.range); }
  const lit = { ...w }; if (hoverGroup && lit[hoverGroup] === 0.05) delete lit[hoverGroup];
  body?.lightDepth?.(Object.keys(lit).filter((id) => lit[id] > 0.1));
  showInside(lit);
}
function openExercise(ex) {
  exercise = ex;
  const g = GROUP_BY_ID[currentGroup()];
  $('x-back-label').textContent = g ? `${g.label} · ${place === 'home' ? 'Home' : 'Gym'}` : 'Back';
  $('x-title').textContent = ex.n;
  $('x-meta').textContent = [equipmentLabel(ex), ex.l && ex.l[0].toUpperCase() + ex.l.slice(1)].filter(Boolean).join(' · ');
  const main = groupsOf(ex.p), also = groupsOf(ex.s).filter((x) => !main.includes(x));
  const partLabel = (x) => { const p = x.parts?.find((p) => p.id === partOf(x, ex)); return p ? `${x.label} · ${p.label.toLowerCase()}` : x.label; };
  $('x-muscles').innerHTML = [...main.map((x) => `<span class="tag main">${esc(partLabel(x))}</span>`), ...also.map((x) => `<span class="tag">${esc(x.label)}</span>`)].join('');
  $('x-steps').innerHTML = ex.i.map((t) => `<li>${esc(t)}</li>`).join('') || '<li class="muted">No written steps for this exercise.</li>';
  const demo = !!ex.d;
  $('x-stage').classList.toggle('hidden', !demo);
  $('x-legend').classList.toggle('hidden', !demo);
  $('x-nodemo').classList.toggle('hidden', demo);
  $('x-nodemo').textContent = view === 'body'
    ? 'No 3D demo for this exercise yet. The muscles it works are lit on the body.'
    : 'No 3D demo for this exercise yet.';
  if (demo) {
    const rgb = (c) => `rgb(${c.join(',')})`;
    $('x-legend').innerHTML = `<span style="--c:${rgb(ROLE_COLORS.drives)}">Does the work</span><span style="--c:${rgb(ROLE_COLORS.assists)}">Helps</span><span style="--c:${rgb(ROLE_COLORS.holds)}">Holds steady</span>`;
    $('x-wait').classList.remove('hidden');
    $('x-wait').textContent = 'Loading the demo…';
    setDemoSpeed(1);
    showDemo($('demo'), sex, ex.d).then(
      (ok) => { if (ok) { $('x-wait').classList.add('hidden'); syncDemoButtons(); } },
      (err) => { console.error(err); $('x-wait').textContent = 'Could not load the demo.'; },
    );
  } else stopDemo();
  renderPanel();
  $('panel').scrollTop = 0;
  relight();
  onResize();
}
function closeExercise() {
  if (!exercise) return;
  exercise = null;
  stopDemo();
  renderPanel();
  relight();
  onResize();
}
function syncDemoButtons() {
  const d = demoState();
  $('x-play').textContent = d.playing ? 'Pause' : 'Play';
  $('x-speed').classList.toggle('on', d.speed < 1);
}
function twinOf(s) {
  if (!s.side) return null;
  return structures.get(`${s.system}|${s.title}|${s.side === 'Left' ? 'Right' : 'Left'}`) || null;
}
function select(s, part = null, normal = null, fly = true) {
  if (view === 'body') return selectGroup(null);
  if (selected !== s) { isolated = false; exercise = null; stopDemo(); listLimit = 30; }
  selected = s;
  selectedPart = s && part && s.parts.size > 1 ? part : null;
  renderPanel();
  refresh();
  onResize();
  if (s && fly) focusOn(s, selectedPart, normal);
}

var selMuscle = null; // (var: read by showInside, which may run before this line)
// Body view: one muscle of the chosen group ({ id, title, part, side }), by a second tap
function selectMuscle(m) {
  if (m) { $('gather').innerHTML = ''; gather.t0 = -1; $('pin').classList.remove('wait', 'pulse', 'lefty'); } else if (selGroup) startGather(selGroup, selSide);
  selMuscle = m; exercise = null; stopDemo(); listLimit = 30; selPart = null;
  body?.lightMuscle(m ? m.id : null, true);
  renderPanel(); relight(); onResize();
}
function selectGroup(id, side = 0, normal = null, fly = true, point = null) {
  if (selMuscle) { selMuscle = null; body?.lightMuscle(null); }
  const fresh = id !== selGroup;
  if (fresh) { exercise = null; stopDemo(); listLimit = 30; selPart = null; openFrom(id ? point : null); }
  selGroup = id;
  selSide = (id && side) || 0;
  if (fresh) startGather(id, selSide);
  renderPanel();
  relight();
  onResize();
  if (id && fly && body) {
    // tapped: stay on the side the user is looking from; chosen otherwise: show it from its own side
    const from = side
      ? camera.position.clone().sub(controls.target).setY(0).normalize()
      : new THREE.Vector3(0, 0, BACK_GROUPS.has(id) ? -1 : 1);
    focusBox(body.boxOf(id, selSide), normal, from, 420);
  }
}
const BACK_GROUPS = new Set(['lats', 'traps', 'midback', 'lowerback', 'glutes', 'hamstrings', 'triceps', 'calves']);
const clearSelection = (fly = false) => (view === 'body' ? selectGroup(null, null, null, fly) : select(null, null, null, fly));

// ---------------------------------------------------------------- picking
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function aim(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
}
/** Body view: { id, side } of the muscle group under the pointer. */
function pickGroup(ev) {
  if (!body) return null;
  const r = canvas.getBoundingClientRect();
  return body.pick(renderer, camera, ev.clientX - r.left, ev.clientY - r.top, r.width, r.height);
}
function pick(ev) {
  aim(ev);
  const hits = raycaster.intersectObjects(pickables, false);
  const first = hits[0];
  if (!first) return null;
  // The tendon sheet of the obliques lies over the rectus abdominis; a click on the "six-pack" means the rectus.
  if (/abdominal oblique/i.test(first.object.userData.rec.structure.title)) {
    for (const h of hits) {
      if (h.distance - first.distance > 0.02) break;
      if (/^Rectus abdominis/i.test(h.object.userData.rec.structure.title)) return h;
    }
  }
  return first;
}
let down = null, hoverQueued = null, dragging = false, lastPointer = -1e9;
canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now() };
  dragging = true;
  lastPointer = performance.now();
  tween.active = false;
  $('hover-label').classList.add('hidden');
  $('hint').classList.add('fade');
});
window.addEventListener('pointerup', (e) => {
  dragging = false;
  if (!down || e.target !== canvas) return (down = null);
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const quick = performance.now() - down.t < 450;
  down = null;
  if (moved > 6 || !quick || !ready) return;
  if (view === 'body') {
    const g = pickGroup(e);
    if (g && g.id === selGroup && !exercise && partsShown?.id === g.id) {
      // a second tap inside a group that is shown in parts: the part under the finger (again on it: all of the group)
      aim(e);
      const hit = raycaster.intersectObject(body.mesh, false)[0]?.point, v = hit ? body.partAt(g.id, hit) : null;
      const q = v == null ? null : partsShown.parts.find((x) => v >= x.range[0] && v < x.range[1]);
      selPart = q && q.id !== selPart ? q.id : null; listLimit = 30;
      renderPanel(); relight();
    } else if (g && g.id === selGroup && !exercise) {
      // a second tap inside the chosen group: the one muscle under the finger (again on it: back to the group)
      const r = canvas.getBoundingClientRect();
      // The muscle under the finger is the anatomy piece under it: the ray of the tap against the pieces of this group
      // (the ones drawn in the window). Missing them all (between two pieces), it is the nearest of them.
      let m = null;
      const own = groupMuscles(g.id, g.side || 1);
      aim(e);
      const skinHit = raycaster.intersectObject(body.mesh, false)[0]?.point;
      if (own.length) {
        const hits = raycaster.intersectObjects(own.flatMap((x) => x.all), false);
        // what is drawn through the others is what the eye sees there, so it is what the tap means
        const hit = hits.find((h) => throughTitles.has(rowId(h.object))) || hits[0];
        const got = hit ? own.find((x) => x.all.includes(hit.object)) : skinHit ? own.reduce((p, q) => (p.at.distanceToSquared(skinHit) < q.at.distanceToSquared(skinHit) ? p : q)) : null;
        if (got) m = { id: 0, title: got.title, name: got.name, part: got.key, side: '', kind: 'muscle' };
      } else m = body.pickMuscle(renderer, camera, e.clientX - r.left, e.clientY - r.top, r.width, r.height); // (the pieces are not loaded yet)
      if (m) { if (!own.length) m.part = ''; aim(e); // (from the painted map: the whole muscle, its heads are not picked apart)
        m.at = raycaster.intersectObject(body.mesh, false)[0]?.point || null; }
      selectMuscle(m && m.title !== selMuscle?.title ? m : null);
    } else if (g) {
      aim(e);
      const hit = raycaster.intersectObject(body.mesh, false)[0]; // where on the body at rest: the muscle opens from there
      selectGroup(g.id, g.side, null, true, hit ? hit.object.worldToLocal(hit.point.clone()) : null);
    }
    return;
  }
  const hit = pick(e);
  if (!hit) return;
  const rec = hit.object.userData.rec;
  const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : null;
  // First click picks the whole muscle; clicking it again picks the part under the pointer.
  const part = selected === rec.structure && !selectedPart ? rec.part : null;
  select(rec.structure, part, n);
});
canvas.addEventListener('pointermove', (e) => {
  lastPointer = performance.now();
  if (dragging || e.pointerType !== 'mouse' || !ready) return;
  hoverQueued = e;
  $('hover-label').style.left = `${e.clientX}px`;
  $('hover-label').style.top = `${e.clientY}px`;
});
canvas.addEventListener('pointerleave', () => {
  hoverQueued = null;
  $('hover-label').classList.add('hidden');
  if (hoverGroup) { hoverGroup = null; relight(); }
});
function runHover() {
  if (!hoverQueued || performance.now() - lastPointer < 70) return;
  const e = hoverQueued;
  hoverQueued = null;
  const label = $('hover-label');
  if (view === 'body') {
    const g = pickGroup(e);
    canvas.style.cursor = g ? 'pointer' : 'grab';
    if ((g?.id || null) !== hoverGroup) { hoverGroup = g?.id || null; relight(); }
    if (!g) return label.classList.add('hidden');
    label.textContent = GROUP_BY_ID[g.id].label;
    label.style.left = `${e.clientX}px`;
    label.style.top = `${e.clientY}px`;
    return label.classList.remove('hidden');
  }
  const hit = pick(e);
  canvas.style.cursor = hit ? 'pointer' : 'grab';
  if (!hit) return label.classList.add('hidden');
  const s = hit.object.userData.rec.structure;
  label.textContent = s.side ? `${s.title} (${s.side.toLowerCase()})` : s.title;
  label.style.left = `${e.clientX}px`;
  label.style.top = `${e.clientY}px`;
  label.classList.remove('hidden');
}

// ---------------------------------------------------------------- UI wiring
$('panel-close').onclick = () => clearSelection();
$('w-parts').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  selPart = b.dataset.part || null;
  listLimit = 30;
  renderPanel();
  relight();
};
$('w-place').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  place = b.dataset.place;
  localStorage.setItem('h3d-place', place);
  listLimit = 30;
  renderPanel();
};
$('w-list').onclick = (e) => {
  if (e.target.closest('.more')) { listLimit = 1e9; return renderPanel(); }
  const b = e.target.closest('.ex');
  if (b) openExercise(shownList[+b.dataset.i].ex);
};
$('x-back').onclick = closeExercise;
$('x-play').onclick = () => { setDemoPlaying(!demoState().playing); syncDemoButtons(); };
$('x-speed').onclick = () => { setDemoSpeed(demoState().speed < 1 ? 1 : 0.4); syncDemoButtons(); };
$('view-seg').onclick = (e) => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); };
$('p-parts').onclick = (e) => {
  const b = e.target.closest('.chip');
  if (b?.dataset.groupBack) return selectMuscle(null);
  if (b?.dataset.partBack) { selPart = null; listLimit = 30; renderPanel(); relight(); return; }
  if (b && selected) select(selected, b.dataset.part || null);
};
$('btn-isolate').onclick = () => { isolated = !isolated; renderPanel(); refresh(); };
$('btn-hide').onclick = () => {
  if (!selected) return;
  for (const r of selected.records) if (!selectedPart || r.part === selectedPart) r.peeled = true;
  select(null);
};
$('btn-twin').onclick = () => { const t = selected && twinOf(selected); if (t) select(t); };
$('btn-showall').onclick = () => { for (const r of records) r.peeled = false; refresh(); };
$('btn-reset').onclick = () => { clearSelection(); resetView(); };
$('btn-muscles').onclick = () => { show.muscular = !show.muscular; if (!show.muscular && !show.skeletal) show.skeletal = true; refresh(); };
$('btn-bones').onclick = () => { show.skeletal = !show.skeletal; if (!show.muscular && !show.skeletal) show.muscular = true; refresh(); };
// Body view: the colour of the surface. The highlight is a shade redder on skin, where orange would get lost.
const TONES = [
  { id: 'grey', label: 'Grey', color: 0x8a8d92, roughness: 0.42, hi: 0xff5a1f },
  { id: 'bronze', label: 'Bronze', color: 0x98826f, roughness: 0.4, hi: 0xff4a1a },
  { id: 'skin', label: 'Skin', color: 0xb98466, roughness: 0.5, hi: 0xf02416 },
];
let toneAt = TONES.findIndex((t) => t.id === (localStorage.getItem('h3d-tone') || 'skin')); if (toneAt < 0) toneAt = 2; // skin by default: the figure has a face now
function applyTone() {
  const t = TONES[toneAt];
  setBodyTone(t.color, t.roughness, t.id === 'skin');
  $('btn-tone').textContent = `Tone: ${t.label}`;
}
$('btn-tone').onclick = () => { toneAt = (toneAt + 1) % TONES.length; localStorage.setItem('h3d-tone', TONES[toneAt].id); applyTone(); };
applyTone();
$('btn-look').onclick = () => { look = look === 'clay' ? 'color' : 'clay'; localStorage.setItem('h3d-look', look); applyLook(); };
$('btn-credits').onclick = () => $('credits').classList.remove('hidden');
$('credits-close').onclick = () => $('credits').classList.add('hidden');
$('btn-sex').onclick = () => { clearSelection(); $('intro').classList.remove('hidden'); };
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') (exercise ? closeExercise() : clearSelection()); });
for (const b of document.querySelectorAll('.choice')) b.onclick = () => start(b.dataset.sex);

// ---------------------------------------------------------------- loading
async function loadAll() {
  const draco = new DRACOLoader().setDecoderPath('/draco/');
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const progress = { muscular: 0, skeletal: 0 };
  const report = () => { $('load-pct').textContent = `${Math.round((progress.muscular * 0.7 + progress.skeletal * 0.3) * 100)}%`; };
  const get = (name, approxBytes) =>
    loader.loadAsync(`/models/${name}.glb`, (e) => { progress[name] = Math.min(1, e.loaded / (e.total || approxBytes)); report(); });
  const [muscular, skeletal, defs] = await Promise.all([
    get('muscular', 4503232),
    get('skeletal', 1863828),
    fetch('/data/definitions.json').then((r) => r.json()).catch(() => ({})),
  ]);
  definitions = defs;
  addSystem(skeletal.scene, 'skeletal');
  addSystem(muscular.scene, 'muscular');
  normalise();
  baseScale = root.scale.x;
  basePos.copy(root.position);
  // where the hanging arms begin, for the female reshaping
  const trunk = structureBox(findStructure(/^External abdominal oblique/i));
  const arm = structureBox(findStructure(/^Biceps brachii/i));
  if (trunk && arm) armStart = (Math.max(Math.abs(trunk.min.x), Math.abs(trunk.max.x)) + Math.min(Math.abs(arm.min.x), Math.abs(arm.max.x))) / 2;
  const hip = structureBox(findStructure(/^(Tensor fasciae latae|Gluteus medius)/i));
  const hand = structureBox(findStructure(/metacarpal/i));
  if (hip && hand) handStart = (Math.max(Math.abs(hip.min.x), Math.abs(hip.max.x)) + Math.min(Math.abs(hand.min.x), Math.abs(hand.max.x))) / 2;
  const delt = structureBox(findStructure(/^Deltoid/i));
  if (delt) armTop = (delt.min.y + (delt.max.y - delt.min.y) * 0.35) / HEIGHT;
  draco.dispose();
  loaded = true;
}

let loading = null;
const bodyLoader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/'));
/** Brings up the current view for the current sex; loads what it needs the first time. */
async function showView() {
  ready = false;
  const wait = (text) => { $('loading').classList.remove('hidden'); $('load-text').textContent = text; };
  try {
    if (view === 'body') {
      if (!bodies[sex]) { wait(`Loading the ${sex} body…`); $('load-pct').textContent = ''; }
      body = await (bodies[sex] ||= loadBody(sex, bodyLoader));
      if (!body.mesh.parent) scene.add(body.mesh);
    } else {
      if (!loaded) wait(`Loading ${sex} anatomy…`);
      await (loading ||= loadAll());
      if (sex === 'female' && !records[0].female) {
        wait('Shaping the female body…');
        $('load-pct').textContent = '';
        await new Promise((r) => setTimeout(r, 30));
      }
      applySex();
      refresh();
    }
  } catch (err) {
    console.error(err);
    if (view === 'body') bodies[sex] = null; else loading = null;
    wait('Could not load the 3D model. Reload the page to try again.');
    return false;
  }
  root.visible = view === 'muscles';
  for (const k in bodies) bodies[k]?.then((b) => { b.mesh.visible = view === 'body' && k === sex; }, () => {});
  syncFitted();
  document.body.dataset.view = view;
  for (const b of $('view-seg').children) b.classList.toggle('on', b.dataset.view === view);
  $('sex-label').textContent = sex === 'female' ? 'Female' : 'Male';
  $('hint').textContent = view === 'body' ? 'Drag to rotate · Scroll to zoom · Click a muscle to see its workouts' : 'Drag to rotate · Scroll to zoom · Click a muscle';
  applyLook();
  relight();
  $('loading').classList.add('hidden');
  for (const id of ['topbar', 'toolbar', 'skin-slider']) $(id).classList.remove('hidden');
  ready = true;
  return true;
}
async function setView(v) {
  if (v === view || !ready) return;
  // what was chosen carries over where it can: a muscle of the atlas to its group on the body
  const g = currentGroup();
  clearSelection();
  view = v;
  if (!(await showView())) return;
  if (v === 'body' && g) selectGroup(g);
  else resetView(0.8);
}
async function start(which) {
  clearSelection();
  sex = which;
  $('intro').classList.add('hidden');
  if (!(await showView())) return;
  // arrive with a slow turn so the body reads as 3D at once
  const h = figureHeight();
  const d = fitDistance(h * 0.56) * 1.02;
  controls.target.set(0, h * 0.52, 0);
  camera.position.set(Math.sin(0.9) * d * 1.25, h * 0.7, Math.cos(0.9) * d * 1.25);
  resetView(1.6);
}

// ---------------------------------------------------------------- frame loop
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const inset = panelInset(), sheet = sheetInset();
  // keep the figure centred in the space the panel leaves free
  if (inset || sheet) camera.setViewOffset(w, h, inset / 2, sheet / 2, w, h);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
onResize();
applyLook();

// The figure on the home screen, him or her, warms up all the time (src/warmup.js), turned or not, the pointer on it
// or not (picking follows the motion on the GPU); once a muscle is chosen it eases out, and back in from where it
// stopped when the choice is let go. Only in the Body view: the anatomy views keep their own idle motion.
const warm = { t: 0, k: 0 }, poses = {}; // poses: the hands-on-hips pose of each body, worked out once
function stepWarmup(dt) {
  const want = view === 'body' && !selected && !selGroup ? 1 : 0;
  warm.k += (want - warm.k) * Math.min(1, dt * (want < warm.k ? 4 : 0.8));
  if (warm.k > 0.002) warm.t += dt;
  // checks hold the figure still (dev.hold), at rest unless they name a moment of the warm-up (hold.warm, seconds)
  if (dev.hold) warm.k = dev.hold.warm === undefined ? 0 : 1;
  // the loop: the warm-up, then the hands on the hips for a few seconds (checks: hold.warm, hold.pose 0..1)
  const L = BODIES[sex].landmarks, at = loopAt(dev.hold?.warm ?? warm.t, !!L.hips); // (a body without the pose: the warm-up alone)
  const w = warmupAt(at.warm, L, bodyUniforms.uGird.value);
  bodyUniforms.uGird.value.multiplyScalar(warm.k);
  bodyUniforms.uWarm.value.set(warm.k, w.breath, w.tilt * warm.k);
  const k = (dev.hold?.pose ?? at.pose) * warm.k, P = (poses[sex] ||= L.hips ? vPose(L, L.hips) : null);
  if (!P) { bodyUniforms.uPW.value.w = 0; return; }
  bodyUniforms.uPA.value.set(P.A[0], P.A[1], P.A[2], P.A[3] * k);
  bodyUniforms.uPF.value.set(P.F[0], P.F[1], P.F[2], P.F[3] * k);
  bodyUniforms.uPH.value.set(P.H[0], P.H[1], P.H[2], P.H[3] * k);
  bodyUniforms.uPQ.value.set(P.T[0], P.T[1], P.T[2], P.T[3] * k);
  bodyUniforms.uPW.value.set(P.W[0], P.W[1], P.W[2], k);
}

const timer = new THREE.Timer();
timer.connect(document);
const pinPos = new THREE.Vector3();
function frame() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  idle.uTime.value += dt;
  const calm = dragging || performance.now() - lastPointer < 2500;
  const want = calm ? 0 : selected || selGroup ? 0.35 : 1;
  idle.uIdle.value += (want - idle.uIdle.value) * Math.min(1, dt * (want < idle.uIdle.value ? 7 : 1.2));
  if (dev.hold) { idle.uTime.value = dev.hold.time; idle.uIdle.value = dev.hold.idle; } // a fixed moment of the idle motion (checks)
  bodyUniforms.uTime.value = idle.uTime.value;
  stepReveal(performance.now());
  stepLit(dt);
  stepFlex(performance.now());
  bodyUniforms.uIdle.value = idle.uIdle.value;
  stepWarmup(dt);
  if (tween.active) {
    tween.t = Math.min(1, tween.t + dt / tween.dur);
    const k = 1 - Math.pow(1 - tween.t, 3);
    camera.position.lerpVectors(tween.p0, tween.p1, k);
    controls.target.lerpVectors(tween.t0, tween.t1, k);
    if (tween.t >= 1) tween.active = false;
  }
  controls.update();
  runHover();
  renderer.render(scene, camera);
  updateDemo(dt);
  if (selected || (selGroup && body)) {
    const box = selected ? structureBox(selected, selectedPart) : body.boxOf(selGroup, selSide);
    if (box) {
      if (!selected && selMuscle?.at) pinPos.copy(selMuscle.at).project(camera); else box.getCenter(pinPos).project(camera);
      const x = (pinPos.x * 0.5 + 0.5) * window.innerWidth, y = (-pinPos.y * 0.5 + 0.5) * window.innerHeight;
      $('pin').style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      $('pin').style.opacity = pinPos.z < 1 ? 1 : 0;
      const out = stepGather(performance.now());
      if (out) $('pin').style.transform = `translate(${out[0].toFixed(1)}px, ${out[1].toFixed(1)}px)`;
    }
  }
}
renderer.setAnimationLoop(frame);

// handy while developing and for automated checks
const dev = (window.__h3d = { THREE, RIGS, applyRig, bodyUniforms, tween, skinOpacity, hold: null, fits, fitLook,
  /** The anatomy pieces under a window in the skin, instead of the painted sculpt, for what is lit (comparison). */
  usePieces(on = true) { usePieces = !!on; showInside(); return usePieces; },
  /** Shows a fit that is not baked yet (an ArrayBuffer in the file's format) in place of the file's. */
  async setFitted(which, buf) {
    fitDebug = true;
    const old = await fits[which];
    if (old) { old.traverse((o) => o.isMesh && o.geometry.dispose()); old.removeFromParent(); }
    await (loading ||= loadAll());
    fits[which] = Promise.resolve(makeFitted(which, buf, await bodies[which]));
    return syncFitted();
  },
  /** The fitted anatomy pieces under a see-through skin, as the slider showed them before the skin was painted (comparison only). */
  fittedDebug(on = true) { fitDebug = !!on; return syncFitted(); },
  /** The fitted pieces of a body, loaded but not shown (the bake of the paint reads them: tools/paint-dev.js). */
  fittedOf(which) { return (fits[which] ||= loadFitted(which)); },
  /** The muscle under a point of the canvas (CSS pixels): { id, title, part, side, kind, name } or null (wear, head, hands, feet). */
  muscleAt(x, y) { return body && view === 'body' ? body.pickMuscle(renderer, camera, x, y, window.innerWidth, window.innerHeight) : null; },
  /** Lights one muscle on the skin (an id of muscleAt; `whole`: with the other heads or parts of that muscle), or none. */
  lightMuscle(id, whole = false) { return body ? body.lightMuscle(id, whole) : null; },
  scene, camera, renderer, controls, structures, records, fitBase, select, selectGroup, groupMuscles, coveredOf, setView, openExercise, idle, demoState,
  get sex() { return sex; }, get selected() { return selected; }, get view() { return view; }, get group() { return selGroup; },
  get exercises() { return exercises; }, get exercise() { return exercise; }, get ready() { return ready; }, get body() { return body; },
});
