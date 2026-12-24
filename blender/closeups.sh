#!/bin/bash
# usage: closeups.sh male|female  -> out/close-<sex>.jpg
cd "$(dirname "$0")"; B=$HOME/Apps/blender-5.3.0-linux-x64/blender
if [ "$1" = female ]; then S='[["0",[0,0,1.42],0.7,0,0,85],["1",[0.1,0,1.42],0.6,40,25,85],["2",[0.12,0,1.4],0.6,150,25,85],["3",[0.15,0,1.3],0.6,75,0,85],["4",[0,0,1.5],0.5,180,5,85],["5",[0,0,1.2],0.7,20,-10,85]]'
else S='[["0",[0,0,1.47],0.55,0,-5,85],["1",[0,0,1.47],0.55,45,0,85],["2",[0,0,1.47],0.55,-60,0,85],["3",[0,0,1.5],0.55,180,5,85],["4",[0,0,1.5],0.55,90,0,85],["5",[0,0,0.85],1.2,20,0,85]]'; fi
$B -b gym_anatomy_character_$1.blend --python shots.py -- "$PWD/out" c-$1- "$S" 2>&1 | grep -E "^Error|Traceback"
python3 - "$PWD/out" "$1" <<'P'
import sys
from PIL import Image
o, sex = sys.argv[1], sys.argv[2]
ims = [Image.open(f'{o}/c-{sex}-{n}.png').convert('RGB') for n in range(6)]
s = Image.new('RGB', (2700, 1800)); [s.paste(im, ((i % 3) * 900, (i // 3) * 900)) for i, im in enumerate(ims)]; s.resize((2100, 1400)).save(f'{o}/close-{sex}.jpg', quality=88)
P
