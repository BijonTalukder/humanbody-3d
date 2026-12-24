# usage: blender -b gym_anatomy_character_<sex>.blend --python export.py -- <out.glb>
# Body + head + hair/eyes/brows/lashes as one GLB. Per-vertex fields go out as _cloth (body) and _blend (head neck fade).
import bpy, sys, json, struct
out = sys.argv[sys.argv.index('--') + 1]
keep = [o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'BodyRef']
for o in keep:
    me = o.data
    for src, dst in (('cloth', '_cloth'), ('blend', '_blend'), ('band', '_band'), ('stripe', '_stripe')):
        if src in me.color_attributes:
            vals = [d.color[0] for d in me.color_attributes[src].data]
            a = me.attributes.new(dst, 'FLOAT', 'POINT'); a.data.foreach_set('value', vals)
    for n in [c.name for c in me.color_attributes]: me.color_attributes.remove(me.color_attributes[n])
    for vg in list(o.vertex_groups): o.vertex_groups.remove(vg)
import numpy as np, colorsys
def lin(c): return np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
def enc(c): return np.where(c > 0.0031308, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055, c * 12.92)
for m in bpy.data.materials:   # the exporter does not follow a Hue/Saturation node: its tint is written into the texture
    if not m.node_tree: continue
    hs = next((n for n in m.node_tree.nodes if n.type == 'HUE_SAT'), None); bs = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not hs or not bs or not bs.inputs['Base Color'].links or bs.inputs['Base Color'].links[0].from_node != hs: continue
    tx = next(n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and n.outputs['Color'].links)
    im = tx.image; w, h = im.size; px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px); px = px.reshape(-1, 4)
    rgb = lin(px[:, :3]); mx = rgb.max(1); mn = rgb.min(1); sat = hs.inputs['Saturation'].default_value; val = hs.inputs['Value'].default_value
    grey = mx[:, None]; rgb = (grey + (rgb - grey) * sat) * val   # HSV saturation and value, hue untouched
    px[:, :3] = np.clip(enc(rgb), 0, 1)
    ni = bpy.data.images.new(im.name.replace('.png', '') + '_tint', w, h, alpha=True); ni.pixels.foreach_set(px.reshape(-1)); ni.pack(); tx.image = ni
    m.node_tree.links.new(tx.outputs['Color'], bs.inputs['Base Color']); print('  TINT', m.name, sat, val, (w, h))
body = bpy.data.objects['Body']; head = bpy.data.objects['Head']
bm_ = body.data.materials[0]; mixb = next(n for n in bm_.node_tree.nodes if n.type == 'MIX' and n.data_type == 'RGBA')
side = {'tone': list(mixb.inputs[6].default_value)[:3], 'cloth': list(mixb.inputs[7].default_value)[:3], 'height': max(v.co.z for v in head.data.vertices) if False else None}
side['band'] = list(bm_['band_colour']); side['stripe'] = list(bm_['stripe_colour'])
side['height'] = max((head.matrix_world @ v.co).z for v in head.data.vertices)
json.dump(side, open(out.replace('.glb', '.json'), 'w')); print('  SIDE', side)
# the app's frame: depth centred on the whole sculpt (the uncut reference still has its head, as the old model did)
ref = bpy.data.objects['BodyRef']; ys = [v.co.y for v in ref.data.vertices]; yc = (min(ys) + max(ys)) / 2
for o in keep:
    if o.parent is None: o.location.y -= yc
bpy.context.view_layer.update(); side['depth_shift'] = yc
json.dump(side, open(out.replace('.glb', '.json'), 'w'))
bpy.ops.object.select_all(action='DESELECT')
for o in keep: o.hide_viewport = False; o.select_set(True)
bpy.context.view_layer.objects.active = keep[0]
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_attributes=True, export_yup=True, export_apply=True,
                          export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_image_format='WEBP', export_image_quality=85,
                          export_animations=False, export_skins=False, export_morph=False)
b = open(out, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n])
print('GLB bytes', len(b), 'ext', j.get('extensionsUsed'))
for m in j['meshes']:
    p = m['primitives'][0]; d = p.get('extensions', {}).get('KHR_draco_mesh_compression', {}).get('attributes', {})
    print('  MESH', m['name'], sorted(p['attributes']), 'draco', sorted(d), 'mat', j['materials'][p['material']]['name'] if 'material' in p else None)
for m in j['materials']: print('  MAT', m['name'], m.get('alphaMode'), m.get('alphaCutoff'), list(m.get('pbrMetallicRoughness', {})))
print('  IMAGES', [(i.get('name'), i.get('mimeType')) for i in j.get('images', [])])
