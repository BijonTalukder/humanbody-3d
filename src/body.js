// The "Body" view: one sculpted figure per sex. Every vertex knows its muscle group (a byte per vertex,
// made by tools/classify.html), so a group can be lit up and clicked although the sculpt is one surface.
import * as THREE from 'three';
import { BODIES } from './bodies.js';
import { GROUPS } from './groups.js';
import { decodePaint } from './paint.js';

const N = GROUPS.length + 1; // 0 = no group (head, hands, feet)
const INDEX = Object.fromEntries(GROUPS.map((g, i) => [g.id, i + 1]));

// The look of the muscles (uMuscle = 1). Colours are those of the surface itself; the light makes them lighter.
//   fibre: how much lighter and darker the fibres make the colour; bump: how deep they are for the light;
//   rough: roughness of the flesh (the tendons are a little rougher); groove: how dark the line between two muscles is.
export const MUSCLE_LOOK = { muscle: 0xb24a3c, tendon: 0xe8dcd2, shade: 0x6a2018, glow: 0x1c0806, fibre: 0.4, bump: 1.0, rough: 0.42, groove: 0.5 }; // the red of an anatomy plate; tendons and sheaths a glossy off-white (a pale flesh read as skin showing through), the muscle running into them over a few millimetres; a little sheen
const CAP = 0.02; // metres: the border distances of the paint run up to here (tools/paint-dev.js)

export const bodyUniforms = {
  uTime: { value: 0 },
  uIdle: { value: 1 },
  // the warm-up (src/warmup.js): how far each shoulder turns up and back about the joint at the top of the breastbone
  // (rad: left up, left back, right up, right back), and x: how much the warm-up has the body instead of the idle
  // motion's swing and look round, y: its breath 0..1, z: the head tipped to his left (rad: the top of it to +x; - to his right)
  uGird: { value: new THREE.Vector4() },
  // a held pose of the arms (warmup.js: vPose): turns of the upper arm about the shoulder, the forearm about the elbow
  // and the hand about the wrist, each an axis (of his left side, x > 0; mirrored for the right) and an angle already
  // scaled by how far into the pose; uPW: the wrist at rest, and how far into the pose (0: none)
  uPA: { value: new THREE.Vector4(1, 0, 0, 0) }, uPF: { value: new THREE.Vector4(1, 0, 0, 0) }, uPH: { value: new THREE.Vector4(1, 0, 0, 0) }, uPQ: { value: new THREE.Vector4(1, 0, 0, 0) }, uPW: { value: new THREE.Vector4() },
  uWarm: { value: new THREE.Vector3() },
  uW: { value: new Float32Array(N) }, // how strongly each group is lit, 0..1
  uHi: { value: new THREE.Color(0xff5a1f) },
  uHi2: { value: new THREE.Color(0xffc23a) }, // the one muscle picked out inside a lit group: its own colour
  uCloth: { value: new THREE.Color(0x1d1f25) }, // gym wear
  uBand: { value: new THREE.Color(0x34373f) }, uStripe: { value: new THREE.Color(0xb9bcc4) }, // its waistband and side stripe
  uCav: { value: 1 }, // how strongly the grooves between the muscles are drawn
  uPart: { value: new THREE.Vector3(0, -1, 2) }, // one part of a group picked out: group index (0: none), from, to (of aPart)
  uSkin: { value: 1 }, // how solid the skin is where it fades (aFade), 0..1
  uLift: { value: 0 }, // see-through skin: metres the wear is drawn nearer the eye than it lies (see `lift` below)
  // The muscle look, painted on the skin itself (models/new/<sex>.paint.bin, src/paint.js): 0 the skin, 1 the muscles.
  uMuscle: { value: 0 },
  uMCol: { value: new THREE.Color(MUSCLE_LOOK.muscle) }, uMTendon: { value: new THREE.Color(MUSCLE_LOOK.tendon) },
  uMShade: { value: new THREE.Color(MUSCLE_LOOK.shade) }, uMGlow: { value: new THREE.Color(MUSCLE_LOOK.glow) },
  uMLook: { value: new THREE.Vector4(MUSCLE_LOOK.fibre, MUSCLE_LOOK.bump, MUSCLE_LOOK.rough, MUSCLE_LOOK.groove) },
  uSee: { value: 0.8 }, // how see-through that window is: enough to see the pieces, with the smooth skin still veiling their roughness
  uLitK: { value: 1 }, // 0..1 on all that is lit: it comes and goes gradually (main.js)
  // the parts of a one-muscle group (upper, mid and lower chest), each in a colour: uPT = (first border, second border, on, -) of aPart; uPC the colours, lowest part first
  uPT: { value: new THREE.Vector4(0, 9, 0, 0) }, uPC: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
  uIn: { value: 0 }, // 1: what is lit is a window in the skin on the anatomy pieces under it (main.js draws them), not painted flesh
  uRev: { value: new THREE.Vector4(0, 0, 0, 9) }, // the lit muscle opening from a tapped point: the point (of the body at rest), and how far it has got, metres
  uMLit: { value: 0 }, // 1 while one muscle is lit (lightMuscle): its measure is in aMs.w
};

const GLSL = /* glsl */ `
attribute float aGroup; attribute vec2 aArm; attribute float aCav; attribute vec4 aFa; attribute vec4 aFb; attribute vec4 aGa; attribute vec4 aGb; attribute float aCloth; attribute float aPart; attribute vec2 aWear; attribute vec2 aFade; /* x: where the skin fades; y: depth inside what is lit (lightDepth) */ attribute vec4 aMs; attribute vec2 aMu;
uniform float uTime; uniform float uIdle; uniform float uW[${N}]; uniform vec3 uPart; uniform float uLift;
uniform vec3 uS; uniform vec3 uE; uniform vec4 uChest; uniform vec4 uNeck; uniform vec4 uGird; uniform vec3 uWarm; uniform vec4 uPA; uniform vec4 uPF; uniform vec4 uPH; uniform vec4 uPQ; uniform vec4 uPW;
varying float vLd;
varying float vCav; varying float vCloth; varying vec2 vWear; varying vec4 vFa; varying vec4 vFb; varying vec4 vWa; varying vec4 vWb; varying float vPart; varying float vPartOn; varying float vFade; varying vec4 vMs; varying vec2 vMu; varying vec3 vRest;
invariant gl_Position; // the skin is drawn twice when it is see-through (depth, then colour): both have to land on the same depth
vec3 rotX(vec3 p, vec3 c, float a) { float s = sin(a), k = cos(a); vec3 d = p - c; return c + vec3(d.x, k * d.y - s * d.z, s * d.y + k * d.z); }
vec3 rotZ(vec3 p, vec3 c, float a) { float s = sin(a), k = cos(a); vec3 d = p - c; return c + vec3(k * d.x - s * d.y, s * d.x + k * d.y, d.z); }
vec3 rotY(vec3 p, vec3 c, float a) { float s = sin(a), k = cos(a); vec3 d = p - c; return c + vec3(k * d.x + s * d.z, d.y, -s * d.x + k * d.z); }
// How much of the trunk goes with the shoulder as it is shrugged or rolled (the arm itself, aArm.x, goes wholly):
// in front from nothing at the breastbone to all of it at the shoulder, the upper chest only partly; behind, the
// shoulder blade, from a little off the spine down to its lower corner; on top the trapezius, but not the neck, and
// nothing at all from the jaw up.
// By position at rest, so skin, the pieces under it and picking all agree (blender/rig.py: warmup does the same
// with the shoulder bones).
float girdle(vec3 p) {
  float ax = abs(p.x);
  float front = smoothstep(-0.03, 0.03, p.z - uS.z);
  float lat = mix(smoothstep(0.03, 0.12, ax), smoothstep(0.015, 0.16, ax), front);
  float lo = mix(smoothstep(uChest.x - 0.08, uChest.y - 0.06, p.y), smoothstep(uChest.x - 0.04, uChest.y - 0.02, p.y), front);
  float neck = smoothstep(uNeck.x - 0.03, uNeck.x + 0.05, p.y) * (1.0 - smoothstep(0.06, 0.13, ax));
  float head = smoothstep(uNeck.x + 0.01, uNeck.x + 0.07, p.y); // nothing from the jaw up: ears and hair stay with the head
  return lat * lo * (1.0 - neck) * (1.0 - head);
}
vec3 rotA(vec3 p, vec3 c, vec3 k, float a) { vec3 d = p - c; float s = sin(a), q = cos(a); return c + d * q + cross(k, d) * s + k * dot(k, d) * (1.0 - q); }
vec3 bodyIdle(vec3 p) {
  float side = p.x < 0.0 ? -1.0 : 1.0;
  vec3 S = vec3(uS.x * side, uS.yz), E = vec3(uE.x * side, uE.yz);
  // a held pose (hands on the hips): the hand turns about the wrist, the forearm about the elbow, the arm about the
  // shoulder, innermost first, all by where the point lies at rest. The hand is what lies past the wrist on the line
  // from the elbow (aArm.y carries forearm and hand alike).
  if (uPW.w > 0.0) {
    vec3 Wr = vec3(uPW.x * side, uPW.yz), m = vec3(1.0, side, side); // (an axis mirrored in x: its y and z change sign)
    float tt = dot(p - E, Wr - E) / dot(Wr - E, Wr - E), fk = smoothstep(0.12, 0.88, aArm.y); // (the weight sharpened: a bend this deep in a soft weight reads as a hose, not an elbow)
    float hk = smoothstep(0.84, 1.08, tt) * fk;
    // the elbow bent, the biceps swells: the front of the upper arm (the side the forearm folds to) pushed out from its
    // axis, most at the middle of the belly, in proportion to the arm's own thickness there
    vec3 ax = normalize(E - S); float ta = dot(p - S, E - S) / dot(E - S, E - S);
    vec3 r = p - S - ax * dot(p - S, ax), fr = normalize(vec3(0.0, 0.0, 1.0) - ax * ax.z);
    float front = smoothstep(-0.1, 0.75, dot(normalize(r + 1e-6), fr));
    p += r * 0.2 * uPW.w * front * smoothstep(0.12, 0.45, ta) * (1.0 - smoothstep(0.68, 0.97, ta)) * aArm.x * (1.0 - fk);
    p = rotA(p, Wr, uPH.xyz * m, uPH.w * hk);
    p = rotA(p, E, uPF.xyz * m, uPF.w * fk);
    float ak = clamp((aArm.x - 0.06) / 0.94, 0.0, 1.0);
    p = rotA(p, S, uPQ.xyz * m, uPQ.w * ak * max(fk, smoothstep(0.08, 0.92, ta))); // the twist, from none at the shoulder to all of it at the elbow
    p = rotA(p, S, uPA.xyz * m, uPA.w * ak); // (a trace of arm weight down the side would draw a sliver out of the waist)
  }
  float calm = (1.0 - uWarm.x) * (1.0 - uPW.w); // the warm-up and a pose take the place of the idle swing and look round
  // warm-up: the shoulder turns about the top of the breastbone, up (about z) and back (about y); the arm hangs on,
  // taking back most of the shoulder's turn about its own joint, so it swings a little as a loose arm does
  vec2 g2 = side > 0.0 ? uGird.xy : uGird.zw;
  if (uWarm.x > 0.0) {
    vec3 C = vec3(0.03 * side, uChest.y + 0.02, uS.z + 0.01);
    float g = max(aArm.x, girdle(p));
    p = rotY(rotZ(p, S, -0.85 * side * g2.x * aArm.x), S, -0.85 * side * g2.y * aArm.x);
    p = rotY(rotZ(p, C, side * g2.x * g), C, side * g2.y * g);
  }
  // arms: the elbow bends a little and lets go again, the arm swings from the shoulder, each side in its
  // own time, like someone loosening up between sets
  float ph = uTime * 0.85 + side * 0.9;
  p = rotX(p, E, -(0.15 + 0.15 * sin(ph + 1.1)) * aArm.y * uIdle * calm);
  p = rotX(p, S, 0.085 * sin(ph) * aArm.x * uIdle * calm);
  p = rotZ(p, S, side * 0.045 * (0.5 + 0.5 * sin(uTime * 0.6 + side)) * aArm.x * uIdle * calm);
  // breathing: the ribcage widens forward, shoulders and head ride up (in the warm-up's time while it plays)
  float live = max(uIdle, uWarm.x); // (the warm-up goes on while the idle motion is calmed for the pointer)
  float trunk = (1.0 - aArm.x) * live;
  float e = mix(0.5 + 0.5 * sin(uTime * 1.5), uWarm.y, uWarm.x);
  float wy = smoothstep(uChest.x - 0.14, uChest.x + 0.05, p.y) * (1.0 - smoothstep(uChest.y, uChest.y + 0.09, p.y));
  float wx = 1.0 - smoothstep(uChest.w * 0.85, uChest.w * 1.25, abs(p.x));
  float w = wy * wx * trunk;
  p.z = uChest.z + (p.z - uChest.z) * (1.0 + 0.045 * e * w);
  p.x *= 1.0 + 0.012 * e * w;
  p.y += 0.005 * e * smoothstep(uChest.x - 0.05, uChest.y, p.y) * live;
  // head and neck: a slow look left and right, a slight nod
  float inNeck = 1.0 - smoothstep(uNeck.y - 0.05, uNeck.y + 0.01, p.y);
  float hw = smoothstep(uNeck.x, uNeck.y, p.y) * (1.0 - inNeck * smoothstep(uNeck.w, uNeck.w * 1.6, abs(p.x))) * trunk;
  float look = hw * calm * uIdle / max(live, 1e-3); // (the look round is the idle motion's: calmed for the pointer)
  float yaw = (0.2 * sin(uTime * 0.37) + 0.07 * sin(uTime * 0.83 + 1.3)) * look;
  float pitch = 0.06 * sin(uTime * 0.51 + 0.7) * look;
  vec2 q = p.xz - vec2(0.0, uNeck.z);
  float c = cos(yaw), s = sin(yaw);
  p.xz = vec2(c * q.x + s * q.y, -s * q.x + c * q.y) + vec2(0.0, uNeck.z);
  p = rotX(p, vec3(0.0, uNeck.x, uNeck.z), pitch);
  p = rotZ(p, vec3(0.0, uNeck.x, uNeck.z), -uWarm.z * hw); // warm-up: the head tipped to one side, the neck bending under it
  // the weight shifts from one leg to the other, very slightly
  p.x += 0.004 * sin(uTime * 0.6) * p.y * uIdle;
  return p;
}`;

