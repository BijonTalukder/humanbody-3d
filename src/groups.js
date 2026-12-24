// Muscle groups as a gym app names them, and which anatomical structure belongs to which.
// `fx` is the muscle term of the exercise list (public/data/exercises.json).
// `parts`: where gym training splits a group further. `range` is the stretch of the group's own measure that
// the part covers (src/body.js: aPart), `rx` picks its exercises by name, `rest` takes what no other part claims.
export const GROUPS = [
  { id: 'chest', label: 'Chest', muscles: "Pectoralis major · Pectoralis minor · Serratus anterior", about: "Pushes the arms forward and together. Trained by presses, push-ups and flyes.", fx: ['chest'],
    parts: [
      { id: 'upper', label: 'Upper', range: [0.66, 2], rx: /incline(?! push)|decline push-up|feet elevated|feet on an|low cable crossover|reverse grip|guillotine|neck press/i },
      { id: 'lower', label: 'Lower', range: [-1, 0.36], rx: /decline|dips|incline push-up|^cable crossover|iron cross|high cable/i },
      { id: 'mid', label: 'Mid', range: [0.36, 0.66], rest: true },
    ],
  },
  { id: 'shoulders', label: 'Shoulders', muscles: "Deltoid · Rotator cuff", about: "Lifts and turns the arm in every direction. Trained by overhead presses and raises.", fx: ['shoulders'],
    parts: [
      { id: 'rear', label: 'Rear', range: [0.64, 2], rx: /rear|reverse .*fl|back fl|face pull|pull apart|external rotation|row to neck|bent.over.*lateral/i },
      { id: 'front', label: 'Front', range: [-1, 0.36], rx: /front|press|jerk|push-up|arnold|military|thruster|car drivers|bradford|circus bell|log lift/i },
      { id: 'side', label: 'Side', range: [0.36, 0.64], rx: /lateral|side later|upright.*row|scaption|crucifix|power partials|deltoid raise|shoulder raise|dumbbell raise/i },
    ],
  },
  { id: 'biceps', label: 'Biceps', muscles: "Biceps brachii · Brachialis", about: "Bends the elbow and turns the palm up. Trained by curls and chin-ups.", fx: ['biceps'],
    parts: [
      { id: 'long', label: 'Outer (long head)', range: [0.5, 2], rx: /incline|drag|close-grip|hammer|lying supine/i },
      { id: 'short', label: 'Inner (short head)', range: [-1, 0.5], rx: /preacher|wide-grip|concentration|inner|spider|high cable|overhead cable/i },
    ],
  },
  { id: 'triceps', label: 'Triceps', muscles: "Triceps brachii", about: "Straightens the elbow. Trained by dips, push-downs and close-grip presses.", fx: ['triceps'],
    parts: [
      { id: 'long', label: 'Long head', range: [0.667, 2], rx: /overhead|behind the head|skull|extension|french|seated triceps press|towel|tate/i },
      { id: 'lateral', label: 'Lateral head', range: [-1, 0.667], rx: /pushdown|dip|close|press|kickback|body-up/i },
    ],
  },
  { id: 'forearms', label: 'Forearms', muscles: "Wrist flexors · Wrist extensors · Brachioradialis", about: "Moves the wrist and fingers and gives you grip strength.", fx: ['forearms'] },
  { id: 'abs', label: 'Abs', muscles: "Rectus abdominis", about: "Curls the trunk forward and braces the core. Trained by crunches, leg raises and planks.", fx: ['abdominals'], not: /oblique|twist|side bend|russian|chop|windmill/i,
    parts: [
      { id: 'lower', label: 'Lower', range: [-1, 0.45], rx: /leg raise|knee raise|hip raise|reverse crunch|pull-in|leg tuck|hanging|pike|bottoms up|butt-ups|flutter|dead bug|jackknife|leg lift/i },
      { id: 'upper', label: 'Upper', range: [0.45, 2], rx: /crunch|sit-up|rollout|roller|otis|cocoons|fallout/i },
    ],
  },
  { id: 'obliques', label: 'Obliques', muscles: "External oblique · Internal oblique", about: "Twists and side-bends the trunk and stabilises the waist.", fx: ['abdominals'], only: /oblique|twist|side|russian|chop|windmill/i },
  { id: 'lats', label: 'Lats', muscles: "Latissimus dorsi · Teres major", about: "Pulls the arms down and back; gives the back its width. Trained by pull-ups and pulldowns.", fx: ['lats'] },
  { id: 'traps', label: 'Traps', muscles: "Upper trapezius · Levator scapulae", about: "Lifts the shoulder blades. Trained by shrugs and upright rows.", fx: ['traps'] },
  { id: 'midback', label: 'Middle back', muscles: "Middle and lower trapezius · Rhomboids", about: "Squeezes the shoulder blades together; gives the back its thickness. Trained by rows.", fx: ['middle back'] },
  { id: 'lowerback', label: 'Lower back', muscles: "Erector spinae", about: "Keeps the spine upright and extends the back. Trained by back extensions and deadlifts.", fx: ['lower back'] },
  { id: 'glutes', label: 'Glutes', muscles: "Gluteus maximus", about: "Extends the hip; the strongest muscle of the body. Trained by hip thrusts, squats and lunges.", fx: ['glutes'] },
  { id: 'abductors', label: 'Hip abductors', muscles: "Gluteus medius · Gluteus minimus · Tensor fasciae latae", about: "Moves the leg out to the side and keeps the pelvis level when you walk or run.", fx: ['abductors'] },
  { id: 'adductors', label: 'Inner thigh', muscles: "Adductor longus · Adductor magnus · Gracilis", about: "Pulls the leg in towards the midline and steadies the hip.", fx: ['adductors'] },
  { id: 'quads', label: 'Quads', muscles: "Rectus femoris · Vastus lateralis · Vastus medialis", about: "Straightens the knee. Trained by squats, lunges and leg extensions.", fx: ['quadriceps'] },
  { id: 'hamstrings', label: 'Hamstrings', muscles: "Biceps femoris · Semitendinosus · Semimembranosus", about: "Bends the knee and extends the hip. Trained by leg curls and deadlifts.", fx: ['hamstrings'] },
  { id: 'calves', label: 'Calves', muscles: "Gastrocnemius · Soleus · Tibialis anterior", about: "Points and lifts the foot. Trained by calf raises and jumping.", fx: ['calves'] },
  { id: 'neck', label: 'Neck', muscles: "Sternocleidomastoid · Scalenes · Splenius", about: "Turns, tilts and holds the head.", fx: ['neck'] },
];
export const GROUP_BY_ID = Object.fromEntries(GROUPS.map((g) => [g.id, g]));

