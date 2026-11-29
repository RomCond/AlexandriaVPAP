// Polite HTTP client for the barcode investigation. One request at a time per host, at least 1.1 s
// apart for MusicBrainz and 2.5 s for Discogs (25 requests a minute without a token), with the
// User-Agent alexandria-investigation/0.1. 503 and 429 are retried after 2, 4, 8, 16 and 32 s.
// Every raw reply is saved under cache/ (not committed). Set OFFLINE=1 to fail instead of fetching.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CACHE_DIR = path.join(__dirname, 'cache');
const UA = 'alexandria-investigation/0.1';
const GAPS = { 'musicbrainz.org': 1100, 'api.discogs.com': 2500 };
const WAITS_MS = [2000, 4000, 8000, 16000, 32000];
const last = {};
let live = 0;
let retries = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(CACHE_DIR, { recursive: true });

async function getJson(url) {
  const file = path.join(CACHE_DIR, crypto.createHash('sha1').update(url).digest('hex') + '.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (process.env.OFFLINE) throw new Error(`Not cached: ${url}`);
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    const wait = (last[host] || 0) + (GAPS[host] || 1500) - Date.now();
    if (wait > 0) await sleep(wait);
    last[host] = Date.now();
    live += 1;
    let res = null;
    try {
      res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    } catch {
      res = null;
    }
    const status = res ? res.status : 0;
    if (res && status !== 503 && status !== 429) {
      const text = await res.text();
      let body = null;
      try { body = JSON.parse(text); } catch { body = { nonJson: text.slice(0, 300) }; }
      const entry = { url, status, at: new Date().toISOString(), body };
      fs.writeFileSync(file, JSON.stringify(entry));
      return entry;
    }
    retries += 1;
    const backoff = WAITS_MS[attempt];
    if (backoff === undefined) throw new Error(`Gave up on ${url}`);
    process.stderr.write(`  ${status || 'network error'} from ${host}, retrying in ${backoff / 1000}s\n`);
    await sleep(backoff);
  }
}

module.exports = { getJson, stats: () => ({ live, retries }) };