// ---- The muscle look on the skin. Everything it does is inside `if (mK > 0.0)`: with the slider at "Skin" the
// surface is computed exactly as it was before there was any paint.
//   vMs.xyz: the distance to the nearest border between two muscles, three times, each with a sign that is one bit
//            of the muscle's colour (0..7, no two muscles that meet have the same). Between two vertices that lie in
//            different muscles at least one of the three changes sign, so the smallest of their absolute values is
//            zero exactly on the border, inside the triangle, and the border is a thin smooth line. (One distance
//            without a sign never reaches zero between two vertices: it would give beads along the mesh edges.)
//   vMs.w:   the same for the one muscle that is lit: positive inside it, negative outside.
//   vMu.x:   the stripe coordinate, metres across the fibres; vMu.y: tendon, 0..1.
// The fibres are ridges of f(u): two sizes, each faded out as it gets smaller than a pixel (no shimmer from afar),
// lighter and darker in colour, and tilting the normal so that the light runs along them.
const MUSCLE_GLSL = /* glsl */ `
uniform float uMuscle; uniform float uPaint; uniform float uMLit; uniform vec4 uRev; uniform vec3 uHi2; uniform float uIn; uniform float uSee; uniform float uLitK; uniform vec4 uPT; uniform vec3 uPC[3]; uniform vec3 uMCol; uniform vec3 uMTendon; uniform vec3 uMShade; uniform vec3 uMGlow; uniform vec4 uMLook;
varying vec4 vMs; varying vec2 vMu; varying vec3 vRest; varying float vLd;
float mK; vec2 mBump; float mRough; vec3 mSx; vec3 mSy; float hL; float hWave;
float mHash(float i) { return fract(sin(i * 127.1) * 43758.5453); }
// a row of ridges of uneven height, the crest not in the middle: x counts ridges; returns height 0..1 and its slope
vec2 mRidge(float x) {
  float i = floor(x), f = x - i, a = 0.45 + 0.55 * mHash(i), c = 0.3 + 0.4 * mHash(i + 71.0);
  float t = f < c ? f / c : (1.0 - f) / (1.0 - c);
  return vec2(a * t * t * (3.0 - 2.0 * t), a * 6.0 * t * (1.0 - t) * (f < c ? 1.0 / c : -1.0 / (1.0 - c)));
}
// smooth noise in space, 0..1 (the fibres are not ruled lines: they waver a little and are not equally marked everywhere)
float mNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float n = dot(i, vec3(1.0, 57.0, 113.0));
  vec4 a = fract(sin(vec4(n, n + 1.0, n + 57.0, n + 58.0)) * 43758.5453), b = fract(sin(vec4(n + 113.0, n + 114.0, n + 170.0, n + 171.0)) * 43758.5453);
  vec4 m = mix(a, b, f.z); vec2 q = mix(m.xy, m.zw, f.y);
  return mix(q.x, q.y, f.x);
}`;
const MUSCLE_COLOUR = /* glsl */ `
  float mCan = uPaint * vFade * (1.0 - hCloth); // where there is muscle paint to show
  mK = max(uMuscle, hL * (1.0 - uIn)) * mCan; mBump = vec2(0.0); mRough = 0.5;
  vec3 mAbs = abs(vMs.xyz);
  float mD = min(mAbs.x, min(mAbs.y, mAbs.z)) * ${CAP.toFixed(3)}; // metres to the nearest border
  vec2 mDu = vec2(dFdx(vMu.x), dFdy(vMu.x));
  if (mK > 0.0) {
    float mFw = length(mDu); // of u
    float mT = smoothstep(0.1, 0.9, vMu.y);
    const float P1 = 0.00105, P2 = 0.0041;
    // each size is gone before a ridge of it is as small as two and a half pixels; a third, coarse one (bundles) is left for the whole figure
    const float P3 = 0.014;
    float k1 = 1.0 - smoothstep(0.14, 0.4, mFw / P1), k2 = 1.0 - smoothstep(0.14, 0.4, mFw / P2), k3 = 1.0 - smoothstep(0.14, 0.4, mFw / P3);
    float mU = vMu.x + 0.0007 * (mNoise(vRest * 95.0) - 0.5) * k2;
    vec2 r1 = mRidge(mU / P1), r2 = mRidge(mU / P2 + 13.7);
    float mS = (1.0 - 0.75 * mT) * (0.55 + 0.9 * mNoise(vRest * 38.0)); // tendon: nearly smooth
    mS *= smoothstep(0.0012, 0.006, mD);
    mS *= mix(1.0, 0.85, hL); // lit: the same fibres (the colour of its group lies over the flesh, it does not paint it out) // u starts anew in every muscle: no fibres in the triangles that cross a border
    vec2 r3 = mRidge(vMu.x / P3 + 5.3);
    float mH = k1 * 0.5 * (r1.x - 0.36) + k2 * 0.5 * (r2.x - 0.36) + k3 * 0.22 * (r3.x - 0.36);
    mBump = (k1 * 0.00008 * r1.y / P1 + k2 * 0.00026 * r2.y / P2 + k3 * 0.0003 * r3.y / P3) * mDu * (uMLook.y * mS * mK);
    // a lit muscle is the same flesh in the colour of its group: fibres, bellies and tendons stay to be seen
    const vec3 mLum = vec3(0.3, 0.55, 0.15);
    vec3 mDye = hCol * clamp(1.35 * dot(uMCol, mLum) / max(dot(hCol, mLum), 0.01), 0.0, 1.4); // the group's hue, as dark as flesh: dyed muscle, not paint
    vec3 mC = mix(mix(uMCol, mDye, 0.88 * hL), mix(uMTendon, mix(uMTendon, mDye * 1.5, 0.3), hL), mT) * (1.0 + uMLook.x * mS * mH);
    // between two muscles: a dark line that is soft towards the bellies, and beside it the pale edge of the sheath
    float mGw = max(0.0008, 0.9 * mPx), mEw = max(0.0028, 2.0 * mPx);
    float mGroove = 1.0 - smoothstep(0.2 * mGw, mGw, mD), mEdge = 1.0 - smoothstep(mGw, mGw + mEw, mD);
    // ... drawn in full where the sculpt has a groove (vCav > 0), faintly where two muscles meet on a smooth surface
    float mCut = mix(0.5, 1.0, smoothstep(-0.3, 0.5, vCav));
    mC = mix(mC, mix(uMTendon, mix(uMTendon, hCol, 0.55), hL) * 0.92, 0.3 * mEdge * (1.0 - mT) * mCut);
    mC *= 1.0 - uMLook.w * mGroove * min(1.0, 0.002 / mGw) * (1.0 - 0.8 * mT) * mCut;
    float mBelly = smoothstep(0.0, 0.011, mD);
    mC *= mix(mix(1.0, 0.74, mCut), 1.0, mBelly * (2.0 - mBelly)); // a belly is fullest in its middle, and falls away to the line
    mRough = uMLook.z - 0.16 * mT - 0.1 * mS * mH; // tendon: smooth and glossy, as a sheath of fibres is
    diffuseColor.rgb = mix(diffuseColor.rgb, mC, mK);
  }`;
const MUSCLE_NORMAL = /* glsl */ `
  if (mK > 0.0) {
    // the fibres tilt the normal (as a height map would: the slope of the ridges times how u runs on the screen)
    vec3 mR1 = cross(-mSy, normal), mR2 = cross(normal, -mSx);
    float mDet = dot(-mSx, mR1);
    normal = normalize(abs(mDet) * normal - sign(mDet) * (mBump.x * mR1 + mBump.y * mR2));
    // flesh turning away from the eye goes deeper and redder, not grey
    float mFace = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
    diffuseColor.rgb *= mix(vec3(1.0), mix(uMShade / max(uMCol, vec3(0.001)), vec3(1.0), smoothstep(0.0, 0.85, mFace)), mK);
  }`;
// one muscle lit (lightMuscle): the colour and the line of a lit group, by the measure in vMs.w
const MUSCLE_LIT = /* glsl */ `
  if (uMLit > 0.5 && uIn < 0.5) { // (over the anatomy pieces the picked muscle is shown by their colours: main.js showInside)
    float lE = length(vec2(dFdx(vMs.w), dFdy(vMs.w)));
    float lIn = (lE > 0.000001 ? smoothstep(-hSoft, 0.005, vMs.w / lE * mPx) : step(0.0, vMs.w)) * vFade * (1.0 - hCloth);
    lIn *= 0.16 + 0.84 * smoothstep(0.0, 0.7, vMs.w); // deepening from its border inwards, as a lit group does (vMs.w: 1 is 2 cm inside)
    float lRim = 0.0;
    hCol = mix(hCol, uHi2, lIn); hRim = max(hRim * (1.0 - lIn), lRim); hL = max(hL * 0.5 * (1.0 - uIn), lIn); // the rest of its group stays, paler
  }`;

// The muscles are fitted a hair under the skin and here and there come through it by less than a millimetre.
// Under see-through skin that is nothing, but on the black wear it is a bright dot. So the wear's depth (not its
// place on the screen) is drawn a little nearer the eye while the skin is see-through.
// The normal turns with the motion (a head tipped to one side would otherwise keep the light it had at rest): it is
// sent where a point just off the surface goes. After project_vertex's idleWorld, in a lit material.
const NORMAL = `
         #ifndef FLAT_SHADED
         { vec3 nW = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz);
           vNormal = normalize((viewMatrix * vec4(bodyIdle((modelMatrix * vec4(transformed, 1.0)).xyz + nW * 0.003) - idleWorld.xyz, 0.0)).xyz); }
         #endif`;
