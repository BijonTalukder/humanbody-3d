# Human 3D — Muscle & Workout Explorer

Interactive 3D human body in the browser (three.js), made for a gym app. Choose male or female,
rotate the body, click a muscle group to zoom in and see how to train it at home or in the gym,
with an animated 3D demo for some exercises.

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
```

## Features

- Gender choice on start; switch any time from the top-left button.
- **Body view** (default): a grey sculpted gym body. Click a muscle group (18 of them: chest, lats,
  quads, …) to light it up, zoom in and open its workouts.
- **Muscles view** (toggle bottom left): every single muscle, tendon and bone, 760 selectable
  structures, with Isolate / Hide / Other side and a description. Clay or colour look.
- **Workouts**: per muscle group a Home list and a Gym list (780 exercises). An exercise shows its
  steps and the muscles it works; in the Body view those muscles light up on the body.
- **3D demos**: 16 exercises are performed by an animated figure with the working muscles coloured
  (push-up, squat, crunch, chin-up, pull-up, dip, handstand push-up, …). The others have text only.
- Idle motion: breathing, a slow turn of the head, arms loosening up (vertex shader).

## How it is built

| File | What |
|---|---|
| `src/main.js` | scene, camera, the Muscles view, panel and all wiring |
| `src/body.js` | the Body view: sculpt, group highlight, idle motion |
| `src/bodies.js` | joint positions of each sculpt |
| `src/groups.js` | the muscle groups and which anatomical muscle belongs to which |
| `src/workouts.js` | exercise lists per group, Home / Gym |
| `src/demo.js` | the animated demo figure |
| `tools/classify.html` | dev tool: paints every vertex of a sculpt with its muscle group (`body-*.groups.bin`) |
| `public/models/body-*.soft.bin` | baked soft borders (8 bytes per vertex: the four strongest groups, then the share of each), which give a lit group its smooth edge and outline. Made by `soften()` in `src/body.js` after its label fixes; delete the file after changing `bodies.js` regions or a group map, then export `geometry.userData.soft` again. `soften()` first hands small stray patches to the group round them, then gives each point the area-weighted mean of the labels within about 1.8 x `smooth` (per body in `bodies.js`, default 0.02 m) in space, mirrored across the body where both halves are shaped alike. Without the file this is worked out at load: about 1 s for him, about 15 s for her |
| `public/models/body-*.relief.bin` | baked relief (a byte per vertex): grooves between muscles drawn darker. Made by `relief()` in `src/body.js`, which also runs as a fallback when the file is missing; delete the file after changing a sculpt and export the `aCav` attribute again |
| `tools/build-data.py` | dev tool: builds `public/data/exercises.json` and `public/rig/` from the sources |

The sculpts are single surfaces without a skeleton. Their muscle groups come from a map with one
byte per vertex, made by fitting the Z-Anatomy muscles onto each sculpt (`tools/classify.html`).
Because they have no skeleton they cannot perform exercises; the demos use a separate rigged figure.

## Models, data and licences

Read this before publishing the app.

- `public/models/body-male.glb`: “Male Muscular Anatomy” by dakarmirajendra (Sketchfab),
  `body-female.glb`: “Maneki Muscular” by Robynzone.Josue (Sketchfab). Both under the **Sketchfab
  Standard licence**: use in a product is allowed, but the model file must not be redistributable.
  A web app serves the GLB to every visitor, so check the licence (or ask the artists) before going
  public, or replace them with models you own.
- `public/models/muscular.glb`, `skeletal.glb`: Z-Anatomy (CC BY-SA 4.0), derived from BodyParts3D
  (CC BY-SA 2.1 Japan), GLB export from https://github.com/nqwrc/3d-anatomy. See `public/models/License.txt`.
  Share-alike: keep the credits and the same licence for these models.
- `public/rig/`: human-muscle-rig 1.1.1 © 2026 Robin Neubauer, CC BY 4.0, adapted from BodyParts3D.
  The attribution in the Credits dialog is required (`public/rig/*/NOTICE.md`).
- `public/data/exercises.json`: from https://github.com/yuhonas/free-exercise-db (data: public domain).
  Its photos are **not** included: their copyright is unclear.
- `public/data/definitions.json`: descriptions from Wikipedia (CC BY-SA).
- The female figure of the Muscles view is the male anatomy reshaped in code (`buildFemale` in
  `src/main.js`): no open, complete female muscle model was found. It is an approximation.
