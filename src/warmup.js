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
