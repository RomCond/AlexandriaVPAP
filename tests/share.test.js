const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/store.js');
const Share = require('../js/share.js');

const ANA = { id: 'ana-id', name: 'Ana', email: 'ana@example.com' };
const BEN = { id: 'ben-id', name: 'Ben', email: 'ben@example.com' };
const refused = () => Object.assign(new Error('refused'), { code: 'permission-denied' });

// The shares in one Firebase project, by link id, each with the account it belongs to.
function shareService(shares, account) {
  const own = () => [...shares.values()].filter((share) => share.owner === account.id).map(({ owner, ...share }) => share);
  const service = {
    fail: null,
    writes: 0,
    check() {
      if (service.fail) throw service.fail;
    },
    async readShares() {
      service.check();
      return own();
    },
    async makeShare(id, share) {
      service.check();
      for (const old of own()) shares.delete(old.id);
      shares.set(id, { ...share, id, owner: account.id });
      service.writes += 1;
    },
    async changeShare(id, change) {
      service.check();
      if (!shares.has(id)) return null;
      const { owner, ...share } = shares.get(id);
      const next = change(share);
      if (!next) return share;
      shares.set(id, { ...next, id, owner });
      service.writes += 1;
      return { ...next, id };
    },
    async deleteShares() {
      service.check();
      for (const old of own()) shares.delete(old.id);
    },
  };
  return service;
}

