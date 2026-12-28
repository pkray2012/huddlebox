// node tools/scenery/export.cjs <game> <out folder>      (<game>/<arena> for a game with several)
//      [width of painted skies, smaller for a quick try]
// Builds a game's scenery (tools/scenery/<game>/scene.js) in a browser and saves it for Blender.
/* global save -- added to the page with exposeFunction below */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [, , name, out, sky] = process.argv, [game, variant] = name.split('/'), root = path.join(__dirname, '../..');
const TYPES = { '.js': 'text/javascript', '.woff2': 'font/woff2', '.css': 'text/css' };
const server = http.createServer((q, r) => {
  const url = decodeURI(q.url.split('?')[0]);
  if (url === '/') { r.setHeader('content-type', 'text/html'); r.end('<body>'); return; }
  const base = url.startsWith('/tools/') ? root : path.join(root, 'public'), file = path.join(base, url);
  if (!file.startsWith(base) || !fs.existsSync(file)) { r.statusCode = 404; r.end(); return; }
  r.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream'); r.end(fs.readFileSync(file));
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage(); p.setDefaultTimeout(0);
  p.on('pageerror', (e) => console.error(e.message));
  await p.goto(`http://localhost:${server.address().port}/`);
  fs.mkdirSync(out, { recursive: true });
  let n = 0;
  const list = [];
  await p.exposeFunction('save', (name, at, arrays) => { const file = `${n++}.json`; fs.writeFileSync(path.join(out, file), JSON.stringify(arrays)); list.push({ name, at, file }); });
  const extra = await p.evaluate(async ([g, variant]) => {
    const s = await import(`/tools/scenery/${g}/scene.js`), w = await import(`/games/${g}/world.js`).catch(() => ({}));
    const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); };
    for (const { name, geo, at } of s.build(variant)) {
      const i = geo.index ? Uint32Array.from(geo.index.array) : Uint32Array.from({ length: geo.attributes.position.count }, (_, k) => k);
      await save(name, at || null, { pos: b64(geo.attributes.position.array), nor: b64(geo.attributes.normal.array), col: b64(geo.attributes.color.array), uv: geo.attributes.uv ? b64(geo.attributes.uv.array) : null, idx: b64(i) });
    }
    return { camera: w.CAMERA, sun: w.SUN, ...s.info?.(variant) };
  }, [game, variant]);
  await p.reload(); // both can need a lot of memory
  const images = await p.evaluate(async ([g, variant, sky]) => (await import(`/tools/scenery/${g}/scene.js`)).images(...[variant, sky].filter(Boolean)), [game, variant, +sky]);
  for (const [name, url] of Object.entries(images)) fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(out, 'scene.json'), JSON.stringify({ ...extra, parts: list }));
  console.log(`${n} parts saved to ${out}`);
  await b.close(); server.close();
});