const LIFT = 'mvPosition.xyz -= normalize(mvPosition.xyz) * (uLift * aCloth);';
function landmarkUniforms(L) {
  return {
    uPaint: { value: 0 }, // 1 once this body has its muscle paint
    uS: { value: new THREE.Vector3(...L.S) },
    uE: { value: new THREE.Vector3(...L.E) },
    uChest: { value: new THREE.Vector4(L.trunk[2] - 0.02, L.trunk[3], -0.03, L.S[0] * 0.85) },
    uNeck: { value: new THREE.Vector4(L.trunk[4] - 0.01, L.chin + 0.03, -0.02, 0.07) },
  };
}
const drawnMaterials = [];
const partGeos = []; // the sculpts loaded so far (lightPart)
let partShown = 0; // the group whose measure is in aPart
const tone = { color: 0x8a8d92, roughness: 0.42, own: false };
/** The colour of the body surface (grey clay, bronze, skin): applies to both sculpts. */
export function setBodyTone(color, roughness, own = false) {
  tone.color = color; tone.roughness = roughness; tone.own = own;
  for (const m of drawnMaterials) paint(m);
}
// own: the figure's own skin (the tone its head's texture runs into at the neck) rather than one colour for all
function paint(m) {
  const skin = tone.own && m.userData.skin;
  if (m.userData.head) m.userData.tint.value.set(tone.color).convertSRGBToLinear(), (m.userData.tintOn.value = skin ? 0 : 1);
  else { if (skin) m.color.copy(skin); else m.color.set(tone.color); }
  m.roughness = skin ? 0.62 : tone.roughness;
}
// inner: the same sculpt a few millimetres under the skin, all of it painted as muscle, never see-through. Under a
// window in the skin (uIn) it is what shows: real flesh with the gym body's own forms, in the colours of what is lit,
// and the skin over it like glass.
const INNER_DEPTH = 0.004;
// under the anatomy pieces (when they are shown instead): the same inner body, three centimetres further from the eye
// in the depth test only, so every piece near the surface is before it and only where none is - a gap between two
// pieces, a ragged edge of one - the painted muscle shows, in the same colours, and not a hole
const innerDeep = { value: 0 };
function material(own, source, inner = false) {
  const m = new THREE.MeshStandardMaterial({ color: tone.color, roughness: tone.roughness, metalness: 0 });
  if (own.skin) m.userData.skin = own.skin;
  if (!inner) { drawnMaterials.push(m); paint(m); }
  m.customProgramCacheKey = () => (inner ? 'h3d-body-inner' : 'h3d-body-skin'); // (the same onBeforeCompile would otherwise share one program)
  if (source?.normalMap) {
    m.normalMap = source.normalMap;
    m.normalScale.copy(source.normalScale || new THREE.Vector2(1, 1)).multiplyScalar(1.15);
  }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, bodyUniforms, own);
    if (inner) Object.assign(shader.uniforms, { uIn: { value: 0 }, uMuscle: { value: 1 }, uSkin: { value: 1 }, uLift: { value: 0 }, uDeep: innerDeep });
    shader.fragmentShader = `#define INNER ${inner ? 1 : 0}\n` + shader.fragmentShader;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL}`)
      .replace(
        '#include <project_vertex>',
        `${inner ? `transformed -= normalize(objectNormal) * ${INNER_DEPTH.toFixed(4)};` : ''}
         vFa = aFa; vFb = aFb;
         vWa = aFa * vec4(uW[int(aGa.x + 0.5)], uW[int(aGa.y + 0.5)], uW[int(aGa.z + 0.5)], uW[int(aGa.w + 0.5)]);
         vWb = aFb * vec4(uW[int(aGb.x + 0.5)], uW[int(aGb.y + 0.5)], uW[int(aGb.z + 0.5)], uW[int(aGb.w + 0.5)]);
         vCav = aCav; vCloth = aCloth; vWear = aWear; vFade = aFade.x; vMs = aMs; vMu = aMu; vLd = aFade.y; vRest = position; vPart = aPart; vPartOn = dot(aFa, vec4(lessThan(abs(aGa - uPart.x), vec4(0.5)))) + dot(aFb, vec4(lessThan(abs(aGb - uPart.x), vec4(0.5))));
         vec4 mvPosition = vec4( transformed, 1.0 );
         vec4 idleWorld = modelMatrix * mvPosition;
         idleWorld.xyz = bodyIdle( idleWorld.xyz );${NORMAL}
         mvPosition = viewMatrix * idleWorld;
         ${LIFT}
         gl_Position = projectionMatrix * mvPosition;${inner ? `
         if (uDeep > 0.0) { float dK = uDeep * 0.03 / max(abs(dot(normalize(transformedNormal), normalize(-mvPosition.xyz))), 0.25); vec4 dP = projectionMatrix * (mvPosition + vec4(normalize(mvPosition.xyz) * dK, 0.0)); gl_Position.z = dP.z / dP.w * gl_Position.w; }` : ''}`,
      );
    if (inner) shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uDeep;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHi; uniform vec3 uCloth; uniform vec3 uBand; uniform vec3 uStripe; varying vec2 vWear; uniform float uCav; uniform vec3 uPart; uniform float uSkin; varying float vFade; varying float vPart; varying float vPartOn; varying float vCav; varying float vCloth; varying vec4 vFa; varying vec4 vFb; varying vec4 vWa; varying vec4 vWb;\nfloat hAmt; vec3 hCol; float hCloth;\n' + MUSCLE_GLSL)
      // Every group has one of eight channels, no two neighbours the same. A channel holds how much of its group
      // is here: 1 inside, falling to 0 across the border. The strongest channel is the group of this pixel,
      // which gives a flat fill with a sharp edge, and where the two strongest are level the border is drawn:
      // a dark line about two pixels wide, round the groups that are lit (the chosen muscle, or those an exercise works).
      .replace('#include <color_fragment>', `#include <color_fragment>
  float hCw = fwidth(vCloth) + 0.0001;
  hCloth = smoothstep(0.5 - hCw, 0.5 + hCw, vCloth); // gym wear: a dark matte cloth; a lit muscle is coloured over it
  #if INNER
  hCloth = 0.0; // under the skin there is no wear: the muscles go on under the shorts
  #endif
  vec2 hTw = fwidth(vWear) + 0.0001, hTr = smoothstep(0.5 - hTw, 0.5 + hTw, vWear); // x: waistband, y: side stripe
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(mix(uCloth, uBand, hTr.x), uStripe, hTr.y), hCloth);
  float hF[8] = float[8](vFa.x, vFa.y, vFa.z, vFa.w, vFb.x, vFb.y, vFb.z, vFb.w);
  float hW[8] = float[8](vWa.x, vWa.y, vWa.z, vWa.w, vWb.x, vWb.y, vWb.z, vWb.w);
  int hI = 0, hJ = 0; float hA = -1.0, hB = -1.0;
  for (int i = 0; i < 8; i++) { if (hF[i] > hA) { hB = hA; hJ = hI; hA = hF[i]; hI = i; } else if (hF[i] > hB) { hB = hF[i]; hJ = i; } }
  float hD = hA - hB, hE = length(vec2(dFdx(hD), dFdy(hD))); // the slope itself: fwidth would make slanting lines thicker
  mSx = dFdx(vViewPosition); mSy = dFdy(vViewPosition);
  float mPx = max(length(mSx), length(mSy)); // metres a pixel covers
  float hSoft = max(0.0035, 1.5 * mPx); // metres: how soft the edge of what is lit is
  float hPx = clamp(2.9 / length(vViewPosition), 0.55, 1.9);
  // how much of the group on this side of the border is lit, and of the one on the other side: the lit amount
  // goes from the one to the other across the border, softly, so the colour ends in the groove and not on a hard line
  float hWi = clamp(hW[hI] / max(hA, 0.001), 0.0, 1.0), hWj = clamp(hW[hJ] / max(hB, 0.001), 0.0, 1.0);
  // the colour is deepest in the middle of the group and thins out towards its border over a few centimetres
  const float FEATHER = 0.03;
  float hDm = hE > 0.00001 ? hD / hE * mPx : 1.0; // metres from the border
  float hT = smoothstep(-hSoft, FEATHER, hDm), hU = smoothstep(-hSoft, FEATHER, -hDm);
  float hWt = hWi;
  // one part of the chosen group: it keeps the full colour, the rest of the group is the same colour but pale
  float pOn = step(0.3, vPartOn) * step(0.5, uPart.x) * step(0.9, hWt);
  float pW = length(vec2(dFdx(vPart), dFdy(vPart))) + 0.00001;
  float pS = hSoft / max(mPx, 0.000001) * pW; // the soft edge, in the measure of the part
  float pIn = smoothstep(uPart.y - pS, uPart.y + pS, vPart) * (1.0 - smoothstep(uPart.z - pS, uPart.z + pS, vPart));
  float pRest = pOn * (1.0 - pIn);
  float hHover = step(hWt, 0.1) * step(0.01, hWt); // a weight under 0.1 is the pointer resting on a group
  float hAi = hWi > 0.1 ? min(1.0, hWi * 2.4) * (1.0 - 0.62 * pRest) : 0.0, hAj = hWj > 0.1 ? min(1.0, hWj * 2.4) : 0.0;
  hL = min(1.0, hAi * hT + hAj * hU);
  // ... and it deepens all the way in from the border to the middle of what is lit (vLd: 0 at the border, 1 deep inside; lightDepth)
  hL *= 0.16 + 0.84 * smoothstep(0.0, 1.0, vLd);
  vec3 hAmber = mix(uHi, vec3(1.0, 0.74, 0.2), 0.8); // helpers of an exercise: amber, the main muscle the colour of its group
  hCol = mix(mix(hAmber, uHi, smoothstep(0.5, 0.9, hWj)), mix(hAmber, uHi, smoothstep(0.5, 0.9, hWi)), hAi + hAj > 0.0 ? clamp((hAi * hT) / max(hAi * hT + hAj * hU, 0.0001), 0.0, 1.0) : 1.0);
  // a light rim where lit meets unlit, in the colour of the group
  float hRim = 0.0;
  hRim = max(hRim, 0.6 * pOn * (1.0 - smoothstep(0.0, pS, min(abs(vPart - uPart.y), abs(vPart - uPart.z)))));
  // ... and a fine line all round the window in the skin, just inside its border: the outline of what is chosen
  float hBd = hAi > 0.0 && hAj <= 0.0 ? hDm : (hAj > 0.0 && hAi <= 0.0 ? -hDm : -1.0);
  float hLip = uIn * smoothstep(-0.001, 0.0, hBd) * (1.0 - smoothstep(0.0, 0.006, hBd)); // no line round the window (it follows the corners of the mesh and reads as a cut-out): the skin only darkens a little into its lip
  float hParts = uPT.z * pOn;
  if (hParts > 0.5) hCol = mix(mix(uPC[0], uPC[1], smoothstep(uPT.x - pS, uPT.x + pS, vPart)), uPC[2], smoothstep(uPT.y - pS, uPT.y + pS, vPart));
  ${MUSCLE_LIT}
  // opening from the tapped point: nothing lit beyond the front, a bright front, a glow that dies away behind it
  float hRd = distance(vRest, uRev.xyz);
  hWave = hL * (smoothstep(uRev.w - 0.03, uRev.w, hRd) * (1.0 - smoothstep(uRev.w, uRev.w + 0.004, hRd)) + 0.35 * exp(-max(uRev.w - hRd, 0.0) / 0.09) * step(hRd, uRev.w) * step(uRev.w, 4.0));
  float hOpen = 1.0 - smoothstep(uRev.w - 0.012, uRev.w, hRd);
  hL *= hOpen * uLitK; hRim *= hOpen;
  ${MUSCLE_COLOUR}
  // where there is no muscle paint to show (the wear, the ends of the limbs): the colour laid over what is there
  diffuseColor.rgb = mix(diffuseColor.rgb, hCol, (0.04 + 0.5 * hParts) * hL * uIn * mCan);
  diffuseColor.rgb *= 1.0 - 0.18 * hLip * uLitK; // the window: skin like glass, hardly tinted, so each muscle under it keeps its own colour (that of its dot)
  hAmt = hL * (1.0 - mCan) * mix(mix(0.86, 0.14, uIn), mix(0.4, 0.8, uIn), hCloth); // (with the window open, skin that has no muscle under it - wrist, ankle - is only touched with the colour, not painted) // on the wear: a light wash of the colour; with the window open the wear is not shown there at all, only a film of the colour (see the alpha)
  diffuseColor.rgb = mix(diffuseColor.rgb, hCol, hAmt);
  diffuseColor.rgb *= 1.0 + 0.22 * hHover; // hover: a little lighter, no colour and no line
  diffuseColor.rgb *= 1.0 + uCav * (0.22 * max(-vCav, 0.0) - 0.62 * max(vCav, 0.0)) * (1.0 - 0.45 * max(hAmt, hL));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(hCol, vec3(1.0), 0.3), 0.55 * hRim);
  // see-through skin (only when the material blends): head end of the neck, hands, feet and the wear stay solid,
  // and a muscle that is lit is solid
  float hGlass = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.0); // edge on: 1
  diffuseColor.a = uIn > 0.5 ? 1.0 - mix(uSee * (1.0 - 0.8 * hGlass), 0.86, hCloth) * hL * uPaint * vFade : max(mix(1.0, uSkin, vFade * (1.0 - hCloth)), hL);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.78, hCloth);\n  roughnessFactor = mix(roughnessFactor, 0.28, uIn * hL * (1.0 - hCloth)); // the window: a glassy sheen on the skin\n  if (mK > 0.0) roughnessFactor = mix(roughnessFactor, mRough, mK);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${MUSCLE_NORMAL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += hCol * (hAmt * 0.12 + hL * 0.05 + hRim * 0.05) + mix(hCol, vec3(1.0), 0.25) * hWave * 0.45;\n  if (mK > 0.0) totalEmissiveRadiance += uMGlow * mK;`);
  };
  return m;
}

