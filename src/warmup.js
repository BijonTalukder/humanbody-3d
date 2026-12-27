// The warm-up the opening figure does (the same as blender/rig.py: warmup, at 30 frames a second): breathing, three
// shrugs, shoulder rolls back then forward without a stop between turns, the head tipped to each side. Loops: it
// starts and ends at rest. Played on the GPU by body.js `bodyIdle` (uGird, uWarm).

const ease = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const FPS = 30;

// a pose: up / back, how far the tip of the shoulder goes up / back (m); tilt, the head tipped to his left (+: the top of it to +x), deg;
// breath, 0 out .. 1 in
const shrug = (h) => (t) => {
  const u = t < 0.55 ? ease(t / 0.4) : 1 - ease((t - 0.55) / 0.45); // up in 40 %, held, down slower
  return { up: h * u, back: 0.006 * u, breath: u };
};
const rolls = (direction, n) => (t) => {
  const p = 2 * Math.PI * n * t - Math.PI / 2, r = 0.4 / n; // from the bottom; grows in over most of the first turn
  const k = ease(t / r) * (1 - ease((t - (1 - r)) / r));
  return { up: (0.028 * (Math.sin(p) + 1) - 0.004) * k, back: -0.034 * Math.cos(p) * k * direction, breath: 0.5 * (Math.sin(p) + 1) * k };
};
const tilt = (t) => ({ tilt: 22 * (ease(t / 0.2) - 2 * ease((t - 0.3) / 0.4) + ease((t - 0.8) / 0.2)), breath: 0.15 * (1 - Math.cos(2 * Math.PI * t)) });
const rest = (t) => ({ breath: 0.5 - 0.5 * Math.cos(2 * Math.PI * t) });

const PLAN = [[45, rest], [52, shrug(0.045)], [57, shrug(0.05)], [49, shrug(0.042)], [20, rest],
  [180, rolls(1, 3)], [15, rest], [124, rolls(-1, 2)], [20, rest], [120, tilt], [40, rest]];
const TOTAL = PLAN.reduce((a, [n]) => a + n, 0);
export const WARMUP_SECONDS = TOTAL / FPS;

function poseAt(frame) {
  frame = ((frame % TOTAL) + TOTAL) % TOTAL;
  let f = 0;
  for (const [n, fn] of PLAN) {
    if (frame < f + n) return fn((frame - f) / n);
    f += n;
  }
  return {};
}

/**
 * The warm-up at `seconds` into it, for a body whose shoulder (L.S) lies `L` from the joint at the top of the
 * breastbone: writes the shoulders' turns into gird (Vector4: left up, left back, right up, right back, rad) and
 * returns { breath, tilt (rad) }. His right side follows the left a tenth of a second late.
 */
export function warmupAt(seconds, L, gird) {
  const C = [0.03, L.trunk[3] + 0.02, L.S[2] + 0.01]; // as in body.js bodyIdle
  const len = Math.hypot(L.S[0] - C[0], L.S[1] - C[1], L.S[2] - C[2]);
  const ang = (m) => Math.asin(Math.max(-0.5, Math.min(0.5, (m || 0) / len)));
  const f = seconds * FPS, a = poseAt(f), b = poseAt(f - 3);
  gird.set(ang(a.up), ang(a.back), ang(b.up), ang(b.back));
  return { breath: a.breath || 0, tilt: ((a.tilt || 0) * Math.PI) / 180 };
}

// ---- Hands on the hips (the front lat spread of a gym body): a held pose of the arms, as turns of the arm about the
// shoulder, the forearm about the elbow and the hand about the wrist (body.js bodyIdle: uPA, uPF, uPH, uPW).
// The wrist goes to `wrist`, on the waist just above the hip bone; the elbow out to the side and a little back (two bone
// reach); the elbow bends about its own hinge (the axis about which the arm at rest flexes: forearm forward), so the
// upper arm also turns in about its length as an arm does; the hand then points down the hip, its palm against it.
import * as THREE from 'three';

