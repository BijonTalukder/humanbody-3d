// Checks src/muscles.js against the real exercise list and the real model. Run from anywhere:
//   node tools/check-muscles.mjs        (add -v to list the first exercises of every tier A entry)
// Prints, per tier A entry, how many exercises its rule picks for Home and for Gym and flags every count
// under three; then resolves every mesh of public/models/muscular.glb through exercisesFor.
// Exit code 1 on a real fault: a key no mesh uses, an unknown group, a start exercise that is not in the
// list shown, or anything that throws. A thin count is reported, not a fault: the app falls back there.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUP_BY_ID, groupOf, parseName } from '../src/groups.js';
import { MUSCLES, exercisesFor, muscleOf, ownMatches } from '../src/muscles.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERBOSE = process.argv.includes('-v');
const exercises = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/exercises.json'), 'utf8'));
const byName = new Map(exercises.map((e) => [e.n, e]));
const faults = [];
const PLACES = ['home', 'gym'];

// ---- the model: mesh names as the app reads them, and whether the app draws them as muscle
const glb = fs.readFileSync(path.join(ROOT, 'public/models/muscular.glb'));
const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
const NOT_MUSCLE = new Set(['Tendon', 'Ligament', 'Articular capsule', 'Cartilage', 'Fascia', 'Bursa']); // src/main.js: MATERIAL_KIND
const meshes = gltf.nodes.filter((n) => 'mesh' in n).map((n) => {
  const mats = gltf.meshes[n.mesh].primitives.map((p) => gltf.materials[p.material]?.name || '');
  return { raw: n.extras?.za_name || n.extras?.name || n.name, muscle: mats.some((m) => !NOT_MUSCLE.has(m)), ...parseName(n.extras?.za_name || n.extras?.name || n.name) };
});

// ---- 1. the table itself
const tiers = { A: [], B: [], C: [] };
for (const [key, m] of Object.entries(MUSCLES)) {
  if (!tiers[m.tier]) { faults.push(`${key}: unknown tier ${m.tier}`); continue; }
  tiers[m.tier].push(key);
  if (m.group !== null && !GROUP_BY_ID[m.group]) faults.push(`${key}: unknown group "${m.group}"`);
  if (!m.name || !Array.isArray(m.does) || m.does.length < 1 || m.does.length > 3) faults.push(`${key}: needs a name and one to three functions`);
  if (m.tier === 'A' && (!m.rule || !m.cue || !m.start)) faults.push(`${key}: tier A needs a rule, a cue and a start exercise`);
  if (m.tier === 'B' && !m.group) faults.push(`${key}: tier B needs a group to fall back to`);
  if (m.rule?.part && !GROUP_BY_ID[m.group]?.parts?.some((p) => p.id === m.rule.part)) faults.push(`${key}: group ${m.group} has no part "${m.rule.part}"`);
  if (!meshes.some((x) => x.group === key || x.part === key)) faults.push(`${key}: no mesh of the model has this title or part`);
}

// ---- 2. tier A: matches per place
const pad = (s, n) => String(s).padEnd(n);
console.log(`\nTIER A: exercises the rule picks (flag: under 3, the app falls back to the group there)\n`);
console.log(pad('key', 48), pad('group', 10), pad('rule', 8), pad('home', 6), pad('gym', 6), 'shown home / gym');
const pass = { home: 0, gym: 0 }, thin = [];
for (const key of tiers.A) {
  const m = MUSCLES[key];
  const n = {}, shown = {};
  for (const place of PLACES) {
    n[place] = ownMatches(m, place, exercises).filter((x) => !x.note).length; // helpers filled in by listFor do not count
    const title = meshes.find((x) => x.part === key)?.group ?? key;
    const r = exercisesFor(title, key === title ? '' : key, place, exercises);
    shown[place] = `${r.level}:${r.list.length}`;
    if (n[place] >= 3) pass[place]++;
    else thin.push(`${key} (${place}: ${n[place]}) -> ${r.level}${r.note ? `: "${r.note}"` : ''}`);
    const names = new Set(r.list.map((x) => x.ex.n));
    for (const [what, pick] of [['start', m.start], ['next', m.next]]) {
      const want = pick?.[place];
      if (!want) continue;
      if (!byName.has(want)) faults.push(`${key}: ${what}.${place} "${want}" is not in the exercise list`);
      else if (!names.has(want)) faults.push(`${key}: ${what}.${place} "${want}" is not among the exercises shown for it`);
      else if (what === 'start' && byName.get(want).l !== 'beginner') faults.push(`${key}: start.${place} "${want}" is ${byName.get(want).l}, not a beginner exercise`);
    }
    if (VERBOSE) console.log(`    ${place}: ${r.list.slice(0, 6).map((x) => `${x.ex.n} [${x.ex.l[0]}]`).join(' | ')}`);
  }
  const kind = m.rule.group ? 'group' : m.rule.part ? `part` : 'name';
  console.log(pad(key, 48), pad(m.group ?? '-', 10), pad(kind, 8), pad(n.home + (n.home < 3 ? ' !' : ''), 6), pad(n.gym + (n.gym < 3 ? ' !' : ''), 6), `${shown.home} / ${shown.gym}`);
}
console.log(`\n${tiers.A.length} tier A entries: ${pass.home} have 3+ for Home, ${pass.gym} have 3+ for Gym.`);
console.log(`\nUnder three (${thin.length}):`);
for (const t of thin) console.log('  ' + t);

