// What the app says when one muscle is tapped: its plain name, what it does, and which exercises to show.
// The rule: a muscle that can be trained on its own shows its own exercises; any other shows the exercises
// of its group, with one line that says so.
//
// Keys are what parseName (src/groups.js) returns for a mesh of public/models/muscular.glb:
//   - the title ("Brachialis", "Biceps brachii") for a whole muscle,
//   - the part ("Long head of biceps brachii") where a head or part trains differently.
// Look an entry up with muscleOf(title, part): the part wins, then the title.
//
// tier  'A' own exercises · 'B' falls back to its group · 'C' name and function only
// rule  { group: true }            the whole list of its group (the group is this muscle)
//       { part: 'upper', not }     one part of its group, as src/groups.js splits it
//       { fx, rx, not }            exercises aimed at one of the muscle terms `fx` whose name matches `rx`
// why   for tier B: 'helper' (it cannot be trained alone) or 'list' (it can, but the list has too few
//       exercises for it). A tier B entry may carry a rule too: its matches are then listed first.
// The exercise list labels exercises by group, not by head, so every rule goes by the exercise name.
// tools/check-muscles.mjs counts the matches and checks every key against the model.
import { GROUP_BY_ID, POPULAR } from './groups.js';
import { listFor, placeOf } from './workouts.js';

const A = (name, group, does, rule, cue, start, next) => ({ name, group, tier: 'A', does, rule, cue, start, next });
const B = (name, group, does, why = 'helper', rule = null) => ({ name, group, tier: 'B', does, why, rule });
const C = (name, group, does, tip = '') => ({ name, group, tier: 'C', does, tip });

// rules shared by muscles that the same exercises train
// push-ups, and the raises that push the shoulders off an incline bench with straight arms
const PUSHUP = { fx: ['chest', 'triceps', 'shoulders'], rx: /push-?ups?\b|pushups|incline shoulder raise/i, not: /handstand|pike/i };
const CUFF_OUT = { fx: ['shoulders'], rx: /external rotation|face pull|cuban/i };
const CUFF_IN = { fx: ['shoulders'], rx: /internal rotation/i };
const NEUTRAL_CURL = { fx: ['biceps'], rx: /hammer|reverse|zottman/i };
const WRIST_FLEX = { fx: ['forearms'], rx: /palms?-up|^cable wrist curl/i };
const WRIST_EXT = { fx: ['forearms'], rx: /palms-down|wrist roller/i };
const GRIP = { fx: ['forearms'], rx: /finger curl|plate pinch|farmer|rickshaw carry|hand squeeze|wrist roller/i };
const PRONATE = { fx: ['forearms'], rx: /pronation|wrist rotations/i };
const SUPINATE = { fx: ['forearms'], rx: /supination|wrist rotations/i };
const BRACE = { fx: ['abdominals'], rx: /^plank|dead bug|pallof|side bridge|rollout|ab roller|fallout/i };
const SIDE_BEND = { fx: ['abdominals'], rx: /side bend|side bridge/i };
const HIP_FLEX = { fx: ['abdominals', 'quadriceps'], rx: /leg raise|knee raise|knee\/hip raise|hip flexion|high knees|mountain climber|pull-in|leg tuck|hanging pike/i };
const KNEE_CURL = { fx: ['hamstrings'], rx: /leg curl|hamstring curl|glute.ham raise|hamstring slides|manual hamstring/i };
const CALF_STRAIGHT = { fx: ['calves'], rx: /calf/i, not: /seated|reverse/i };
const CALF_BENT = { fx: ['calves'], rx: /seated.*calf/i };
const LOW_TRAP = { fx: ['shoulders', 'traps'], rx: /face pull|scapular pull-up/i };

const GASTROC_DOES = ['Points the foot down, as when you rise on your toes', 'Helps bend the knee', 'Gives the calf its shape'];
const GASTROC_CUE = 'Knees straight. Rise as high as you can, pause, then lower the heels slowly.';
const GASTROC_START = { home: 'Calf Raises - With Bands', gym: 'Standing Calf Raises' };
const GASTROC_NEXT = { gym: 'Standing Dumbbell Calf Raise' };
const ERECTOR = ['One of the long muscles beside the spine (erector spinae)', 'Straightens the back', 'Bends the spine to the side'];
const DEEP_SPINE = ['Small deep muscle of the spine', 'Steadies the joints between the vertebrae'];
const NECK_ERECTOR = ['Neck part of the long muscles beside the spine', 'Helps tilt the head and neck back and to the side'];
const HIP_ROTATOR = ['Small deep muscle behind the hip', 'Turns the thigh outward', 'Holds the hip joint steady'];
const HYOID = ['Thin strap muscle at the front of the throat', 'Pulls the voice box area down after you swallow'];
const ADDUCT = ['Pulls the leg in toward the midline', 'Steadies the hip when you walk and squat'];

