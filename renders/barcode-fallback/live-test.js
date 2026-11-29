// Live test of the Discogs fallback: opens index.html over file:// in Chromium with the real
// MusicBrainz and Discogs, types each barcode into the Add search and records what the app shows.
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('/home/user/AlexandriaVPAP/node_modules/playwright');

const OUT = process.argv[2];
const uu = JSON.parse(fs.readFileSync(path.join(__dirname, 'unreal-unearth.json'), 'utf8'));
const cases = [];
const seen = new Set();
for (const v of uu.discogsVinyl) for (const b of v.barcodes) {
  const code = b.replace(/^0+/, '').padStart(12, '0');
  if (!seen.has(code)) { seen.add(code); cases.push({ group: 'Unreal Unearth', barcode: code, want: 'Unreal Unearth', wantArtist: 'Hozier' }); }
}
const others = [
  ['191404143612', 'Fontaines D.C. - Romance'],
  ['045778807819', 'Mavis Staples - Sad And Beautiful World'],
  ['075678600180', 'Burna Boy - No Sign Of Weakness'],
  ['196588928710', 'Sarah McLachlan - Wintersong'],
  ['4988005479839', 'Bob Marley & The Wailers - Exodus'],
  ['077771631313', 'Juice Newton - Juice'],
  ['4029759144113', 'Various - 2009-2019 // Ten Years Of Rock & Roll'],
  ['028943021012', 'Pavarotti - The Essential Pavarotti'],
  ['8011712001515', 'Fabio Cascioli - Fabio Cascioli'],
  ['722056177221', 'Tambour - Chapitres'],
  ['5060247389813', 'Art Department - Sun Comes Up'],
  ['194398697420', 'Arde Bogotá - La Noche (CD only on Discogs)'],
  ['4099999999996', '(made up; neither MusicBrainz nor Discogs has it)'],
];
for (const [barcode, label] of others) cases.push({ group: 'Other failures', barcode, want: label.split(' - ').slice(1).join(' - ').replace(/ \(.*\)$/, '') || null, wantArtist: label.split(' - ')[0], label });

const SHOTS = { '602455238054': 'unreal-unearth-found', '194398697420': 'not-vinyl', '4099999999996': 'nobody-knows' };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const discogsRequests = [];
  context.on('request', (req) => { if (req.url().includes('api.discogs.com')) discogsRequests.push({ url: req.url(), headers: req.headers() }); });
  const page = await context.newPage();
  await page.goto('file:///home/user/AlexandriaVPAP/index.html#add');
  await page.waitForSelector('#search-form [name=q]');
  const rows = [];
  let lastDiscogs = 0;
  for (const c of cases) {
    // Discogs allows 25 a minute: keep at least 2.5 s between lookups.
    const wait = lastDiscogs + 2600 - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    lastDiscogs = Date.now();
    await page.evaluate(() => {
      const f = document.querySelector('#manual-form');
      f.reset();
      document.querySelector('#manual-add').open = false;
    });
    const box = page.locator('#search-form [name=q]');
    await box.fill(c.barcode);
    const started = Date.now();
    await box.press('Enter');
    await page.waitForFunction(() => {
      const s = document.querySelector('#search-status');
      return s.dataset.kind !== 'busy' && !s.hidden;
    }, null, { timeout: 120000 });
    await page.waitForTimeout(300);
    const shown = await page.evaluate(() => ({
      status: document.querySelector('#search-status').textContent,
      kind: document.querySelector('#search-status').dataset.kind,
      results: [...document.querySelectorAll('#search-results .result')].slice(0, 3).map((li) => li.querySelector('.record-title').textContent + ' | ' + li.querySelector('.record-meta').textContent),
      manualOpen: document.querySelector('#manual-add').open,
      manual: ['artist', 'title', 'year'].map((n) => document.querySelector(`#manual-form [name=${n}]`).value),
    }));
    const { sameRecord } = require('/home/user/AlexandriaVPAP/js/musicbrainz.js').internals;
    const want = { artist: c.wantArtist, title: c.want };
    const shownResults = shown.results.map((r) => ({ title: r.split(' | ')[0], artist: r.split(' | ')[1].split(' · ')[0] }));
    const right = c.want
      ? (shownResults.some((r) => sameRecord(r, want)) || (shown.manualOpen && sameRecord({ artist: shown.manual[0], title: shown.manual[1] }, want)))
      : null;
    rows.push({ ...c, seconds: Math.round((Date.now() - started) / 100) / 10, ...shown, rightAlbum: right });
    console.log(`${c.barcode} ${right === null ? '-' : right ? 'yes' : 'NO'} ${shown.status}`);
    const shot = SHOTS[c.barcode] || (shown.manualOpen && !rows.some((r) => r.shot === 'prefilled') ? 'prefilled' : null);
    if (shot) {
      rows.at(-1).shot = shot;
      if (shot === 'prefilled') await page.locator('#manual-add').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, `${shot}.png`) });
    }
  }
  fs.writeFileSync(path.join(OUT, 'live-results.json'), JSON.stringify({ rows, discogsRequests: discogsRequests.map((r) => ({ url: r.url, referer: r.headers.referer || null, cookie: r.headers.cookie || null })) }, null, 2));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
