// What a chosen group shows of the anatomy pieces under the skin, in order: the muscles a trainer points at, under the
// name the gym gives them. (Before this table the largest pieces were taken, which named pronator teres in the forearm,
// the shin muscle under "calves" and the platysma in the neck, and left out the wrist extensors.)
//
//   label    on the dot and as the title in the panel (plain words, short)
//   t, p     the pieces of the row: title of the structure, and the part of it when only one part is meant
//   key      the entry of MUSCLES (muscles.js) for what it does and its exercises
//   dot      false: drawn and tappable under its own name, but no dot (deep, or not trained by name)
//   through  it lies under the others of the group and is small: it is drawn through them, so it is seen
//   hide     not drawn at all in the window (it would cover the rest)
// 'parts': the group is shown in its gym parts, measured on the skin (groups.js: parts).
// A group with one row that has a dot shows no dots: the window and the name of the group say it.
// At most three dots: more names do not fit beside a limb on a phone.
export const SHOWN = {
  chest: 'parts',
  shoulders: 'parts',
  abs: 'parts',
  biceps: 'parts',
  triceps: 'parts',
  forearms: [
    { label: 'Top of forearm', t: /^Brachioradialis$/, key: 'Brachioradialis' },
    { label: 'Wrist flexors', t: /^(Flexor carpi (radialis|ulnaris)|Palmaris longus)$/, key: 'Flexor carpi ulnaris' },
    { label: 'Wrist extensors', t: /^(Extensor carpi (radialis longus|radialis brevis|ulnaris)|Extensor digitorum)$/, key: 'Extensor carpi radialis longus' },
    { label: 'Finger flexors', t: /^Flexor digitorum (superficialis|profundus)$/, key: 'Flexor digitorum superficialis', dot: false },
    { t: /^Pronator teres$/, key: 'Pronator teres', dot: false },
    { t: /^Supinator$/, key: 'Supinator', dot: false },
  ],
  obliques: [
    { label: 'Outer oblique', t: /^External abdominal oblique$/, key: 'External abdominal oblique' },
    { label: 'Inner oblique', t: /^Internal abdominal oblique$/, key: 'Internal abdominal oblique', dot: false },
  ],
  lats: [
    { label: 'Lats', t: /^Latissimus dorsi$/, key: 'Latissimus dorsi' },
    { label: 'Teres major', t: /^Teres major$/, key: 'Teres major' },
  ],
  traps: [
    { label: 'Upper traps', t: /^Trapezius$/, p: /^Descending/i, key: 'Descending part of trapezius muscle' },
    { t: /^Levator scapulae$/, key: 'Levator scapulae', dot: false },
  ],
  midback: [
    { label: 'Mid traps', t: /^Trapezius$/, p: /^Transverse/i, key: 'Transverse part of trapezius muscle' },
    { label: 'Lower traps', t: /^Trapezius$/, p: /^Ascending/i, key: 'Ascending part of trapezius muscle' },
    { label: 'Rhomboids', t: /^Rhomboid (major|minor)$/, key: 'Rhomboid major', through: true },
  ],
  lowerback: [
    { label: 'Spinal erectors', t: /^(Iliocostalis|Longissimus|Spinalis)/, key: 'Longissimus thoracis' },
    { t: /^Quadratus lumborum$/, key: 'Quadratus lumborum', dot: false },
  ],
  glutes: [{ label: 'Gluteus maximus', t: /^Gluteus maximus$/, key: 'Gluteus maximus' }],
  abductors: [
    { label: 'Side glute', t: /^Gluteus medius$/, key: 'Gluteus medius' },
    { label: 'TFL', t: /^Tensor fasciae latae$/, key: 'Tensor fasciae latae' },
  ],
  adductors: [
    { label: 'Adductor longus', t: /^Adductor longus$/, key: 'Adductor longus' },
    { label: 'Adductor magnus', t: /^Adductor magnus$/, key: 'Adductor magnus' },
    { label: 'Gracilis', t: /^Gracilis$/, key: 'Gracilis' },
    { t: /^Pectineus$/, key: 'Pectineus', dot: false },
    { t: /^Adductor brevis$/, key: 'Adductor brevis', dot: false },
  ],
  quads: [
    { label: 'Outer quad', t: /^Vastus lateralis$/, key: 'Vastus lateralis' },
    { label: 'Middle quad', t: /^Rectus femoris$/, key: 'Rectus femoris' },
    { label: 'Teardrop', t: /^Vastus medialis$/, key: 'Vastus medialis' },
    { label: 'Deep quad', t: /^Vastus intermedius$/, key: 'Vastus intermedius', dot: false },
    { t: /^Sartorius$/, key: 'Sartorius', dot: false },
  ],
  hamstrings: [
    { label: 'Outer hamstring', t: /^Biceps femoris$/, key: 'Biceps femoris' },
    { label: 'Inner hamstring', t: /^Semitendinosus$/, key: 'Semitendinosus' },
    { label: 'Deep inner hamstring', t: /^Semimembranosus$/, key: 'Semimembranosus' },
  ],
  calves: [
    { label: 'Upper calf', t: /^Gastrocnemius$/, key: 'Gastrocnemius' },
    { label: 'Lower calf', t: /^Soleus$/, key: 'Soleus' },
    { t: /^Fibularis longus$/, key: 'Fibularis longus', dot: false },
  ],
  neck: [
    { label: 'Front of neck', t: /^Sternocleidomastoid$/, key: 'Sternocleidomastoid' },
    { label: 'Back of neck', t: /^Splenius (capitis|colli)$/, key: 'Splenius capitis' },
    { t: /^Scalenus (anterior|medius|posterior)$/, key: 'Scalenus medius', dot: false },
    { t: /^Platysma$/, hide: true },
  ],
};
