const test = require('node:test');
const assert = require('node:assert/strict');
const { TIMES, createUpdater } = require('../js/update.js');

// A page on version `cached` of a site where `site.live` is published, with a clock tests move.
function openPage(site, { cached = site.live, memory = {}, ready = true } = {}) {
  let now = 0;
  const timers = [];
  const page = { ready, reloads: 0, told: 0, reads: [], memory };
  const updater = createUpdater({
    async read(cache) {
      page.reads.push(cache);
      if (site.down) throw new Error('offline');
      return cache === 'force-cache' ? cached : site.live;
    },
    ready: () => page.ready,
    reload: () => { page.reloads += 1; },
    onWait: () => { page.told += 1; return true; },
    memory: { get: () => memory.version || null, set: (version) => { memory.version = version; } },
    timers: { now: () => now, setTimeout: (fn, ms) => timers.push({ at: now + ms, fn }) },
  });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  page.check = async () => { updater.check(); await settle(); };
  page.wait = async (ms) => {
    const until = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      if (!timers.length || timers[0].at > until) break;
      const timer = timers.shift();
      now = timer.at;
      timer.fn();
      await settle();
    }
    now = until;
  };
  page.checks = () => page.reads.filter((cache) => cache === 'no-cache').length;
  page.opened = updater.start().then(() => page);
  return page.opened;
}

test('a new version reloads the page, and the same version leaves it alone', async () => {
  const site = { live: 'v1' };
  const page = await openPage(site);
  await page.wait(TIMES.EVERY * 2);
  assert.equal(page.reloads, 0);
  site.live = 'v2';
  await page.check();
  await page.wait(TIMES.GAP);
  assert.equal(page.reloads, 1);
});

test('a page opened with old files from the cache moves on right after it opens', async () => {
  const page = await openPage({ live: 'v2' }, { cached: 'v1' });
  await page.wait(TIMES.FIRST_CHECK);
  assert.equal(page.reloads, 1);
});

test('it waits until the page is ready, and says so once', async () => {
  const page = await openPage({ live: 'v2' }, { cached: 'v1', ready: false });
  await page.wait(TIMES.FIRST_CHECK + TIMES.RETRY * 10);
  assert.deepEqual([page.reloads, page.told], [0, 1]);
  page.ready = true;
  await page.wait(TIMES.RETRY);
  assert.equal(page.reloads, 1);
});

test('a reload that did not bring the new version is not repeated, but a later version is still found', async () => {
  const site = { live: 'v2' };
  const memory = {};
  await (await openPage(site, { cached: 'v1', memory })).wait(TIMES.FIRST_CHECK);
  const again = await openPage(site, { cached: 'v1', memory });
  await again.wait(TIMES.EVERY * 3);
  assert.equal(again.reloads, 0);
  site.live = 'v3';
  await again.wait(TIMES.EVERY);
  assert.equal(again.reloads, 1);
});

test('checks come at most once a minute, and one that fails is tried again later', async () => {
  const site = { live: 'v1' };
  const page = await openPage(site);
  await page.wait(TIMES.FIRST_CHECK);
  for (let i = 0; i < 5; i++) await page.check();
  assert.equal(page.checks(), 1);
  site.live = 'v2';
  site.down = true;
  await page.wait(TIMES.GAP);
  assert.deepEqual([page.checks(), page.reloads], [2, 0]);
  site.down = false;
  await page.wait(TIMES.EVERY);
  assert.equal(page.reloads, 1);
});

test('a page that cannot read its own files does nothing', async () => {
  const page = await openPage({ live: 'v1', down: true });
  await page.wait(TIMES.EVERY);
  await page.check();
  assert.deepEqual([page.checks(), page.reloads], [0, 0]);
});
