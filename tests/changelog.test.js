const test = require('node:test');
const assert = require('node:assert/strict');
const { KINDS, RELEASES, LATEST, BEFORE_NEWS, compareVersions, isBig, since, summary } = require('../js/changelog.js');

test('the change log starts with the version in package.json', () => {
  assert.equal(LATEST, require('../package.json').version);
});

test('every release is newer than the one below it, and every change says what it is', () => {
  RELEASES.forEach((release, i) => {
    assert.match(release.version, /^\d+\.\d+\.\d+$/);
    assert.match(release.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(release.date).toISOString().slice(0, 10), release.date);
    const older = RELEASES[i + 1];
    if (older) {
      assert.ok(compareVersions(release.version, older.version) > 0, `${release.version} comes after ${older.version}`);
      assert.ok(release.date >= older.date, `${release.version} is dated before ${older.version}`);
    }
    assert.ok(release.changes.length, `${release.version} lists no changes`);
    for (const change of release.changes) {
      assert.ok(Object.hasOwn(KINDS, change.kind), `${change.name} has kind ${change.kind}`);
      assert.ok(change.name);
      assert.ok(change.text || !isBig(release), `${change.name} doesn't say what it does`);
    }
  });
  assert.ok(RELEASES.some((release) => release.version === BEFORE_NEWS));
});

test('versions compare as numbers, so 1.10.0 is newer than 1.9.0', () => {
  const releases = ['1.10.0', '1.9.1', '1.9.0'].map((version) => ({ version }));
  assert.deepEqual(since('1.9.0', releases).map((release) => release.version), ['1.10.0', '1.9.1']);
  assert.deepEqual(since('1.10.0', releases), []);
  assert.deepEqual(since('2.0.0', releases), []);
});

test("the summary names what's new before what got better or was fixed, and counts the rest", () => {
  const release = (...changes) => ({ changes: changes.map(([kind, name]) => ({ kind, name })) });
  assert.equal(summary([]), '');
  assert.equal(summary([release(['new', 'A'])]), 'A');
  assert.equal(summary([release(['fixed', 'A'], ['new', 'B'])]), 'B and A');
  assert.equal(summary([release(['better', 'A']), release(['new', 'B'], ['new', 'C'], ['new', 'D'])]), 'B, C, D and 1 more');
});

test('a release with the last number raised is a small one', () => {
  assert.deepEqual(['1.10.0', '1.10.1', '1.9.10', '2.0.0'].map((version) => isBig({ version })), [true, false, false, true]);
});
