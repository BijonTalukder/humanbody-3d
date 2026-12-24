#!/bin/bash
# usage: all.sh male|female  -> rebuilds the .blend, proof sheet, close-ups and the GLB the app loads
cd "$(dirname "$0")"; B=$HOME/Apps/blender-5.3.0-linux-x64/blender
./build.sh $1
$B -b gym_anatomy_character_$1.blend --python export.py -- "$PWD/../public/models/new/$1.glb" 2>&1 | grep -E "GLB|Error|Traceback|rror:"
