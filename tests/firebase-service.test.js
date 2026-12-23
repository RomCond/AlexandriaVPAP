/*
 * The app's Firebase service and sync session against the Auth and Firestore emulators, under the
 * rules in firestore.rules. Run with `npm run test:rules`. It loads Firebase from npm at the version
 * the app loads from Google's CDN, and signs in with the emulator's stand-in Google accounts.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const S = require('../js/store.js');
const Sync = require('../js/sync.js');

const PROJECT = 'demo-alexandria';
const RULES = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
const accounts = {
  owner: { sub: 'google-owner', name: 'Site Owner', email: 'owner@example.com' },
  ana: { sub: 'google-ana', name: 'Ana', email: 'ana@example.com' },
  ben: { sub: 'google-ben', name: 'Ben', email: 'ben@example.com' },
};

// The app's service on the emulators. The emulator takes a stand-in Google token in place of the
// sign-in window, for the account that `google.who` names.
async function connect() {
  const load = (name) => import(`firebase/${name}`);
  const [{ getApp }, auth, firestore] = await Promise.all(['app', 'auth', 'firestore'].map(load));
  firestore.setLogLevel('silent');
  const service = await Sync.firebaseService({ apiKey: 'demo-key', authDomain: `${PROJECT}.firebaseapp.com`, projectId: PROJECT, appId: 'demo-app' }, load);
  const session = auth.getAuth(getApp());
  auth.connectAuthEmulator(session, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  firestore.connectFirestoreEmulator(firestore.getFirestore(getApp()), host, Number(port));

  const google = { who: null };
  service.signIn = async () => {
    const credential = auth.GoogleAuthProvider.credential(JSON.stringify({ ...accounts[google.who], email_verified: true }));
    const { user } = await auth.signInWithCredential(session, credential);
    return { id: user.uid, name: user.displayName, email: user.email, confirmed: user.emailVerified };
  };
  return { service, google, getApp, firestore, host, port };
}

test('the owner approves and removes a guest, through the app\'s own Firebase calls', async () => {
  assert.equal(require('firebase/package.json').version, Sync.FIREBASE_VERSION);
  const { service, google, getApp, firestore, host, port } = await connect();
  const nothing = { need: () => [], change: () => ({ buckets: new Map(), versions: null }) };
  const store = S.createStore(S.memoryStorage());
  const sync = Sync.startSync(store, { service });
  const as = async (name) => {
    await sync.signOut();
    google.who = name;
    await sync.signIn();
    return sync.state;
  };

  const ownerId = (await as('owner')).user.id;
  const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host, port: Number(port), rules: RULES.replace('PASTE_YOUR_ACCOUNT_ID_HERE', ownerId) } });
  await env.clearFirestore();
  // rules-unit-testing works with the CommonJS copy of Firebase, so its reads use that copy too.
  const admin = require('firebase/firestore');
  async function bucketsOf(id) {
    let size;
    await env.withSecurityRulesDisabled(async (context) => {
      size = (await admin.getDocs(admin.collection(context.firestore(), 'users', id, 'sync'))).docs.filter((d) => d.id !== Sync.VERSIONS).length;
    });
    return size;
  }

  // The first snapshot from the server through the app's listener, or the error that ends it.
  const firstVersions = () => new Promise((resolve, reject) => {
    let stop = null;
    let result = null;
    const finish = (fn, value) => {
      result = () => fn(value);
      if (stop) {
        stop();
        result();
      }
    };
    stop = service.watchVersions((versions, meta) => {
      if (!meta.fromCache && !result) finish(resolve, { versions, meta });
    }, (error) => !result && finish(reject, error));
    if (result) {
      stop();
      result();
    }
  });

  let live = null;
  try {
    store.add({ artist: 'Steely Dan', title: 'Aja' });
    await sync.syncNow();
    assert.deepEqual([sync.state.access, sync.state.people, sync.state.problem], ['owner', [], null]);
    assert.equal(await bucketsOf(ownerId), 1, 'one record fills one bucket');
    const seen = await firstVersions();
    assert.equal(Object.values(seen.versions).filter((n) => n === 1).length, 1, 'the owner listens, and sees the one bucket written');
    assert.deepEqual(seen.meta, { fromCache: false, hasPendingWrites: false });

    const ana = await as('ana');
    const anaId = ana.user.id;
    assert.deepEqual([ana.access, ana.problem, ana.user.name, ana.user.email], ['none', null, 'Ana', 'ana@example.com']);
    await sync.requestAccess();
    assert.deepEqual([sync.state.access, sync.state.problem], ['pending', null]);
    await sync.syncNow();
    assert.deepEqual([sync.state.access, sync.state.problem, await bucketsOf(anaId)], ['pending', null, 0]);
    await assert.rejects(service.exchange(nothing), { code: 'permission-denied' });
    await assert.rejects(firstVersions(), { code: 'permission-denied' }, 'a pending guest cannot listen');

    await as('ben');
    await sync.requestAccess();
    assert.equal(sync.state.access, 'pending');
    await sync.withdrawAccess();
    assert.deepEqual([sync.state.access, sync.state.problem], ['none', null]);

    const owner = await as('owner');
    assert.equal(owner.access, 'owner');
    assert.deepEqual(owner.people.map(({ id, name, email, status }) => ({ id, name, email, status })), [{ id: anaId, name: 'Ana', email: 'ana@example.com', status: 'pending' }]);
    assert.ok(Date.parse(owner.people[0].requestedAt) > Date.now() - 60000, 'requestedAt is the server time, as an ISO string');
    await sync.decide(anaId, 'approved');
    assert.deepEqual([sync.state.people[0].status, sync.state.problem], ['approved', null]);

    store.add({ artist: 'Can', title: 'Tago Mago' });
    await as('ana');
    await sync.syncNow();
    assert.deepEqual([sync.state.access, sync.state.problem], ['approved', null]);
    assert.ok((await bucketsOf(anaId)) > 0, 'an approved guest stores a collection');
    assert.ok((await firstVersions()).versions, 'an approved guest listens');

    await as('owner');
    await sync.decide(anaId, 'denied');
    assert.deepEqual([sync.state.people[0].status, sync.state.problem], ['denied', null]);
    assert.ok(sync.state.people[0].decidedAt);

    await as('ana');
    await sync.syncNow();
    assert.deepEqual([sync.state.access, sync.state.problem], ['denied', null]);
    await assert.rejects(service.exchange(nothing), { code: 'permission-denied' });
    await assert.rejects(firstVersions(), { code: 'permission-denied' }, 'a removed guest cannot listen');

    // Live updates through Firebase's own listener: a device with automatic syncing takes in what
    // another device writes, with no tap, and its own writes coming back sync nothing.
    await as('owner');
    const quiet = () => {};
    const auto = { now: () => Date.now(), setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id), online: () => true, onOnline: quiet, onOffline: quiet, onVisible: quiet };
    const open = S.createStore(S.memoryStorage());
    live = Sync.startSync(open, { service, auto });
    const until = async (check, what) => {
      for (const end = Date.now() + 10000; !check(); await new Promise((resolve) => setTimeout(resolve, 50))) {
        if (Date.now() > end) assert.fail(`timed out waiting until ${what}`);
      }
    };
    await until(() => live.state.live && live.state.phase === 'idle' && live.state.syncedAt, 'the open device has synced and listens');
    let syncs = 0;
    let phase = live.state.phase;
    live.onChange((state) => {
      if (state.phase === 'syncing' && phase !== 'syncing') syncs += 1;
      phase = state.phase;
    });
    const other = S.createStore(S.memoryStorage());
    other.add({ artist: 'Faust', title: 'IV' });
    const started = Date.now();
    await Sync.syncOnce(other, service, ownerId);
    await until(() => open.all().some((record) => record.title === 'IV'), 'the open device has the other device\'s record');
    const took = Date.now() - started;
    assert.ok(took < 3000, `it arrived in ${took} ms`);
    assert.equal(syncs, 1);
    open.add({ artist: 'Neu!', title: 'Neu!' });
    await until(() => syncs === 2 && live.state.phase === 'idle' && !live.state.waiting, 'the open device has synced its own change');
    await new Promise((resolve) => setTimeout(resolve, 2000));
    assert.equal(syncs, 2, 'its own write came back and synced nothing');

    // The owner pauses sync through settings/sync. The open device stops listening and syncing, and
    // picks up the other device's record once the owner resumes.
    await live.setPaused(true);
    await until(() => live.state.paused && !live.state.live && live.state.phase === 'idle', 'the open device is paused');
    assert.equal(live.state.problem, null);
    assert.ok(Date.parse(live.state.pausedAt) > Date.now() - 60000, 'pausedAt is the server time');
    const later = S.createStore(S.memoryStorage());
    later.add({ artist: 'Cluster', title: 'Zuckerzeit' });
    await Sync.syncOnce(later, service, ownerId);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(open.all().some((record) => record.title === 'Zuckerzeit'), false, 'nothing syncs while paused');
    assert.equal(syncs, 2);
    await live.setPaused(false);
    await until(() => open.all().some((record) => record.title === 'Zuckerzeit'), 'the open device syncs on resume');
    assert.equal(live.state.paused, false);
    await until(() => live.state.live, 'the open device listens again');
    await live.signOut();
    assert.equal(live.state.live, false, 'signing out stops the listener');
  } finally {
    // Signing out through a session that listens stops its listener first. The emulator keeps a
    // listener that outlives its sign-in, and then fails to clear the database for the next file.
    if (live) await live.signOut();
    await sync.signOut();
    await env.cleanup();
    await firestore.terminate(firestore.getFirestore(getApp()));
  }
});

// The link in the last email of this kind the Auth emulator would have sent.
async function emailedLink(email, type) {
  const reply = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/oobCodes`);
  const { oobCodes } = await reply.json();
  return oobCodes.filter((code) => code.email === email && code.requestType === type).pop().oobLink;
}

test('an email account confirms its email before it can ask, and one email is always one account', async () => {
  const { service, google, getApp, firestore, host, port } = await connect();
  const store = S.createStore(S.memoryStorage());
  store.add({ artist: 'Can', title: 'Tago Mago' });
  const sync = Sync.startSync(store, { service });
  const asGoogle = async (name) => {
    await sync.signOut();
    google.who = name;
    await sync.signIn();
    return sync.state;
  };
  const asEmail = async (email, password) => {
    await sync.signOut();
    await sync.signInWithEmail(email, password);
    return sync.state;
  };
  const ownerId = (await asGoogle('owner')).user.id;
  const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host, port: Number(port), rules: RULES.replace('PASTE_YOUR_ACCOUNT_ID_HERE', ownerId) } });
  await env.clearFirestore();
  try {
    // A new account has its name, and can't ask until the email is confirmed.
    await sync.signOut();
    await sync.createAccount({ name: 'Cleo', email: 'cleo@example.com', password: 'made-up-1' });
    const cleo = sync.state.user;
    assert.deepEqual([sync.state.access, sync.state.problem, cleo.name, cleo.email, cleo.confirmed], ['none', null, 'Cleo', 'cleo@example.com', false]);
    await sync.requestAccess();
    assert.equal(sync.state.access, 'none', 'the app does not ask');
    await assert.rejects(service.requestAccess(), { code: 'permission-denied' }, 'and the rules refuse it');
    await sync.checkConfirmed();
    assert.equal(sync.state.problem.kind, 'notConfirmed');

    await fetch(await emailedLink('cleo@example.com', 'VERIFY_EMAIL'));
    await sync.checkConfirmed();
    assert.deepEqual([sync.state.user.confirmed, sync.state.problem], [true, null]);
    await sync.requestAccess();
    assert.deepEqual([sync.state.access, sync.state.problem], ['pending', null]);

    const owner = await asGoogle('owner');
    assert.deepEqual(owner.people.map(({ id, name, email }) => ({ id, name, email })), [{ id: cleo.id, name: 'Cleo', email: 'cleo@example.com' }]);
    await sync.decide(cleo.id, 'approved');

    assert.equal((await asEmail('cleo@example.com', 'wrong-one')).problem.kind, 'wrongPassword');
    assert.equal((await asEmail('nobody@example.com', 'wrong-one')).problem.kind, 'wrongPassword', 'an email with no account reads the same');
    const back = await asEmail('cleo@example.com', 'made-up-1');
    assert.deepEqual([back.user.id, back.access, back.problem, Boolean(back.syncedAt)], [cleo.id, 'approved', null, true]);

    // The same email with Google is the same account, with its access and its collection.
    accounts.cleo = { sub: 'google-cleo', name: 'Cleo', email: 'cleo@example.com' };
    const linked = await asGoogle('cleo');
    assert.deepEqual([linked.user.id, linked.access, linked.problem], [cleo.id, 'approved', null]);
    assert.equal((await asEmail('cleo@example.com', 'made-up-1')).user.id, cleo.id, 'and the password still works');

    // An email that uses Google can't make a second account. A reset adds a password to the one it has.
    const ana = (await asGoogle('ana')).user;
    await sync.signOut();
    await sync.createAccount({ name: 'Ana', email: 'ana@example.com', password: 'made-up-2' });
    assert.deepEqual([sync.state.phase, sync.state.user, sync.state.problem.kind], ['signedOut', null, 'emailInUse']);
    assert.equal(await sync.resetPassword('ana@example.com'), true);
    await fetch(`${await emailedLink('ana@example.com', 'PASSWORD_RESET')}&newPassword=made-up-3`);
    assert.equal((await asEmail('ana@example.com', 'made-up-3')).user.id, ana.id);
    assert.equal((await asGoogle('ana')).user.id, ana.id, 'Google still opens the same account');

    // Someone who takes an email without confirming it is locked out once its owner uses Google.
    await sync.signOut();
    await sync.createAccount({ name: 'Not Dan', email: 'dan@example.com', password: 'made-up-4' });
    accounts.dan = { sub: 'google-dan', name: 'Dan', email: 'dan@example.com' };
    const dan = await asGoogle('dan');
    assert.deepEqual([dan.user.name, dan.user.confirmed, dan.problem], ['Dan', true, null]);
    await sync.requestAccess();
    assert.deepEqual([sync.state.access, sync.state.problem], ['pending', null]);
    assert.equal((await asEmail('dan@example.com', 'made-up-4')).problem.kind, 'wrongPassword');

    await sync.createAccount({ name: 'Eve', email: 'eve@example.com', password: 'abc' });
    assert.equal(sync.state.problem.kind, 'weakPassword');
    assert.equal(await sync.resetPassword('nobody@example.com'), true, 'a reset never says whether an email has an account');
  } finally {
    await sync.signOut();
    await env.cleanup();
    await firestore.terminate(firestore.getFirestore(getApp()));
  }
});
