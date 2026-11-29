// Question 2. Samples vinyl releases from MusicBrainz's search index by era. Search paging stops at 500
// results, so the sample takes every vinyl release in a few random slices of release ids (MBIDs are
// random UUIDs, so "reid:3fa*" is an unbiased 1/4096 slice),
// to (a) count how many have no barcode and (b) run the barcodes they do have through the app's lookup
// in the form a scanner returns and in the other 12/13 digit form. Writes sample.json.
//
// A scanner reads a UPC-A and an EAN-13 that starts with 0 as the same bars. With upc_a enabled
// (as js/scanner.js does) Chrome's BarcodeDetector and ZXing both report those as 12-digit UPC-A.
// So "scanned" below is the 12-digit form whenever the number starts with 0 (or is 12 digits), and
// the 13-digit form otherwise.
'use strict';
const fs = require('fs');
const path = require('path');
const { getJson, stats } = require('./client');
const { load } = require('./appmb');
const { checkOk, forms } = require('./forms');

const ERAS = [
  // Dates are strings like "1987-05-01", so the upper bound is exclusive at the next year.
  { name: 'before 1980', from: '1900', to: '1980' },
  { name: '1980-1999', from: '1980', to: '2000' },
  { name: '2000-2014', from: '2000', to: '2015' },
  { name: '2015 or later', from: '2015', to: '2027' },
];
const SLICES_PER_ERA = Number(process.env.SLICES || 8);
const PER_GROUP = 50; // barcodes to test for 2015+ and for before 2015
const VINYL = 'format:(vinyl OR 12vinyl OR 7vinyl OR 10vinyl)';

// Small seeded generator so the sample is the same on every run.
let seed = 20261129;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const mbUrl = (params) => `https://musicbrainz.org/ws/2/release?${new URLSearchParams({ ...params, fmt: 'json' })}`;
const isVinyl = (r) => (r.media || []).some((m) => /vinyl/i.test(m.format || ''));

function scannedForm(b) {
  const core = b.replace(/^0+/, '');
  return core.length <= 12 ? core.padStart(12, '0') : core;
}
function otherForm(b) {
  const f = forms(b);
  const s = scannedForm(b);
  return s.length === 12 ? f[13] : null; // a 13-digit number that doesn't start with 0 has no 12-digit form
}

(async () => {
  const { lookup } = load();
  const out = { eras: [], tested: [] };
  const pool = { recent: [], older: [] };

  for (const era of ERAS) {
    const query = `${VINYL} AND date:[${era.from} TO ${era.to}}`;
    const first = await getJson(mbUrl({ query, limit: 1 }));
    const total = first.body.count;
    const seen = new Map();
    const slices = [];
    for (let p = 0; p < SLICES_PER_ERA; p++) {
      const prefix = Math.floor(rand() * 4096).toString(16).padStart(3, '0');
      slices.push(prefix);
      const page = await getJson(mbUrl({ query: `${query} AND reid:${prefix}*`, limit: 100 }));
      if (page.status !== 200) throw new Error(`MusicBrainz ${page.status}: ${JSON.stringify(page.body).slice(0, 200)}`);
      for (const r of page.body.releases || []) if (isVinyl(r)) seen.set(r.id, r);
    }
    const releases = [...seen.values()];
    const withBarcode = releases.filter((r) => r.barcode && r.barcode.trim());
    const explicitNone = releases.filter((r) => r.barcode === '');
    out.eras.push({ era: era.name, indexCount: total, slices: slices.join(' '), sampled: releases.length, withBarcode: withBarcode.length, markedNoBarcode: explicitNone.length, unknown: releases.length - withBarcode.length - explicitNone.length });
    const digitsOnly = withBarcode.filter((r) => /^\d{8,14}$/.test(r.barcode.replace(/[\s-]/g, '')));
    for (const r of digitsOnly) (era.from === '2015' ? pool.recent : pool.older).push({ era: era.name, r });
  }

  // Shuffle and take 50 of each.
  for (const key of ['recent', 'older']) {
    const list = pool[key];
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    for (const { era, r } of list.slice(0, PER_GROUP)) {
      const stored = r.barcode.replace(/[\s-]/g, '');
      const row = { group: key, era, id: r.id, title: r.title, artist: (r['artist-credit'] || []).map((c) => c.name + (c.joinphrase || '')).join(''), date: r.date, country: r.country || '', formats: (r.media || []).map((m) => m.format).join(' + '), stored, storedDigits: stored.length, checkDigitOk: checkOk(stored) };
      for (const [label, text] of [['asStored', stored], ['scanned', scannedForm(stored)], ['other', otherForm(stored)]]) {
        if (!text) continue;
        const res = await lookup(text);
        row[label] = { text, found: res.sent[0].ids.includes(r.id), mbCount: res.sent[0].count, appResults: res.results.length, appShowsIt: res.results.some((x) => x.releaseId === r.id), hiddenNonVinyl: res.hiddenNonVinyl, hiddenSmall: res.hiddenSmall };
      }
      out.tested.push(row);
    }
  }
  out.requests = stats();
  fs.writeFileSync(path.join(__dirname, 'sample.json'), JSON.stringify(out, null, 2));
  console.table(out.eras);
  for (const g of ['recent', 'older']) {
    const rows = out.tested.filter((t) => t.group === g);
    const n = rows.length;
    const miss = (k) => rows.filter((t) => t[k] && !t[k].found).length;
    const has = (k) => rows.filter((t) => t[k]).length;
    console.log(`${g}: n=${n}; stored digits 12=${rows.filter((t) => t.storedDigits === 12).length} 13=${rows.filter((t) => t.storedDigits === 13).length} other=${rows.filter((t) => t.storedDigits !== 12 && t.storedDigits !== 13).length}`);
    console.log(`  query misses: asStored ${miss('asStored')}/${has('asStored')}, scanned ${miss('scanned')}/${has('scanned')}, other form ${miss('other')}/${has('other')}`);
    console.log(`  app does not show it (scanned form): ${rows.filter((t) => !t.scanned.appShowsIt).length}/${n}`);
  }
  console.log(out.requests);
})().catch((e) => { console.error(e); process.exit(1); });
