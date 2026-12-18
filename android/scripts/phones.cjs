// Three headless "phones" join the TV app through adb's port forward.
const { chromium } = require('playwright');
const base = process.argv[2];
(async () => {
  const browser = await chromium.launch();
  const phones = [];
  for (const name of ['Ana', 'Bo', 'Cy']) {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log(`[${name}] page error: ${e.message}`));
    await p.goto(base + '/play');
    await p.fill('#name', name);
    await p.click('button[type=submit]');
    phones.push(p);
  }
  await phones[0].waitForSelector('#games button', { timeout: 15000 });
  console.log('phones joined, host picks Jetstorm');
  await phones[0].click('#games button');
  await phones[0].waitForTimeout(4000);
  const frame = phones[1].frameLocator('#game');
  console.log('guest controller loaded:', await frame.locator('#pad').isVisible());
  console.log('guest lag:', await frame.locator('#ping').textContent());
  // Keep moving so nobody is removed as idle while the TV is checked.
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    for (const p of phones) await p.frameLocator('#game').locator('body').press(Math.random() < 0.5 ? 'a' : 'd').catch(() => {});
    await phones[0].waitForTimeout(500);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