export const MUSCLES = {
  // ------------------------------------------------------------------ chest
  'Pectoralis major': A('Pectoralis major', 'chest',
    ['Pushes the arms forward', 'Brings the arms together in front of the chest', 'Turns the arm inward'],
    { group: true }, 'Shoulder blades back and down, chest up, before every press.',
    { home: 'Incline Push-Up', gym: 'Machine Bench Press' }, { home: 'Pushups', gym: 'Dumbbell Bench Press' }),
  'Clavicular head of pectoralis major muscle': A('Upper chest (clavicular head)', 'chest',
    ['Lifts the arm forward and up', 'Helps bring the arm across the chest'],
    { part: 'upper' }, 'Use a low incline, about 30 degrees. Steeper turns it into a shoulder press.',
    { home: 'Decline Push-Up', gym: 'Incline Dumbbell Press' }, { home: 'Push-Ups With Feet Elevated', gym: 'Barbell Incline Bench Press - Medium Grip' }),
  'Sternocostal head of pectoralis major muscle': A('Mid chest (sternocostal head)', 'chest',
    ['Pushes the arm straight forward', 'Pulls the arm across the body', 'Helps pull a raised arm back down'],
    { part: 'mid' }, 'Lower the weight to mid-chest, elbows a little below shoulder height.',
    { home: 'Pushups', gym: 'Machine Bench Press' }, { home: 'Push-Up Wide', gym: 'Dumbbell Bench Press' }),
  'Abdominal part of pectoralis major muscle': A('Lower chest (abdominal part)', 'chest',
    ['Pulls a raised arm down and forward', 'Helps bring the arm across the body at hip height'],
    { part: 'lower' }, 'Press or fly slightly downward, toward your hips.',
    { home: 'Incline Push-Up', gym: 'Decline Dumbbell Bench Press' }, { home: 'Incline Push-Up Wide', gym: 'Dips - Chest Version' }),
  'Pectoralis minor': B('Pectoralis minor', 'chest',
    ['Pulls the shoulder blade forward and down', 'Lies under the pectoralis major', 'Helps lift the ribs when you breathe hard']),
  'Serratus anterior': A('Serratus anterior', 'chest',
    ['Slides the shoulder blade forward around the ribs', 'Turns the shoulder blade up so the arm can go overhead', 'Holds the shoulder blade flat against the ribs'],
    PUSHUP, 'Arms straight at the top, then push a little further so the shoulder blades slide forward.',
    { home: 'Incline Push-Up', gym: 'Dumbbell Incline Shoulder Raise' }, { home: 'Pushups', gym: 'Suspended Push-Up' }),
  Subclavius: C('Subclavius', null, ['Small muscle under the collarbone', 'Holds the collarbone steady when the shoulder moves']),

  // ------------------------------------------------------------------ shoulders
  Deltoid: A('Deltoid', 'shoulders',
    ['Lifts the arm to the front, to the side and to the back', 'Gives the shoulder its round shape'],
    { fx: ['shoulders'], rx: /./, not: /rotation/i }, 'On raises, lead with the elbow and stop at shoulder height.',
    { home: 'Shoulder Press - With Bands', gym: 'Machine Shoulder (Military) Press' }, { home: 'Pike Push-Up', gym: 'Dumbbell Shoulder Press' }),
  'Clavicular part of deltoid muscle': A('Front deltoid', 'shoulders',
    ['Lifts the arm forward', 'Works in every press', 'Helps turn the arm inward'],
    { part: 'front' }, 'Ribs down and no leaning back when you press overhead.',
    { home: 'Shoulder Press - With Bands', gym: 'Machine Shoulder (Military) Press' }, { home: 'Pike Push-Up', gym: 'Dumbbell Shoulder Press' }),
  'Acromial part of deltoid muscle': A('Side deltoid', 'shoulders',
    ['Lifts the arm out to the side', 'Makes the shoulders look wider'],
    { part: 'side', not: /incline shoulder raise|single dumbbell raise/i }, 'Lead with the elbows and stop at shoulder height. No swinging.',
    { home: 'Lateral Raise - With Bands', gym: 'Side Lateral Raise' }, { gym: 'Cable Seated Lateral Raise' }),
  'Scapular spinal part of deltoid muscle': A('Rear deltoid', 'shoulders',
    ['Pulls the arm backward', 'Opens the arms out wide when you are bent over', 'Helps turn the arm outward'],
    { part: 'rear', not: /^(external|internal) rotation/i }, 'Go light, sweep the arms wide and do not shrug.',
    { home: 'Band Pull Apart', gym: 'Reverse Flyes' }, { home: 'Back Flyes - With Bands', gym: 'Face Pull' }),
  Supraspinatus: B('Supraspinatus', 'shoulders',
    ['Starts lifting the arm out to the side', 'Holds the ball of the shoulder in its socket', 'One of the four rotator cuff muscles']),
  Infraspinatus: A('Infraspinatus', 'shoulders',
    ['Turns the arm outward', 'Holds the ball of the shoulder in its socket', 'One of the four rotator cuff muscles'],
    CUFF_OUT, 'Elbow pinned to your side, very light weight, slow turn.',
    { home: 'External Rotation with Band', gym: 'External Rotation with Cable' }, { gym: 'Face Pull' }),
  'Teres minor': A('Teres minor', 'shoulders',
    ['Turns the arm outward', 'Helps hold the shoulder joint steady', 'One of the four rotator cuff muscles'],
    CUFF_OUT, 'Elbow pinned to your side, very light weight, slow turn.',
    { home: 'External Rotation with Band', gym: 'External Rotation with Cable' }, { gym: 'Face Pull' }),
  Subscapularis: B('Subscapularis', 'shoulders',
    ['Turns the arm inward', 'Holds the front of the shoulder joint steady', 'One of the four rotator cuff muscles'], 'list', CUFF_IN),

  // ------------------------------------------------------------------ upper arm
  'Biceps brachii': A('Biceps', 'biceps',
    ['Bends the elbow', 'Turns the palm up', 'Helps lift the arm forward'],
    { group: true }, 'Elbows stay by your ribs. Lower the weight slower than you lift it.',
    { gym: 'Dumbbell Bicep Curl' }, { gym: 'Barbell Curl' }),
  'Long head of biceps brachii': A('Biceps, outer part (long head)', 'biceps',
    ['Bends the elbow', 'Turns the palm up', 'Helps steady the front of the shoulder'],
    { part: 'long', not: /hammer|inner|prone|lying against|over incline|concentration/i }, 'On an incline bench, let the arms hang behind the body before each curl.',
    { gym: 'Incline Dumbbell Curl' }, { gym: 'Drag Curl' }),
  'Short head of biceps brachii': A('Biceps, inner part (short head)', 'biceps',
    ['Bends the elbow', 'Turns the palm up', 'Helps bring the arm forward and in'],
    { part: 'short', not: /reverse|zottman/i }, 'Keep the upper arm on the pad the whole time.',
    { gym: 'Machine Preacher Curls' }, { gym: 'Concentration Curls' }),
  Brachialis: A('Brachialis', 'biceps',
    ['Bends the elbow, whatever the grip', 'Lies under the biceps and adds thickness to the arm'],
    NEUTRAL_CURL, 'Thumbs up or palms down, no swinging, lower slowly.',
    { gym: 'Hammer Curls' }, { gym: 'Reverse Barbell Curl' }),
  Brachioradialis: A('Brachioradialis', 'forearms',
    ['Bends the elbow, most with thumbs up or palms down', 'Forms the top of the forearm near the elbow'],
    NEUTRAL_CURL, 'Thumbs up or palms down, wrists straight, lower slowly.',
    { gym: 'Hammer Curls' }, { gym: 'Reverse Barbell Curl' }),
  Coracobrachialis: C('Coracobrachialis', 'biceps',
    ['Small muscle on the inside of the upper arm', 'Helps lift the arm forward', 'Pulls the arm in toward the body'],
    'It does not bend the elbow. It works along with the chest and front deltoid in presses and flyes.'),
  'Triceps brachii': A('Triceps', 'triceps',
    ['Straightens the elbow', 'Its long head also helps pull the arm back'],
    { group: true }, 'Lock the upper arm in place. Only the forearm moves.',
    { home: 'Bench Dips', gym: 'Triceps Pushdown' }, { home: 'Push-Ups - Close Triceps Position', gym: 'EZ-Bar Skullcrusher' }),
  'Long head of triceps brachii': A('Triceps, long head', 'triceps',
    ['Straightens the elbow', 'Helps pull the arm down and back', 'The only triceps head that crosses the shoulder'],
    { part: 'long' }, 'Elbows up beside the head. Lower the weight behind the head for a full stretch.',
    { home: 'Standing Towel Triceps Extension', gym: 'Seated Triceps Press' }, { gym: 'Cable Rope Overhead Triceps Extension' }),
  'Lateral head of triceps brachii': A('Triceps, outer head (lateral head)', 'triceps',
    ['Straightens the elbow', 'Forms the outer side of the "horseshoe" on the back of the arm'],
    { part: 'lateral' }, 'Elbows tight to your sides. Press until the arms are straight.',
    { home: 'Bench Dips', gym: 'Triceps Pushdown' }, { home: 'Push-Ups - Close Triceps Position', gym: 'Close-Grip Barbell Bench Press' }),
  'Medial head of triceps brachii': B('Triceps, deep head (medial head)', 'triceps',
    ['Straightens the elbow', 'Works in every triceps exercise, light or heavy', 'Lies under the other two heads']),
  Anconeus: B('Anconeus', 'triceps', ['Small muscle at the back of the elbow', 'Helps the triceps straighten the elbow', 'Steadies the elbow joint']),

  // ------------------------------------------------------------------ forearm
  'Flexor carpi radialis': A('Flexor carpi radialis (wrist flexor)', 'forearms',
    ['Bends the wrist toward the palm', 'Tilts the hand toward the thumb side'],
    WRIST_FLEX, 'Forearm rests on the bench, palm up. Only the hand moves.',
    { gym: 'Palms-Up Dumbbell Wrist Curl Over A Bench' }, { gym: 'Palms-Up Barbell Wrist Curl Over A Bench' }),
  'Flexor carpi ulnaris': A('Flexor carpi ulnaris (wrist flexor)', 'forearms',
    ['Bends the wrist toward the palm', 'Tilts the hand toward the little-finger side'],
    WRIST_FLEX, 'Forearm rests on the bench, palm up. Only the hand moves.',
    { gym: 'Palms-Up Dumbbell Wrist Curl Over A Bench' }, { gym: 'Palms-Up Barbell Wrist Curl Over A Bench' }),
  'Palmaris longus': B('Palmaris longus', 'forearms', ['Thin helper that bends the wrist', 'Tightens the skin of the palm', 'Some people do not have it']),
  'Extensor carpi radialis longus': A('Extensor carpi radialis longus (wrist extensor)', 'forearms',
    ['Bends the wrist back', 'Tilts the hand toward the thumb side', 'Holds the wrist firm when you grip'],
    WRIST_EXT, 'Forearm rests on the bench, palm down. Lift the knuckles toward the ceiling.',
    { gym: 'Palms-Down Dumbbell Wrist Curl Over A Bench' }, { gym: 'Wrist Roller' }),
  'Extensor carpi radialis brevis': A('Extensor carpi radialis brevis (wrist extensor)', 'forearms',
    ['Bends the wrist back', 'Tilts the hand toward the thumb side', 'Holds the wrist firm when you grip'],
    WRIST_EXT, 'Forearm rests on the bench, palm down. Lift the knuckles toward the ceiling.',
    { gym: 'Palms-Down Dumbbell Wrist Curl Over A Bench' }, { gym: 'Wrist Roller' }),
  'Extensor carpi ulnaris': A('Extensor carpi ulnaris (wrist extensor)', 'forearms',
    ['Bends the wrist back', 'Tilts the hand toward the little-finger side'],
    WRIST_EXT, 'Forearm rests on the bench, palm down. Lift the knuckles toward the ceiling.',
    { gym: 'Palms-Down Dumbbell Wrist Curl Over A Bench' }, { gym: 'Wrist Roller' }),
  'Extensor digitorum': B('Extensor digitorum (finger extensor)', 'forearms', ['Straightens the four fingers', 'Helps bend the wrist back'], 'helper', WRIST_EXT),
  'Extensor digiti minimi': C('Extensor digiti minimi', 'forearms', ['Straightens the little finger']),
  'Extensor indicis': C('Extensor indicis', 'forearms', ['Straightens the index finger, as when you point']),
  'Extensor pollicis longus': C('Extensor pollicis longus', 'forearms', ['Straightens the tip of the thumb', 'Pulls the thumb back, as in a thumbs-up']),
  'Extensor pollicis brevis': C('Extensor pollicis brevis', 'forearms', ['Straightens the base of the thumb']),
  'Abductor pollicis longus': C('Abductor pollicis longus', 'forearms', ['Moves the thumb out and away from the hand']),
  'Flexor digitorum superficialis': A('Flexor digitorum superficialis (finger flexor)', 'forearms',
    ['Bends the four fingers at the middle joint', 'Closes the hand into a grip', 'Helps bend the wrist'],
    GRIP, 'Squeeze the handle hard and keep the shoulders down while you hold.',
    { gym: 'Finger Curls' }, { gym: "Farmer's Walk" }),
  'Flexor digitorum profundus': A('Flexor digitorum profundus (deep finger flexor)', 'forearms',
    ['Bends the fingertips', 'Closes the hand into a grip', 'Helps bend the wrist'],
    GRIP, 'Squeeze the handle hard and keep the shoulders down while you hold.',
    { gym: 'Finger Curls' }, { gym: "Farmer's Walk" }),
  'Flexor pollicis longus': B('Flexor pollicis longus (thumb flexor)', 'forearms', ['Bends the tip of the thumb', 'Closes the thumb in a pinch or grip'], 'helper', { fx: ['forearms'], rx: /plate pinch|hand squeeze/i }),
  'Pronator teres': B('Pronator teres', 'forearms', ['Turns the palm down', 'Helps bend the elbow'], 'list', PRONATE),
  'Pronator quadratus': B('Pronator quadratus', 'forearms', ['Turns the palm down', 'Lies deep, just above the wrist'], 'list', PRONATE),
  Supinator: B('Supinator', 'forearms', ['Turns the palm up', 'Works with the biceps when you twist the forearm'], 'list', SUPINATE),

  // ------------------------------------------------------------------ trunk
  'Rectus abdominis': A('Rectus abdominis (the "six-pack")', 'abs',
    ['Curls the trunk forward', 'Tilts the pelvis back', 'Braces the trunk'],
    { group: true }, 'Curl the ribs toward the hips. Do not pull on the neck.',
    { home: 'Crunches', gym: 'Cable Crunch' }, { home: 'Hanging Leg Raise', gym: 'Ab Roller' }),
  Pyramidalis: C('Pyramidalis', 'abs', ['Tiny muscle at the bottom of the abs', 'Tightens the line down the middle of the belly', 'Some people do not have it']),
  'External abdominal oblique': A('External oblique', 'obliques',
    ['Twists the trunk to the opposite side', 'Bends the trunk sideways', 'Helps curl and brace the trunk'],
    { group: true }, 'Turn from the ribs, not the arms, and move slowly.',
    { home: 'Oblique Crunches - On The Floor', gym: 'Dumbbell Side Bend' }, { home: 'Russian Twist', gym: 'Standing Cable Wood Chop' }),
  'Internal abdominal oblique': A('Internal oblique', 'obliques',
    ['Twists the trunk to its own side', 'Bends the trunk sideways', 'Braces the waist'],
    { group: true }, 'Turn from the ribs, not the arms, and move slowly.',
    { home: 'Oblique Crunches - On The Floor', gym: 'Dumbbell Side Bend' }, { home: 'Russian Twist', gym: 'Standing Cable Wood Chop' }),
  'Transversus abdominis': A('Transversus abdominis (deep abs)', 'obliques',
    ['Pulls the belly in like a belt', 'Braces the trunk before you lift', 'The deepest layer of the abs'],
    BRACE, 'Breathe out and tighten the waist all the way round. Hips stay level.',
    { home: 'Plank', gym: 'Pallof Press' }, { home: 'Side Bridge', gym: 'Ab Roller' }),
  'Quadratus lumborum': A('Quadratus lumborum', 'lowerback',
    ['Bends the trunk sideways', 'Hitches the hip up', 'Steadies the lower spine'],
    SIDE_BEND, 'Bend straight to the side, without leaning forward or back.',
    { home: 'Standing Side Bend', gym: 'Dumbbell Side Bend' }, { home: 'Side Bridge', gym: 'One-Arm High-Pulley Cable Side Bends' }),
  Diaphragm: C('Diaphragm', null, ['The main breathing muscle', 'Flattens to draw air into the lungs', 'Helps brace the trunk when you lift']),
  'External intercostal': C('External intercostals', null, ['Lie between the ribs', 'Lift the ribs when you breathe in']),
  'Internal intercostal': C('Internal intercostals', null, ['Lie between the ribs', 'Pull the ribs down when you breathe out hard']),
  'Innermost intercostal': C('Innermost intercostals', null, ['Deepest layer between the ribs', 'Help the internal intercostals move the ribs']),

  // ------------------------------------------------------------------ back
  'Latissimus dorsi': A('Latissimus dorsi (lats)', 'lats',
    ['Pulls the arm down and back', 'Turns the arm inward', 'Gives the back its width'],
    { group: true }, 'Shoulder blades down first, then drive the elbows toward your hips.',
    { home: 'Chin-Up', gym: 'Wide-Grip Lat Pulldown' }, { home: 'Pullups', gym: 'Straight-Arm Pulldown' }),
  'Teres major': B('Teres major', 'lats', ['Helps the lats pull the arm down and back', 'Turns the arm inward']),
  Trapezius: A('Trapezius', 'midback',
    ['Lifts the shoulder blades, squeezes them together and pulls them down', 'Turns the shoulder blade up when the arm goes overhead', 'Holds the neck and shoulders steady'],
    { fx: ['traps', 'middle back'], rx: /./ }, 'Move the shoulder blades: up for shrugs, together for rows.',
    { gym: 'Dumbbell Shrug' }, { gym: 'Seated Cable Rows' }),
  'Descending part of trapezius muscle': A('Upper trapezius', 'traps',
    ['Lifts the shoulder blades, as in a shrug', 'Helps turn the shoulder blade up when the arm lifts', 'Helps tilt and turn the head'],
    { group: true }, 'Shrug straight up toward the ears and pause. Do not roll the shoulders.',
    { home: 'Upright Row - With Bands', gym: 'Dumbbell Shrug' }, { home: 'Scapular Pull-Up', gym: 'Barbell Shrug' }),
  'Transverse part of trapezius muscle': A('Middle trapezius', 'midback',
    ['Squeezes the shoulder blades together', 'Holds the shoulder blades steady when you pull'],
    { group: true }, 'Pull the elbows back and pinch the shoulder blades for a second.',
    { gym: 'Seated Cable Rows' }, { gym: 'Bent Over Barbell Row' }),
  'Ascending part of trapezius muscle': B('Lower trapezius', 'midback',
    ['Pulls the shoulder blades down', 'Helps turn the shoulder blade up when the arm goes overhead'], 'list', LOW_TRAP),
  'Rhomboid major': B('Rhomboid major', 'midback', ['Pulls the shoulder blade toward the spine', 'Holds the shoulder blade against the ribs', 'Lies under the trapezius']),
  'Rhomboid minor': B('Rhomboid minor', 'midback', ['Pulls the shoulder blade toward the spine', 'Holds the shoulder blade against the ribs', 'Lies under the trapezius']),
  'Levator scapulae': B('Levator scapulae', 'traps', ['Lifts the shoulder blade', 'Helps bend the neck to the side']),
  'Iliocostalis lumborum': B('Iliocostalis (lower back part)', 'lowerback', ERECTOR),
  'Iliocostalis thoracis': B('Iliocostalis (mid back part)', 'lowerback', ERECTOR),
  'Longissimus thoracis': B('Longissimus (back part)', 'lowerback', ERECTOR),
  'Spinalis thoracis': B('Spinalis (back part)', 'lowerback', ['One of the long muscles beside the spine (erector spinae)', 'Straightens the back']),
  'Iliocostalis colli': C('Iliocostalis (neck part)', 'neck', NECK_ERECTOR),
  'Longissimus colli': C('Longissimus (neck part)', 'neck', NECK_ERECTOR),
  'Longissimus capitis': C('Longissimus (head part)', 'neck', NECK_ERECTOR),
  'Spinalis colli': C('Spinalis (neck part)', 'neck', NECK_ERECTOR),
  'Spinalis capitis': C('Spinalis (head part)', 'neck', NECK_ERECTOR),
  'Multifidus lumborum': B('Multifidus (lower back part)', 'lowerback', ['Deep muscle that steadies each joint of the spine', 'Helps straighten and turn the back']),
  'Multifidus thoracis': B('Multifidus (mid back part)', 'lowerback', ['Deep muscle that steadies each joint of the spine', 'Helps straighten and turn the back']),
  'Multifidus colli': C('Multifidus (neck part)', 'neck', ['Deep muscle that steadies each joint of the neck']),
  'Semispinalis thoracis': C('Semispinalis (back part)', null, ['Deep muscle beside the spine', 'Helps straighten and turn the upper back']),
  'Semispinalis colli': C('Semispinalis (neck part)', 'neck', ['Deep muscle at the back of the neck', 'Helps tilt the neck back and turn it']),
  Rotatores: C('Rotatores', null, DEEP_SPINE),
  'Interspinales colli': C('Interspinales (neck)', null, DEEP_SPINE),
  'Interspinales thoracis': C('Interspinales (mid back)', null, DEEP_SPINE),
  'Interspinales lumborum': C('Interspinales (lower back)', null, DEEP_SPINE),
  'Lateral intertransversarii lumborum': C('Intertransversarii (lower back)', null, DEEP_SPINE),
  'Levatores breves costarum': C('Levatores costarum (short)', null, ['Small muscles from the spine to the ribs', 'Help lift the ribs']),
  'Levatores longi costarum': C('Levatores costarum (long)', null, ['Small muscles from the spine to the ribs', 'Help lift the ribs']),
  'Serratus posterior superior': C('Serratus posterior superior', null, ['Thin muscle from the upper spine to the ribs', 'Thought to help lift the ribs in breathing']),
  'Serratus posterior inferior': C('Serratus posterior inferior', null, ['Thin muscle from the lower spine to the ribs', 'Thought to help pull the lower ribs down in breathing']),

  // ------------------------------------------------------------------ hip
  'Gluteus maximus': A('Gluteus maximus', 'glutes',
    ['Straightens the hip: standing up, climbing, sprinting', 'Turns the thigh outward', 'The largest muscle of the body'],
    { group: true }, 'Push through the heels and squeeze at the top without arching the lower back.',
    { home: 'Butt Lift (Bridge)', gym: 'Pull Through' }, { home: 'Single Leg Glute Bridge', gym: 'Barbell Glute Bridge' }),
  'Gluteus medius': A('Gluteus medius', 'abductors',
    ['Lifts the leg out to the side', 'Keeps the pelvis level when you stand on one leg'],
    { group: true }, 'Hips level, toes pointing forward, small controlled steps.',
    { home: 'Monster Walk', gym: 'Thigh Abductor' }, {}),
  'Gluteus minimus': B('Gluteus minimus', 'abductors', ['Helps lift the leg out to the side', 'Turns the thigh inward', 'Steadies the hip when you walk']),
  'Tensor fasciae latae': B('Tensor fasciae latae', 'abductors', ['Helps lift the leg forward and out to the side', 'Tightens the band on the outside of the thigh']),
  'Iliotibial tract': C('Iliotibial band', null, ['Thick band down the outside of the thigh', 'Not a muscle: it passes on the pull of the glutes and the tensor fasciae latae']),
  Iliacus: A('Iliacus (hip flexor)', null,
    ['Lifts the thigh toward the trunk', 'Lifts the trunk from lying, as in a sit-up', 'Joins the psoas to form the iliopsoas'],
    HIP_FLEX, 'Raise the knees without swinging and lower them slowly.',
    { home: 'Leg Pull-In' }, { home: 'Hanging Leg Raise' }),
  'Psoas major': A('Psoas major (hip flexor)', null,
    ['Lifts the thigh toward the trunk', 'Lifts the trunk from lying, as in a sit-up', 'Runs from the lower spine to the thigh bone'],
    HIP_FLEX, 'Raise the knees without swinging and lower them slowly.',
    { home: 'Leg Pull-In' }, { home: 'Hanging Leg Raise' }),
  Piriformis: C('Piriformis', null, HIP_ROTATOR),
  'Superior gemellus': C('Superior gemellus', null, HIP_ROTATOR),
  'Inferior gemellus': C('Inferior gemellus', null, HIP_ROTATOR),
  'Obturator internus': C('Obturator internus', null, HIP_ROTATOR),
  'Obturator externus': C('Obturator externus', null, ['Small deep muscle at the front of the hip', 'Turns the thigh outward', 'Holds the hip joint steady']),
  'Quadratus femoris': C('Quadratus femoris', null, HIP_ROTATOR),

  // ------------------------------------------------------------------ thigh
  'Rectus femoris': A('Rectus femoris', 'quads',
    ['Straightens the knee', 'Helps lift the thigh forward', 'The only quad muscle that crosses the hip'],
    { fx: ['quadriceps'], rx: /leg extension|sissy/i }, 'Pause for a second with the knee straight, then lower slowly.',
    { gym: 'Leg Extensions' }, { gym: 'Single-Leg Leg Extension' }),
  'Vastus lateralis': B('Vastus lateralis', 'quads', ['Straightens the knee', 'Forms the outer sweep of the thigh']),
  'Vastus medialis': B('Vastus medialis', 'quads', ['Straightens the knee', 'Forms the "teardrop" above the inside of the knee']),
  'Vastus intermedius': B('Vastus intermedius', 'quads', ['Straightens the knee', 'Lies deep, under the rectus femoris']),
  Sartorius: C('Sartorius', null,
    ['Bends the hip and the knee', 'Turns the thigh outward, as when you sit cross-legged', 'The longest muscle of the body'],
    'It helps in step-ups and lunges, but no exercise is aimed at it.'),
  'Adductor longus': B('Adductor longus', 'adductors', ADDUCT),
  'Adductor brevis': B('Adductor brevis', 'adductors', ADDUCT),
  'Adductor magnus': B('Adductor magnus', 'adductors', ['Pulls the leg in toward the midline', 'Its back part helps straighten the hip, like a hamstring', 'The largest inner-thigh muscle']),
  'Adductor minimus': B('Adductor minimus', 'adductors', ['The upper part of the adductor magnus', 'Pulls the leg in toward the midline']),
  Pectineus: B('Pectineus', 'adductors', ['Pulls the leg in toward the midline', 'Helps lift the thigh forward']),
  Gracilis: B('Gracilis', 'adductors', ['Pulls the leg in toward the midline', 'Helps bend the knee', 'Thin strap down the inside of the thigh']),
  'Biceps femoris': B('Biceps femoris (outer hamstring)', 'hamstrings', ['Bends the knee', 'Its long head also straightens the hip', 'Turns the bent lower leg outward']),
  'Long head of biceps femoris': B('Biceps femoris, long head', 'hamstrings', ['Bends the knee', 'Straightens the hip', 'Turns the bent lower leg outward']),
  'Short head of biceps femoris': A('Biceps femoris, short head', 'hamstrings',
    ['Bends the knee', 'Turns the bent lower leg outward', 'Does not cross the hip, so only knee-bending exercises train it'],
    KNEE_CURL, 'Curl the heels all the way in, then lower over three seconds.',
    { home: 'Ball Leg Curl', gym: 'Lying Leg Curls' }, { home: 'Natural Glute Ham Raise', gym: 'Seated Leg Curl' }),
  Semitendinosus: B('Semitendinosus (inner hamstring)', 'hamstrings', ['Bends the knee', 'Straightens the hip', 'Turns the bent lower leg inward']),
  Semimembranosus: B('Semimembranosus (inner hamstring)', 'hamstrings', ['Bends the knee', 'Straightens the hip', 'Turns the bent lower leg inward']),

  // ------------------------------------------------------------------ lower leg
  Gastrocnemius: A('Gastrocnemius (calf)', 'calves', GASTROC_DOES, CALF_STRAIGHT, GASTROC_CUE, GASTROC_START, GASTROC_NEXT),
  'Medial head of gastrocnemius': A('Gastrocnemius, inner head', 'calves', GASTROC_DOES, CALF_STRAIGHT, GASTROC_CUE, GASTROC_START, GASTROC_NEXT),
  'Lateral head of gastrocnemius': A('Gastrocnemius, outer head', 'calves', GASTROC_DOES, CALF_STRAIGHT, GASTROC_CUE, GASTROC_START, GASTROC_NEXT),
  Soleus: A('Soleus', 'calves',
    ['Points the foot down', 'Does most of the work when the knee is bent', 'Keeps you upright when you stand'],
    CALF_BENT, 'Sit with the knees bent at 90 degrees and take the heels through the full range.',
    { gym: 'Seated Calf Raise' }, { gym: 'Dumbbell Seated One-Leg Calf Raise' }),
  Plantaris: B('Plantaris', 'calves', ['Thin helper of the calf muscles', 'Weakly helps point the foot and bend the knee']),
  Popliteus: C('Popliteus', null, ['Small muscle behind the knee', 'Unlocks the straight knee so it can bend', 'Turns the shin inward']),
  'Tibialis posterior': B('Tibialis posterior', 'calves', ['Holds up the arch of the foot', 'Turns the sole inward', 'Helps point the foot down']),
  'Flexor digitorum longus': B('Flexor digitorum longus (toe flexor)', 'calves', ['Curls the four small toes', 'Helps point the foot down']),
  'Flexor hallucis longus': B('Flexor hallucis longus (big-toe flexor)', 'calves', ['Curls the big toe', 'Helps push off when you walk, run or jump']),
  'Fibularis longus': B('Fibularis longus (peroneus longus)', 'calves', ['Turns the sole outward', 'Helps point the foot down', 'Steadies the ankle']),
  'Fibularis brevis': B('Fibularis brevis (peroneus brevis)', 'calves', ['Turns the sole outward', 'Helps point the foot down', 'Steadies the ankle']),
  'Fibularis tertius': C('Fibularis tertius', null, ['Helps lift the foot toward the shin', 'Turns the sole outward']),
  'Tibialis anterior': C('Tibialis anterior (shin muscle)', null,
    ['Lifts the foot toward the shin', 'Turns the sole inward', 'Lowers the foot under control with each step'],
    'Trained by toe raises: heels on the floor, lift the toes toward the shins. Calf raises do not train it.'),
  'Extensor digitorum longus': C('Extensor digitorum longus (toe extensor)', null, ['Straightens the four small toes', 'Helps lift the foot toward the shin']),
  'Tendon of extensor digitorum longus': C('Tendon of the toe extensor', null, ['Carries the pull of the extensor digitorum longus to the four small toes']),
  'Extensor hallucis longus': C('Extensor hallucis longus (big-toe extensor)', null, ['Lifts the big toe', 'Helps lift the foot toward the shin']),
  'Calcaneal tendon': C('Achilles tendon', null, ['Joins the calf muscles to the heel bone', 'The thickest tendon of the body']),

  // ------------------------------------------------------------------ neck and jaw
  Sternocleidomastoid: B('Sternocleidomastoid', 'neck', ['Turns the head to the opposite side', 'Tilts the head toward its own shoulder', 'Both sides together bend the neck forward']),
  'Scalenus anterior': B('Scalenus anterior', 'neck', ['Bends the neck to the side', 'Lifts the first rib when you breathe in deeply']),
  'Scalenus medius': B('Scalenus medius', 'neck', ['Bends the neck to the side', 'Lifts the first rib when you breathe in deeply']),
  'Scalenus posterior': B('Scalenus posterior', 'neck', ['Bends the neck to the side', 'Lifts the second rib when you breathe in deeply']),
  'Splenius capitis': B('Splenius capitis', 'neck', ['Tilts the head back', 'Turns the head to its own side']),
  'Splenius colli': B('Splenius colli', 'neck', ['Tilts the neck back', 'Turns the neck to its own side']),
  'Longus colli': B('Longus colli', 'neck', ['Deep muscle at the front of the neck', 'Bends the neck forward']),
  'Longus capitis': B('Longus capitis', 'neck', ['Deep muscle at the front of the neck', 'Nods the head forward']),
  Platysma: C('Platysma', null, ['Thin sheet of muscle under the skin of the neck', 'Pulls the corners of the mouth down and tightens the neck skin']),
  Sternohyoid: C('Sternohyoid', null, HYOID),
  Omohyoid: C('Omohyoid', null, HYOID),
  Sternothyroid: C('Sternothyroid', null, HYOID),
  Thyrohyoid: C('Thyrohyoid', null, ['Thin strap muscle at the front of the throat', 'Moves the voice box when you swallow']),
  Masseter: C('Masseter', null, ['Closes the jaw', 'The main chewing muscle']),
  Temporalis: C('Temporalis', null, ['Closes the jaw', 'Pulls the lower jaw back']),
};

