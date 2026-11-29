// Question 1: Hozier, "Unreal Unearth". Lists every release MusicBrainz has for the album and its
// deluxe versions, the vinyl pressings Discogs knows with their barcodes, and runs each vinyl barcode
// through the app's own lookup in its 12, 13 and 14 digit forms. Writes unreal-unearth.json.
'use strict';
const fs = require('fs');
const path = require('path');
const { getJson } = require('./client');
const { load } = require('./appmb');
const { checkOk, forms, barcodeDigits } = require('./forms');

const MB = 'https://musicbrainz.org/ws/2/';
const mbUrl = (p, params) => `${MB}${p}?${new URLSearchParams({ ...params, fmt: 'json' })}`;
const DISCOGS_MASTERS = [3208095, 3681891]; // Unreal Unearth, Unreal Unearth: Unending

(async () => {
  const { lookup } = load();
  const out = { musicbrainz: [], discogsVinyl: [], lookups: [] };

  // Every MusicBrainz release in Hozier's "Unreal Unearth" release groups.
  const groups = await getJson(mbUrl('release-group/', { query: 'artist:hozier AND releasegroup:"unreal unearth"', limit: 25 }));
  for (const g of groups.body['release-groups'].filter((x) => /unreal unearth/i.test(x.title) && x.score >= 90)) {
    const rel = await getJson(mbUrl('release', { 'release-group': g.id, inc: 'media', limit: 100 }));
    for (const r of rel.body.releases) {
      out.musicbrainz.push({ group: g.title, id: r.id, title: r.title, date: r.date || '', country: r.country || '', barcode: r.barcode || '', formats: (r.media || []).map((m) => m.format).join(' + ') });
    }
  }

  // Vinyl pressings on Discogs, with every barcode printed on them.
  for (const master of DISCOGS_MASTERS) {
    const versions = await getJson(`https://api.discogs.com/masters/${master}/versions?per_page=100`);
    for (const v of versions.body.versions) {
      const rel = await getJson(`https://api.discogs.com/releases/${v.id}`);
      const formats = (rel.body.formats || []).map((f) => f.name);
      if (!formats.includes('Vinyl')) continue;
      const barcodes = [...new Set((rel.body.identifiers || []).filter((i) => i.type === 'Barcode').map((i) => barcodeDigits(i.value)).filter(Boolean))];
      out.discogsVinyl.push({ discogsId: v.id, title: rel.body.title, country: rel.body.country, year: rel.body.year, catno: v.catno, label: v.label, format: v.format, barcodes });
    }
  }

  // Each vinyl barcode through the app, as the scanner would hand it over in each form.
  const allBarcodes = [...new Set(out.discogsVinyl.flatMap((v) => v.barcodes.map((b) => b.replace(/^0+/, ''))))];
  for (const core of allBarcodes) {
    for (const [len, text] of Object.entries(forms(core))) {
      const r = await lookup(text);
      out.lookups.push({ barcode: text, digits: Number(len), checkDigitOk: checkOk(text), mbReleasesFound: r.sent[0].count, appResults: r.results.length, hiddenNonVinyl: r.hiddenNonVinyl, query: r.sent[0].query });
    }
  }
  fs.writeFileSync(path.join(__dirname, 'unreal-unearth.json'), JSON.stringify(out, null, 2));

  console.log('MusicBrainz releases:');
  for (const r of out.musicbrainz) console.log(`  ${r.group} | ${r.date} ${r.country} | ${r.formats} | ${r.barcode || '(no barcode)'}`);
  console.log('Discogs vinyl pressings:');
  for (const v of out.discogsVinyl) console.log(`  ${v.discogsId} ${v.country} ${v.year} ${v.format} | ${v.catno} | ${v.barcodes.join(', ') || '(no barcode)'}`);
  console.log('App lookups:');
  for (const l of out.lookups) console.log(`  ${l.barcode} (${l.digits}, check ${l.checkDigitOk ? 'ok' : 'BAD'}): MB found ${l.mbReleasesFound}, app shows ${l.appResults}`);
})().catch((e) => { console.error(e); process.exit(1); });
