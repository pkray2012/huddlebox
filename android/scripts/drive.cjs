// Drives the TV app on the emulator: three headless phones join from the host,
// and the TV page inside the app's WebView is checked over DevTools.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');

const BASE = 'http://localhost:8080';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (k) => execSync(`adb shell input keyevent ${k}`);
let failures = 0;
/** Polls a TV expression until it's true (the emulator renders slowly). */
async function until(tv, expr, ms = 45000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await tv.eval(expr).catch(() => false)) return true; await sleep(500); }
  return false;
}
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures++;
};

/** Minimal DevTools client for the TV page in the WebView. */
async function tvPage() {
  for (let i = 0; i < 20; i++) {
    try {
      const list = await (await fetch('http://localhost:9222/json')).json();
      const page = list.find((t) => t.type === 'page' && t.url.startsWith('http://127.0.0.1'));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        let id = 0; const waiting = new Map();
        ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
        const call = (method, params = {}) => new Promise((res) => { const n = ++id; waiting.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
        return {
          url: page.url,
          async eval(expr) {
            const r = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
            if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
            return r.result?.result?.value;
          },
          async shot(name) {
            const r = await call('Page.captureScreenshot', { format: 'png' });
            if (r.result?.data) fs.writeFileSync(`out/${name}.png`, Buffer.from(r.result.data, 'base64'));
          },
          close: () => ws.close(),
        };
      }
    } catch {}
    await sleep(1000);
  }
  throw new Error('TV page not found over DevTools');
}

const FPS = `new Promise((res) => { const w = document.getElementById('game').contentWindow || window; let n = 0; const t0 = performance.now();
  const f = () => { n++; if (performance.now() - t0 < 3000) w.requestAnimationFrame(f); else res(Math.round(n / 3)); }; w.requestAnimationFrame(f); })`;

(async () => {
  const tv = await tvPage();
  console.log('TV page:', tv.url);
  check('TV shows the games menu', await tv.eval(`!document.getElementById('menu').classList.contains('hidden')`));
  check('QR code loaded', await until(tv, `document.getElementById('qr').naturalWidth > 0`));
  await until(tv, `document.getElementById('join-url').textContent !== ''`);
  check('Join address shown', /^http:\/\/\d+\.\d+\.\d+\.\d+:\d+\/play$/.test(await tv.eval(`document.getElementById('join-url').textContent`)));
  console.log('TV size:', await tv.eval(`innerWidth + 'x' + innerHeight + ' @' + devicePixelRatio`));
  await tv.shot('1-tv-menu');

  const browser = await chromium.launch();
  const phones = [];
  for (const name of ['Ana', 'Bo', 'Cy']) {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => check(`no page errors on ${name}'s phone`, false, e.message));
    await p.goto(BASE + '/play');
    await p.fill('#name', name);
    await p.click('button[type=submit]');
    phones.push(p);
  }
  await phones[0].waitForSelector('#games button', { timeout: 15000 });
  check('TV lists 3 players', await until(tv, `document.querySelectorAll('#players li:not(.empty)').length === 3`));
  check('Only the host gets Play buttons', (await phones[1].locator('#games button').count()) === 0);
  await tv.shot('2-tv-players');
  await phones[0].screenshot({ path: 'out/2-host-phone.png' });

  await phones[0].click('#games button');
  check('TV runs Jetstorm', await until(tv, `!document.getElementById('game').classList.contains('hidden') && document.getElementById('game').contentDocument?.querySelectorAll('#slots li:not(.empty)').length === 3`));
  check('Loading screen goes away', await until(tv, `document.getElementById('loader').classList.contains('hidden')`));
  check('Guest controller loaded', await phones[1].frameLocator('#game').locator('#pad').isVisible());
  console.log('Guest lag:', await phones[1].frameLocator('#game').locator('#ping').textContent());

  key('KEYCODE_DPAD_CENTER'); // OK on the remote starts the match
  await until(tv, `document.getElementById('game').contentDocument.getElementById('lobby').classList.contains('hidden')`, 10000);
  const moving = setInterval(() => { for (const p of phones) p.frameLocator('#game').locator('body').press(Math.random() < 0.5 ? 'a' : 'd').catch(() => {}); }, 400);
  check('Match started from the remote', await tv.eval(`document.getElementById('game').contentDocument.getElementById('lobby').classList.contains('hidden')`));
  console.log('TV frames per second during play (software-rendered emulator):', await tv.eval(FPS));
  await tv.shot('3-tv-match');
  await phones[0].screenshot({ path: 'out/3-host-playing.png' });
  clearInterval(moving);

  // The page notes the hint itself: asking it from here can take longer than the time
  // to press Back again when the emulator is slow.
  await tv.eval(`(() => {
    const shown = (id) => !document.getElementById(id).classList.contains('hidden');
    new MutationObserver(() => { if (shown('notice') && !shown('menu')) window.sawBackHint = true; })
      .observe(document.getElementById('notice'), { attributes: true });
  })()`);
  key('KEYCODE_BACK');
  await sleep(1000);
  key('KEYCODE_BACK');
  check('First Back shows a hint', await until(tv, `window.sawBackHint === true`, 20000));
  check('Second Back returns to the menu', await until(tv, `!document.getElementById('menu').classList.contains('hidden')`, 20000));
  check('Phones return to the menu', await phones[0].locator('#menu').waitFor({ timeout: 15000 }).then(() => true, () => false));
  await tv.shot('4-tv-back-in-menu');

  key('KEYCODE_BACK'); // Back in the menu closes the app
  await sleep(2000);
  const stillOpen = execSync('adb shell dumpsys activity activities | grep -c "topResumedActivity.*huddlebox" || true').toString().trim();
  check('Back in the menu closes the app', stillOpen === '0');

  tv.close();
  await browser.close();
  console.log(failures ? `${failures} check(s) failed` : 'All checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
