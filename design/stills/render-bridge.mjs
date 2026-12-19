export const BRIDGES = [
  ["SCT_LakeshoreRd", "lakeshore-rd", "st-catharines"],
  ["SCT_CarltonSt", "carlton-st", "st-catharines"],
  ["SCT_QueenstonSt", "queenston-st", "st-catharines"],
  ["SCT_GlendaleAve", "glendale-ave", "st-catharines"],
  ["SCT_Highway", "highway-20", "st-catharines"],
  ["PC_MainSt", "main-st", "port-colborne"],
  ["PC_MellanbyAve", "mellanby-ave", "port-colborne"],
  ["PC_ClarenceSt", "clarence-st", "port-colborne"],
];

export const code = (id, slug, region, sink = "http://127.0.0.1:4175", base = "http://localhost:3200") => `async (page) => {
  const s = await page.context().newCDPSession(page);
  const done = [];
  const shoot = async (name) => { const r = await s.send('Page.captureScreenshot', { format: 'png', fromSurface: true }); const sent = await fetch('${sink}/' + name, { method: 'POST', body: Buffer.from(r.data, 'base64') }); if (!sent.ok) throw Error('not saved ' + name) };
  await page.context().clearCookies();
  const lifted = async () => { for (let i = 0; i < 300; i++) { await page.waitForTimeout(100); if (await page.evaluate(() => !document.body.classList.contains('loading') && !!window.__seaway?.renderer).catch(() => false)) return true } return false };
  for (const [shape, w, h, dpr] of [['wide', 1512, 945, 3], ['tall', 390, 844, 4]]) {
    await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: shape === 'tall' });
    for (const light of ['day', 'golden', 'night']) {
      const sharp = page.waitForResponse((r) => r.url().includes('/props/forest-fine'), { timeout: 60000 }).catch(() => null);
      await page.goto('${base}/bridges/${region}/${slug}?stage&light=' + light + '&feed=recorded&still&noposter&fine&mirror&dpr=' + dpr, { waitUntil: 'commit' });
      if (!(await lifted())) { done.push(shape + ' ' + light + ' no 3D'); continue }
      await page.evaluate(() => { window.__seaway.calm(); window.__seaway.say('${id}', 'open'); window.__seaway.grain(0) });
      const fine = await sharp;
      await page.waitForTimeout(3500);
      await page.addStyleTag({ content: '.bar, .hero, #labels, .crumbs, .sheet, footer, .stamp, .skip, .twin, .foot { visibility: hidden !important } #poster, .melt, .swap { display: none !important }' });
      await page.waitForTimeout(600);
      await shoot('${slug}-' + light + '-' + shape + '.png');
      await page.evaluate(() => window.__seaway.say('${id}', 'closed'));
      await page.waitForTimeout(3500);
      await shoot('${slug}-up-' + light + '-' + shape + '.png');
      done.push(shape + ' ' + light + (fine ? '' : ' (no sharp trees)'));
    }
  }
  await s.send('Emulation.clearDeviceMetricsOverride'); await s.detach();
  return done;
}`;