// The head and what sits on it (hair, brows, lashes, eyes) come as meshes of their own. They move with the body's
// idle motion (same function, no arm weights) and are never lit as a muscle.
const HEAD_GLSL = GLSL.replace(/attribute float aGroup;[^\n]*\n/, 'const vec2 aArm = vec2(0.0);\n').replace(/varying float vCav;[^\n]*\n/, '');
// What is fitted under the skin (src/fitted.js) moves the same way, with arm weights of its own.
const INNER_GLSL = GLSL.replace(/attribute float aGroup;[^\n]*\n/, 'attribute vec2 aArm;\n').replace(/varying float vCav;[^\n]*\n/, '');
/** Gives a material the idle motion of a body (`own`: that body's `uniforms`); its geometry carries aArm. */
export const withBodyIdle = (m, own) => withIdle(m, own, INNER_GLSL);
function withIdle(m, own, glsl = HEAD_GLSL) {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    before?.(shader, r);
    Object.assign(shader.uniforms, { uTime: bodyUniforms.uTime, uIdle: bodyUniforms.uIdle, uGird: bodyUniforms.uGird, uWarm: bodyUniforms.uWarm, uPA: bodyUniforms.uPA, uPF: bodyUniforms.uPF, uPH: bodyUniforms.uPH, uPQ: bodyUniforms.uPQ, uPW: bodyUniforms.uPW }, own);
    const lit = shader.vertexShader.includes('#include <normal_pars_vertex>'); // (a material without light has no normal to turn)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${glsl}`).replace('#include <project_vertex>',
      `vec4 mvPosition = vec4( transformed, 1.0 );
       vec4 idleWorld = modelMatrix * mvPosition;
       idleWorld.xyz = bodyIdle( idleWorld.xyz );${lit ? NORMAL : ''}
       mvPosition = viewMatrix * idleWorld;
       gl_Position = projectionMatrix * mvPosition;`);
  };
  return m;
}
function dressHead(o, own, skin) {
  const g = o.geometry, m = o.material;
  o.frustumCulled = false; m.metalness = 0; if (m.clearcoat !== undefined) m.clearcoat = 0;
  if (g.attributes._blend) { // the head's skin: its texture runs into the body's tone down the neck
    m.transparent = false; m.alphaTest = 0; m.depthWrite = true; m.roughness = 0.62;
    m.userData.head = true; m.userData.skin = skin; m.userData.tint = { value: new THREE.Color() }; m.userData.tintOn = { value: 0 };
    m.onBeforeCompile = (s) => {
      s.uniforms.uTone = { value: skin }; s.uniforms.uTint = m.userData.tint; s.uniforms.uTintOn = m.userData.tintOn;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float _blend; varying float vBlend;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlend = _blend;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTone; uniform vec3 uTint; uniform float uTintOn; varying float vBlend;')
        .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb = mix(diffuseColor.rgb, uTone, vBlend); diffuseColor.a = opacity; // the texture's alpha is not used; opacity is 1 unless the skin is faded
  // one colour for the whole figure (grey, bronze): the face keeps its light and dark, not its colours
  diffuseColor.rgb = mix(diffuseColor.rgb, uTint * (0.55 + 0.9 * dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)) / max(dot(uTone, vec3(0.3, 0.5, 0.2)), 0.01)), uTintOn);`);
    };
    drawnMaterials.push(m); paint(m);
  } else if (/low-poly|high-poly/.test(m.name)) { m.transparent = false; m.alphaTest = 0; m.depthWrite = true; m.roughness = 0.25; m.side = THREE.DoubleSide; }
  else if (/eyebrow|eyelash/.test(m.name)) { m.transparent = true; m.alphaTest = 0.02; m.depthWrite = false; m.roughness = 0.7; m.side = THREE.DoubleSide; o.renderOrder = 2; }
  else { m.transparent = false; m.alphaTest = 0.5; m.alphaToCoverage = true; m.depthWrite = true; m.roughness = 0.6; m.side = THREE.DoubleSide; }
  withIdle(m, own);
}

// Picking: the figure moves on the GPU, so what is under the pointer is asked of the GPU as well. One
// pixel is drawn with the same motion, its colour being the group and the side of the body.
function pickMaterial(own) {
  return new THREE.ShaderMaterial({
    uniforms: { ...bodyUniforms, ...own },
    // (only the attributes it uses are declared: with all of the skin's the program has more than the 16 a driver must allow)
    vertexShader: `${GLSL.replace(/attribute float aGroup;[^\n]*\n/, 'attribute float aGroup; attribute vec2 aArm; attribute float aCav;\n')}
      attribute float aMid;
      flat varying vec3 vId;
      void main() {
        vCav = aCav; vCloth = 0.0; vWear = vec2(0.0);
        vId = vec3(aGroup, position.x < 0.0 ? 0.0 : 1.0, aMid);
        vec4 world = modelMatrix * vec4(position, 1.0);
        world.xyz = bodyIdle(world.xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    // r: the group. g: the side of the body (bit 7) and the high bits of the muscle. b: the low byte of the muscle.
    fragmentShader: `flat varying vec3 vId; void main() { float m = floor(vId.z + 0.5), hi = floor(m / 256.0); gl_FragColor = vec4(floor(vId.x + 0.5) / 255.0, (vId.y * 128.0 + hi) / 255.0, (m - hi * 256.0) / 255.0, 1.0); }`,
  });
}
const pickTarget = new THREE.WebGLRenderTarget(1, 1);
const pickCamera = new THREE.PerspectiveCamera();
const pixel = new Uint8Array(4), clear = new THREE.Color();

// Relief: how far each vertex lies below (+) or above (-) a smoothed copy of the surface, -1..1. The grooves
// between muscles come out positive and are drawn darker, the bellies negative and a touch lighter, which is
// what makes a sculpt read as "defined". Vertex count and order stay as they are (the group map needs them).
function topology(geo) {
  const pos = geo.attributes.position, nrm = geo.attributes.normal, n = pos.count;
  const idx = geo.index ? geo.index.array : null, tris = (idx ? idx.length : n) / 3;
  // vertices doubled along UV seams count as one
  const weld = new Uint32Array(n), seen = new Map();
  let m = 0;
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 2e4)},${Math.round(pos.getY(i) * 2e4)},${Math.round(pos.getZ(i) * 2e4)}`;
    let j = seen.get(k);
    if (j === undefined) seen.set(k, (j = m++));
    weld[i] = j;
  }
  const P = new Float32Array(m * 3), Nn = new Float32Array(m * 3);
  for (let i = 0; i < n; i++) {
    const j = weld[i] * 3;
    P[j] = pos.getX(i); P[j + 1] = pos.getY(i); P[j + 2] = pos.getZ(i);
    Nn[j] += nrm.getX(i); Nn[j + 1] += nrm.getY(i); Nn[j + 2] += nrm.getZ(i);
  }
  const T = new Uint32Array(tris * 3);
  let edge = 0;
  for (let t = 0; t < tris * 3; t++) T[t] = weld[idx ? idx[t] : t];
  const step = Math.max(1, Math.floor(tris / 4000));
  let cnt = 0;
  for (let t = 0; t < tris; t += step, cnt++) {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3;
    edge += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
  }
  edge /= cnt;
  const deg = new Float32Array(m);
  for (let t = 0; t < T.length; t++) deg[T[t]] += 2;
  // one pass of averaging a field of `w` numbers per vertex with its neighbours
  const blur = (src, w, passes) => {
    let a = src, b = new Float32Array(src.length);
    for (let it = 0; it < passes; it++) {
      b.fill(0);
      for (let t = 0; t < T.length; t += 3) {
        const i0 = T[t] * w, i1 = T[t + 1] * w, i2 = T[t + 2] * w;
        for (let c = 0; c < w; c++) {
          const v0 = a[i0 + c], v1 = a[i1 + c], v2 = a[i2 + c];
          b[i0 + c] += v1 + v2; b[i1 + c] += v0 + v2; b[i2 + c] += v0 + v1;
        }
      }
      for (let j = 0; j < m; j++) {
        const d = deg[j];
        for (let c = 0; c < w; c++) b[j * w + c] = d ? 0.5 * a[j * w + c] + (0.5 * b[j * w + c]) / d : a[j * w + c];
      }
      [a, b] = [b, a === src ? new Float32Array(src.length) : a];
    }
    return a;
  };
  return { n, m, weld, P, Nn, T, edge, blur };
}
function relief(topo, depth) {
  const { n, m, weld, P, Nn, edge, blur } = topo;
  const passes = Math.round(THREE.MathUtils.clamp((0.02 / edge) ** 2 * 2, 8, 240));
  const S = blur(P, 3, passes);
  const d = new Float32Array(m);
  for (let j = 0; j < m; j++) {
    const k = j * 3, l = Math.hypot(Nn[k], Nn[k + 1], Nn[k + 2]) || 1;
    d[j] = ((S[k] - P[k]) * Nn[k] + (S[k + 1] - P[k + 1]) * Nn[k + 1] + (S[k + 2] - P[k + 2]) * Nn[k + 2]) / l;
  }
  // a limb shrinks as a whole when smoothed: take that broad part out, keep what is local
  const broad = blur(d, 1, passes), fine = blur(d, 1, 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = THREE.MathUtils.clamp((fine[weld[i]] - broad[weld[i]]) / depth, -1, 1);
  return out;
}

const SMOOTH = 0.02; // metres
const TOP = 4; // groups kept per vertex
const CH = 8; // colour channels
function soften(topo, ids, radius = SMOOTH, alone = null) {
  const { n, m, weld, P, Nn, T } = topo;
  const lab = new Uint8Array(m);
  for (let i = 0; i < n; i++) lab[weld[i]] = ids[i];
  // Each point takes the mean of the labels round it, weighted by distance in space and by the area each
  // point stands for. Averaging along the mesh instead follows its triangles, and where those are uneven
  // (her sculpt) the borders come out frayed however long it runs.
  const area = new Float32Array(m), U = new Float32Array(m * 3);
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 6;
    area[T[t]] += ar; area[T[t + 1]] += ar; area[T[t + 2]] += ar;
  }
  for (let j = 0; j < m; j++) {
    const l = Math.hypot(Nn[j * 3], Nn[j * 3 + 1], Nn[j * 3 + 2]) || 1;
    U[j * 3] = Nn[j * 3] / l; U[j * 3 + 1] = Nn[j * 3 + 1] / l; U[j * 3 + 2] = Nn[j * 3 + 2] / l;
  }
  // Islands: a patch of a group that is small next to that group's main areas is a slip of the map or of the
  // rules. It takes the label of what surrounds it.
  {
    const par = new Uint32Array(m).map((_, j) => j);
    const find = (j) => { while (par[j] !== j) j = par[j] = par[par[j]]; return j; };
    for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = T[t + e], b = T[t + ((e + 1) % 3)];
      if (lab[a] === lab[b]) { const ra = find(a), rb = find(b); if (ra !== rb) par[ra] = rb; }
    }
    const size = new Float32Array(m), most = new Float32Array(N);
    for (let j = 0; j < m; j++) size[find(j)] += area[j];
    for (let j = 0; j < m; j++) if (par[j] === j) most[lab[j]] = Math.max(most[lab[j]], size[j]);
    const open = new Uint8Array(m);
    let left = 0;
    for (let j = 0; j < m; j++) {
      const sz = size[find(j)], g = lab[j];
      if (sz < (g ? Math.max(0.0003, 0.012 * most[g]) : 0.0004)) { open[j] = 1; left++; } // a few cm2: the sculpts are made of several shells, and a shell's share of a group is no slip
    }
    for (let pass = 0; left && pass < 200; pass++) {
      const took = [];
      for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) {
        const a = T[t + e], b = T[t + ((e + 1) % 3)];
        if (open[a] && !open[b]) took.push(a, lab[b]); else if (open[b] && !open[a]) took.push(b, lab[a]);
      }
      if (!took.length) break;
      for (let k = 0; k < took.length; k += 2) if (open[took[k]]) { open[took[k]] = 0; lab[took[k]] = took[k + 1]; left--; }
    }
  }
  const C = radius * 1.8, C2 = C * C;
  const key = (x, y, z) => (Math.floor(x / C) + 512) * 1048576 + (Math.floor(y / C) + 8) * 1024 + Math.floor(z / C) + 512;
  const grid = new Map();
  for (let j = 0; j < m; j++) {
    const k = key(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]);
    const cell = grid.get(k);
    if (cell) cell.push(j); else grid.set(k, [j]);
  }
  const F = new Float32Array(m * N), solo = new Uint8Array(m);
  if (alone) for (let i = 0; i < n; i++) if (alone[i]) solo[weld[i]] = 1;
  // The sculpts are symmetric, the group map is not quite (it was made side by side): each point also takes
  // what lies round its mirror image across the body, so both halves end up with the same borders.
  // Where the two halves are not shaped alike (her hands), the mirror image has little round it and is left out.
  const acc = new Float32Array(N);
  const gather = (x, y, z, nx, ny, nz) => {
    let sum = 0;
    acc.fill(0);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const cell = grid.get(key(x + a * C, y + b * C, z + c * C));
      if (cell) for (const o of cell) {
        const d = (P[o * 3] - x) ** 2 + (P[o * 3 + 1] - y) ** 2 + (P[o * 3 + 2] - z) ** 2;
        // not through to another surface that happens to be near (arm and ribs, the two thighs)
        if (d < C2 && U[o * 3] * nx + U[o * 3 + 1] * ny + U[o * 3 + 2] * nz > 0.1) { const w = area[o] * (1 - d / C2) ** 2; acc[lab[o]] += w; sum += w; }
      }
    }
    return sum;
  };
  for (let j = 0; j < m; j++) {
    const x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2], nx = U[j * 3], ny = U[j * 3 + 1], nz = U[j * 3 + 2];
    const own = gather(x, y, z, nx, ny, nz) || 1;
    for (let g = 0; g < N; g++) F[j * N + g] = acc[g] / own;
    if (solo[j]) continue; // the hands are not posed alike, and the borders there are set by measure anyway
    const far = gather(-x, y, z, -nx, ny, nz);
    const like = smooth(Math.min(far / own, own / (far || 1)), 0.55, 0.9); // fades out, so no edge where it stops
    if (like > 0) for (let g = 0; g < N; g++) F[j * N + g] += (like * acc[g]) / far;
    F[j * N + lab[j]] += 1e-9; // never empty
  }
  // per point the four strongest groups and how much of each (adding up to 255): enough for the places where
  // several groups meet, so the borders stay smooth there as well
  const top = new Uint8Array(m * TOP * 2);
  const gi = new Int32Array(TOP), gv = new Float32Array(TOP);
  for (let j = 0; j < m; j++) {
    gi.fill(0); gv.fill(0);
    for (let c = 0; c < N; c++) {
      const v = F[j * N + c];
      let k = TOP;
      while (k > 0 && v > gv[k - 1]) k--;
      if (k < TOP) { for (let q = TOP - 1; q > k; q--) { gi[q] = gi[q - 1]; gv[q] = gv[q - 1]; } gi[k] = c; gv[k] = v; }
    }
    const sum = gv[0] + gv[1] + gv[2] + gv[3] || 1;
    for (let k = 0; k < TOP; k++) { top[j * 8 + k] = gi[k]; top[j * 8 + 4 + k] = Math.round((255 * gv[k]) / sum); }
  }
  const out = new Uint8Array(n * TOP * 2);
  for (let i = 0; i < n; i++) out.set(top.subarray(weld[i] * 8, weld[i] * 8 + 8), i * 8);
  return out;
}

const smooth = THREE.MathUtils.smoothstep;
function along(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const t = ((p.x - a[0]) * abx + (p.y - a[1]) * aby + (p.z - a[2]) * abz) / (abx * abx + aby * aby + abz * abz);
  const d = Math.hypot(p.x - a[0] - abx * t, p.y - a[1] - aby * t, p.z - a[2] - abz * t);
  return { t, d };
}

// The skin seen through: plain blending would show its far side and the arm through the chest, in whatever order
// the triangles come. So its depth is drawn first, without colour, and the colour then only where it is nearest.
// Both are in the transparent list (after the muscles, which are opaque), the depth before the colour by renderOrder.
function depthMaterial(own) {
  const m = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, depthWrite: true });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, bodyUniforms, own);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${GLSL}`).replace('#include <project_vertex>',
      `vec4 mvPosition = vec4( transformed, 1.0 );
       vec4 idleWorld = modelMatrix * mvPosition;
       idleWorld.xyz = bodyIdle( idleWorld.xyz );
       mvPosition = viewMatrix * idleWorld;
       ${LIFT}
       gl_Position = projectionMatrix * mvPosition;`);
  };
  return m;
}

