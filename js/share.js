/*
 * Share links. A link shows someone's wishlist, collection or both to whoever has it, with no account.
 * It opens a separate copy in Firestore that holds only what the page shows, so the synced collection
 * stays private. Loaded as a plain script in the browser (window.Alexandria.share), after js/sync.js,
 * and with require() in Node tests.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(...(node ? [require('./store.js'), require('./sync.js')] : [root.Alexandria.store, root.Alexandria.sync]));
  if (node) module.exports = api;
  else (root.Alexandria = root.Alexandria || {}).share = api;
})(typeof self !== 'undefined' ? self : this, function (S, Sync) {
  'use strict';

  const LISTS = ['wishlist', 'collection'];
  const NAME_LENGTH = 60;

  // Firestore holds 1 MiB in one document, and both lists share one.
  const SIZE_LIMIT = 900000;

  // 128 random bits as 22 letters, digits, - and _. Knowing the id is what lets someone see the lists.
  const LINK_ID = /^[A-Za-z0-9_-]{22}$/;
  // Node 18, which the tests support, has no global crypto.
  const webCrypto = typeof crypto === 'undefined' ? require('node:crypto').webcrypto : crypto;
  function newLinkId() {
    const bytes = webCrypto.getRandomValues(new Uint8Array(16));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // What the page shows of a record. Notes, when it was added and its own id stay out. So does a cover
  // you added yourself, with the color read from it: at up to 40,000 characters each, a few dozen
  // would fill the document. Of your own pressing details, only the color or edition is shown.
  const SHARED_FIELDS = ['artist', 'title', 'year', 'format', 'releaseGroupId', 'releaseId', 'coverColor', 'vinyl', 'pressing', 'albumCover'];
  function sharedItem(record) {
    const item = Object.fromEntries(SHARED_FIELDS.filter((field) => record[field]).map((field) => [field, record[field]]));
    if (record.ownCover) delete item.coverColor;
    if (record.ownPressing && record.ownPressing.note) item.ownPressing = { note: record.ownPressing.note };
    return item;
  }

  // Records as the text of a shared list, in the order of their ids, so every device writes the same text.
  function listText(records) {
    const byId = [...records].sort((a, b) => (a.id < b.id ? -1 : Number(a.id > b.id)));
    return JSON.stringify(byId.map(sharedItem));
  }

  // MusicBrainz ids go into the addresses of covers, so anything else in their place is left out.
  const MB_ID = /^[\w-]{1,64}$/;
  const mbId = (value) => (typeof value === 'string' && MB_ID.test(value) ? value : null);

  // A shared list's text as records to draw, or null when the link doesn't show that list. Someone else
  // wrote it, so each entry is cleaned as an import is, and one that can't be read is left out.
  function readList(text) {
    if (typeof text !== 'string') return null;
    let items;
    try {
      items = JSON.parse(text);
    } catch (e) {
      return [];
    }
    return (Array.isArray(items) ? items : []).flatMap((item, i) => {
      if (!item || typeof item !== 'object') return [];
      try {
        return [S.cleanRecord({ ...item, id: `shared-${i}`, notes: '', newer: null, releaseGroupId: mbId(item.releaseGroupId), releaseId: mbId(item.releaseId) })];
      } catch (e) {
        return [];
      }
    });
  }

  function checkSize(share) {
    const bytes = LISTS.reduce((sum, list) => sum + new TextEncoder().encode(share[list] || '').length, 0);
    if (bytes > SIZE_LIMIT) throw Object.assign(new Error('The lists are too big to share.'), { code: 'alexandria/share-too-big' });
    return share;
  }

  /*
   * The signed-in account's share link. state.status is `unknown` until the account's link has been
   * looked for, then `ready`, or `off` when the site's published rules don't allow sharing yet.
   * state.share is { id, name, wishlist, collection }, the last two saying which lists it shows, or
   * null when nothing is shared. state.problem is what went wrong last, like sync's.
   *
   * The shared copy follows the collection: after each sync that changed what the link shows, this
   * device writes it again. It waits for a sync first, so a device that has been away doesn't put an
   * old list back. While the owner has paused sync nothing syncs, so the copy stays as it was.
   *
   * Steps run one at a time, and one for an account that has since signed out does nothing.
   */
  function startSharing(store, sync) {
    const listeners = new Set();
    const nothing = { status: 'unknown', share: null, busy: false, problem: null };
    let state = nothing;
    let account = null;
    let syncedAt = sync.state.syncedAt;
    let synced = false; // this account has synced since the page opened
    let held = null; // the share as Firebase last had it, with its texts
    let work = Promise.resolve();

    function set(patch) {
      state = { ...state, ...patch };
      listeners.forEach((listener) => listener(state));
    }

    function take(share) {
      held = share;
      set({
        status: 'ready',
        share: share && { id: share.id, name: share.name, wishlist: typeof share.wishlist === 'string', collection: typeof share.collection === 'string' },
      });
    }

    // `share` showing the lists marked true in `shows`, as they are on this device.
    function filled(share, shows) {
      const next = { name: share.name, bySiteOwner: sync.state.access === 'owner' };
      if (shows.wishlist) next.wishlist = listText(store.wishlist());
      if (shows.collection) next.collection = listText(store.all());
      return checkSize(next);
    }
    const showing = (share) => ({ wishlist: typeof share.wishlist === 'string', collection: typeof share.collection === 'string' });
    const same = (a, b) => a.name === b.name && LISTS.every((list) => a[list] === b[list]);

    // Runs `step` with the service after the steps before it. `current` says whether the account is
    // still signed in. `asked` is for steps the person tapped for, which show as busy.
    function queue(step, asked = false) {
      const id = account;
      const current = () => id !== null && id === account;
      work = work.then(async () => {
        if (!current()) return;
        if (asked) set({ busy: true, problem: null });
        try {
          await step(await sync.ready, current);
        } catch (error) {
          if (current()) set({ problem: Sync.problemOf(error) });
        }
        if (asked && current()) set({ busy: false });
      });
      return work;
    }

    async function look(service, current) {
      if (typeof service.readShares !== 'function') {
        set({ status: 'off' });
        return;
      }
      let shares;
      try {
        shares = await service.readShares();
      } catch (error) {
        if (!error || error.code !== 'permission-denied') throw error;
        if (current()) set({ status: 'off', share: null, problem: null });
        return;
      }
      if (!current()) return;
      set({ problem: null });
      take(shares[0] || null);
      await update(service, current);
    }

    // Writes the shared copy again when it no longer matches this device. The link may have been
    // replaced or stopped on another device, which only looking again can tell.
    async function update(service, current) {
      if (!held || !synced || same(held, filled(held, showing(held)))) return;
      const share = await service.changeShare(held.id, (now) => {
        const next = filled(now, showing(now));
        return same(now, next) ? null : next;
      });
      if (!current()) return;
      if (share) take(share);
      else await look(service, current);
    }

    function follow({ user, access, syncedAt: at }) {
      const id = user && (access === 'owner' || access === 'approved') ? user.id : null;
      if (id !== account) {
        account = id;
        held = null;
        synced = false;
        set(nothing);
        if (id) queue(look);
      }
      if (at === syncedAt) return;
      syncedAt = at;
      if (!at || !id) return;
      synced = true;
      queue((service, current) => (state.status === 'unknown' ? look(service, current) : update(service, current)));
    }
    sync.onChange(follow);
    follow(sync.state);

    const cleanName = (name) => String(name || '').trim().slice(0, NAME_LENGTH);

    async function make(service, current, share) {
      const id = newLinkId();
      await service.makeShare(id, share);
      if (current()) take({ ...share, id });
    }

    return {
      get state() {
        return state;
      },
      onChange(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      // Looks again, for a link made on another device or rules published since.
      check: () => queue(look),
      start: ({ name, wishlist, collection }) => queue((service, current) => make(service, current, filled({ name: cleanName(name) }, { wishlist, collection })), true),
      // `patch` has a new name, or true or false for a list.
      change: (patch) => queue(async (service, current) => {
        if (!held) return;
        const share = await service.changeShare(held.id, (now) => filled({ name: 'name' in patch ? cleanName(patch.name) : now.name }, { ...showing(now), ...patch }));
        if (!current()) return;
        if (share) take(share);
        else await look(service, current);
      }, true),
      // A new link for the same lists. The old one stops working.
      renew: () => queue((service, current) => held && make(service, current, filled(held, showing(held))), true),
      stop: () => queue(async (service, current) => {
        await service.deleteShares();
        if (current()) take(null);
      }, true),
    };
  }

  return { LISTS, NAME_LENGTH, SIZE_LIMIT, LINK_ID, newLinkId, listText, readList, startSharing };
});
