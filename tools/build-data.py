"""Builds public/data/exercises.json and public/rig/ from the downloaded sources. Dev tool, run by hand:
  python3 tools/build-data.py <exercises.json of free-exercise-db> <male release dir> <female release dir> <motion dir>
The motion dir holds bars.json, handstand.json, the baked clips as bars_<clip>.deflate / hs_<clip>.deflate, and female/ with the same."""
import json, sys, shutil, glob, os, zlib

FX, MALE, FEMALE, MOTION = sys.argv[1:5]
OUT = os.path.join(os.path.dirname(__file__), '..', 'public')

# exercise name in free-exercise-db -> clip of the demo figure
DEMOS = {
    'Pushups': 'push_up', 'Jumping Jacks': 'jumping_jack', 'Bodyweight Squat': 'squat', 'Crunches': 'crunch', 'Chin-Up': 'chin_up', 'Pullups': 'pull_up',
    'Handstand Push-Ups': 'handstand_push_up', 'Hanging Leg Raise': 'hanging_leg_raise', 'Inverted Row': 'inverted_row',
    'Muscle Up': 'muscle_up', 'Dips - Chest Version': 'dip', 'Dips - Triceps Version': 'dip',
}
# movements the demo figure knows that the list lacks
EXTRA = [
    {'n': 'Jumping Jacks', 'e': 'body only', 'l': 'beginner', 'p': ['shoulders'], 's': ['calves', 'quadriceps', 'abductors', 'adductors', 'chest', 'lats'], 'd': 'jumping_jack',
     'i': ['Stand upright with your feet together and your arms at your sides.', 'Jump your feet out to the sides while raising your arms overhead.', 'Jump back to the starting position and repeat at a steady rhythm.']},
    {'n': 'Pike Push-Up', 'e': 'body only', 'l': 'intermediate', 'p': ['shoulders'], 's': ['triceps', 'chest', 'traps'], 'd': 'pike_push_up',
     'i': ['Start in a push-up position, then walk your feet in and lift your hips so your body forms an upside-down V.', 'Bend your elbows and lower the top of your head towards the floor between your hands.', 'Press back up until your arms are straight. Keep your hips high throughout.']},
    {'n': 'Box Pike Push-Up', 'e': 'other', 'l': 'intermediate', 'p': ['shoulders'], 's': ['triceps', 'chest', 'traps'], 'd': 'box_pike_push_up', 'home': True,
     'i': ['Place your feet on a box or sturdy chair and your hands on the floor, hips stacked above your shoulders.', 'Lower your head towards the floor by bending your elbows.', 'Press back up until your arms are straight.']},
    {'n': 'Wall Handstand Push-Up', 'e': 'body only', 'l': 'expert', 'p': ['shoulders'], 's': ['triceps', 'traps', 'abdominals'], 'd': 'wall_handstand_push_up',
     'i': ['Kick or walk up into a handstand facing the wall, hands about shoulder-width apart.', 'Lower yourself under control until your head lightly touches the floor.', 'Press back up to straight arms. Keep your body tight.']},
    {'n': 'Standing Side Bend', 'e': 'body only', 'l': 'beginner', 'p': ['abdominals'], 's': ['lower back'], 'd': 'side_bend',
     'i': ['Stand tall with your feet hip-width apart.', 'Bend sideways at the waist as far as is comfortable without leaning forwards or backwards.', 'Return to upright and bend to the other side.']},
]
src = json.load(open(FX))
out = []
for x in src:
    if x.get('category') == 'stretching' or not x.get('primaryMuscles'):
        continue
    e = {'n': x['name'], 'e': x.get('equipment') or 'body only', 'l': x.get('level') or '', 'p': x['primaryMuscles'], 's': x.get('secondaryMuscles') or [], 'i': x.get('instructions') or []}
    if x['name'] in DEMOS:
        e['d'] = DEMOS[x['name']]
    out.append(e)