const RULES = [
  [/^(Pectoralis (major|minor)|Serratus anterior)/i, 'chest'],
  [/^(Deltoid|Supraspinatus|Infraspinatus|Teres minor|Subscapularis)/i, 'shoulders'],
  [/^(Biceps brachii|Brachialis|Coracobrachialis)/i, 'biceps'],
  [/^(Triceps brachii|Anconeus)/i, 'triceps'],
  [/^(Brachioradialis|Flexor carpi|Extensor carpi|Palmaris longus|Pronator|Supinator|Flexor digitorum (superficialis|profundus)|Extensor digitorum$|Extensor digiti minimi|Extensor indicis|Extensor pollicis|Abductor pollicis longus|Flexor pollicis longus)/i, 'forearms'],
  [/^(Rectus abdominis|Pyramidalis)/i, 'abs'],
  [/(abdominal oblique|^Transversus abdominis)/i, 'obliques'],
  [/^(Latissimus dorsi|Teres major)/i, 'lats'],
  [/^(Rhomboid)/i, 'midback'],
  [/^(Levator scapulae)/i, 'traps'],
  [/^(Erector spinae|Iliocostalis|Longissimus|Spinalis|Multifidus|Quadratus lumborum)/i, 'lowerback'],
  [/^Gluteus maximus/i, 'glutes'],
  [/^(Gluteus (medius|minimus)|Tensor fasciae latae)/i, 'abductors'],
  [/^(Rectus femoris|Vastus|Sartorius|Quadriceps|Iliotibial tract)/i, 'quads'],
  [/^(Adductor (longus|brevis|magnus|minimus)|Gracilis|Pectineus)/i, 'adductors'],
  [/^(Biceps femoris|Semitendinosus|Semimembranosus)/i, 'hamstrings'],
  [/^(Gastrocnemius|Soleus|Plantaris|Tibialis|Fibularis|Extensor digitorum longus|Extensor hallucis longus|Flexor digitorum longus|Flexor hallucis longus|Popliteus|Calcaneal tendon|Triceps surae)/i, 'calves'],
  [/^(Sternocleidomastoid|Scalen|Splenius|Semispinalis capitis|Platysma|Sternohyoid|Omohyoid|Sternothyroid)/i, 'neck'],
];

/** The group of a structure, from its title ("Pectoralis major") and the name of one part of it. */
export function groupOf(title, part = '') {
  if (/^Trapezius/i.test(title)) return /descending/i.test(part) ? 'traps' : 'midback';
  for (const [re, id] of RULES) if (re.test(title)) return id;
  return null;
}