/** The entry of a tapped mesh, or null: `title` and `part` as parseName returns them (`part` may be empty). */
export function muscleOf(title, part = '') {
  return (part && Object.hasOwn(MUSCLES, part) && MUSCLES[part]) || (title && Object.hasOwn(MUSCLES, title) && MUSCLES[title]) || null;
}

const LEVEL = { beginner: 0, intermediate: 1, expert: 2 };
const order = (a, b) =>
  !!b.d - !!a.d || POPULAR.has(b.n) - POPULAR.has(a.n) || (LEVEL[a.l] ?? 1) - (LEVEL[b.l] ?? 1) || a.n.localeCompare(b.n);

/** What the rule of an entry picks at a place: [{ ex, note }], nothing filled in. */
export function ownMatches(m, place, exercises) {
  const r = m?.rule;
  if (!r) return [];
  let rows;
  if (r.group) rows = listFor(exercises, m.group, place);
  else if (r.part) rows = listFor(exercises, m.group, place, r.part);
  else rows = exercises.filter((e) => placeOf(e) === place && e.p.some((t) => r.fx.includes(t)) && r.rx.test(e.n)).sort(order).map((ex) => ({ ex, note: '' }));
  return r.not ? rows.filter((x) => !r.not.test(x.ex.n)) : rows;
}

