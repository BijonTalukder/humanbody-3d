// Exercise lists per muscle group, split into what can be done at home and what needs a gym.
// Data: public/data/exercises.json, made from free-exercise-db (public domain) by tools/build-data.py.
import { GROUPS, GROUP_BY_ID, POPULAR, partOf } from './groups.js';

let all = null;
export function loadExercises() {
  return (all ||= fetch('/data/exercises.json').then((r) => {
    if (!r.ok) throw new Error(`exercise list: ${r.status}`);
    return r.json();
  }));
}

const HOME = new Set(['body only', 'bands', 'exercise ball']);
const LEVEL = { beginner: 0, intermediate: 1, expert: 2 };
export const placeOf = (e) => (e.home || HOME.has(e.e) ? 'home' : 'gym');
const EQUIPMENT = { 'body only': 'Bodyweight', 'e-z curl bar': 'EZ bar', other: 'Other equipment' };
export const equipmentLabel = (e) => EQUIPMENT[e.e] || e.e[0].toUpperCase() + e.e.slice(1);

const TERM_GROUP = {};
for (const g of GROUPS) for (const t of g.fx) (TERM_GROUP[t] ||= []).push(g);

function works(e, g, terms) {
  if (!terms.some((t) => g.fx.includes(t))) return false;
  if (g.not && g.not.test(e.n)) return false;
  if (g.only && !g.only.test(e.n)) return false;
  return true;
}
const order = (a, b) =>
  !!b.d - !!a.d || POPULAR.has(b.n) - POPULAR.has(a.n) || (LEVEL[a.l] ?? 1) - (LEVEL[b.l] ?? 1) || a.n.localeCompare(b.n);

/** Exercises for a group at a place: [{ ex, note }]. A thin home list is filled up with exercises that
 *  train the group as a helper, then with dumbbell exercises, each marked as such. */
export function listFor(list, groupId, place, part = null) {
  const g = GROUP_BY_ID[groupId];
  if (!g) return [];
  // one part of the group: only what is aimed at it, nothing filled in
  if (part) return list.filter((e) => placeOf(e) === place && works(e, g, e.p) && partOf(g, e) === part).sort(order).map((ex) => ({ ex, note: '' }));
  const main = list.filter((e) => placeOf(e) === place && works(e, g, e.p)).sort(order).map((ex) => ({ ex, note: '' }));
  if (place === 'home' && main.length < 6) {
    const have = new Set(main.map((m) => m.ex));
    const helper = list.filter((e) => !have.has(e) && placeOf(e) === 'home' && works(e, g, e.s)).sort(order).slice(0, 6 - main.length);
    main.push(...helper.map((ex) => ({ ex, note: 'works it as a helper' })));
    if (have.size < 4) {
      const db = list.filter((e) => e.e === 'dumbbell' && works(e, g, e.p)).sort(order).slice(0, 4);
      main.push(...db.map((ex) => ({ ex, note: 'needs a pair of dumbbells' })));
    }
  }
  return main;
}

/** How strongly an exercise works each group: { groupId: weight }, 1 for what it is aimed at. */
export function weightsFor(e) {
  const w = {};
  const add = (terms, k) => {
    for (const t of terms) for (const g of TERM_GROUP[t] || []) {
      let v = k;
      if (g.only && !g.only.test(e.n)) v = k * 0.45; // an "abdominals" exercise works the obliques too, less
      if (g.not && g.not.test(e.n)) v = k * 0.45;
      w[g.id] = Math.max(w[g.id] || 0, v);
    }
  };
  add(e.s, 0.4);
  add(e.p, 1);
  return w;
}

/** Group labels for the chips of an exercise. */
export function groupsOf(terms) {
  const out = [];
  for (const t of terms) { const g = (TERM_GROUP[t] || [])[0]; if (g && !out.includes(g)) out.push(g); }
  return out;
}
