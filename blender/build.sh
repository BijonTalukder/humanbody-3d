#!/bin/bash
# usage: build.sh male|female   -> out/graft-<sex>.blend, out/g-*.png, out/proof-<sex>.jpg
cd "$(dirname "$0")"; O="$PWD/out"; B=$HOME/Apps/blender-5.3.0-linux-x64/blender
BLENDER_USER_RESOURCES=$HOME/Apps/mpfb/blender-user SEX=$1 $B -b --python graft.py -- "$O" 2>&1 | grep -E "UNFOLD|MESH FAULT|PINHOLES|LIMBS|MESH|LONG|SLIVERS|REFINE|PLUG|FOLD|KNOTS|EASED|STITCH|FLATTENED|Error|Trace|DONE|line [0-9]|CLOTH"
python3 - "$O" "$1" <<'P'
import sys
from PIL import Image
o, sex = sys.argv[1], sys.argv[2]
ims = [Image.open(f'{o}/g-{sex[0]}-{n}.png').convert('RGB') for n in ('face', 'neck', 'neckback', '34', 'front', 'back')]
s = Image.new('RGB', (2700, 2400)); [s.paste(im, ((i % 3) * 900, (i // 3) * 1200)) for i, im in enumerate(ims)]; s.resize((1800, 1600)).save(f'{o}/proof-{sex}.jpg', quality=88)
P
