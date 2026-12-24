# usage: blender -b file.blend --python shots.py -- outdir prefix '[[name,[x,y,z],dist,az,el,lens],...]'
import bpy, sys, os, math, json
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]; out, pre, shots = a[0], a[1], json.loads(a[2])
sc = bpy.context.scene; cam = sc.camera; sc.render.resolution_x = 900; sc.render.resolution_y = 900
for name, t, dist, az, el, lens in shots:
    cam.data.lens = lens; t = Vector(t); A = math.radians(az); e = math.radians(el)
    cam.location = t + Vector((dist * math.sin(A) * math.cos(e), -dist * math.cos(A) * math.cos(e), dist * math.sin(e)))
    cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{out}/{pre}{name}.png'; bpy.ops.render.render(write_still=True)
