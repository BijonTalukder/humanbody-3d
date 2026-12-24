Checks of the skin slider (see-through skin over the fitted muscles), run against the dev server (port 5183) in a
headless Chrome of their own, driven through the DevTools protocol by cdp.mjs (no packages needed, Node 22+).

  google-chrome --headless=new --remote-debugging-port=9377 --user-data-dir=<a folder of its own> --no-first-run \
    --ignore-gpu-blocklist --use-angle=vulkan --enable-features=Vulkan --window-size=1440,900 --hide-scrollbars about:blank
  node tools/slider-checks/cdp.mjs tools/slider-checks/<check>.mjs [arguments]      (from the project folder)

  measure.mjs <sex>                 where the body ends at the neck and the head's skin begins; the GPU in use
  shots.mjs <sex> full|close <values>   screenshots to blender/out/slider/<sex>-<view>-<value>.jpeg (front, back, side;
                                    neck, wrist, ankle from front and back), and how many muscle pieces are drawn / hidden
  one.mjs <sex> <value> x,y,z,yaw,d,up <file> [reload]   one screenshot
  idle.mjs <sex> <value>            the same skin at four moments of the idle motion
  reg.mjs <sex>                     by real mouse and touch events: clean load, group click and panel at 1 and 0.5, first
                                    drag (loading ring), draw calls, a sub-part chip, slider beside the panel, tone,
                                    Muscles view, phone 390x844 (ui-*.png)
  switch.mjs                        changing the body while the skin is faded
  perf.mjs <sex> [w h dpr]          frame time over a full turn at skin 1, 0.5 and 0
  sheet.py out in1 in2 ...          screenshots side by side, for looking at
