async () => {
  // real pointer events on the canvas: the body view's group pick with the skin solid, faded and gone, and the
  // muscles view's raycast, with the fitted groups loaded
  const h = window.__h3d, out = {}, T = h.THREE, canvas = document.getElementById('scene'), $ = (id) => document.getElementById(id);
  const wait = (f, ms = 20000) => new Promise((r, j) => { const t0 = Date.now(), t = setInterval(() => { if (f()) { clearInterval(t); r(); } else if (Date.now() - t0 > ms) { clearInterval(t); j(new Error('timeout')); } }, 50); });
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const tap = async (x, y) => {
    const o = { clientX: x, clientY: y, bubbles: true, pointerType: 'mouse', pointerId: 1, isPrimary: true, button: 0 };
    canvas.dispatchEvent(new PointerEvent('pointermove', o)); await sleep(120);
    const hover = $('hover-label').classList.contains('hidden') ? null : $('hover-label').textContent;
    canvas.dispatchEvent(new PointerEvent('pointerdown', o)); await sleep(30);
    const t = performance.now(); canvas.dispatchEvent(new PointerEvent('pointerup', o)); const ms = Math.round(performance.now() - t);
    await sleep(900);
    return { hover, title: $('panel').classList.contains('hidden') ? null : $('p-title').textContent, clickMs: ms };
  };
  const at = (x, y, z) => { const v = new T.Vector3(x, y, z).project(h.camera), r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; };
  const view = (az) => { h.tween.active = false; h.controls.target.set(0, 1.0, 0); h.camera.position.set(Math.sin(az) * 3.2, 1.0, Math.cos(az) * 3.2); h.controls.update(); h.camera.updateMatrixWorld(true); };
  for (const sex of ['male', 'female']) {
    const o = (out[sex] = {});
    if (h.sex !== sex || !h.body) { document.querySelector(`.choice[data-sex="${sex}"]`).click(); await wait(() => h.ready && h.body && h.sex === sex); }
    if (h.view !== 'body') { await h.setView('body'); await wait(() => h.ready && h.view === 'body'); }
    const { BODIES } = await import('/src/bodies.js'); const L = BODIES[sex].landmarks;
    for (const a of [1, 0.35, 0]) {
      await h.skinOpacity(a); h.selectGroup(null, 0, null, false); view(0); await sleep(200);
      const chest = await tap(...at(L.S[0] * 0.5, L.S[1] - 0.12, 0.3));
      h.selectGroup(null, 0, null, false); view(0); await sleep(200);
      const quad = await tap(...at(L.H[0] * 1.1, (L.H[1] + L.K[1]) / 2, 0.3));
      h.selectGroup(null, 0, null, false); view(Math.PI); await sleep(200);
      const back = await tap(...at(-L.S[0] * 0.5, L.S[1] - 0.25, -0.3));
      o['body skin ' + a] = { chest, quad, back };
    }
    h.selectGroup(null, 0, null, false);
    await h.setView('muscles'); await wait(() => h.ready && h.view === 'muscles'); await sleep(300);
    h.select(null, null, null, false); view(0); await sleep(300);
    const m1 = await tap(...at(0.1, 1.28, 0.3));
    h.select(null, null, null, false); view(0); await sleep(300);
    const m2 = await tap(...at(0.1, 0.7, 0.3));
    o.muscles = { chest: m1, thigh: m2, fits: h.scene.children.filter(c => /^fit-/.test(c.name)).map(c => `${c.name}:${c.visible}`) };
    h.select(null, null, null, false);
    await h.setView('body'); await wait(() => h.ready && h.view === 'body');
  }
  await h.skinOpacity(1);
  return out;
}