// The parts of a sync session that sharing follows. `synced` plays a sync that finished.
function syncSession(service, { user = ANA, access = 'approved' } = {}) {
  let count = 0;
  let listener = () => {};
  const session = {
    state: { user, access, syncedAt: null, paused: false },
    ready: Promise.resolve(service),
    onChange(fn) {
      listener = fn;
    },
    set(patch) {
      session.state = { ...session.state, ...patch };
      listener(session.state);
    },
    synced: () => session.set({ syncedAt: `sync ${++count}` }),
  };
  return session;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const titles = (text) => Share.readList(text).map((record) => record.title).sort();

async function device(shares, options) {
  const service = shareService(shares, (options && options.user) || ANA);
  const sync = syncSession(service, options);
  const store = S.createStore(S.memoryStorage());
  const sharing = Share.startSharing(store, sync);
  await settle();
  return { service, sync, store, sharing, only: () => [...shares.values()][0] };
}

test('a link id is 22 letters, digits, - and _, and never the same twice', () => {
  const ids = Array.from({ length: 200 }, Share.newLinkId);
  assert.ok(ids.every((id) => Share.LINK_ID.test(id)));
  assert.equal(new Set(ids).size, 200);
});

test('a shared list keeps what the page shows, and leaves out notes, times and ids', () => {
  const store = S.createStore(S.memoryStorage());
  const record = store.add({ artist: 'Steely Dan', title: 'Aja', year: 1977, format: 'LP', notes: 'Paid 40 at the fair', releaseGroupId: 'rg-aja', vinyl: { color: '#aa0000', pattern: 'marbled' } });
  const text = Share.listText(store.all());
  assert.doesNotMatch(text, /Paid 40|notes|addedAt|updatedAt/);
  assert.equal(text.includes(record.id), false);
  const [read] = Share.readList(text);
  assert.deepEqual([read.artist, read.title, read.year, read.format, read.releaseGroupId, read.vinyl.color], ['Steely Dan', 'Aja', 1977, 'LP', 'rg-aja', '#aa0000']);
});

test('a cover of your own stays out, and of your own pressing details only the color goes in', () => {
  const store = S.createStore(S.memoryStorage());
  const ownCover = `data:image/jpeg;base64,${'A'.repeat(400)}`;
  const record = store.add({ artist: 'Can', title: 'Ege Bamyasi', releaseGroupId: 'rg-ege', ownCover, coverColor: 'rgb(1 2 3)', ownPressing: { note: 'Blue marbled', barcode: '4015887000123' } });
  assert.equal(record.ownCover, ownCover);
  const text = Share.listText(store.all());
  assert.doesNotMatch(text, /data:image|rgb\(|4015887000123/);
  assert.deepEqual(Share.readList(text)[0].ownPressing, { note: 'Blue marbled' });
});

test('the same records give the same text whatever order they are in', () => {
  const store = S.createStore(S.memoryStorage());
  for (const title of ['One', 'Two', 'Three']) store.add({ artist: 'Can', title });
  assert.equal(Share.listText(store.all()), Share.listText([...store.all()].reverse()));
});

test('reading a shared list leaves out what is not a record, and ids that would change an address', () => {
  assert.equal(Share.readList(undefined), null, 'a list the link does not show');
  assert.deepEqual(Share.readList('not json'), []);
  assert.deepEqual(Share.readList('{"a":1}'), []);
  const [only, ...rest] = Share.readList(JSON.stringify([null, 7, { title: 'No artist' }, { artist: 'Can', title: 'Ege', notes: 'hi', releaseGroupId: '../../evil?x=', releaseId: 5 }]));
  assert.equal(rest.length, 0);
  assert.deepEqual([only.title, only.notes, only.releaseGroupId, only.releaseId], ['Ege', '', null, null]);
});

test('starting shows only the lists picked, and stopping deletes the copy', async () => {
  const shares = new Map();
  const { store, sharing, only } = await device(shares);
  store.add({ artist: 'Can', title: 'Tago Mago' });
  store.addToWishlist({ artist: 'Neu!', title: 'Neu! 75' });
  assert.deepEqual(sharing.state, { status: 'ready', share: null, busy: false, problem: null });

  await sharing.start({ name: '  Ana  ', wishlist: true, collection: false });
  assert.deepEqual(sharing.state.share, { id: only().id, name: 'Ana', wishlist: true, collection: false });
  assert.deepEqual([titles(only().wishlist), 'collection' in only()], [['Neu! 75'], false]);
  assert.equal(only().bySiteOwner, false);

  await sharing.change({ collection: true });
  assert.deepEqual(titles(only().collection), ['Tago Mago']);
  await sharing.change({ wishlist: false, name: 'Ana L' });
  assert.deepEqual(['wishlist' in only(), only().name], [false, 'Ana L']);

  const before = only().id;
  await sharing.renew();
  assert.equal(shares.size, 1, 'the old link is gone');
  assert.notEqual(only().id, before);
  assert.deepEqual([titles(only().collection), only().name], [['Tago Mago'], 'Ana L']);

  await sharing.stop();
  assert.equal(shares.size, 0);
  assert.equal(sharing.state.share, null);
});

test('the shared copy follows each sync, and is written only when it changed', async () => {
  const shares = new Map();
  const { store, sync, sharing, service, only } = await device(shares);
  await sharing.start({ name: '', wishlist: true, collection: false });
  store.addToWishlist({ artist: 'Neu!', title: 'Neu! 75' });
  await settle();
  assert.deepEqual(titles(only().wishlist), [], 'not before the sync');
  sync.synced();
  await settle();
  assert.deepEqual(titles(only().wishlist), ['Neu! 75']);
  assert.equal(service.writes, 2);
  store.add({ artist: 'Can', title: 'Tago Mago' });
  sync.synced();
  await settle();
  assert.equal(service.writes, 2, 'the link does not show the collection, so nothing changed for it');
});

test('a device that has just opened waits for its sync before writing the copy', async () => {
  const shares = new Map();
  const pc = await device(shares);
  pc.store.addToWishlist({ artist: 'Neu!', title: 'Neu! 75' });
  await pc.sharing.start({ name: '', wishlist: true, collection: false });
  const phone = await device(shares);
  assert.equal(phone.sharing.state.share.id, pc.sharing.state.share.id, 'the phone finds the link');
  assert.deepEqual(titles(pc.only().wishlist), ['Neu! 75'], 'its empty list has not replaced the copy');
});

test('a device that has not heard sharing stopped, or a list was turned off, does not bring it back', async () => {
  const shares = new Map();
  const pc = await device(shares);
  await pc.sharing.start({ name: '', wishlist: true, collection: true });
  const phone = await device(shares);
  await pc.sharing.change({ collection: false });
  phone.store.add({ artist: 'Can', title: 'Tago Mago' });
  phone.store.addToWishlist({ artist: 'Neu!', title: 'Neu! 75' });
  phone.sync.synced();
  await settle();
  assert.equal('collection' in pc.only(), false);
  assert.deepEqual(titles(pc.only().wishlist), ['Neu! 75']);
  assert.equal(phone.sharing.state.share.collection, false);

  await pc.sharing.stop();
  phone.store.addToWishlist({ artist: 'Faust', title: 'IV' });
  phone.sync.synced();
  await settle();
  assert.equal(shares.size, 0);
  assert.equal(phone.sharing.state.share, null);
});

test('a new link made on another device is found and followed', async () => {
  const shares = new Map();
  const pc = await device(shares);
  await pc.sharing.start({ name: '', wishlist: true, collection: false });
  const phone = await device(shares);
  await pc.sharing.renew();
  phone.store.addToWishlist({ artist: 'Faust', title: 'IV' });
  phone.sync.synced();
  await settle();
  assert.equal(phone.sharing.state.share.id, pc.sharing.state.share.id);
  assert.deepEqual(titles(pc.only().wishlist), ['IV']);
});

test('rules from before sharing turn it off without a problem, until they are published', async () => {
  const shares = new Map();
  const { service, sharing } = await device(shares);
  service.fail = refused();
  await sharing.check();
  assert.deepEqual([sharing.state.status, sharing.state.problem], ['off', null]);
  service.fail = null;
  await sharing.check();
  assert.equal(sharing.state.status, 'ready');
});

test('a failed step says what went wrong and changes nothing', async () => {
  const shares = new Map();
  const { service, sharing } = await device(shares);
  await sharing.start({ name: '', wishlist: true, collection: false });
  service.fail = Object.assign(new Error('offline'), { code: 'unavailable' });
  await sharing.stop();
  assert.equal(sharing.state.problem.kind, 'offline');
  assert.equal(shares.size, 1);
  assert.ok(sharing.state.share, 'the link still shows as on');
  assert.equal(sharing.state.busy, false);
});

test('lists too big for one document are refused before they are sent', async () => {
  const shares = new Map();
  const { store, sharing } = await device(shares);
  store.addMany(Array.from({ length: 9000 }, (_, i) => ({ artist: `Artist number ${i}`, title: `A fairly long album title, number ${i}`, releaseGroupId: `group-${i}` })));
  await sharing.start({ name: '', wishlist: false, collection: true });
  assert.equal(sharing.state.problem.kind, 'shareTooBig');
  assert.equal(shares.size, 0);
});

test('only an account that syncs can share, and switching accounts forgets the link', async () => {
  const shares = new Map();
  const pending = await device(shares, { user: BEN, access: 'pending' });
  await pending.sharing.start({ name: 'Ben', wishlist: true, collection: false });
  assert.equal(shares.size, 0);

  const { sync, sharing, only } = await device(shares, { access: 'owner' });
  await sharing.start({ name: 'R', wishlist: true, collection: false });
  assert.equal(only().bySiteOwner, true, 'the rules check this, since the owner has no access record');
  sync.set({ user: null, access: null });
  assert.deepEqual([sharing.state.status, sharing.state.share], ['unknown', null]);
  assert.equal(shares.size, 1, 'signing out leaves the link on');
});
