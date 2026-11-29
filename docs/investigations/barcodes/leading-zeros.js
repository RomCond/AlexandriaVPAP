// Does MusicBrainz's barcode search match a barcode written with a different number of leading zeros?
// Uses barcodes MusicBrainz stores for Unreal Unearth in 12, 13 and 14 digits, and runs each form through
// the app's lookup. Writes leading-zeros.json.
'use strict';
const fs = require('fs');
const path = require('path');
const { load } = require('./appmb');
const { forms } = require('./forms');
const STORED = ['602455237989', '0602465619287', '00602455770578', '196588162428'];
(async () => {
  const { lookup } = load();
  const rows = [];
  for (const stored of STORED) for (const text of Object.values(forms(stored))) {
    const r = await lookup(text);
    rows.push({ stored, sent: text, mbReleasesFound: r.sent[0].count, appResults: r.results.length, hiddenNonVinyl: r.hiddenNonVinyl });
  }
  fs.writeFileSync(path.join(__dirname, 'leading-zeros.json'), JSON.stringify(rows, null, 2));
  console.table(rows);
})();