const V = (a) => new THREE.Vector3(...a);
const axisAngle = (q) => { q = q.clone().normalize(); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const a = 2 * Math.acos(Math.min(1, q.w)), s = Math.sqrt(Math.max(0, 1 - q.w * q.w)); return s < 1e-6 ? [1, 0, 0, 0] : [q.x / s, q.y / s, q.z / s, a]; };
const frame = (u, h) => { const w = new THREE.Vector3().crossVectors(u, h).normalize(), hh = new THREE.Vector3().crossVectors(w, u).normalize(); return new THREE.Matrix4().makeBasis(u, hh, w); };

/** For his left side (x > 0) of a body with landmarks L: { A, F, H: [axis x, y, z, angle], W: the wrist at rest }. */
export function vPose(L, { wrist, pole = [1, 0, -0.35], hand = [-0.2, -0.85, 0.5], palm = [-1, 0, -0.15] }) {
  const S = V(L.S), E = V(L.E), W = V(L.W), a = E.distanceTo(S), b = W.distanceTo(E);
  // where the elbow goes: the two bone reach from the shoulder to the wrist, bent towards `pole`
  const T = V(wrist).sub(S), d = Math.min(T.length(), (a + b) * 0.999), t = T.clone().normalize();
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
  const n = V(pole).addScaledVector(t, -V(pole).dot(t)).normalize();
  const E1 = S.clone().addScaledVector(t, x).addScaledVector(n, h), W1 = S.clone().addScaledVector(t, d);
  // upper arm: its direction and its hinge go to theirs in the pose
  const u0 = E.clone().sub(S).normalize(), h0 = new THREE.Vector3().crossVectors(u0, new THREE.Vector3(0, 0, 1)).normalize();
  const u1 = E1.clone().sub(S).normalize(), f1 = W1.clone().sub(E1).normalize(), h1 = new THREE.Vector3().crossVectors(u1, f1).normalize();
  const RA = new THREE.Quaternion().setFromRotationMatrix(frame(u1, h1).multiply(frame(u0, h0).transpose()));
  // forearm (in the frame at rest): from its own direction to the one that, turned with the upper arm, reaches the wrist
  const f0 = W.clone().sub(E).normalize(), fl = f1.clone().applyQuaternion(RA.clone().invert());
  const RF = new THREE.Quaternion().setFromUnitVectors(f0, fl);
  // hand: what it is after the two turns, to down the hip with the palm on it
  const RAF = RA.clone().multiply(RF), g0 = f1.clone(), p0 = new THREE.Vector3(-1, 0, 0).applyQuaternion(RAF); // (the palm at rest faces the body: -x)
  const g1 = V(hand).normalize(), p1 = V(palm).addScaledVector(g1, -V(palm).dot(g1)).normalize();
  p0.addScaledVector(g0, -p0.dot(g0)).normalize();
  const RHw = new THREE.Quaternion().setFromRotationMatrix(frame(g1, p1).multiply(frame(g0, p0).transpose()));
  const RH = RAF.clone().invert().multiply(RHw).multiply(RAF);
  // the upper arm's turn split into a twist about its own length (spread down the arm, as the arm's own twist is:
  // all of it at the shoulder wrings the armpit like a sweet wrapper) and the swing that remains, at the shoulder
  const along = u0.dot(new THREE.Vector3(RA.x, RA.y, RA.z)), TW = new THREE.Quaternion(u0.x * along, u0.y * along, u0.z * along, RA.w).normalize();
  const SW = RA.clone().multiply(TW.clone().invert());
  return { A: axisAngle(SW), T: axisAngle(TW), F: axisAngle(RF), H: axisAngle(RH), W: L.W, elbow: E1.toArray(), wristTo: W1.toArray() };
}

/** How far into the pose, 0..1, at `seconds` into the loop of warm-up then pose; and the time of the warm-up then. */
export const POSE_SECONDS = 6.5;
export function loopAt(seconds, pose = true) {
  if (!pose) return { warm: ((seconds % WARMUP_SECONDS) + WARMUP_SECONDS) % WARMUP_SECONDS, pose: 0 };
  const all = WARMUP_SECONDS + POSE_SECONDS, t = ((seconds % all) + all) % all;
  if (t < WARMUP_SECONDS) return { warm: t, pose: 0 };
  const u = t - WARMUP_SECONDS; // in over 1.3 s, held, out over 1.3 s; the breathing of the rest at the start goes on
  return { warm: u % 1.5, pose: ease(u / 1.3) * (1 - ease((u - (POSE_SECONDS - 1.3)) / 1.3)) };
}
