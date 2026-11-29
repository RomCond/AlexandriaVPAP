// Splits discogs.js's search-page sample by how many Discogs users own the pressing ("have"), to see
// whether MusicBrainz is more likely to know popular pressings. Reads only cached replies.
'use strict';
const fs = require('fs');
const path = require('path');
const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'discogs.json'), 'utf8'));
const have = new Map();
for (const f of fs.readdirSync(path.join(__dirname, 'cache'))) {
  if (!f.endsWith('.json')) continue;
  const e = JSON.parse(fs.readFileSync(path.join(__dirname, 'cache', f), 'utf8'));
  if (!e.url.includes('database/search?type=release')) continue;
  for (const r of (e.body && e.body.results) || []) have.set(r.id, (r.community && r.community.have) || 0);
}
const bands = [[0, 49], [50, 199], [200, 999], [1000, Infinity]];
const rows = d.search.map((r) => ({ ...r, have: have.get(r.discogsId) }));
const out = bands.map(([lo, hi]) => {
  const g = rows.filter((r) => r.have >= lo && r.have <= hi);
  return { owners: hi === Infinity ? `${lo}+` : `${lo}-${hi}`, n: g.length, inMusicBrainz: g.filter((r) => r.mb.found).length };
});
fs.writeFileSync(path.join(__dirname, 'popularity.json'), JSON.stringify(out, null, 2));
console.table(out);
