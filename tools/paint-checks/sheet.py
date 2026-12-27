# Pictures side by side: sheet.py out.jpg cols cropx0,y0,x1,y1|- in1 in2 ...
import sys
from PIL import Image
out, cols, crop, files = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4:]
ims = []
for f in files:
    im = Image.open(f).convert('RGB')
    if crop != '-': im = im.crop(tuple(map(int, crop.split(','))))
    ims.append(im)
w, h = ims[0].size; rows = (len(ims) + cols - 1) // cols
s = Image.new('RGB', (cols * w, rows * h))
for i, im in enumerate(ims): s.paste(im.resize((w, h)), ((i % cols) * w, (i // cols) * h))
if s.width > 2400: s = s.resize((2400, round(s.height * 2400 / s.width)), Image.LANCZOS)
s.save(out, quality=90)
