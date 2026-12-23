const test = require('node:test');
const assert = require('node:assert/strict');
const stats = require('../js/stats.js');

let next = 0;
const record = (artist, fields = {}) => ({ id: `r${++next}`, artist, title: `Album ${next}`, year: null, format: 'LP', ...fields });
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const rows = (result) => result.groups.map((g) => [g.name, g.count, g.percent]);

test('genres: the top six in order of size, the rest folded into Other genres', () => {
  const records = [
    ...many(10, () => record('A', { genre: 'Rock' })),
    ...many(8, () => record('B', { genres: ['indie rock', 'pop'] })),
    ...many(7, () => record('C', { genre: 'Pop' })),
    ...many(6, () => record('D', { genre: 'Hip hop' })),
    ...many(5, () => record('E', { genre: 'Metal' })),
    ...many(5, () => record('F', { genre: 'Jazz' })),
    ...many(4, () => record('G', { genre: 'Electronic' })),
    ...many(3, () => record('H', { genre: 'Folk' })),
    ...many(2, () => record('I', { genre: 'Soul' })),
  ];
  const result = stats.group(records, 'genre');
  assert.equal(result.counted, 50);
  assert.deepEqual(rows(result), [
    ['Rock', 10, 20], ['Indie rock', 8, 16], ['Pop', 7, 14], ['Hip hop', 6, 12],
    ['Jazz', 5, 10], ['Metal', 5, 10], ['Other genres', 9, 18],
  ], 'ties go in alphabetical order');
  const other = result.groups.at(-1);
  assert.equal(other.other, true);
  assert.equal(other.size, 3);
  assert.equal(result.groups.reduce((sum, g) => sum + g.count, 0), 50);
  assert.ok(Math.abs(result.groups.reduce((sum, g) => sum + g.share, 0) - 1) < 1e-9);
});

test('genres use the genre the collection sorts by, ignoring case', () => {
  const result = stats.group([
    record('A', { genre: 'jazz' }),
    record('B', { genre: 'Jazz' }),
    record('C', { genres: ['jazz', 'soul'] }),
    record('D', { genre: 'Soul', genres: ['jazz'] }),
  ], 'genre');
  assert.deepEqual(rows(result), [['Jazz', 3, 75], ['Soul', 1, 25]]);
});

test('six groups or fewer are all shown, with no Other slice', () => {
  const result = stats.group(many(6, (i) => record(`Artist ${i}`)), 'artist');
  assert.equal(result.groups.length, 6);
  assert.ok(result.groups.every((g) => !g.other));
});

test('records with no genre are left out of the genre chart and listed apart', () => {
  const records = [record('A', { genre: 'Rock' }), record('B', { genre: 'Rock' }), record('C', { genre: 'Pop' }), record('D'), record('E', { genres: [] })];
  const result = stats.group(records, 'genre');
  assert.equal(result.counted, 3);
  assert.deepEqual(result.missing.map((r) => r.artist), ['D', 'E']);
  assert.deepEqual(rows(result), [['Rock', 2, 67], ['Pop', 1, 33]], 'shares are of the records with a genre');
  assert.ok(!result.groups.some((g) => /unknown/i.test(g.name)));
});

test('artists go together as the collection groups them, and the rest are everyone else', () => {
  const records = [
    ...many(5, () => record('The Beatles')),
    record('beatles'),
    ...many(4, () => record('Radiohead')),
    ...many(3, () => record('Hozier')),
    ...many(3, () => record('Bleachers')),
    ...many(2, () => record('Björk')),
    ...many(2, () => record('Metallica')),
    record('Weezer'),
    record('Portishead'),
  ];
  const result = stats.group(records, 'artist');
  assert.deepEqual(rows(result).map(([name, count]) => [name, count]), [
    ['The Beatles', 6], ['Radiohead', 4], ['Bleachers', 3], ['Hozier', 3], ['Björk', 2], ['Metallica', 2],
    ['Everyone else (2 artists)', 2],
  ]);
  assert.equal(result.missing.length, 0);
  assert.equal(stats.group([...many(7, (i) => record(`Artist ${i}`))], 'artist').groups.at(-1).name, 'Everyone else (1 artist)');
});

test('decades: the biggest first, the newer first in a tie, the smallest folded into Other decades, and no year left out', () => {
  const years = [2024, 2015, 2011, 2003, 1994, 1997, 1991, 1985, 1982, 1970, 1973, 1975, 1979, 1961, 1964, 1968, 1957, 1959];
  const records = [...years.map((year) => record('A', { year })), record('B'), record('C', { year: null })];
  const result = stats.group(records, 'decade');
  assert.equal(result.counted, 18);
  assert.equal(result.missing.length, 2);
  assert.deepEqual(rows(result), [
    ['1970s', 4, 22], ['1990s', 3, 17], ['1960s', 3, 17], ['2010s', 2, 11], ['1980s', 2, 11], ['1950s', 2, 11], ['Other decades', 2, 11],
  ], 'the 2020s and 2000s are folded, and the older 1950s are not');
  assert.equal(result.groups.at(-1).size, 2);
});

test('an empty collection has no groups', () => {
  for (const view of stats.VIEWS) {
    const result = stats.group([], view);
    assert.deepEqual(result, { view, counted: 0, missing: [], groups: [] });
  }
  const none = stats.group([record('A'), record('B')], 'genre');
  assert.equal(none.counted, 0);
  assert.equal(none.groups.length, 0);
  assert.equal(none.missing.length, 2);
});

test('a share too small to round up says <1%', () => {
  const records = [...many(299, () => record('A', { genre: 'Rock' })), record('B', { genre: 'Pop' })];
  const result = stats.group(records, 'genre');
  assert.equal(stats.percentText(result.groups[0]), '100%');
  assert.equal(stats.percentText(result.groups[1]), '<1%');
});

test('totals count records, artists and genres', () => {
  assert.deepEqual(stats.totals([
    record('The Beatles', { genre: 'Rock' }), record('Beatles', { genre: 'rock' }), record('Hozier', { genre: 'Soul' }), record('Weezer'),
  ]), { records: 4, artists: 3, genres: 2 });
});