const MIN = 3; // fewer own exercises than this at a place: show the group there
const PLACE = { home: 'Home', gym: 'Gym' };
// the name inside a sentence: "Upper chest (clavicular head)" -> "upper chest"
const said = (s) => { const t = s.replace(/\s*\(.*\)$/, ''); return /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t; };

/**
 * The exercises to show for a tapped muscle.
 * -> { level, list, note, muscle }
 *    level  'muscle' its own exercises · 'part' the part of its group it belongs to · 'group' its group's
 *           exercises (then `note` says why) · 'none' nothing to show. A muscle that has no group and
 *           too few exercises at a place keeps level 'muscle' and gets a note.
 *    list   [{ ex, note }] as listFor (src/workouts.js) returns it
 *    note   one line for the panel, or ''
 *    muscle the entry of MUSCLES, or null for a structure that has none (fascia, face, hand, foot ...)
 */
export function exercisesFor(title, part, place, exercises) {
  const m = muscleOf(title, part);
  const none = (note = '') => ({ level: 'none', list: [], note, muscle: m });
  if (!m || m.tier === 'C' || !Array.isArray(exercises)) return none();
  const where = PLACE[place] || place;
  const own = ownMatches(m, place, exercises);
  const aimed = own.filter((x) => !x.note).length; // listFor fills a thin home list with helpers; those do not count
  if (m.tier === 'A' && aimed >= MIN) return { level: m.rule.part ? 'part' : 'muscle', list: own, note: '', muscle: m };
  const count = (n) => `${n} ${where} ${n === 1 ? 'exercise is' : 'exercises are'}`;
  if (m.tier === 'A' && m.rule.group) {
    // the group is this muscle, so there is nothing wider to fall back to: say what the list is
    if (!own.length) return none(`No ${where} exercises are listed for the ${said(m.name)}.`);
    const rest = own.length > aimed ? (aimed ? ' The others work it as a helper or need dumbbells.' : ' These work it as a helper or need dumbbells.') : '';
    return { level: 'group', list: own, note: `${aimed ? `Only ${count(aimed)}` : `No ${where} exercises are`} aimed at the ${said(m.name)}.${rest}`, muscle: m };
  }

  // the group's list, with what is aimed at this muscle first
  const g = GROUP_BY_ID[m.group];
  const mine = new Set(own.map((x) => x.ex));
  const list = g ? [...own, ...listFor(exercises, g.id, place).filter((x) => !mine.has(x.ex))] : own;
  if (!list.length || !g) {
    const other = place === 'home' ? 'gym' : 'home';
    const there = ownMatches(m, other, exercises).length || (g ? listFor(exercises, g.id, other).length : 0);
    if (!list.length) return none(`No ${where} exercises are listed for the ${said(m.name)}.${there ? ` Try the ${PLACE[other]} tab.` : ''}`);
    return { level: 'muscle', list, note: `Only ${count(list.length)} listed for the ${said(m.name)}.${there >= MIN ? ` The ${PLACE[other]} tab has more.` : ''}`, muscle: m };
  }
  let note;
  if (m.tier === 'B' && m.why !== 'list') note = `The ${said(m.name)} cannot be trained on its own, so these are the ${said(g.label)} exercises.`;
  else if (!own.length) note = `No ${where} exercises are listed just for the ${said(m.name)}, so these are the ${said(g.label)} exercises.`;
  else note = `Only ${count(own.length)} listed just for the ${said(m.name)}, so the ${said(g.label)} exercises follow.`;
  return { level: 'group', list, note, muscle: m };
}
