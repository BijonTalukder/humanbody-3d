// The body sculpts of the "Body" view and where their joints are, in metres, figure standing on y = 0,
// facing +z, right half given (x > 0) and mirrored. Measured on the grid view of tools/classify.html.
//   S E W: shoulder, elbow, wrist.  H K A: hip, knee, ankle.
//   trunk: heights of crotch, navel, lower end of the chest, shoulder joint, base of the neck, chin.
export const BODIES = {
  male: {
    file: '/models/new/male.glb', fresh: true, // made by blender/graft.py + export.py: the sculpt with a grafted head
    groups: '/models/new/male.groups.bin',
    height: 1.75,
    regions: {
      abs: { w: 0.105, y: [0.885, 1.25] }, lowerback: { w: 0.085, y: [1.02, 1.2] },
      glutes: { w: 0.2, y: [0.785, 1.02], phi: -0.42, round: 0.55 }, // phi: how far round the hip at mid height; round: how much less at top and bottom
      lats: { y: 1.2, rise: 1.0, low: 1.04, phi: -0.55 }, // on the back, below y + rise * x: leaves the middle back as a triangle between the shoulder blades
      traps: { w: 0.19, y: [1.43, 1.56], dip: 0.035 }, // w: half width; dip: how much lower it reaches at the spine
      abductors: { y: [0.895, 1.03], phi: [-0.45, 0.75], x: 0.1 }, // side of the hip: heights, angle round the trunk (rad)
      adductors: { t: 0.62, th: [-135, -55] }, // inner thigh: down to t of hip-knee, angle round the thigh (deg)
      groin: { w: 0.045, y: [0.77, 0.93], z: 0.03 }, // no muscle group there
      chestFold: { y: 1.245, x: 0.11, rise: 0.75 }, // lower edge of the chest: level, then climbing from x outwards
    }, // his abs and lower back by measure: the map ran up under the chest and down between the glutes
    landmarks: {
      S: [0.215, 1.38, -0.02], E: [0.36, 1.115, -0.03], W: [0.45, 0.875, 0.02],
      H: [0.12, 0.93, 0.0], K: [0.122, 0.485, 0.0], A: [0.18, 0.085, -0.03],
      crotch: 0.865, chin: 1.51, trunk: [0.865, 1.04, 1.24, 1.38, 1.45, 1.51],
      rArm: [0.078, 0.07], armFree: 0.03, shoulderOut: -0.05, handT: 1.0, pit: 0.065,
      // where the skin stops fading (body.js: fadeMask), metres, as [fades fully, solid]: neck below the rim of the
      // head's skin, wrist along the forearm past W (negative: before it), ankle above A
      fade: { neck: [0.041, 0.006], wrist: [-0.055, -0.02], ankle: [0.115, 0.075] }, // ankle: the joint itself would be [0.05, 0.012], which shows the band of the retinaculum as a sock
    },
  },
  female: {
    file: '/models/new/female.glb', fresh: true,
    groups: '/models/new/female.groups.bin',
    height: 1.72,
    // where the abs and the glutes lie on her: half width and heights. The map made by the tool is ragged
    // there because of the bikini, so these are drawn by measure instead.
    regions: { abs: { w: 0.062, y: [1.052, 1.205], z: 0.128, oval: true }, // z: in front of that it is breast, not belly
       glutes: { w: 0.21, y: [0.85, 1.035], phi: -0.42, round: 0.55 }, lowerback: { w: 0.085, y: [1.035, 1.22] },
       traps: { w: 0.15, y: [1.42, 1.56], dip: 0.045 }, lats: { y: 1.22, rise: 1.0, low: 1.12, phi: -0.55 }, // lats: below y + rise * x on the back
       abductors: { y: [0.9, 1.04], phi: [-0.45, 0.75], x: 0.1 }, adductors: { t: 0.62, th: [-135, -55] },
       groin: { w: 0.03, y: [0.83, 0.95], z: -1 },
       chestFold: { y: 1.152, x: 1, rise: 0, w: 0.19 } }, // her chest ends level, at the hem of the top
    // gym wear drawn over the sculpted bikini, by height: a crop top round the chest and shorts over the hips
    // (the wear itself now comes with the model: _cloth, _band, _stripe)
    // // arm: how near the arm's axis the top stops,
    smooth: 0.03, // her mesh is finer and the map's borders rougher: a wider blur for the borders than his 0.02 m
    relief: 0.0017, // her grooves are shallower than his (0.0035 m): depth that counts as a full groove
    landmarks: {
      S: [0.165, 1.385, -0.02], E: [0.375, 1.22, -0.03], W: [0.565, 1.07, 0.0],
      H: [0.12, 0.947, 0.0], K: [0.175, 0.547, 0.0], A: [0.253, 0.168, -0.03],
      crotch: 0.863, chin: 1.49, trunk: [0.863, 1.1, 1.22, 1.385, 1.44, 1.49],
      rArm: [0.07, 0.06], armFree: 0.03, shoulderOut: -0.05, handT: 1.0, pit: 0.065, armClear: 0.1,
      hips: { wrist: [0.15, 1.115, 0.0] }, // hands on the hips after each warm-up (warmup.js vPose): where the wrist goes. Hers only: on him it did not look right
      fade: { neck: [0.041, 0.006], wrist: [-0.055, -0.02], ankle: [0.125, 0.085] }, // her ankle: she stands on her toes, the joint lies well above A
    },
  },
};

// The same landmarks on the Z-Anatomy figure at 1.75 m (the "Muscles" view).
export const ZA = {
  landmarks: {
    S: [0.18, 1.385, -0.02], E: [0.235, 1.125, -0.03], W: [0.27, 0.87, 0.0],
    H: [0.1, 0.925, 0.0], K: [0.08, 0.47, 0.0], A: [0.085, 0.08, -0.03],
    crotch: 0.845, chin: 1.535, trunk: [0.845, 1.03, 1.25, 1.385, 1.45, 1.535],
    rArm: [0.07, 0.065], armFree: 0.03, shoulderOut: -0.05, handT: 1.0, pit: 0.065,
  },
};
