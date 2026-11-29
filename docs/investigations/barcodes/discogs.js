// Questions 2 and 4 from the other side. Takes vinyl releases with a barcode from Discogs, two ways:
//   - "random": releases at seeded random ids (unbiased, but only about 3% of ids are vinyl with a
//     barcode, so this stops after 500 tries);
//   - "search": Discogs database search pages for a seeded random year, genre and page (search shows
//     at most 100 pages of 100), up to 4 barcoded vinyl releases a page, 50 from 2015 on and 50 from
//     1980-2014.
// For each it asks:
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
const PER_ERA = 50;
const GENRES = ['Rock', 'Electronic', 'Pop', 'Hip Hop', 'Jazz', 'Funk / Soul', 'Classical', 'Folk, World, & Country', 'Reggae', 'Latin', 'Blues'];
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
  const out = { random: [], search: [], searchPages: [], sampleCoverage: [], tries: 0 };

  while (out.random.length < TARGET && out.tries < 500) {
    out.tries += 1;
    const id = 1 + Math.floor(rand() * MAX_ID);
    const rel = await getJson(`https://api.discogs.com/releases/${id}`);
    if (rel.status !== 200) continue;
    const b = rel.body;
    if (!(b.formats || []).some((f) => f.name === 'Vinyl')) continue;
    const codes = [...new Set((b.identifiers || []).filter((i) => i.type === 'Barcode').map((i) => barcodeDigits(i.value)).filter(Boolean).map(scanned))];
    if (!codes.length) continue;
    const artist = cleanArtist((b.artists || []).map((a) => a.anv || a.name).join(' '));
    out.random.push(await check({ discogsId: id, year: b.year || null, country: b.country || '', artist, title: b.title, formats: (b.formats || []).map((f) => `${f.qty}x${f.name}`).join('+'), barcode: codes[0] }));
    process.stderr.write(`random ${out.random.length}/${TARGET} (${out.tries} tried)\n`);
  }

  for (const [era, from, to] of [['2015+', 2015, 2026], ['1980-2014', 1980, 2014]]) {
    let taken = 0;
    while (taken < PER_ERA) {
      const year = from + Math.floor(rand() * (to - from + 1));
      const genre = GENRES[Math.floor(rand() * GENRES.length)];
      const base = `https://api.discogs.com/database/search?${new URLSearchParams({ type: 'release', format: 'Vinyl', year, genre, per_page: 100 })}`;
      const first = await getJson(`${base}&page=1`);
      const pages = (first.body.pagination && first.body.pagination.pages) || 0;
      if (!pages) continue;
      const page = 1 + Math.floor(rand() * pages);
      const r = page === 1 ? first : await getJson(`${base}&page=${page}`);
      const results = (r.body.results || []).filter((x) => (x.format || []).includes('Vinyl'));
      const withCode = results.map((x) => ({ x, code: (x.barcode || []).map(barcodeDigits).find(Boolean) })).filter((y) => y.code);
      out.searchPages.push({ era, year, genre, page, pages, vinyl: results.length, withBarcode: withCode.length });
      for (let i = withCode.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [withCode[i], withCode[j]] = [withCode[j], withCode[i]]; }
      for (const { x, code } of withCode.slice(0, Math.min(4, PER_ERA - taken))) {
        const [artist, ...title] = x.title.split(' - ');
        out.search.push(await check({ era, discogsId: x.id, year: Number(x.year) || null, country: x.country || '', artist: cleanArtist(artist), title: title.join(' - '), formats: (x.format || []).join(','), barcode: scanned(code) }));
        taken += 1;
      }
      process.stderr.write(`search ${era} ${taken}/${PER_ERA}\n`);
    }
  }

  async function check(row) {
    const code = row.barcode;
    const res = await lookup(code);
    row.mb = { found: res.sent[0].count > 0, count: res.sent[0].count, appResults: res.results.length, hiddenNonVinyl: res.hiddenNonVinyl, hiddenSmall: res.hiddenSmall };
    row.discogsSearch = await discogsByBarcode(code);
    if (!row.mb.found) {
      // The fallback: search MusicBrainz by text with what Discogs gave us.
      const text = `${row.artist} ${row.title}`;
      const r = await mb.search(text, undefined, { small: true });
      const top = r.results.slice(0, 3).map((x) => `${x.artist} - ${x.title}`);
      const hit = r.results.slice(0, 3).some((x) => plain(x.title).includes(plain(row.title)) || plain(row.title).includes(plain(x.title)));
      row.textFallback = { query: text, top3: top, albumInTop3: hit };
    }
    return row;
  }

  // Coverage of Discogs barcode search on the barcodes from the MusicBrainz sample.
  const sample = JSON.parse(fs.readFileSync(path.join(__dirname, 'sample.json'), 'utf8'));
  for (const t of sample.tested) {
    const d = await discogsByBarcode(t.scanned.text);
    out.sampleCoverage.push({ group: t.group, barcode: t.scanned.text, ...d });
  }
  out.requests = stats();
  fs.writeFileSync(path.join(__dirname, 'discogs.json'), JSON.stringify(out, null, 2));

  const summary = (label, rows) => {
    const misses = rows.filter((r) => !r.mb.found);
    console.log(`${label}: n=${rows.length}, MB has barcode ${rows.length - misses.length}, app shows a result ${rows.filter((r) => r.mb.appResults).length}, Discogs barcode search finds ${rows.filter((r) => r.discogsSearch.count).length}; of ${misses.length} MB misses, text search on Discogs' name finds album in top 3: ${misses.filter((r) => r.textFallback.albumInTop3).length}`);
  };
  const era = (r) => (r.year >= 2015 ? '2015+' : r.year ? 'before 2015' : 'no year');
  for (const e of ['2015+', 'before 2015', 'no year']) summary(`random ids, ${e}`, out.random.filter((r) => era(r) === e));
  for (const e of ['2015+', '1980-2014']) summary(`search pages, ${e}`, out.search.filter((r) => r.era === e));
  for (const e of ['2015+', '1980-2014']) {
    const p = out.searchPages.filter((x) => x.era === e);
    console.log(`search pages ${e}: ${p.length} pages, vinyl ${p.reduce((a, x) => a + x.vinyl, 0)}, with a barcode ${p.reduce((a, x) => a + x.withBarcode, 0)}`);
  }
  for (const g of ['recent', 'older']) {
    const rows = out.sampleCoverage.filter((r) => r.group === g);
    console.log(`Discogs search on MB sample (${g}): ${rows.filter((r) => r.count).length}/${rows.length}`);
  }
  console.log(out.requests, 'tries', out.tries);
})().catch((e) => { console.error(e); process.exit(1); });
