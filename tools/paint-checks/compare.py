# The target (refs/target-muscle-colour.png) above a screenshot of ours at the same framing: compare.py ours.png out.jpg [x0 y0 x1 y1 of ours]
import sys
from PIL import Image
ours, out = sys.argv[1], sys.argv[2]
box = tuple(map(int, sys.argv[3:7])) if len(sys.argv) > 6 else None
t = Image.open('refs/target-muscle-colour.png').convert('RGB'); W = 1100
t = t.resize((W, round(t.height * W / t.width)), Image.LANCZOS)
o = Image.open(ours).convert('RGB')
if box: o = o.crop(box)
o = o.resize((W, round(o.height * W / o.width)), Image.LANCZOS)
s = Image.new('RGB', (W, t.height + o.height + 6), (255, 255, 255)); s.paste(t, (0, 0)); s.paste(o, (0, t.height + 6)); s.save(out, quality=92)
