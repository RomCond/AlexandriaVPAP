/*
 * Notices when a new version of the app is live, and reloads an open page into it once nothing would
 * be lost. Loaded as a plain script in the browser (window.Alexandria.update), and with require() in
 * Node tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.Alexandria = root.Alexandria || {}).update = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // In milliseconds. The page checks FIRST_CHECK after it opens, then EVERY so often and whenever it
  // comes back into view, but never twice within GAP. A reload that has to wait is tried again each RETRY.
  const TIMES = { FIRST_CHECK: 5000, EVERY: 30 * 60000, GAP: 60000, RETRY: 2000 };

  /*
   * This doesn't use the version number in js/changelog.js: a version here is the text of the app's own files. At
   * the start the page reads them from the browser's cache, which still holds what it just ran. A
   * check asks the server for them again, where an unchanged file costs a few bytes, and compares.
   * The check also leaves the new files in the cache, so the reload can't pick up an old one.
   *
   * read(cache) gives the files' text, 'force-cache' for what this page runs and 'no-cache' for what is
   * live, or throws. ready() says whether the page can reload without losing anything. onWait() is
   * called while it can't, until it returns true for having told the person. `memory` remembers across the reload which version it was for, so a
   * server that keeps sending a mix of versions can't make the page reload over and over.
   */
  function createUpdater({ read, ready, reload, onWait, memory, timers, times = TIMES }) {
    let running = null; // the files' text as this page runs them
    let latest = null; // the live text, once it differs
    let checkedAt = null;
    let checking = false;
    let due = null;
    let told = false;

    function tryReload() {
      if (memory.get() === versionOf(latest)) {
        latest = null; // the reload for this version didn't bring it, so wait for the next check
        return;
      }
      if (ready()) {
        memory.set(versionOf(latest));
        reload();
        return;
      }
      if (!told) told = onWait();
      timers.setTimeout(tryReload, times.RETRY);
    }

    async function check() {
      if (running === null || latest !== null || checking) return;
      const wait = checkedAt === null ? 0 : checkedAt + times.GAP - timers.now();
      if (wait > 0) {
        if (due === null) due = timers.setTimeout(() => { due = null; check(); }, wait);
        return;
      }
      checking = true;
      checkedAt = timers.now();
      try {
        const live = await read('no-cache');
        if (live !== running) latest = live;
      } catch (e) {
        // offline, or the server is busy: the next check tries again
      }
      checking = false;
      if (latest !== null) tryReload();
    }

    async function start() {
      try {
        running = await read('force-cache');
      } catch (e) {
        return; // opened as a file, or offline with nothing cached
      }
      const again = () => {
        check();
        timers.setTimeout(again, times.EVERY);
      };
      timers.setTimeout(again, times.FIRST_CHECK);
    }

    return { start, check };
  }

  // FNV-1a and the length, enough to tell one version from another.
  function versionOf(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return `${text.length}-${(hash >>> 0).toString(36)}`;
  }

  // The page itself, and the scripts and styles it loads from its own site.
  function appFiles(doc, location) {
    const linked = [...doc.querySelectorAll('script[src], link[rel="stylesheet"]')].map((el) => el.src || el.href);
    return [location.href.split('#')[0], ...linked.filter((url) => new URL(url).origin === location.origin)];
  }

  async function readFiles(urls, cache) {
    const texts = await Promise.all(urls.map(async (url) => {
      const res = await fetch(url, { cache });
      if (!res.ok) throw new Error(`${url} answered ${res.status}`);
      return res.text();
    }));
    return texts.join('\n');
  }

  return { TIMES, createUpdater, appFiles, readFiles };
});
