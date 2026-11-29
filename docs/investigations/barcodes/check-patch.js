// Runs the app's search with discogs-fallback.patch applied on barcodes MusicBrainz doesn't have: the
// Unreal Unearth vinyl barcodes, and the misses from discogs.js when discogs.json exists. Patches a
// copy of js/musicbrainz.js in cache/, never the app itself. Writes check-patch.json.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { load } = require('./appmb');

const root = path.join(__dirname, '../../..');
const dir = path.join(__dirname, 'cache', 'patched');
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(path.join(dir, 'js'), { recursive: true });
fs.copyFileSync(path.join(root, 'js/musicbrainz.js'), path.join(dir, 'js/musicbrainz.js'));
fs.copyFileSync(path.join(root, 'js/app.js'), path.join(dir, 'js/app.js'));
execFileSync('patch', ['-p1', '-s', '-i', path.join(__dirname, 'discogs-fallback.patch')], { cwd: dir });

const plain = (s) => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
(async () => {
  const { lookup } = load(path.join(dir, 'js/musicbrainz.js'));
  const cases = [];
  const uu = JSON.parse(fs.readFileSync(path.join(__dirname, 'unreal-unearth.json'), 'utf8'));
  const seen = new Set();
  for (const v of uu.discogsVinyl) for (const b of v.barcodes) {
    const code = b.replace(/^0+/, '').padStart(12, '0');
    if (!seen.has(code)) { seen.add(code); cases.push({ source: 'Unreal Unearth', barcode: code, wantTitle: 'Unreal Unearth' }); }
  }
  const dfile = path.join(__dirname, 'discogs.json');
  if (fs.existsSync(dfile)) {
    const d = JSON.parse(fs.readFileSync(dfile, 'utf8'));
    for (const r of d.random.filter((x) => !x.mb.found)) cases.push({ source: 'Discogs random ids', barcode: r.barcode, wantTitle: r.title });
    for (const r of d.search.filter((x) => !x.mb.found)) cases.push({ source: `Discogs search ${r.era}`, barcode: r.barcode, wantTitle: r.title });
  }
  const rows = [];
  for (const c of cases) {
    const r = await lookup(c.barcode, true);
    const top = r.results.slice(0, 3);
    rows.push({
      ...c,
      discogs: r.discogs ? `${r.discogs.artist} - ${r.discogs.title} (${r.discogs.vinyl ? 'vinyl' : 'not vinyl'})` : null,
      results: r.results.length,
      wantedInTop3: top.some((x) => plain(x.title).includes(plain(c.wantTitle)) || plain(c.wantTitle).includes(plain(x.title))),
      top3: top.map((x) => `${x.artist} - ${x.title}${x.vinyl === false ? ' (vinyl not confirmed)' : ''}`),
    });
  }
  fs.writeFileSync(path.join(__dirname, 'check-patch.json'), JSON.stringify(rows, null, 2));
  for (const s of [...new Set(rows.map((r) => r.source))]) {
    const g = rows.filter((r) => r.source === s);
    console.log(`${s}: n=${g.length}, Discogs named it ${g.filter((r) => r.discogs).length}, results shown ${g.filter((r) => r.results).length}, wanted album in top 3 ${g.filter((r) => r.wantedInTop3).length}`);
  }
  console.log(rows.filter((r) => r.source === 'Unreal Unearth')[0]);
})().catch((e) => { console.error(e); process.exit(1); });