names = {e['n'] for e in out}
out += [e for e in EXTRA if e['n'] not in names]
os.makedirs(f'{OUT}/data', exist_ok=True)
json.dump(out, open(f'{OUT}/data/exercises.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print('exercises', len(out), 'with demo', sum('d' in e for e in out))

# roles for the clips whose file names none, by group of the figure
ROLES = {
    'side_bend': {'drives': ['obliques'], 'assists': ['abs', 'lower_back']},
    'pike_push_up': {'drives': ['shoulders', 'triceps'], 'assists': ['chest', 'serratus', 'traps']},
    'box_pike_push_up': {'drives': ['shoulders', 'triceps'], 'assists': ['chest', 'serratus', 'traps']},
    'wall_handstand_push_up': {'drives': ['shoulders', 'triceps'], 'assists': ['traps', 'serratus', 'abs']},
    'pull_up': {'drives': ['lats', 'biceps'], 'assists': ['upper_back', 'forearm_flexors', 'traps']},
    'muscle_up': {'drives': ['lats', 'chest', 'triceps'], 'assists': ['biceps', 'shoulders', 'abs']},
    'hanging_leg_raise': {'drives': ['abs', 'hip_flexors'], 'assists': ['obliques', 'forearm_flexors']},
    'inverted_row': {'drives': ['upper_back', 'lats'], 'assists': ['biceps', 'forearm_flexors', 'shoulders']},
    'dip': {'drives': ['chest', 'triceps'], 'assists': ['shoulders', 'serratus']},
}
MOTION_CLIPS = {'bars': ['pull_up', 'muscle_up', 'hanging_leg_raise', 'inverted_row', 'dip'], 'hs': ['box_pike_push_up', 'wall_handstand_push_up']}

for sex, rel, mdir in (('male', MALE, MOTION), ('female', FEMALE, os.path.join(MOTION, 'female'))):
    dst = f'{OUT}/rig/{sex}'
    os.makedirs(dst, exist_ok=True)
    meta = json.load(open(glob.glob(f'{rel}/*[!s].json')[0] if False else [p for p in glob.glob(f'{rel}/*.json') if p.endswith('rig.json') or p.endswith('female.json')][0]))
    shutil.copy(glob.glob(f'{rel}/*.lite.meshopt.glb')[0], f'{dst}/figure.glb')
    shutil.copy(glob.glob(f'{rel}/*NOTICE.md')[0], f'{dst}/NOTICE.md')
    by_id = {s['id']: s for s in meta['structures']}
    cells = {}
    for s in meta['structures']:
        if 'lite' not in s.get('variants', ['lite']):
            continue
        cells[s['id']] = [s['cell']]
    for s in meta['structures']:  # a muscle under a fascia shows on that fascia
        for f in s.get('surface', []):
            if f in by_id:
                cells.setdefault(s['id'], []).append(by_id[f]['cell'])
    setups = {k: v['props'] for k, v in meta['setups'].items()}
    clips = {}
    for c in meta['clips']:
        shutil.copy(f"{rel}/{c['dataFile']}", f"{dst}/{c['name']}.deflate")
        clips[c['name']] = {'setup': c.get('setup'), 'use': c.get('use')}
    for prefix, names_ in MOTION_CLIPS.items():
        mf = json.load(open(f"{mdir}/{'bars' if prefix == 'bars' else 'handstand'}.json"))
        for k, v in mf.get('setups', {}).items():
            setups.setdefault(k, v['props'])
        for n in names_:
            shutil.copy(f'{mdir}/{prefix}_{n}.deflate', f'{dst}/{n}.deflate')
            baked = json.loads(zlib.decompress(open(f'{mdir}/{prefix}_{n}.deflate', 'rb').read(), -15))
            clips[n] = {'setup': baked.get('setup'), 'use': baked.get('use')}
    for n, c in clips.items():
        if not c['use']:
            c['groups'] = ROLES[n]
    used = {c['setup'] for c in clips.values() if c['setup']}
    trimmed = {
        'attribution': meta['attribution'], 'palette': meta['palette'],
        'joints': [j['name'] for j in meta['joints']],
        'cells': cells, 'groups': {g['id']: g['structures'] for g in meta['groups']},
        'clips': clips, 'setups': {k: v for k, v in setups.items() if k in used},
    }
    json.dump(trimmed, open(f'{dst}/meta.json', 'w'), separators=(',', ':'))
    print(sex, 'clips', sorted(clips), 'setups', sorted(used))
