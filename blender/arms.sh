#!/bin/bash
# usage: arms.sh male|female [tag]  -> out/arms-<sex><tag>.jpg : shoulder, upper arm, forearm and hand, close
cd "$(dirname "$0")"; B=$HOME/Apps/blender-5.3.0-linux-x64/blender
S='[["0",[0.2,0,1.38],0.45,0,5,85],["1",[0.33,0,1.26],0.45,60,10,85],["2",[0.55,0,1.08],0.45,20,10,85],["3",[0.2,0,1.38],0.45,180,5,85],["4",[0.22,0,1.4],0.5,0,45,85],["5",[0.45,0,1.16],0.45,120,5,85]]'
$B -b gym_anatomy_character_$1.blend --python shots.py -- "$PWD/out" a-$1- "$S" 2>&1 | grep -E "^Error|Traceback"
python3 - "$PWD/out" "$1" "$2" <<'P'
import sys
from PIL import Image
o, sex, tag = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else ''
ims = [Image.open(f'{o}/a-{sex}-{n}.png').convert('RGB') for n in range(6)]
s = Image.new('RGB', (2700, 1800)); [s.paste(im, ((i % 3) * 900, (i // 3) * 900)) for i, im in enumerate(ims)]; s.resize((2100, 1400)).save(f'{o}/arms-{sex}{tag}.jpg', quality=88)
P