// ---- 3. tier B: what the fallback shows
console.log(`\nTIER B: fallback\n`);
for (const key of tiers.B) {
  const m = MUSCLES[key];
  const title = meshes.find((x) => x.part === key)?.group ?? key;
  const r = PLACES.map((p) => exercisesFor(title, key === title ? '' : key, p, exercises));
  for (const x of r) if (x.level !== 'group' || !x.note) faults.push(`${key}: tier B should fall back with a note, got ${x.level} "${x.note}"`);
  console.log(pad(key, 44), pad(m.group, 10), pad(m.why, 7), `own ${PLACES.map((p) => ownMatches(m, p, exercises).length).join('/')}`, ` shown ${r.map((x) => x.list.length).join('/')}`);
}
console.log(`\nNotes as shown (one of each kind):`);
const seen = new Set();
for (const key of [...tiers.A, ...tiers.B]) for (const p of PLACES) {
  const title = meshes.find((x) => x.part === key)?.group ?? key;
  const r = exercisesFor(title, key === title ? '' : key, p, exercises);
  const kind = [MUSCLES[key].tier, MUSCLES[key].why, r.level, r.note.split(' ')[0]].join();
  if (!r.note || seen.has(kind)) continue;
  seen.add(kind);
  console.log(`  [${p}] ${r.note}`);
}

// ---- 4. every mesh of the model resolves
const out = { A: 0, B: 0, C: 0, none: 0 };
const unlistedMuscle = new Set(), unlistedOther = new Set(), viaTitle = new Set(), mismatch = new Set();
for (const x of meshes) {
  try {
    const m = muscleOf(x.group, x.part);
    for (const place of PLACES) for (const part of [x.part, '']) {
      const r = exercisesFor(x.group, part, place, exercises);
      if (!['muscle', 'part', 'group', 'none'].includes(r.level) || !Array.isArray(r.list) || typeof r.note !== 'string') faults.push(`${x.raw}: bad result ${JSON.stringify({ level: r.level, note: r.note })}`);
      if (r.level === 'group' && !r.note) faults.push(`${x.raw}: fell back to the group without a note`);
    }
    if (!m) { out.none++; (x.muscle ? unlistedMuscle : unlistedOther).add(x.group); continue; }
    out[m.tier]++;
    if (!x.muscle && m.tier !== 'C') viaTitle.add(`${x.part} (not drawn as muscle) -> ${m.tier} entry of "${x.group}"`);
    const g = groupOf(x.group, x.part);
    if ((g || null) !== (m.group || null)) mismatch.add(`${x.part}: groupOf says ${g || 'none'}, muscles.js says ${m.group || 'none'} (tier ${m.tier})`);
  } catch (err) {
    faults.push(`${x.raw}: threw ${err.message}`);
  }
}
// structures the table leaves out but groupOf still puts in a gym group
const stray = new Set();
for (const x of meshes) if (!muscleOf(x.group, x.part) && groupOf(x.group, x.part)) stray.add(`${x.part} -> ${groupOf(x.group, x.part)}${x.muscle ? '' : ' (not drawn as muscle)'}`);
exercisesFor('', '', 'home', exercises); exercisesFor('Nothing', undefined, 'gym', exercises); exercisesFor('Deltoid', '', 'home', null);

console.log(`\nMODEL: ${meshes.length} meshes resolve: tier A ${out.A}, tier B ${out.B}, tier C ${out.C}, no entry ${out.none}`);
console.log(`\nMuscle meshes with no entry (${unlistedMuscle.size} titles; should be face, throat, eye, hand, foot, pelvic floor):\n  ${[...unlistedMuscle].sort().join(' · ')}`);
console.log(`\nOther structures with no entry: ${unlistedOther.size} titles (fascia, bursae, sheaths, retinacula, ligaments)`);
if (viaTitle.size) console.log(`\nNon-muscle meshes that reach a tier A/B entry through their title:\n  ${[...viaTitle].join('\n  ')}`);
console.log(`\nWhere muscles.js and groupOf (src/groups.js) disagree (${mismatch.size}):\n  ${[...mismatch].sort().join('\n  ')}`);
console.log(`\nNo entry, but groupOf gives a gym group (${stray.size}):\n  ${[...stray].sort().join('\n  ') || '-'}`);

console.log(`\nENTRIES: A ${tiers.A.length}, B ${tiers.B.length}, C ${tiers.C.length}, total ${Object.keys(MUSCLES).length}`);
if (faults.length) {
  console.log(`\nFAULTS (${faults.length}):\n  ${[...new Set(faults)].join('\n  ')}`);
  process.exit(1);
}
console.log('\nNo faults.');
