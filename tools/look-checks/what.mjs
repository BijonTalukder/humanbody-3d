// The fitted pieces under points of the window (the nearest three at each). Arguments: sex, "x,y,z,yaw,d,up", "px,py px,py ..."
import { open, look, skin } from '../slider-checks/lib.mjs';
export default async (page, [sex, view, pts]) => {
  if (!(await page.eval(`!!(window.__h3d?.ready && window.__h3d.sex === '${sex}' && window.__h3d.view === 'body')`))) await open(page, sex);
  await skin(page, 0); await look(page, view.split(',').map(Number));
  return page.eval(`window.__h3d.fits['${sex}'].then((g) => { const h = window.__h3d, rc = new h.THREE.Raycaster(); g.updateMatrixWorld(true);
    return ${JSON.stringify(pts.split(' '))}.map((p) => { const [x, y] = p.split(',').map(Number); rc.setFromCamera(new h.THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), h.camera);
      return p + ': ' + rc.intersectObjects(g.children.filter((c) => c.visible), false).slice(0, 3).map((i) => i.object.name + ' (' + i.object.userData.rec.kind + ' ' + (i.object.geometry.attributes.aTone.getX(i.face.a)).toFixed(2) + ')').join(' > '); }); })`);
};