/** "Acromial part of deltoid muscle.l" -> { side: 'Left', part: 'Acromial part of deltoid muscle', group: 'Deltoid' } */
export function parseName(raw) {
  let name = raw.trim();
  let side = '';
  const m = name.match(/\.(l|r)$/i);
  if (m) {
    side = m[1].toLowerCase() === 'l' ? 'Left' : 'Right';
    name = name.slice(0, -2);
  }
  name = name.replace(/\.\d+$/, '').replace(/^\((.*)\)$/, '$1');
  let group = name;
  const part = name.match(/^(.+?\b(?:parts?|head|belly|layer|portion)) of (.+)$/i);
  const tendon = name.match(/^Tendon of (.+)$/i);
  if (part) group = part[2];
  else if (tendon) group = tendon[1];
  group = group.replace(/ muscles?$/i, '');
  group = group[0].toUpperCase() + group.slice(1);
  return { side, part: name, group };
}

// Well-known exercises, listed before the rest.
export const POPULAR = new Set(["Barbell Bench Press - Medium Grip", "Dumbbell Bench Press", "Incline Dumbbell Press", "Barbell Incline Bench Press - Medium Grip", "Cable Crossover", "Dumbbell Flyes", "Butterfly", "Decline Barbell Bench Press", "Machine Bench Press", "Barbell Squat", "Leg Press", "Leg Extensions", "Front Barbell Squat", "Dumbbell Lunges", "Barbell Lunge", "Hack Squat", "Goblet Squat", "Dumbbell Squat", "Barbell Deadlift", "Romanian Deadlift", "Lying Leg Curls", "Seated Leg Curl", "Stiff-Legged Barbell Deadlift", "Good Morning", "Stiff-Legged Dumbbell Deadlift", "Wide-Grip Lat Pulldown", "Seated Cable Rows", "Bent Over Barbell Row", "One-Arm Dumbbell Row", "T-Bar Row with Handle", "Close-Grip Front Lat Pulldown", "Straight-Arm Pulldown", "Bent Over Two-Dumbbell Row", "Barbell Curl", "Dumbbell Bicep Curl", "Hammer Curls", "Preacher Curl", "Concentration Curls", "Incline Dumbbell Curl", "EZ-Bar Curl", "Standing Biceps Cable Curl", "Triceps Pushdown", "Lying Triceps Press", "Close-Grip Barbell Bench Press", "Triceps Pushdown - Rope Attachment", "Seated Triceps Press", "Tricep Dumbbell Kickback", "EZ-Bar Skullcrusher", "Bench Dips", "Dumbbell Shoulder Press", "Side Lateral Raise", "Barbell Shoulder Press", "Front Dumbbell Raise", "Arnold Dumbbell Press", "Reverse Flyes", "Face Pull", "Standing Military Press", "Upright Barbell Row", "Seated Barbell Military Press", "Standing Calf Raises", "Seated Calf Raise", "Calf Press On The Leg Press Machine", "Standing Dumbbell Calf Raise", "Donkey Calf Raises", "Barbell Shrug", "Dumbbell Shrug", "Hyperextensions (Back Extensions)", "Barbell Hip Thrust", "Barbell Glute Bridge", "Glute Kickback", "Butt Lift (Bridge)", "Thigh Adductor", "Thigh Abductor", "Plank", "Cable Crunch", "Hanging Leg Raise", "Russian Twist", "Ab Roller", "Air Bike", "Mountain Climbers", "Flat Bench Lying Leg Raise", "Decline Crunch", "Side Bridge", "Oblique Crunches", "Cross-Body Crunch", "Bicycling", "Wrist Roller", "Palms-Down Wrist Curl Over A Bench", "Palms-Up Barbell Wrist Curl Over A Bench", "Farmer's Walk", "Reverse Barbell Curl", "Pushups", "Pullups", "Chin-Up", "Bodyweight Squat", "Crunches", "Dips - Chest Version", "Dips - Triceps Version", "Push-Ups - Close Triceps Position", "Decline Push-Up", "Incline Push-Up", "Step-up with Knee Raise", "Bodyweight Walking Lunge", "Freehand Jump Squat", "Single Leg Glute Bridge", "Calf Raises - With Bands", "Band Pull Apart", "Sit-Up", "Wide-Grip Rear Pull-Up", "Bench Dips", "Inverted Row", "Handstand Push-Ups", "One-Arm Kettlebell Swings", "Lateral Raise - With Bands", "Squat with Bands", "3/4 Sit-Up", "Flutter Kicks", "Bottoms Up", "Natural Glute Ham Raise", "Isometric Neck Exercise - Sides", "Isometric Neck Exercise - Front And Back", "Lying Face Down Plate Neck Resistance", "Rocking Standing Calf Raise", "Bodyweight Flyes", "Kettlebell Pistol Squat", "Band Hip Adductions", "Monster Walk", "Carioca Quick Step"]);

/** The part of a group an exercise is aimed at ("upper"), or null: by its name, so only as good as the name. */
export function partOf(g, ex) {
  if (!g?.parts) return null;
  for (const p of g.parts) if (p.rx && p.rx.test(ex.n)) return p.id;
  return g.parts.find((p) => p.rest)?.id || null;
}
