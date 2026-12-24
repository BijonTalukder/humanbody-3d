# Puts screenshots side by side for looking at: sheet.py out.jpeg in1 in2 ... (the middle square of each, 3 in a row)
import sys
from PIL import Image
out, files = sys.argv[1], sys.argv[2:]
S = 640
cols = min(3, len(files)); rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * S, rows * S))
for i, f in enumerate(files):
    im = Image.open(f); w, h = im.size; s = min(w, h)
    sheet.paste(im.crop(((w - s) // 2, (h - s) // 2, (w + s) // 2, (h + s) // 2)).resize((S, S), Image.LANCZOS), ((i % cols) * S, (i // cols) * S))
sheet.save(out, quality=90)