/**
 * (x, y, z) at rest -> 1 where the skin fades, 0 where it stays solid, with a band of a few centimetres between.
 *   neck: up to the lower rim of the head's skin (measured round the neck, as it lies lower in front than behind)
 *   hand: from the wrist on, along the forearm.  foot: from the ankle down.
 * L.fade gives the bands in metres, each as [fades fully, solid]: neck below the rim, wrist along the forearm past W
 * (negative: before it), ankle above A.
 */
function fadeMask(L, headGeo) {
  const F = L.fade || {}, NK = F.neck || [0.041, 0.006], WR = F.wrist || [-0.04, -0.005], AN = F.ankle || [0.055, 0.02];
  const K = 24, rim = new Float32Array(K).fill(Infinity), zc = -0.02;
  if (headGeo) {
    const hp = headGeo.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      const k = Math.floor(((Math.atan2(hp.getX(i), hp.getZ(i) - zc) / (2 * Math.PI) + 1) % 1) * K) % K;
      if (hp.getY(i) < rim[k]) rim[k] = hp.getY(i);
    }
  }
  for (let k = 0; k < K; k++) if (rim[k] === Infinity) rim[k] = L.chin; // no head of its own: the chin
  const E = L.E, fx = L.W[0] - E[0], fy = L.W[1] - E[1], fz = L.W[2] - E[2], fore = Math.hypot(fx, fy, fz);
  const top = L.A[1] + AN[0], low = L.trunk[4] - 0.08, reach = Math.min(E[1], L.W[1]) - 0.3;
  return (x, y, z) => {
    let w = 1 - smooth(y, L.A[1] + AN[1], L.A[1] + AN[0]); // foot
    if (y > L.trunk[4] - 0.08) { // neck
      const a = ((Math.atan2(x, z - zc) / (2 * Math.PI) + 1) % 1) * K - 0.5, k = Math.floor(a), t = a - k;
      const r = rim[(k + K) % K] * (1 - t) + rim[(k + 1) % K] * t;
      w = Math.max(w, smooth(y, r - NK[0], r - NK[1]));
    }
    if (y > top && y < low && (y < reach || Math.abs(x) < E[0] - 0.2)) return 1; // most of the figure: no end of it near (this runs for every vertex of the muscles too)
    // hand: how far along the forearm, and how far from its line (as `along`, without making an object)
    const px = Math.abs(x) - E[0], py = y - E[1], pz = z - E[2], t = (px * fx + py * fy + pz * fz) / (fore * fore);
    if (t > 0.5 && Math.hypot(px - fx * t, py - fy * t, pz - fz * t) < 0.15) w = Math.max(w, smooth((t - 1) * fore, WR[0], WR[1]));
    return 1 - w;
  };
}

