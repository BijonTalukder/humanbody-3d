// Receives the fitted anatomy from the running app and writes it to public/models/new/<sex>.fit.bin.
//
//   1. npx vite --port 5183 --strictPort        (the app, dev server)
//   2. node tools/bake-fit.mjs                  (this: listens on port 5184)
//   3. open http://localhost:5183/ in a browser, and in its console, for 'male' and then for 'female':
//        const dev = await import('http://localhost:5184/tools/fit-dev.js'); console.log(await dev.bake(__h3d, 'male'))
//      It takes one to two minutes each: the page fits the anatomy (src/fit.js) to the body, posts the result
//      here, shows it in place of the old file's, and returns the times and the numbers of the check.
//
// The fit is made in the browser because the vertex order has to be the one the app's loader gives the model;
// this script only writes the file. It also hands out the project's files as they are on disk (no bundling),
// which the dev helpers use to load src/fit.js without the dev server reloading the page.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'models', 'new');
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.bin': 'application/octet-stream' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.end();
  try {
    if (req.method === 'POST' && url.pathname === '/save') {
      const name = url.searchParams.get('name') || '';
      if (!/^(male|female)\.(fit|paint)\.(bin|json)$/.test(name)) { res.statusCode = 400; return res.end('bad name'); }
      const parts = [];
      for await (const c of req) parts.push(c);
      const body = Buffer.concat(parts);
      await writeFile(join(out, name), body);
      console.log(`wrote public/models/new/${name} (${body.length} bytes)`);
      return res.end(String(body.length));
    }
    if (req.method === 'GET') {
      const path = normalize(join(root, decodeURIComponent(url.pathname)));
      if (!path.startsWith(root) || !/^\/(src|tools)\//.test(url.pathname)) { res.statusCode = 404; return res.end(); }
      res.setHeader('Content-Type', TYPES[extname(path)] || 'application/octet-stream');
      return res.end(await readFile(path));
    }
    res.statusCode = 405; res.end();
  } catch (err) { res.statusCode = 500; res.end(String(err)); }
}).listen(5184, '127.0.0.1', () => console.log('bake receiver on http://localhost:5184 (see the top of this file)'));
