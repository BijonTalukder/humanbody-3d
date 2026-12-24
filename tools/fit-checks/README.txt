Checks of the fitted anatomy (src/fit.js, public/models/new/<sex>.fit.bin), run in the page of the dev server.
Each file is one function to evaluate in the page (chrome-devtools evaluate_script with sourcePath, or paste
"(" + file + ")()" in the console). tools/bake-fit.mjs must be running (port 5184); the dev tools are tools/fit-dev.js.

  setup.js   first: brings the app to the body of window.__sex ('male'), collects the input, defines __dev.poke,
             __dev.coverRep, __dev.views and __run(opt) (a fresh fit, not baked). window.__opt = null: no new fit.
  final.js   after setup: measures the file the app loaded (dev.check), the cover of the skin, and the poke test
             (skin solid, muscles green, green pixels counted) at rest and at moments of the idle motion -> __res
  side.js    after setup: the poke test of shoulder, hand, elbow and knee from both sides
  shots.js   defines __shoot(set, skinOpacity, time, idle): sheets of views ('full', 'close', 'close2')
  reg.js     body view (group, parts, see-through on and off) and muscles view for both bodies, by the app's calls
  pick.js    the same by real pointer events, with the skin at 1, 0.35 and 0
  load.js    what showing the fitted anatomy costs at load
  tri2.js    after setup and __run: triangles of the fresh fit that pass outside the skin, by piece
The bake itself: see the top of tools/bake-fit.mjs.