/** Loads the sculpt of one sex: { mesh, height, groupAt(hit), boxOf(group, x) }. */
export async function loadBody(sex, loader) {
  const B = BODIES[sex], L = B.landmarks;
  const [gltf, bytes, baked, bakedSoft, bakedPaint] = await Promise.all([
    loader.loadAsync(B.file),
    fetch(B.groups).then((r) => r.arrayBuffer()),
    fetch(B.groups.replace('.groups.', '.relief.')).then((r) => (r.ok ? r.arrayBuffer() : null), () => null),
    fetch(B.groups.replace('.groups.', '.soft.')).then((r) => (r.ok ? r.arrayBuffer() : null), () => null),
    fetch(B.groups.replace('.groups.', '.paint.')).then((r) => (r.ok ? r.arrayBuffer() : null), () => null),
  ]);
  let src; const extras = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (!o.isMesh) return; if (!src || o.geometry.attributes._cloth) { if (src) extras.push(src); src = o; } else extras.push(o); });
  const side = B.fresh ? await fetch(B.file.replace('.glb', '.json')).then((r) => r.json()) : null;
  const geo = src.geometry;
  // same placing as the tool that made the group map: its height, feet on the floor, centred
  geo.applyMatrix4(src.matrixWorld);
  geo.computeBoundingBox();
  if (!B.fresh) { // the new figures come in this frame already (blender/export.py); their body has no head to measure by
    const bb = geo.boundingBox, k = B.height / (bb.max.y - bb.min.y);
    geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    geo.scale(k, k, k);
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const pos = geo.attributes.position, ids = new Uint8Array(bytes);
  if (ids.length !== pos.count) throw new Error(`group map of the ${sex} body does not fit its mesh (${ids.length} / ${pos.count})`);
  const group = new Float32Array(pos.count), arm = new Float32Array(pos.count * 2);
  const alone = new Uint8Array(pos.count); // not evened out with the other half of the body (soften)
  const ARM = new Set([INDEX.biceps, INDEX.triceps, INDEX.forearms, INDEX.shoulders]);
  const TRUNK = new Set([INDEX.chest, INDEX.lats, INDEX.midback, INDEX.obliques]);
  const nrm = geo.attributes.normal;
  const boxes = Array.from({ length: N }, () => [new THREE.Box3(), new THREE.Box3()]); // per group: x < 0, x > 0
  const p = new THREE.Vector3(), q = new THREE.Vector3(), R = B.regions;
  // the upper arm's axis, the direction across it that faces forward, and the one that faces away from the body
  const armLen = Math.hypot(L.E[0] - L.S[0], L.E[1] - L.S[1], L.E[2] - L.S[2]);
  const armAx = [(L.E[0] - L.S[0]) / armLen, (L.E[1] - L.S[1]) / armLen, (L.E[2] - L.S[2]) / armLen];
  const fz = [-armAx[2] * armAx[0], -armAx[2] * armAx[1], 1 - armAx[2] * armAx[2]], fl = Math.hypot(...fz);
  const armFront = fz.map((v) => v / fl);
  const armOut = [armFront[1] * armAx[2] - armFront[2] * armAx[1], armFront[2] * armAx[0] - armFront[0] * armAx[2], armFront[0] * armAx[1] - armFront[1] * armAx[0]];
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    q.set(Math.abs(p.x), p.y, p.z);
    const u = along(q, L.S, L.E), f = along(q, L.E, L.W);
    // the hand has no group, and whatever lies along the forearm is forearm (the map has a few strays there)
    const hand = f.t > 1 && f.d < 0.15;
    if (f.t > 0.55 && f.d < 0.16) alone[i] = 1;
    if (hand) ids[i] = 0;
    else if (f.t > 0.25 && f.d < 0.1 && !ARM.has(ids[i])) ids[i] = INDEX.forearms;
    // upper arm and forearm part at the elbow, along the arm
    if (!hand && u.d < 0.13 && f.d < 0.13) {
      const cut = L.elbow ?? 0.96;
      if (ids[i] === INDEX.forearms && u.t < cut) ids[i] = INDEX.biceps; // front or back is settled below
      else if ((ids[i] === INDEX.biceps || ids[i] === INDEX.triceps) && u.t >= cut) ids[i] = INDEX.forearms;
    }
    // nor does a muscle of the trunk run down the outside of the upper arm
    if (TRUNK.has(ids[i]) && u.t > 0.12 && u.t < 1.05 && u.d < L.rArm[0] * 1.5 && q.x - (L.S[0] + (L.E[0] - L.S[0]) * u.t) > (u.t > 0.3 ? -1 : -0.02)) {
      ids[i] = u.t < 0.3 ? INDEX.shoulders : nrm.getZ(i) > 0 ? INDEX.biceps : INDEX.triceps;
    }
    // an arm muscle does not sit on the ribs under the armpit, and the rear of the shoulder stops at the shoulder blade
    if (ids[i] === INDEX.biceps || ids[i] === INDEX.triceps) {
      // how far the point lies from the arm's axis towards the body: the ribs lie further in than the inside of the arm
      const k = u.t * armLen, inward = -((q.x - L.S[0] - armAx[0] * k) * armOut[0] + (q.y - L.S[1] - armAx[1] * k) * armOut[1] + (q.z - L.S[2] - armAx[2] * k) * armOut[2]);
      // ... and face away from the body, where the inside of the arm faces it
      const faceOut = nrm.getX(i) * Math.sign(p.x || 1) * armOut[0] + nrm.getY(i) * armOut[1] + nrm.getZ(i) * armOut[2];
      if (u.t < 0.08 || u.d > L.rArm[0] * 1.7 || (u.t < 0.7 && inward > L.rArm[0] * 0.5 && faceOut > 0.2)) ids[i] = p.z > L.S[2] + 0.04 ? INDEX.chest : INDEX.lats;
    }
    if (ids[i] === INDEX.shoulders && p.z < L.S[2] && q.x < L.S[0] - (L.deltBack ?? 0.045)) ids[i] = INDEX.midback;
    if (ids[i] === INDEX.shoulders && p.z < L.S[2] && q.x < L.S[0] && p.y < L.S[1] - 0.06) ids[i] = INDEX.lats;
    // the lats end at the armpit: what the map carried on to the back of the arm is arm
    if (ids[i] === INDEX.lats && u.t > 0) {
      // (the ribs under the armpit lie as near the arm's axis as the arm's own skin, but further in and facing out)
      const k = u.t * armLen, inward = -((q.x - L.S[0] - armAx[0] * k) * armOut[0] + (q.y - L.S[1] - armAx[1] * k) * armOut[1] + (q.z - L.S[2] - armAx[2] * k) * armOut[2]);
      const faceOut = nrm.getX(i) * Math.sign(p.x || 1) * armOut[0] + nrm.getY(i) * armOut[1] + nrm.getZ(i) * armOut[2];
      const ribs = inward > L.rArm[0] * 0.5 && faceOut > 0.2;
      if ((u.d < L.rArm[0] * 1.5 && q.x > L.S[0] + 0.02) || (u.d < L.rArm[0] * 1.35 && u.t > 0.12 && !ribs)) ids[i] = u.t < 0.14 ? INDEX.shoulders : INDEX.triceps;
    }
    // Front and back of the upper arm by the angle round its axis: the map let the biceps run round the outside
    // and striped the inside. The shoulder ends in a point on the outside of the arm, higher up on the inside.
    if (ids[i] === INDEX.biceps || ids[i] === INDEX.triceps || (ids[i] === INDEX.shoulders && u.t > 0.1 && u.d < L.rArm[0] * 1.7)) {
      const rx = q.x - L.S[0] - armAx[0] * u.t * armLen, ry = q.y - L.S[1] - armAx[1] * u.t * armLen, rz = q.z - L.S[2] - armAx[2] * u.t * armLen;
      const ang = Math.atan2(rx * armOut[0] + ry * armOut[1] + rz * armOut[2], rx * armFront[0] + ry * armFront[1] + rz * armFront[2]);
      const delt = (L.delt?.[0] ?? 0.14) + (L.delt?.[1] ?? 0.3) * ((1 + Math.sin(ang)) / 2) ** 1.5; // how far down the arm, by side
      ids[i] = u.t < delt ? INDEX.shoulders : Math.abs(ang - (B.armSplit?.[0] ?? 0)) < (B.armSplit?.[1] ?? 1.5) ? INDEX.biceps : INDEX.triceps;
    }
    if (R) {
      const nz = nrm.getZ(i), id = ids[i], A = R.abs, G = R.glutes, B2 = R.lowerback;
      // abs: narrower towards the hips, rounded off under the chest
      const ax = q.x / (A.w * (0.74 + 0.26 * smooth(p.y, A.y[0], A.y[0] + 0.1)));
      const ay = (p.y - (A.y[0] + A.y[1]) / 2) / ((A.y[1] - A.y[0]) / 2), ox = q.x / A.w;
      const shape = A.oval ? ox * ox * Math.sqrt(ox) + Math.abs(ay) ** 3 < 1 : ax < 1 && p.y > A.y[0] && p.y < A.y[1] - 0.04 * ax * ax;
      const inAbs = nz > 0.15 && p.z > -0.02 && shape && !(A.z && p.z > A.z && p.y > A.y[1] - 0.08);
      if (inAbs && (id === INDEX.abs || id === INDEX.obliques || id === INDEX.chest || !id)) ids[i] = INDEX.abs;
      else if (id === INDEX.abs && !inAbs) ids[i] = p.y <= A.y[0] ? 0 : p.y >= A.y[1] - 0.08 ? INDEX.chest : INDEX.obliques;
      // glutes: the front edge is a curve round the hip, furthest forward at mid height
      const gPhi = Math.atan2(p.z, q.x), gb = G ? (p.y - (G.y[0] + G.y[1]) / 2) / ((G.y[1] - G.y[0]) / 2) : 0;
      const gIn = G && p.z < 0 && p.y > G.y[0] && p.y < G.y[1] && (G.phi === undefined ? nz < -0.1 && q.x < G.w : gPhi < G.phi - G.round * Math.abs(gb) ** 2.4);
      if (gIn) ids[i] = INDEX.glutes;
      else if (G && G.phi !== undefined && id === INDEX.glutes && !hand && p.y < G.y[1] + 0.02) ids[i] = p.y > (R.abductors?.y[0] ?? G.y[0] + 0.05) ? INDEX.abductors : gPhi < -0.6 ? INDEX.hamstrings : INDEX.quads;
      else if (B2) {
        // lower back: wide at the hips, running to a point between the lats
        const inBack = nz < -0.1 && p.z < 0 && p.y >= B2.y[0] && p.y < B2.y[1] && q.x < B2.w * (1 - 0.8 * ((p.y - B2.y[0]) / (B2.y[1] - B2.y[0])) ** 1.6);
        if (inBack) ids[i] = INDEX.lowerback;
        else if (ids[i] === INDEX.lowerback) ids[i] = p.y >= B2.y[1] ? INDEX.lats : p.y < B2.y[0] ? INDEX.glutes : p.y > B2.y[0] + 0.1 ? INDEX.lats : INDEX.obliques;
      }
    }
    // legs: the inner thigh stays inside the line from hip to knee and below the crotch, and what is thigh
    // and what is calf is settled by the height of the knee
    {
      const id = ids[i], nz = nrm.getZ(i), t = (L.H[1] - p.y) / (L.H[1] - L.K[1]);
      const axis = L.H[0] + (L.K[0] - L.H[0]) * t;
      if (id === INDEX.adductors) {
        if (p.y > L.crotch + 0.03) ids[i] = nz < 0 ? INDEX.glutes : 0;
        else if (q.x > axis + 0.005 || (nz > 0.55 && q.x > axis - 0.035)) ids[i] = nz < -0.2 ? INDEX.hamstrings : INDEX.quads;
      } else if (id === INDEX.hamstrings && p.y < L.K[1] - 0.035) ids[i] = INDEX.calves;
      else if (id === INDEX.calves && p.y > L.K[1] + 0.035) ids[i] = INDEX.hamstrings;
      else if (id === INDEX.quads && p.y < L.K[1] - 0.075) ids[i] = 0;
    }
    // more by measure, where the map was ragged or left bare (bodies.js: regions)
    if (R) {
      const nz = nrm.getZ(i), onArm = hand || (f.t > -0.15 && f.d < 0.13) || (u.t > 0.25 && u.d < L.rArm[0] * 1.6);
      const t = (L.H[1] - p.y) / (L.H[1] - L.K[1]);
      // angle round the thigh: 0 in front, 90 outside, -90 inside
      const th = (Math.atan2(q.x - (L.H[0] + (L.K[0] - L.H[0]) * t), p.z - (L.H[2] + (L.K[2] - L.H[2]) * t)) * 180) / Math.PI;
      const phi = Math.atan2(p.z, q.x); // round the trunk: 0 at the side, positive to the front
      const AD = R.adductors, GR = R.groin, AB = R.abductors, TR = R.traps, LT = R.lats, CF = R.chestFold;
      let id = ids[i];
      // the chest ends at the fold under it, which climbs towards the armpit
      if (CF && id === INDEX.chest && !onArm && p.y < CF.y + CF.rise * Math.max(0, q.x - CF.x)) id = !R.abs?.oval && q.x < (R.abs?.w ?? 0) * 0.8 ? INDEX.abs : INDEX.obliques;
      // and where it is given a width, it is filled out down to that line (under her breasts, to the hem of the top)
      if (CF && CF.w && !onArm && nz > 0.1 && p.z > 0 && q.x < CF.w && p.y >= CF.y && p.y < CF.y + 0.1 && (id === INDEX.obliques || id === INDEX.abs || !id)) id = INDEX.chest;
      if (AD && !onArm && p.y < L.crotch + 0.01 && t < 1 && (!id || id === INDEX.adductors || id === INDEX.quads || id === INDEX.hamstrings)) {
        // rounded off towards the knee
        const da = (th - (AD.th[0] + AD.th[1]) / 2) / ((AD.th[1] - AD.th[0]) / 2);
        if (t < AD.t && Math.abs(da) ** 2.6 + Math.max(0, t / AD.t) ** 4 < 1) id = INDEX.adductors;
        else if (id === INDEX.adductors) id = th >= AD.th[1] && th < 120 ? INDEX.quads : INDEX.hamstrings;
      }
      if (AD && id === INDEX.adductors && p.y >= L.crotch + 0.01) id = p.z > 0 ? 0 : INDEX.glutes; // strays above the crotch
      if (GR && (id === INDEX.adductors || id === INDEX.quads) && p.y > GR.y[0] && p.y < GR.y[1] && p.z > GR.z && q.x < GR.w) id = 0;
      if (AB && !onArm) {
        // a rounded patch, not a box
        const ha = (phi - (AB.phi[0] + AB.phi[1]) / 2) / ((AB.phi[1] - AB.phi[0]) / 2), hb = (p.y - (AB.y[0] + AB.y[1]) / 2) / ((AB.y[1] - AB.y[0]) / 2);
        const inHip = Math.abs(ha) ** 2.6 + Math.abs(hb) ** 2.6 < 1 && q.x > AB.x;
        if (inHip && id !== INDEX.glutes && id !== INDEX.abs) id = INDEX.abductors;
        else if (id === INDEX.abductors && !inHip) id = ha > 1 ? 0 : Math.abs(hb) >= Math.abs(ha) ? (hb > 0 ? INDEX.obliques : phi < -0.6 ? INDEX.hamstrings : INDEX.quads) : ha < 0 ? (R.glutes?.phi === undefined ? INDEX.glutes : hb > 0 ? INDEX.obliques : phi < -0.6 ? INDEX.hamstrings : INDEX.quads) : hb > 0 ? INDEX.obliques : INDEX.quads;
      }
      // upper trapezius: the back of the neck and the top of the back, lower along the spine than at the shoulders
      if (TR && nz < 0.25 && p.z < 0 && q.x < TR.w && p.y > TR.y[0] - TR.dip * (1 - q.x / TR.w) && p.y < TR.y[1]
        && (!id || id === INDEX.midback || id === INDEX.traps || id === INDEX.neck)) id = INDEX.traps;
      // lats: the outer and lower back, below a line that climbs from the spine to the armpit
      if (LT && id === INDEX.midback && nz < 0.2 && p.y < LT.y + LT.rise * q.x) id = INDEX.lats;
      if (LT && LT.low && !onArm) { // and round the back of the waist, down to the hips
        // its front border on the flank: at the back by the waist, coming round to the side under the armpit
        const front = LT.phi + (LT.front ?? 0.5) * smooth(p.y, LT.low, LT.low + 0.2);
        if (id === INDEX.obliques && phi < front && nz < 0.3 && p.y > LT.low) id = INDEX.lats;
        else if (id === INDEX.lats && (p.y <= LT.low || (phi > front + 0.04 && p.y < L.S[1] - 0.1))) id = INDEX.obliques;
      }
      ids[i] = id;
    }
  }
  // the soft borders and the relief are baked (body-*.soft.bin, body-*.relief.bin); they are worked out here
  // only if a file is missing
  let topo;
  let cav;
  if (baked && baked.byteLength === pos.count) {
    const b = new Uint8Array(baked);
    cav = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) cav[i] = (b[i] - 128) / 127;
  } else cav = relief((topo = topology(geo)), B.relief || 0.0035);
  const soft = bakedSoft && bakedSoft.byteLength === pos.count * 8 ? new Uint8Array(bakedSoft) : soften((topo ||= topology(geo)), ids, B.smooth, alone);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    q.set(Math.abs(p.x), p.y, p.z);
    const u = along(q, L.S, L.E), f = along(q, L.E, L.W), hand = f.t > 1 && f.d < 0.15;
    const g = soft[i * 8];
    group[i] = g;
    if (g) boxes[g][p.x < 0 ? 0 : 1].expandByPoint(p);
    // by where it is as well as by its group: a point by the wrist that the border left outside the forearm
    // would otherwise stay behind when the arm moves, and stick out
    if (ARM.has(g) || ARM.has(ids[i]) || hand || (f.t > 0.5 && f.d < 0.15)) {
      arm[i * 2] = hand ? 1 : smooth(u.t, 0.0, 0.45);
      arm[i * 2 + 1] = hand ? 1 : smooth(f.t, -0.12, 0.12);
    }
  }
  geo.setAttribute('aGroup', new THREE.BufferAttribute(group, 1));
  // aPart: where a point lies within the group that is shown in parts (groups.js: parts), 0..1. One measure per
  // such group, each worked out for every vertex, so that it runs on smoothly across the group's border; lightPart
  // puts the one that is needed into the attribute.
  // Chest: from its lower edge up to the collarbone, on a slant, as the upper chest runs down towards the armpit.
  // Abs: from the bottom up. Biceps, triceps: round the arm, from the front over the outside to the back.
  // Shoulder: round the joint as seen from above, from the front over the side to the back.
  const measures = {}, armDeg = new Float32Array(pos.count), slant = new Float32Array(pos.count), high = new Float32Array(pos.count), round = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    q.set(Math.abs(p.x), p.y, p.z);
    const k = along(q, L.S, L.E).t * armLen, rx = q.x - L.S[0] - armAx[0] * k, ry = q.y - L.S[1] - armAx[1] * k, rz = q.z - L.S[2] - armAx[2] * k;
    armDeg[i] = (Math.atan2(rx * armOut[0] + ry * armOut[1] + rz * armOut[2], rx * armFront[0] + ry * armFront[1] + rz * armFront[2]) * 180) / Math.PI;
    slant[i] = p.y + 0.3 * q.x; high[i] = p.y;
    round[i] = Math.abs(Math.atan2(q.x - (L.S[0] - 0.07), p.z - L.S[2])) / Math.PI; // seen from above: 0 in front, 0.5 at the side, 1 behind
  }
  const spanOf = (g, v) => { let a = 9, b = -9; for (let i = 0; i < pos.count; i++) if (group[i] === g) { a = Math.min(a, v[i]); b = Math.max(b, v[i]); } return [a, b - a || 1]; };
  const scaled = (g, v) => { const [a, d] = spanOf(g, v); return v.map((x) => (x - a) / d); };
  measures[INDEX.chest] = scaled(INDEX.chest, slant);
  measures[INDEX.abs] = scaled(INDEX.abs, high);
  // the count starts where the group does not reach: behind for the biceps, inside-front for the triceps
  measures[INDEX.biceps] = armDeg.map((d) => (d + 180) / 360);
  measures[INDEX.triceps] = armDeg.map((d) => ((d < -60 ? d + 360 : d) + 60) / 360);
  measures[INDEX.shoulders] = round;
  geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(pos.count), 1));
  geo.userData.measures = measures;
  partGeos.push(geo);
  // channels: groups that meet anywhere get different ones (eight, so that none have to share)
  const near = Array.from({ length: N }, () => new Float32Array(N));
  for (let i = 0; i < pos.count; i++) {
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) if (soft[i * 8 + 4 + b] > 5) {
      const ga = soft[i * 8 + a], gb = soft[i * 8 + b];
      near[ga][gb]++; near[gb][ga]++;
    }
  }
  // groups with one group between them count as near as well, a little: a triangle can reach across a thin strip
  const direct = near.map((r) => Float32Array.from(r));
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) if (a !== b) {
    for (let c = 0; c < N; c++) if (c !== a && c !== b) near[a][b] += 0.02 * Math.min(direct[a][c], direct[c][b]);
  }
  const chanOf = new Int8Array(N).fill(-1);
  const order = [...Array(N).keys()].sort((a, b) => near[b].filter((v) => v > 3).length - near[a].filter((v) => v > 3).length);
  for (const g of order) {
    const cost = new Float32Array(CH);
    for (let h = 0; h < N; h++) if (h !== g && chanOf[h] >= 0) cost[chanOf[h]] += near[g][h];
    chanOf[g] = cost.indexOf(Math.min(...cost));
  }
  // per vertex and channel: how much of the surface there belongs to it, and which group that is
  const fa = new Float32Array(pos.count * 4), fb = new Float32Array(pos.count * 4);
  const ga = new Float32Array(pos.count * 4), gb = new Float32Array(pos.count * 4);
  const F6 = new Float32Array(CH), G6 = new Float32Array(CH), V6 = new Float32Array(CH);
  let clash = 0;
  const clashes = {};
  for (let i = 0; i < pos.count; i++) {
    F6.fill(0); G6.fill(0); V6.fill(0);
    for (let k = 0; k < 4; k++) {
      const g = soft[i * 8 + k], v = soft[i * 8 + 4 + k] / 255, c = chanOf[g];
      if (!v) continue;
      if (V6[c] > 0.02 && v > 0.02 && G6[c] !== g) { clash++; const key = Math.min(g, G6[c]) + '-' + Math.max(g, G6[c]); clashes[key] = (clashes[key] || 0) + 1; }
      F6[c] += v;
      if (v > V6[c]) { V6[c] = v; G6[c] = g; }
    }
    fa.set(F6.subarray(0, 4), i * 4); fb.set(F6.subarray(4, 8), i * 4);
    ga.set(G6.subarray(0, 4), i * 4); gb.set(G6.subarray(4, 8), i * 4);
  }
  geo.setAttribute('aFa', new THREE.BufferAttribute(fa, 4));
  geo.setAttribute('aFb', new THREE.BufferAttribute(fb, 4));
  geo.setAttribute('aGa', new THREE.BufferAttribute(ga, 4));
  geo.setAttribute('aGb', new THREE.BufferAttribute(gb, 4));
  geo.userData.clash = clash; geo.userData.clashes = clashes; geo.userData.chanOf = chanOf; // vertices where two groups had to share a channel (debug)
  geo.userData.soft = soft;
  geo.userData.ids = ids; // labels before the borders are softened (debug views)
  geo.setAttribute('aArm', new THREE.BufferAttribute(arm, 2));
  // gym wear: 1 inside, 0 outside, passing 0.5 on the hem (a few millimetres wide, so the hem is a clean line)
  const cloth = new Float32Array(pos.count), W = B.cloth, wear = new Float32Array(pos.count * 2);
  if (geo.attributes._cloth) { // drawn in Blender, from the rest pose: the wear, its waistband and its side stripe
    cloth.set(geo.attributes._cloth.array);
    for (let i = 0; i < pos.count; i++) { wear[i * 2] = geo.attributes._band?.array[i] || 0; wear[i * 2 + 1] = geo.attributes._stripe?.array[i] || 0; }
  } else if (W) {
    const band = (y, lo, hi) => Math.min(y - lo, hi - y) / 0.008 + 0.5;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      q.set(Math.abs(p.x), p.y, p.z);
      const u = along(q, L.S, L.E), offArm = u.t > 0.02 ? (u.d - W.arm) / 0.008 + 0.5 : 1;
      const top = Math.min(band(p.y, W.top[0], W.top[1]), (W.halfWidth - q.x) / 0.008 + 0.5, offArm);
      cloth[i] = THREE.MathUtils.clamp(Math.max(top, band(p.y, W.shorts[0], W.shorts[1])), 0, 1);
    }
  }
  geo.setAttribute('aCloth', new THREE.BufferAttribute(cloth, 1));
  geo.setAttribute('aWear', new THREE.BufferAttribute(wear, 2));
  geo.setAttribute('aCav', new THREE.BufferAttribute(cav, 1));

  const own = landmarkUniforms(L);
  if (side) own.skin = new THREE.Color().setRGB(...side.tone);
  const drawn = material(own, src.material), picking = pickMaterial(own);
  const mesh = new THREE.Mesh(geo, drawn);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1; // when it blends: after its own depth (0.5), before the brows and lashes (2)
  const depth = new THREE.Mesh(geo, depthMaterial(own));
  depth.frustumCulled = false; depth.renderOrder = 0.5; depth.visible = false; depth.name = 'skin-depth';
  const inner = new THREE.Mesh(geo, material(own, src.material, true));
  inner.frustumCulled = false; inner.visible = false; inner.name = 'inner';
  mesh.name = `body-${sex}`;
  const head = new THREE.Group(); head.name = 'head';
  for (const o of extras) {
    o.geometry.applyMatrix4(o.matrixWorld);
    const part = new THREE.Mesh(o.geometry, o.material); part.name = o.name; part.renderOrder = o.renderOrder;
    dressHead(part, own, own.skin); head.add(part);
  }
  mesh.add(head, depth, inner);
  // Where the skin fades (aFade: 1) and where it stays solid (0): the head end of the neck, the hands, the feet.
  // By where a point lies at rest, against the landmarks and the lower rim of the head's skin, so the same
  // measure serves the muscles under the skin (fadeAt) and no vertex order is assumed.
  const fadeAt = fadeMask(L, head.children.find((o) => o.geometry.attributes._blend)?.geometry);
  const fadeW = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) fadeW[i] = fadeAt(pos.getX(i), pos.getY(i), pos.getZ(i));
  const fade2 = new Float32Array(pos.count * 2).fill(1); // (a program has 16 attributes at most: the depth shares this one)
  for (let i = 0; i < pos.count; i++) fade2[i * 2] = fadeW[i];
  geo.setAttribute('aFade', new THREE.BufferAttribute(fade2, 2));
  // The muscle paint (src/paint.js). aMs and aMu are what the look is drawn from (MUSCLE_GLSL), aMid is the muscle
  // of a vertex for picking: none where the skin stays skin (head, hands, feet) and on the wear.
  const ms = new Float32Array(pos.count * 4).fill(-1), mu = new Float32Array(pos.count * 2), mid = new Float32Array(pos.count);
  geo.setAttribute('aMs', new THREE.BufferAttribute(ms, 4));
  geo.setAttribute('aMu', new THREE.BufferAttribute(mu, 2));
  geo.setAttribute('aMid', new THREE.BufferAttribute(mid, 1));
  let paint = null, lit = null;
  let ld = null, ldKey = '';
  // the surface as a graph, vertices doubled along seams counted once: { weld, m, start, to, len } (made when first needed)
  const surface = () => {
    const weld = new Uint32Array(pos.count), seen = new Map(); let m = 0;
    for (let i = 0; i < pos.count; i++) { const k = `${Math.round(pos.getX(i) * 2e4)},${Math.round(pos.getY(i) * 2e4)},${Math.round(pos.getZ(i) * 2e4)}`; let j = seen.get(k); if (j === undefined) seen.set(k, (j = m++)); weld[i] = j; }
    const at = new Uint32Array(m); for (let i = 0; i < pos.count; i++) at[weld[i]] = i;
    const idx = geo.index.array, pairs = new Set();
    for (let t = 0; t < idx.length; t += 3) for (let c = 0; c < 3; c++) { const a = weld[idx[t + c]], b = weld[idx[t + (c + 1) % 3]]; if (a !== b) pairs.add(a < b ? a * m + b : b * m + a); }
    const start = new Uint32Array(m + 1);
    for (const k of pairs) { start[Math.floor(k / m) + 1]++; start[(k % m) + 1]++; }
    for (let v = 0; v < m; v++) start[v + 1] += start[v];
    const fill = start.slice(0, m), to = new Uint32Array(pairs.size * 2), len = new Float32Array(pairs.size * 2), A = new THREE.Vector3(), Bv = new THREE.Vector3();
    for (const k of pairs) { const a = Math.floor(k / m), b = k % m, l = A.fromBufferAttribute(pos, at[a]).distanceTo(Bv.fromBufferAttribute(pos, at[b])); to[fill[a]] = b; len[fill[a]++] = l; to[fill[b]] = a; len[fill[b]++] = l; }
    return { weld, m, start, to, len };
  };
  const setPaint = (buf) => {
    paint = null; own.uPaint.value = 0; mid.fill(0);
    try {
      if (!buf) throw new Error(`no muscle paint for the ${sex} body (${B.groups.replace('.groups.', '.paint.')}): the slider cannot show its muscles`);
      paint = decodePaint(buf, pos.array, pos.count);
    } catch (err) { console.error(err); geo.attributes.aMid.needsUpdate = true; return false; }
    const { id, u, dist, tendon, names, unit } = paint;
    for (let i = 0; i < pos.count; i++) {
      const d = Math.max(dist[i], 1) / 255, c = names[id[i]].c;
      ms[i * 4] = c & 1 ? d : -d; ms[i * 4 + 1] = c & 2 ? d : -d; ms[i * 4 + 2] = c & 4 ? d : -d; ms[i * 4 + 3] = -1;
      mu[i * 2] = u[i] * unit; mu[i * 2 + 1] = tendon[i] / 255;
      mid[i] = fadeW[i] > 0.5 && cloth[i] < 0.5 ? id[i] : 0;
    }
    for (const a of ['aMs', 'aMu', 'aMid']) geo.attributes[a].needsUpdate = true;
    own.uPaint.value = 1; lit = null; bodyUniforms.uMLit.value = 0;
    return true;
  };
  setPaint(bakedPaint);
  const named = (id) => { const e = paint.names[id]; return { id, title: e.t, part: e.p || '', side: e.s || '', kind: e.k }; };
  const sample = (renderer, camera, x, y, w, h) => {
    pickCamera.copy(camera, false);
    const v = camera.view?.enabled ? camera.view : null;
    pickCamera.setViewOffset(w, h, (v ? v.offsetX : 0) + x, (v ? v.offsetY : 0) + y, 1, 1);
    const target = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    const veil = depth.visible;
    mesh.material = picking; head.visible = false; depth.visible = false;
    renderer.setRenderTarget(pickTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(mesh, pickCamera);
    renderer.readRenderTargetPixels(pickTarget, 0, 0, 1, 1, pixel);
    mesh.material = drawn; head.visible = true; depth.visible = veil;
    renderer.setRenderTarget(target);
    renderer.setClearColor(clear, alpha);
    return pixel[3] > 0;
  };
  return {
    setPaint, get paint() { return paint; },
    /**
     * The muscle at a point of the canvas (as `pick`): { id, title, part, side, kind } or null on the wear, the head,
     * the hands and the feet, and where no muscle lies near under the skin. title and part are what parseName gives
     * (muscleOf(title, part)); id is what lightMuscle takes.
     */
    pickMuscle(renderer, camera, x, y, w, h) {
      if (!paint || !sample(renderer, camera, x, y, w, h)) return null;
      const id = (pixel[1] & 127) * 256 + pixel[2];
      return id && id < paint.names.length ? named(id) : null;
    },
    /** What an id of the paint is: { id, title, part, side, kind }. */
    muscleName: (id) => (paint && id > 0 && id < paint.names.length ? named(id) : null),
    /**
     * Lights one muscle on the skin, or none (null). `whole`: with the other heads and parts of the same muscle.
     * The measure of that muscle goes into aMs.w: the border distance of the paint, positive inside the muscle and
     * negative outside, so its edge is the same thin line as the border drawn between the muscles.
     */
    lightMuscle(id, whole = false) {
      if (!paint || !id || id >= paint.names.length) id = 0;
      const key = id ? `${id}|${whole}` : null;
      if (key === lit) return id ? named(id) : null;
      lit = key;
      bodyUniforms.uMLit.value = id ? 1 : 0;
      if (paint) {
        const names = paint.names, m = id ? names[id].m : 0;
        for (let i = 0; i < pos.count; i++) {
          const v = mid[i], on = id && v && (whole ? names[v].m === m : v === id);
          ms[i * 4 + 3] = id ? (on ? 1 : -1) * Math.max(paint.dist[i], 1) / 255 : -1;
        }
        geo.attributes.aMs.needsUpdate = true;
      }
      return id ? named(id) : null;
    },
    mesh, head, skin: own.skin || null, fadeAt,
    height: B.height,
    uniforms: own, // where this body's joints are, for what moves with it (withBodyIdle)
    /**
     * Fades the skin, 0..1, to show what is under it; head, hair, hands, feet and wear stay as they are.
     * Picking is not affected. (The amount is one for all bodies: bodyUniforms.uSkin.)
     */
    fade(v, inside = false, flesh = false) {
      const see = v < 0.999 || inside;
      inner.visible = inside && !!flesh; // flesh: true, the painted sculpt under the window; 'under', the same behind the anatomy pieces
      innerDeep.value = flesh === 'under' ? 1 : 0;
      bodyUniforms.uIn.value = inside ? 1 : 0;
      bodyUniforms.uSkin.value = v < 0.999 ? v : 1;
      bodyUniforms.uLift.value = see ? 0.006 : 0;
      if (drawn.transparent !== see) { drawn.transparent = see; drawn.needsUpdate = true; }
      drawn.depthWrite = !see; // its depth is there already
      depth.visible = see;
    },
    /** The group at a point of the canvas (CSS pixels from its top left, of w x h): { id, side } or null. */
    pick(renderer, camera, x, y, w, h) {
      const g = sample(renderer, camera, x, y, w, h) ? pixel[0] : 0;
      return g && g < N ? { id: GROUPS[g - 1].id, side: pixel[1] > 127 ? 1 : -1 } : null;
    },
    /**
     * The muscles that make up a group where it shows on the skin, largest first (at most `most`, none under a
     * twelfth of it): [{ title, at: Vector3 (a point on the skin, in the world), share }]. On the side of x, or both.
     */
    musclesIn(groupId, x = 0, most = 4) {
      const g = INDEX[groupId];
      if (!paint || !g) return [];
      const by = new Map(); let all = 0;
      for (let i = 0; i < pos.count; i++) {
        const v = mid[i];
        if (!v || group[i] !== g || (x && pos.getX(i) * x < 0)) continue;
        const key = paint.names[v].t;
        let e = by.get(key); if (!e) by.set(key, (e = { title: key, n: 0, c: new THREE.Vector3(), verts: [] }));
        e.n++; all++; e.c.add(p.fromBufferAttribute(pos, i)); e.verts.push(i);
      }
      return [...by.values()].filter((e) => e.n > all / 12).sort((a, b) => b.n - a.n).slice(0, most).map((e) => {
        e.c.divideScalar(e.n);
        let best = 0, bd = Infinity; // the skin point nearest the middle: the middle itself may lie inside the limb
        for (const i of e.verts) { const d = p.fromBufferAttribute(pos, i).distanceToSquared(e.c); if (d < bd) { bd = d; best = i; } }
        return { title: e.title, share: e.n / all, at: mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(pos, best)) };
      });
    },
    /**
     * For the soft edge of what is lit: every vertex gets how deep it lies inside the lit groups (ids), 0 at their
     * border rising to 1 in the middle (aLd). The way is measured along the surface; "the middle" is three quarters
     * of the deepest point of each group, at most 6 cm, so a narrow group (a forearm) still gets its full colour.
     */
    lightDepth(ids) {
      const on = new Set(ids.map((id) => INDEX[id]).filter(Boolean));
      const key = [...on].sort().join();
      if (key === ldKey) return; ldKey = key;
      const out = geo.attributes.aFade.array;
      if (!on.size) { for (let i = 0; i < pos.count; i++) out[i * 2 + 1] = 1; geo.attributes.aFade.needsUpdate = true; return; }
      const G = (ld ||= surface());
      const d = new Float32Array(G.m).fill(Infinity), lit = new Uint8Array(G.m), grp = new Uint8Array(G.m);
      for (let i = 0; i < pos.count; i++) if (on.has(group[i])) { lit[G.weld[i]] = 1; grp[G.weld[i]] = group[i]; }
      const queue = [];
      for (let v = 0; v < G.m; v++) if (!lit[v]) { d[v] = 0; for (let e = G.start[v]; e < G.start[v + 1]; e++) if (lit[G.to[e]]) { queue.push(v); break; } }
      for (let q = 0; q < queue.length; q++) { // shortest ways along the edges, from the border inwards
        const v = queue[q];
        for (let e = G.start[v]; e < G.start[v + 1]; e++) { const u = G.to[e], nd = d[v] + G.len[e]; if (lit[u] && nd < d[u] - 1e-5 && nd < 0.09) { d[u] = nd; queue.push(u); } }
      }
      const deepest = new Float32Array(N);
      for (let v = 0; v < G.m; v++) if (lit[v]) { if (d[v] === Infinity) d[v] = 0.09; if (d[v] > deepest[grp[v]]) deepest[grp[v]] = d[v]; }
      for (let i = 0; i < pos.count; i++) { const v = G.weld[i]; out[i * 2 + 1] = lit[v] ? Math.min(1, d[v] / Math.min(0.03, Math.max(0.012, 0.75 * deepest[grp[v]]))) : 0; }
      geo.attributes.aFade.needsUpdate = true;
    },
    /**
     * The parts of a group that is one muscle trained in parts (ranges of its measure, as in groups.js): where each
     * lies on the skin, [{ at: Vector3 in the world } | null], on the side of x.
     */
    partsIn(groupId, x, ranges) {
      const g = INDEX[groupId], me = measures[g];
      if (!me) return [];
      return ranges.map(([from, to]) => {
        const c = new THREE.Vector3(), verts = [];
        for (let i = 0; i < pos.count; i++) if (group[i] === g && me[i] >= from && me[i] < to && !(x && pos.getX(i) * x < 0)) { c.add(p.fromBufferAttribute(pos, i)); verts.push(i); }
        if (!verts.length) return null;
        c.divideScalar(verts.length);
        let best = 0, bd = Infinity;
        for (const i of verts) { const d = p.fromBufferAttribute(pos, i).distanceToSquared(c); if (d < bd) { bd = d; best = i; } }
        // cands: points spread over the part with the way the skin faces there, so its dot can be put where it is seen
        const nor = mesh.geometry.attributes.normal, cands = [], step = Math.max(1, Math.floor(verts.length / 60));
        for (let k = 0; k < verts.length; k += step) cands.push({ at: mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(pos, verts[k])), n: new THREE.Vector3().fromBufferAttribute(nor, verts[k]).transformDirection(mesh.matrixWorld) });
        return { at: mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(pos, best)), cands };
      });
    },
    /** The measure of a group's parts at the point of the skin nearest a point in the world (null: not on that group). */
    partAt(groupId, world) {
      const g = INDEX[groupId], me = measures[g];
      if (!me) return null;
      const q = mesh.worldToLocal(world.clone()); let best = -1, bd = Infinity;
      for (let i = 0; i < pos.count; i++) if (group[i] === g) { const d = p.fromBufferAttribute(pos, i).distanceToSquared(q); if (d < bd) { bd = d; best = i; } }
      return best < 0 ? null : me[best];
    },
    /** The same for many points at once (world, x y z after one another): the measure at each, -9 where the group has no skin near. */
    partsAt(groupId, pts) {
      const g = INDEX[groupId], me = measures[g], n = pts.length / 3, out = new Float32Array(n).fill(-9);
      if (!me) return out;
      const cell = 0.02, cells = new Map(), key = (x, y, z) => `${x},${y},${z}`;
      for (let i = 0; i < pos.count; i++) if (group[i] === g) {
        p.fromBufferAttribute(pos, i);
        const k = key(Math.floor(p.x / cell), Math.floor(p.y / cell), Math.floor(p.z / cell));
        (cells.get(k) || cells.set(k, []).get(k)).push(i);
      }
      const inv = mesh.matrixWorld.clone().invert(), q = new THREE.Vector3();
      for (let j = 0; j < n; j++) {
        q.set(pts[j * 3], pts[j * 3 + 1], pts[j * 3 + 2]).applyMatrix4(inv);
        const cx = Math.floor(q.x / cell), cy = Math.floor(q.y / cell), cz = Math.floor(q.z / cell);
        let best = -1, bd = Infinity;
        for (let r = 1; r <= 3 && best < 0; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
          const list = cells.get(key(cx + dx, cy + dy, cz + dz));
          if (list) for (const i of list) { const d = p.fromBufferAttribute(pos, i).distanceToSquared(q); if (d < bd) { bd = d; best = i; } }
        }
        if (best >= 0) out[j] = me[best];
      }
      return out;
    },
    /** The point of the skin of a group nearest a point in the world (of any skin, if the group has none), in the world. */
    skinNear(groupId, world) {
      const g = INDEX[groupId], q = mesh.worldToLocal(world.clone());
      let best = -1, bd = Infinity, any = 0, ad = Infinity;
      for (let i = 0; i < pos.count; i++) { const d = p.fromBufferAttribute(pos, i).distanceToSquared(q); if (d < ad) { ad = d; any = i; } if (group[i] === g && d < bd) { bd = d; best = i; } }
      return mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(pos, best < 0 ? any : best));
    },
    /** Where a group lies; on the side of x when its two halves are apart (an arm, a leg). */
    boxOf(id, x = 0) {
      const [l, r] = boxes[INDEX[id]];
      if (l.isEmpty() && r.isEmpty()) return null;
      const apart = !l.isEmpty() && !r.isEmpty() && r.min.x - l.max.x > 0.06;
      if (apart && x) return (x < 0 ? l : r).clone();
      return l.clone().union(r);
    },
  };
}

