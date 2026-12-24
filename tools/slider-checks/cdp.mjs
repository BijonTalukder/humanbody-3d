// Drives a headless Chrome of its own (not the one of the chrome-devtools MCP) through the DevTools protocol.
//   google-chrome --headless=new --remote-debugging-port=9377 --user-data-dir=<a folder of its own> --no-first-run
//     --ignore-gpu-blocklist --use-angle=vulkan --enable-features=Vulkan --window-size=1440,900 --hide-scrollbars about:blank
//   (with these the page gets the machine's GPU; without the two Vulkan flags it gets SwiftShader, a software renderer)
//   node tools/slider-checks/cdp.mjs tools/slider-checks/<check>.mjs [arguments]
// A check exports `default async (page, args) => result`; what it returns is printed as JSON.
//   page.eval(js)            the value of an expression (awaited) in the page
//   page.shot(file, clip?)   a screenshot (jpeg or png by the file's ending)
//   page.size(w, h, mobile)  the size of the window
//   page.load(url)           opens the address and waits for its load event
//   page.mouse(type, x, y, opt), page.touch(type, points)
//   page.log                 console messages and errors since the check began: [{ type, text }]
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PORT = process.env.CDP_PORT || 9377, APP = 'http://localhost:5183/';
const list = await (await fetch(`http://localhost:${PORT}/json/list`)).json();
let tab = list.find((t) => t.type === 'page' && t.url.startsWith(APP)) || list.find((t) => t.type === 'page');
if (!tab) tab = await (await fetch(`http://localhost:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let seq = 0;
const waiting = new Map(), listeners = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result); }
  else for (const l of listeners) l(m);
};
const send = (method, params = {}) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
const page = {
  log: [], send, app: APP,
  async eval(expression) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  },
  async shot(file, clip) {
    const jpeg = /\.jpe?g$/.test(file);
    const r = await send('Page.captureScreenshot', { format: jpeg ? 'jpeg' : 'png', quality: jpeg ? 88 : undefined, clip: clip ? { ...clip, scale: 1 } : undefined });
    writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  },
  size: (width, height, mobile = false, scale = 1) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile })
    .then(() => send('Emulation.setTouchEmulationEnabled', { enabled: mobile })),
  async load(url = APP) {
    const done = new Promise((ok) => { const l = (m) => { if (m.method === 'Page.loadEventFired') { listeners.splice(listeners.indexOf(l), 1); ok(); } }; listeners.push(l); });
    await send('Page.navigate', { url });
    await done;
  },
  mouse: (type, x, y, opt = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : opt.buttons ?? (type === 'mouseMoved' ? 0 : 1), clickCount: 1, ...opt }),
  touch: (type, touchPoints) => send('Input.dispatchTouchEvent', { type, touchPoints }),
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
};
listeners.push((m) => {
  if (m.method === 'Runtime.consoleAPICalled') page.log.push({ type: m.params.type, text: m.params.args.map((a) => a.value ?? a.description ?? '').join(' ') });
  else if (m.method === 'Runtime.exceptionThrown') page.log.push({ type: 'exception', text: m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text });
  else if (m.method === 'Log.entryAdded') page.log.push({ type: m.params.entry.level, text: `${m.params.entry.text} ${m.params.entry.url || ''}` });
});
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
const check = (await import(pathToFileURL(resolve(process.argv[2])).href + `?t=${Date.now()}`)).default;
try { console.log(JSON.stringify(await check(page, process.argv.slice(3)), null, 1)); }
catch (err) { console.error('FAILED', err.message); process.exitCode = 1; }
ws.close();
