// Questions 2 and 4 from the other side. Picks Discogs releases at seeded random ids, keeps vinyl
// ones with a barcode, and asks:
//   - does the app's MusicBrainz lookup find that barcode (as a scanner returns it)?
//   - does Discogs' own barcode search (no token) find it, and with what artist and title?
//   - for the ones MusicBrainz misses, does the app's text search on Discogs' artist + title find the album?
// Also runs Discogs barcode search on the MusicBrainz sample's barcodes (sample.json) for coverage.
// Writes discogs.json.
'use strict';
const fs = require('fs');
const path = require('path');
const { getJson, stats } = require('./client');
const { load } = require('./appmb');
const { barcodeDigits } = require('./forms');

const TARGET = Number(process.env.TARGET || 60);
const MAX_ID = 36000000;
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const scanned = (b) => { const c = b.replace(/^0+/, ''); return c.length <= 12 ? c.padStart(12, '0') : c; };
const cleanArtist = (s) => String(s || '').replace(/\s*\(\d+\)$/, '').replace(/\*$/, '');
const plain = (s) => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function discogsByBarcode(code) {
  const r = await getJson(`https://api.discogs.com/database/search?barcode=${code}&per_page=10`);
  const results = (r.body && r.body.results) || [];
  return { status: r.status, count: results.length, first: results[0] ? { title: results[0].title, format: results[0].format, year: results[0].year } : null, vinyl: results.some((x) => (x.format || []).includes('Vinyl')) };
}

(async () => {
  const { mb, lookup } = load();
  const out = { random: [], sampleCoverage: [], tries: 0 };

  while (out.random.length < TARGET && out.tries < 600) {
    out.tries += 1;
    const id = 1 + Math.floor(rand() * MAX_ID);
    const rel = await getJson(`https://api.discogs.com/releases/${id}`);
    if (rel.status !== 200) continue;
    const b = rel.body;
    if (!(b.formats || []).some((f) => f.name === 'Vinyl')) continue;
    const codes = [...new Set((b.identifiers || []).filter((i) => i.type === 'Barcode').map((i) => barcodeDigits(i.value)).filter(Boolean).map(scanned))];
    if (!codes.length) continue;
    const code = codes[0];
    const artist = cleanArtist((b.artists || []).map((a) => a.anv || a.name).join(' '));
    const row = { discogsId: id, year: b.year || null, country: b.country || '', artist, title: b.title, formats: (b.formats || []).map((f) => `${f.qty}x${f.name}`).join('+'), barcode: code };
    const res = await lookup(code);
    row.mb = { found: res.sent[0].count > 0, count: res.sent[0].count, appResults: res.results.length, hiddenNonVinyl: res.hiddenNonVinyl, hiddenSmall: res.hiddenSmall };
    row.discogsSearch = await discogsByBarcode(code);
    if (!row.mb.found) {
      // The fallback: search MusicBrainz by text with what Discogs gave us.
      const text = `${artist} ${b.title}`;
      const r = await mb.search(text, undefined, { small: true });
      const top = r.results.slice(0, 3).map((x) => `${x.artist} - ${x.title}`);
      const hit = r.results.slice(0, 3).some((x) => plain(x.title).includes(plain(b.title)) || plain(b.title).includes(plain(x.title)));
      row.textFallback = { query: text, top3: top, albumInTop3: hit };
    }
    out.random.push(row);
    process.stderr.write(`${out.random.length}/${TARGET} (${out.tries} tried)\n`);
  }

  // Coverage of Discogs barcode search on the barcodes from the MusicBrainz sample.
  const sample = JSON.parse(fs.readFileSync(path.join(__dirname, 'sample.json'), 'utf8'));
  for (const t of sample.tested) {
    const d = await discogsByBarcode(t.scanned.text);
    out.sampleCoverage.push({ group: t.group, barcode: t.scanned.text, ...d });
  }
  out.requests = stats();
  fs.writeFileSync(path.join(__dirname, 'discogs.json'), JSON.stringify(out, null, 2));

  const R = out.random;
  const era = (r) => (r.year >= 2015 ? '2015+' : r.year ? 'before 2015' : 'no year');
  for (const e of ['2015+', 'before 2015', 'no year']) {
    const rows = R.filter((r) => era(r) === e);
    console.log(`${e}: n=${rows.length}, MB has barcode ${rows.filter((r) => r.mb.found).length}, app shows a result ${rows.filter((r) => r.mb.appResults).length}, Discogs search finds ${rows.filter((r) => r.discogsSearch.count).length}`);
  }
  const misses = R.filter((r) => !r.mb.found);
  console.log(`MB misses: ${misses.length}; text fallback finds album in top 3: ${misses.filter((r) => r.textFallback.albumInTop3).length}`);
  for (const g of ['recent', 'older']) {
    const rows = out.sampleCoverage.filter((r) => r.group === g);
    console.log(`Discogs search on MB sample (${g}): ${rows.filter((r) => r.count).length}/${rows.length}`);
  }
  console.log(out.requests, 'tries', out.tries);
})().catch((e) => { console.error(e); process.exit(1); });