/** weights: { groupId: 0..1 } */
/** Picks out one part of a group (range of aPart: [from, to]), or none. */
export function lightPart(groupId, range) {
  const g = groupId && range ? INDEX[groupId] : 0;
  if (!g) return void bodyUniforms.uPart.value.set(0, -1, 2);
  if (g !== partShown) {
    for (const geo of partGeos) if (geo.userData.measures[g]) { geo.attributes.aPart.array.set(geo.userData.measures[g]); geo.attributes.aPart.needsUpdate = true; }
    partShown = g;
  }
  bodyUniforms.uPart.value.set(g, range[0], range[1]);
}
/** Colours the parts of a group, lowest first (borders: where one part ends and the next begins), or none. */
export function colourParts(borders, colours) {
  const u = bodyUniforms.uPT.value;
  if (!borders) return void (u.z = 0);
  u.set(borders[0], borders[1] ?? 9, 1, 0);
  colours.forEach((c, i) => bodyUniforms.uPC.value[i].copy(c));
  for (let i = colours.length; i < 3; i++) bodyUniforms.uPC.value[i].copy(colours[colours.length - 1]);
}
export function lightGroups(weights) {
  const w = bodyUniforms.uW.value;
  w.fill(0);
  for (const id in weights) if (INDEX[id]) w[INDEX[id]] = weights[id];
}
