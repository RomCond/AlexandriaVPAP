// Loads the app's own js/musicbrainz.js in a sandbox with fetch going through client.js, so lookups
// run the app's real code path: search(text) -> looksLikeBarcode -> strip non-digits -> searchBarcode.
// APP_SOURCE=<file> loads a patched copy instead (used to test the fix).
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { getJson } = require('./client');

function load(file = process.env.APP_SOURCE || path.join(__dirname, '../../../js/musicbrainz.js')) {
  const source = fs.readFileSync(file, 'utf8').replace('const MIN_GAP_MS = 1100;', 'const MIN_GAP_MS = 0;');
  const seen = []; // every query the app sent, with how many releases came back
  async function fakeFetch(url) {
    const entry = await getJson(String(url));
    const u = new URL(url);
    seen.push({ query: u.searchParams.get('query'), count: entry.body && entry.body.count, releases: (entry.body && entry.body.releases) || [] });
    return { ok: entry.status === 200, status: entry.status, json: async () => entry.body };
  }
  const sandbox = { module: { exports: {} }, fetch: fakeFetch, URL, DOMException, setTimeout, clearTimeout, console, navigator: { onLine: true } };
  vm.runInNewContext(source, sandbox, { filename: 'musicbrainz.js' });
  const mb = sandbox.module.exports;
  // What the app does with a scanned or typed barcode. Returns the app's result plus the raw replies.
  async function lookup(text, small = false) {
    seen.length = 0;
    const out = await mb.search(text, undefined, { small });
    return { ...out, sent: seen.map((s) => ({ query: s.query, count: s.count, ids: s.releases.map((r) => r.id) })) };
  }
  return { mb, lookup };
}

module.exports = { load };
