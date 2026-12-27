const test = require('node:test');
const assert = require('node:assert/strict');
const mb = require('../js/musicbrainz.js');

const { field, formatFromMedia, mediaLabel, creditName } = mb.internals;

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test('search fields escape Lucene syntax and neutralize operators', () => {
  assert.equal(field('artist', 'AC/DC'), '(artist:"AC/DC"^3 OR artist:(ac\\/dc))');
  assert.equal(field('releasegroup', 'Love AND Theft'), '(releasegroup:"Love AND Theft"^3 OR releasegroup:(love and theft))');
  assert.equal(field('releasegroup', 'Say "Hi"'), '(releasegroup:"Say \\"Hi\\""^3 OR releasegroup:(say \\"hi\\"))');
});

test('a half-typed last word also matches as a prefix', () => {
  assert.equal(field('artist', 'radioh', true), '(artist:"radioh"^3 OR artist:(radioh radioh*))');
  assert.equal(field('artist', 'ok co', true), '(artist:"ok co"^3 OR artist:(ok co))');
});

test('looksLikeBarcode tells barcodes from numeric titles', () => {
  assert.equal(mb.looksLikeBarcode('0 724352 775324'), true);
  assert.equal(mb.looksLikeBarcode('5099-9029-5562-0'), true);
  assert.equal(mb.looksLikeBarcode('1989'), false);
  assert.equal(mb.looksLikeBarcode('radiohead 2000'), false);
});

test('formatFromMedia maps MusicBrainz media to collection formats', () => {
  assert.equal(formatFromMedia(['12" Vinyl'], 'Album'), 'LP');
  assert.equal(formatFromMedia(['12" Vinyl', '12" Vinyl'], 'Album'), 'Double LP');
  assert.equal(formatFromMedia(['Vinyl', 'Vinyl', 'Vinyl'], 'Album'), 'Box set');
  assert.equal(formatFromMedia(['7" Vinyl'], 'Single'), '45');
  assert.equal(formatFromMedia(['10" Vinyl'], 'Album'), '10"');
  assert.equal(formatFromMedia(['12" Vinyl'], 'Single'), '12" single');
  assert.equal(formatFromMedia(['12" Vinyl'], 'EP'), 'EP');
  assert.equal(formatFromMedia(['CD', 'Enhanced CD'], 'Album'), 'Double CD');
  assert.equal(formatFromMedia(['Hybrid SACD'], 'Album'), 'CD');
  assert.equal(formatFromMedia(['CD'], 'Single'), 'CD single');
  assert.equal(formatFromMedia(['CD', 'CD', 'CD'], 'Album'), 'CD box set');
  assert.equal(formatFromMedia(['CD', 'DVD'], 'Album'), null);
  assert.equal(formatFromMedia(['Cassette'], 'Album'), 'Cassette');
  assert.equal(formatFromMedia(['Cassette', 'Cassette'], 'Album'), 'Double cassette');
  assert.equal(formatFromMedia(['Cassette'], 'Single'), 'Cassette single');
  assert.equal(formatFromMedia(['CD', 'Cassette'], 'Album'), null);
  assert.equal(formatFromMedia(['CD', '12" Vinyl'], 'Album'), null);
  assert.equal(formatFromMedia(['VinylDisc'], 'Album'), null);
  assert.equal(formatFromMedia(['Flexi-disc'], 'Single'), null);
  assert.equal(formatFromMedia([], 'Album'), null);
});

test('mediaLabel and creditName read like the sleeve', () => {
  assert.equal(mediaLabel(['12" Vinyl', '12" Vinyl', 'CD']), '2 x 12" Vinyl + CD');
  assert.equal(creditName([{ name: 'Simon', joinphrase: ' & ' }, { name: 'Garfunkel' }]), 'Simon & Garfunkel');
});

// A release as the release search returns it.
const pressing = (id, group, { title = group.title, note = '', status = 'Official', date = '', score = 100, formats = ['12" Vinyl'], artist = 'Radiohead' } = {}) => ({
  id, title, disambiguation: note, status, date, score,
  'release-group': { id: group.id, title: group.title, 'primary-type': group.type, 'secondary-types': group.secondary || [] },
  'artist-credit': [{ name: artist, artist: { id: 'a1', name: artist } }],
  media: formats.map((format) => ({ format })),
});

test('search looks for vinyl pressings and studio albums by title or artist name, and maps results', async (t) => {
  const calls = [];
  const okc = { id: 'rg1', title: 'OK Computer', type: 'Album' };
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(new URL(url));
    return jsonResponse({ releases: [pressing('r1', okc, { date: '1997-06-16' })] });
  });
  const { results } = await mb.search('radiohead ok comp');
  assert.equal(calls[0].pathname, '/ws/2/release');
  assert.equal(calls[0].searchParams.get('fmt'), 'json');
  assert.equal(calls[0].searchParams.get('query'),
    '((release:"radiohead ok comp"^3 OR release:(radiohead ok comp comp*))'
    + ' OR (artist:"radiohead ok comp"^3 OR artist:(radiohead ok comp comp*))'
    + ' OR ((release:(radiohead radiohead~1) OR artist:(radiohead radiohead~1) OR comment:(radiohead radiohead~1))'
    + ' AND (release:(ok) OR artist:(ok) OR comment:(ok))'
    + ' AND (release:(comp comp* comp~1) OR artist:(comp comp* comp~1) OR comment:(comp comp* comp~1)))^4)'
    + ' AND (format:(vinyl OR 12vinyl) OR primarytype:album)', 'LPs and 12" records (by default), plus studio albums');
  assert.deepEqual(results[0], {
    releaseGroupId: 'rg1',
    releaseId: null,
    title: 'OK Computer',
    deluxe: false,
    artist: 'Radiohead',
    artistId: 'a1',
    year: 1997,
    primaryType: 'Album',
    secondaryTypes: [],
    medium: 'vinyl',
    listed: true,
    formatHint: null,
    media: '',
  });
});

test('matches with every word rank first, allowing a typo and a half-typed last word', async (t) => {
  const queries = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    queries.push(new URL(url).searchParams.get('query'));
    return jsonResponse({ releases: [] });
  });
  await mb.search('dark side of the mo');
  assert.match(queries[0], /\(release:\(mo mo\*\) OR artist:\(mo mo\*\) OR comment:\(mo mo\*\)\)\)\^4\)/, 'a last word of 2 letters is a prefix too');
  assert.match(queries[0], /\(release:\(dark dark~1\) OR artist:\(dark dark~1\) OR comment:\(dark dark~1\)\)/, 'one typo allowed');
  assert.match(queries[0], /\(release:\(of\) OR artist:\(of\) OR comment:\(of\)\)/, 'short words must match as typed');
  await mb.search('ac/dc back');
  assert.match(queries[1], /\(release:\(ac\\\/dc\) OR artist:\(ac\\\/dc\) OR comment:\(ac\\\/dc\)\)/, 'no typo allowance for words with punctuation');
});

test('an album with many pressings outranks a lone pressing that matches slightly better', async (t) => {
  const tribute = { id: 'tribute', title: 'Rumours', type: 'Album' };
  const rumours = { id: 'rumours', title: 'Rumours', type: 'Album' };
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({
    releases: [
      pressing('r1', tribute, { score: 100, artist: 'The Rumours' }),
      pressing('r2', rumours, { score: 97, artist: 'Fleetwood Mac' }),
      pressing('r3', rumours, { score: 97, artist: 'Fleetwood Mac' }),
      pressing('r4', rumours, { score: 97, artist: 'Fleetwood Mac', formats: ['CD'] }), // CDs count as pressings too
    ],
  }));
  const { results } = await mb.search('rumours');
  assert.deepEqual(results.map((r) => r.artist), ['Fleetwood Mac', 'The Rumours']);
});

test('search names the artist whose name was typed, from the pressings it found', async (t) => {
  const credited = (release, name, id, as = name) => ({ ...release, 'artist-credit': [{ name: as, artist: { id, name } }] });
  const album = (id, title) => ({ id, title, type: 'Album' });
  let releases = [];
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({ releases }));

  releases = [
    credited(pressing('r1', album('tribute', 'Radiohead')), 'Cage', 'a-cage'),
    credited(pressing('r2', album('vs', 'Greenhouse Effect vs. Radiohead')), 'Greenhouse Effect vs. Radiohead', 'a-vs'),
    credited(pressing('r3', album('okc', 'OK Computer')), 'Radiohead', 'a-rh'),
  ];
  assert.deepEqual((await mb.search('radiohead')).artist, { id: 'a-rh', name: 'Radiohead' }, 'the whole text');
  assert.deepEqual((await mb.search('radiohead kid')).artist, { id: 'a-rh', name: 'Radiohead' }, 'the words at the start');
  assert.deepEqual((await mb.search('radiohed ok computer')).artist, { id: 'a-rh', name: 'Radiohead' }, 'one typo');
  assert.equal((await mb.search('ok computer')).artist, null, 'nobody is called OK Computer');

  releases = [
    credited(pressing('r1', album('low-band', 'Things We Lost in the Fire')), 'Low', 'a-low'),
    ...['r2', 'r3'].map((id) => credited(pressing(id, album('toner', 'Toner Low')), 'Toner Low', 'a-toner')),
    ...['r4', 'r5', 'r6'].map((id) => credited(pressing(id, album('low-bowie', 'Low')), 'David Bowie', 'a-bowie')),
    credited(pressing('r7', album('glass', '"Low" Symphony')), 'Philip Glass', 'a-glass'),
  ];
  assert.deepEqual((await mb.search('bowie low')).artist, { id: 'a-bowie', name: 'David Bowie' }, 'a surname, and the most pressings wins');
  assert.deepEqual((await mb.search('low')).artist, { id: 'a-low', name: 'Low' }, '"Toner Low" does not match "low"');

  releases = [credited(pressing('r1', album('soul', 'Soul Mining')), 'The The', 'a-thethe', 'THE THE')];
  assert.deepEqual((await mb.search('the the soul mining')).artist, { id: 'a-thethe', name: 'The The' }, 'the credited name counts too');

  // The row shows the name that matched: the artist's own when it did, or else the credited one
  const goblins = album('goblins', '虹伝説 THE RAINBOW GOBLINS');
  releases = [
    ...['r1', 'r2'].map((id) => credited(pressing(id, goblins), '高中正義', 'a-takanaka', 'Masayoshi Takanaka')),
    credited(pressing('r3', goblins), '高中正義', 'a-takanaka'),
  ];
  assert.deepEqual((await mb.search('takanaka rainbow goblins')).artist, { id: 'a-takanaka', name: 'Masayoshi Takanaka' }, 'the credited name, with the artist\'s own id');
  assert.deepEqual((await mb.search('高中正義')).artist, { id: 'a-takanaka', name: '高中正義' });
  releases = [credited(pressing('r1', album('monster', 'Monster Movie')), 'Can', 'a-can', 'CAN')];
  assert.deepEqual((await mb.search('can')).artist, { id: 'a-can', name: 'Can' }, 'the artist\'s own name when it matched');
  assert.equal((await mb.search('0 724352 775324')).artist, null, 'a barcode names no artist');
});

test('search shows each vinyl album or single once, and leaves out what never came out on vinyl', async (t) => {
  const okc = { id: 'okc', title: 'OK Computer', type: 'Album' };
  const creep = { id: 'creep', title: 'Creep', type: 'Single' };
  const sampler = { id: 'sampler', title: 'Promo Sampler', type: 'EP' };
  const bends = { id: 'bends', title: 'The Bends', type: 'Album' };
  const pablo = { id: 'pablo', title: 'Pablo Honey', type: 'Album' };
  const live = { id: 'live', title: 'I Might Be Wrong', type: 'Album', secondary: ['Live'] };
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({
    releases: [
      pressing('r1', okc, { date: '2008-08-19', score: 90 }),
      pressing('r2', okc, { date: '1997-06-16', score: 100 }), // the earliest pressing gives the year
      pressing('r3', creep, { date: '1992-09-21', formats: ['7" Vinyl'], score: 95 }),
      pressing('r4', sampler, { formats: ['CD'] }), // matched, but it's a CD
      pressing('r5', sampler, { status: 'Bootleg' }), // bootleg vinyl doesn't count
      pressing('r6', bends, { note: 'collector’s deluxe edition', date: '2009-03-24', score: 80 }),
      pressing('r7', bends, { date: '1995-03-13', score: 70 }),
      // Pablo Honey is a studio album with no vinyl in MusicBrainz: it still shows, unconfirmed,
      // dated by its earliest release. Its digital-only deluxe edition doesn't.
      pressing('r8', pablo, { date: '1993-02-22', formats: ['CD'], score: 60 }),
      pressing('r9', pablo, { date: '2009-08-31', formats: ['Digital Media'], note: 'deluxe edition', score: 60 }),
      pressing('r10', live, { formats: ['CD'], score: 60 }), // a live album without vinyl doesn't show
    ],
  }));
  const { results } = await mb.search('radiohead');
  assert.deepEqual(results.map((r) => [r.title, r.year, r.listed]), [
    ['OK Computer', 1997, true],
    ['The Bends (Deluxe Edition)', 2009, true],
    ['The Bends', 1995, true],
    ['Pablo Honey', 1993, false],
  ], 'Creep only came out on 45, so it is left out');

  // With 45s and 10" records turned on, the search asks for them and Creep shows up
  const calls = [];
  const fetchMock = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(new URL(url));
    return fetchMock(url);
  });
  const withSmall = await mb.search('radiohead', undefined, { small: true });
  assert.match(calls[0].searchParams.get('query'), /AND \(format:\(vinyl OR 12vinyl OR 7vinyl OR 10vinyl\) OR primarytype:album\)$/);
  assert.deepEqual(withSmall.results.map((r) => r.title), ['OK Computer', 'Creep', 'The Bends (Deluxe Edition)', 'The Bends', 'Pablo Honey']);
});

test('equal scores put plain albums first, then EPs and singles, oldest first', async (t) => {
  const group = (id, type, secondary) => ({ id, title: id, type, secondary });
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({
    releases: [
      pressing('r1', group('single', 'Single'), { date: '1992' }),
      pressing('r2', group('live', 'Album', ['Live']), { date: '1994' }),
      pressing('r3', group('later-album', 'Album'), { date: '2000' }),
      pressing('r4', group('ep', 'EP'), { date: '1993' }),
      pressing('r5', group('early-album', 'Album'), { date: '1993' }),
      pressing('r6', group('weaker-match', 'Album'), { date: '1990', score: 80 }),
    ],
  }));
  const { results } = await mb.search('radiohead');
  assert.deepEqual(results.map((r) => r.releaseGroupId), ['early-album', 'later-album', 'ep', 'single', 'live', 'weaker-match']);
});

test('a barcode in the search box looks up vinyl pressings only', async (t) => {
  const calls = [];
  const release = (id, note, ...formats) => ({ id, title: 'Pinkerton', disambiguation: note, 'release-group': { id: 'g1' }, media: formats.map((format) => ({ format })) });
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(new URL(url));
    return jsonResponse({
      releases: [
        release('r1', 'deluxe edition', '12" Vinyl'),
        release('r2', 'Japan', 'CD'),
        release('r3', '', 'Cassette'),
        release('r4', 'bundle', 'CD', '12" Vinyl'),
        release('r5', 'single', '7" Vinyl'),
        release('r6', '', 'DVD'),
      ],
    });
  });
  const { results, hiddenOther, hiddenSmall } = await mb.search('0 724352 775324');
  assert.equal(calls[0].pathname, '/ws/2/release');
  assert.equal(calls[0].searchParams.get('query'), 'barcode:0724352775324');
  assert.deepEqual(results.map((r) => r.releaseId), ['r1', 'r4'], 'the CD and the cassette are left out');
  assert.equal(hiddenOther, 1);
  assert.equal(hiddenSmall, 1, 'the 45 is left out unless 45s and 10" records are on');
  assert.deepEqual(results.map((r) => r.title), ['Pinkerton (deluxe edition)', 'Pinkerton'], 'only deluxe notes go in the title');
  const cds = await mb.search('0 724352 775324', undefined, { medium: 'cd' });
  assert.deepEqual(cds.results.map((r) => [r.releaseId, r.medium, r.formatHint]), [['r2', 'cd', 'CD']], 'an LP with a CD in the sleeve is vinyl');
});

test('a barcode that is only on another medium comes back as that', async (t) => {
  let formats;
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({
    releases: [{ id: 'r1', title: 'Pinkerton', 'release-group': { id: 'g1', 'primary-type': 'Album' }, media: formats.map((format) => ({ format })) }],
  }));
  const find = async (medium, ...media) => {
    formats = media;
    const out = await mb.search('0724352775324', undefined, { medium });
    return [...out.results.map((r) => [r.medium, r.formatHint]), out.hiddenOther];
  };
  assert.deepEqual(await find('vinyl', 'SHM-CD', 'CD'), [['cd', 'Double CD'], 0]);
  assert.deepEqual(await find('cd', '7" Vinyl'), [['vinyl', '45'], 0]);
  assert.deepEqual(await find('cd', 'Cassette'), [['cassette', 'Cassette'], 0]);
  assert.deepEqual(await find('cassette', 'CD'), [['cd', 'CD'], 0]);
  assert.deepEqual(await find('cassette', 'CD', 'Cassette'), [['cd', null], 0], 'a CD with a tape is a CD');
  assert.deepEqual(await find('vinyl', 'VCD'), [1], 'a video CD is not a CD');
});

test('search on CD looks up CD releases, and gives the year the album first came out', async (t) => {
  const calls = [];
  const group = (id, title, secondary = []) => ({ id, title, 'primary-type': 'Album', 'secondary-types': secondary });
  const release = (id, of, date, format) => ({ id, status: 'Official', score: 100, title: of.title, date, 'release-group': of, 'artist-credit': [{ name: 'Steely Dan', artist: { id: 'sd', name: 'Steely Dan' } }], media: [{ format }] });
  const [aja, only, live] = [group('aja', 'Aja'), group('only', 'Vinyl Only'), group('live', 'Live', ['Live'])];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(new URL(url));
    return jsonResponse({ releases: [release('r1', aja, '1977', '12" Vinyl'), release('r2', aja, '1984', 'CD'), release('r3', only, '1975', '12" Vinyl'), release('r4', live, '1995', '12" Vinyl')] });
  });
  const { results } = await mb.search('steely dan', undefined, { medium: 'cd' });
  assert.match(calls[0].searchParams.get('query'), /AND \(format:\(cd OR [a-z0-9 OR]*sacd[a-z0-9 OR]*\) OR primarytype:album OR primarytype:ep\^0\)$/);
  assert.deepEqual(results.map((r) => [r.title, r.year, r.medium, r.listed]), [['Aja', 1977, 'cd', true], ['Vinyl Only', 1975, 'cd', false]],
    'a studio album shows unconfirmed, and a live album needs a CD');
});

test('search on CD also shows soundtracks, EPs and mixtapes that only came out as downloads', async (t) => {
  const download = (id, title, extra = {}, group = {}) => pressing(id, { id, title, type: 'Album', ...group }, { formats: ['Digital Media'], artist: 'Lena', ...extra });
  const soundtrack = { secondary: ['Soundtrack'] };
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({
    releases: [
      download('fan', 'Skylark Fan Collab', { score: 100, artist: 'Skylark Fan Collab' }, soundtrack),
      pressing('singer', { id: 'singer', title: 'Skylark', type: 'Album' }, { formats: ['CD'], score: 80, artist: 'Skylark' }),
      pressing('loose', { id: 'loose', title: 'Songs of Skylark', type: 'Album' }, { formats: ['CD'], score: 60, artist: 'Someone' }),
      download('ost', 'Skylark: Original Soundtrack', { score: 66 }, soundtrack),
      download('ep', 'Skylark EP', { score: 70 }, { type: 'EP' }),
      download('mixtape', 'Skylark Tape', { score: 70 }, { secondary: ['Mixtape/Street'] }),
      download('remix', 'Skylark Remixes', {}, { secondary: ['Soundtrack', 'Remix'] }),
      download('live', 'Skylark Live', {}, { secondary: ['Live'] }),
      download('best', 'Best of Skylark', {}, { secondary: ['Compilation'] }),
      download('single', 'Skylark', {}, { type: 'Single' }),
      download('bootleg', 'Skylark Bootleg', { status: 'Bootleg' }, soundtrack),
      download('deluxe', 'Skylark Songs', { note: 'deluxe edition' }, soundtrack),
      download('unrelated', 'Tron: Original Soundtrack', {}, soundtrack),
    ],
  }));
  const ids = async (text, options) => (await mb.search(text, undefined, options)).results.map((r) => r.releaseGroupId);
  assert.deepEqual(await ids('skylark', { medium: 'cd' }), ['singer', 'ost', 'loose', 'fan', 'ep', 'mixtape'],
    'the soundtrack comes right after the CD with the same name, and the rest below CDs that match as well');
  assert.deepEqual((await mb.search('skylark', undefined, { medium: 'cd' })).results.map((r) => r.listed), [true, false, true, false, false, false]);
  assert.deepEqual(await ids('skylark'), ['singer', 'loose'], 'vinyl still shows only studio albums without a pressing');
});

test('a soundtrack comes first when one is asked for, and below a well-known album with the same title when not', async (t) => {
  const famous = { id: 'famous', title: 'Skylark', type: 'Album' };
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({
    releases: [
      pressing('fan', { id: 'fan', title: 'Skylark Collab OST', type: 'Album', secondary: ['Soundtrack'] }, { formats: ['Digital Media'], score: 100 }),
      pressing('ost', { id: 'ost', title: 'Skylark: Original Soundtrack', type: 'Album', secondary: ['Soundtrack'] }, { formats: ['CD'], score: 90 }),
      ...[1, 2, 3].map((n) => pressing(`famous${n}`, famous, { formats: ['CD'], score: 50 })),
    ],
  }));
  const ids = async (text) => (await mb.search(text, undefined, { medium: 'cd' })).results.map((r) => r.releaseGroupId);
  assert.deepEqual(await ids('skylark ost'), ['ost', 'fan', 'famous']);
  assert.deepEqual(await ids('skylark'), ['famous', 'ost', 'fan']);

  t.mock.method(globalThis, 'fetch', async () => jsonResponse({ releases: [{ ...pressing('r1', famous), 'artist-credit': [{ name: 'OST', artist: { id: 'ost', name: 'OST' } }] }] }));
  assert.equal((await mb.search('skylark ost', undefined, { medium: 'cd' })).artist, null, '"ost" is not an artist here');
});

test('a search on CD finds a soundtrack by name, whatever word for soundtrack was typed', async (t) => {
  const queries = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    queries.push(new URL(url).searchParams.get('query'));
    return jsonResponse({ releases: [] });
  });
  const byName = /OR \(secondarytype:soundtrack\^0 AND release:\(sky lark lark\*\) AND \(\(release:\(sky\) OR artist:\(sky\)\) AND /;
  for (const text of ['sky lark soundtrack', 'sky lark OST', 'sky lark original soundtrack', 'sky lark (Original Game Soundtrack)']) {
    await mb.search(text, undefined, { medium: 'cd' });
    assert.match(queries.at(-1), byName, text);
  }
  await mb.search('sky lark', undefined, { medium: 'cd' });
  assert.match(queries.at(-1), byName, 'and with none');
  await mb.search('soundtrack', undefined, { medium: 'cd' });
  assert.doesNotMatch(queries.at(-1), /secondarytype/);
  await mb.search('sky lark ost');
  assert.doesNotMatch(queries.at(-1), /secondarytype|primarytype:ep/, 'the search for vinyl is as it was');
  assert.equal(queries.length, 7, 'one request each');
});

test('a cancelled search never reaches MusicBrainz', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => jsonResponse({ 'release-groups': [] }));
  const controller = new AbortController();
  const pending = mb.search('radiohead', controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(fetchMock.mock.callCount(), 0);
});

// The one-request-a-second queue's pauses end straight away, so these tests don't take half a minute.
function skipTheWait(t) {
  const waits = [];
  t.mock.method(globalThis, 'setTimeout', (callback, ms) => {
    waits.push(ms);
    callback();
    return 0;
  });
  return waits;
}

const MIN_GAP_MS = 1100;
const retryWaits = (waits) => waits.filter((ms) => ms > MIN_GAP_MS).map((ms) => ms / 1000);

// A release group, and a release as the release browse returns it with inc=media+release-groups.
const albumGroup = (id, { title = `Title ${id.slice(1)}`, type = 'Album', secondary = [], date = '2000' } = {}) => ({
  id, title, 'primary-type': type, 'secondary-types': secondary, 'first-release-date': date,
});
const browsed = (id, group, { status = 'Official', title = group.title, note = '', date = '' } = {}, ...formats) => ({
  id, status, title, disambiguation: note, date, 'release-group': group, media: formats.map((format) => ({ format })),
});

/*
 * Answers like MusicBrainz: the studio album search, the release group browse and the release
 * browse, which pages in a fixed order and keeps only the statuses asked for. Searching for
 * releases returns results that tie on score in a new order every time, as the real one does, and
 * at most 500 of them. pageSize makes the browse return fewer than asked, to show paging by count.
 */
function fakeDiscographyServer({ groups, studio = groups.filter((g) => g['primary-type'] === 'Album' && !g['secondary-types'].length), releases, pageSize = 100 }) {
  const calls = [];
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const fetch = async (url) => {
    const u = new URL(url);
    calls.push(u);
    const params = u.searchParams;
    const offset = Number(params.get('offset') || 0);
    const limit = Math.min(Number(params.get('limit') || 25), pageSize);
    if (u.pathname === '/ws/2/release-group' && params.get('artist')) {
      return jsonResponse({ 'release-group-count': groups.length, 'release-groups': groups.slice(offset, offset + limit) });
    }
    if (u.pathname === '/ws/2/release-group') {
      return jsonResponse({ count: studio.length, 'release-groups': studio.slice(0, Number(params.get('limit'))) });
    }
    if (params.get('artist')) {
      const statuses = (params.get('status') || '').split('|');
      const kept = releases.filter((r) => !params.get('status') || statuses.includes((r.status || '').toLowerCase()));
      return jsonResponse({ 'release-count': kept.length, releases: kept.slice(offset, offset + limit) });
    }
    if (offset + limit > 500) return jsonResponse({ error: `Must retrieve at most 500 search results, not ${offset + limit}.` }, 400);
    const query = params.get('query');
    const found = releases.filter((r) => (query.includes('format:') ? formatsOfFake(r).some((f) => /Vinyl$/.test(f)) : /deluxe|expanded/i.test(`${r.title} ${r.disambiguation}`)));
    const shuffled = found.map((r) => [random(), r]).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
    return jsonResponse({ count: found.length, releases: shuffled.slice(offset, offset + limit) });
  };
  return { calls, fetch };
}
const formatsOfFake = (release) => (release.media || []).map((m) => m.format);

test('getDiscography shows studio albums first, then marks vinyl and finds deluxe editions in the browsed releases', async (t) => {
  const g = Array.from({ length: 10 }, (_, i) => albumGroup(`g${i}`, i === 6 ? { title: 'Title 6 (Deluxe Edition)' } : i === 1 ? { secondary: ['Live'] } : {}));
  const releases = [
    browsed('r1', g[0], {}, '12" Vinyl', '12" Vinyl'),
    browsed('r2', g[0], {}, '7" Vinyl'),
    browsed('r3', g[1], { status: 'Bootleg' }, '12" Vinyl'), // bootlegs don't count
    browsed('r4', g[2], {}, 'CD'),
    browsed('r5', g[3], {}, 'Flexi-disc'), // flexi-discs don't count
    browsed('r6', g[4], {}, 'VinylDisc'), // a CD/vinyl hybrid isn't a vinyl pressing
    browsed('r7', g[5], { status: 'Promotion' }, 'CD', 'Vinyl'),
    browsed('r8', g[6], {}, '12" Vinyl'), // an album that is itself a deluxe edition
    browsed('r9', g[7], { note: 'deluxe edition', date: '2010-11-02' }, '12" Vinyl'), // only the deluxe is on vinyl
    browsed('r10', g[7], { note: '2010 Deluxe Edition', date: '2010-11-01' }, 'CD', 'CD'),
    browsed('r11', g[8], { title: 'Title 8 (Expanded Edition)', date: '2004' }, 'CD'),
    browsed('r12', g[8], {}, '10" Vinyl'), // only on a 10"
    browsed('r13', g[9], { status: 'Bootleg', note: 'deluxe' }, '12" Vinyl'),
    browsed('r14', g[9], { status: null }, '12" Vinyl'), // no status in MusicBrainz: doesn't count
  ];
  const fake = fakeDiscographyServer({ groups: g, releases, pageSize: 5 });
  t.mock.method(globalThis, 'fetch', fake.fetch);
  skipTheWait(t);
  const progress = [];
  const result = await mb.getDiscography('a1', (p) => progress.push(p));

  assert.deepEqual(fake.calls.map((u) => `${u.pathname}@${u.searchParams.get('offset') || 0}`),
    ['/ws/2/release-group@0', '/ws/2/release@0', '/ws/2/release@5', '/ws/2/release@10']);
  assert.equal(fake.calls[0].searchParams.get('query'), 'arid:"a1" AND primarytype:album AND NOT secondarytype:[* TO *]');
  const browse = fake.calls[1].searchParams;
  assert.deepEqual([browse.get('artist'), browse.get('type'), browse.get('status'), browse.get('inc')],
    ['a1', 'album|ep|single', 'official|promotion', 'media+release-groups'], 'every size, so the 45s and 10" setting needs no reload');

  assert.deepEqual(progress.map(({ step, loaded, total }) => [step, loaded, total]),
    [['studio', 9, 9], ['releases', 5, 11], ['releases', 10, 11], ['releases', 11, 11]]);
  const first = progress[0].discography;
  assert.deepEqual(first.groups.map((group) => group.id), ['g0', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9'], 'the studio albums, before any vinyl is known');
  assert.ok(first.groups.every((group) => !group.vinyl && !group.small && !group.deluxe));

  const byId = new Map(result.groups.map((group) => [group.id, group]));
  const flags = (key) => ['g0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9'].map((id) => Boolean(byId.get(id) && byId.get(id)[key]));
  assert.deepEqual(flags('vinyl'), [true, false, false, false, false, true, true, false, false, false], 'LP or 12" pressings');
  assert.deepEqual(flags('small'), [true, false, false, false, false, false, false, false, true, false], '45 or 10" pressings');
  assert.deepEqual(flags('cd'), [false, false, true, false, false, false, false, false, false, false], 'CDs, from the same browse');
  assert.equal(byId.has('g1'), false, 'a group with only bootlegs waits for Vinyl only to be turned off');
  assert.deepEqual(byId.get('g7').deluxe, { title: 'Title 7 (Deluxe Edition)', date: '2010-11-01', vinyl: true, small: false, cd: true, cassette: false, releaseIds: ['r9', 'r10'] });
  assert.deepEqual(byId.get('g8').deluxe, { title: 'Title 8 (Expanded Edition)', date: '2004', vinyl: false, small: false, cd: true, cassette: false, releaseIds: ['r11'] });
  assert.equal(byId.get('g6').deluxe, null, 'an album that is already a deluxe edition gets no second deluxe line');
  assert.equal(byId.get('g9').deluxe, null, 'bootleg deluxe editions do not count');
  assert.deepEqual([result.total, result.truncated, result.releasesComplete, result.allGroups], [9, false, true, false]);
});

// Searching for vinyl and paging through the results used to lose about a fifth of the pressings,
// because MusicBrainz returns results that tie on score in a different order on every page.
test('getDiscography finds every pressing, though search results come back in a new order each time', async (t) => {
  const groups = Array.from({ length: 300 }, (_, i) => albumGroup(`g${i}`, { type: 'Single' }));
  const releases = groups.map((group, i) => browsed(`r${i}`, group, {}, '12" Vinyl'));
  const fake = fakeDiscographyServer({ groups, releases, studio: [] });
  t.mock.method(globalThis, 'fetch', fake.fetch);
  skipTheWait(t);
  const result = await mb.getDiscography('a1');
  assert.equal(result.groups.filter((group) => group.vinyl).length, 300, 'every single has its pressing');
});

test('an artist with more studio albums than one search page holds gets every group browsed first', async (t) => {
  const groups = Array.from({ length: 150 }, (_, i) => albumGroup(`g${i}`));
  const releases = [browsed('r1', groups[149], {}, '12" Vinyl')];
  const fake = fakeDiscographyServer({ groups, releases });
  t.mock.method(globalThis, 'fetch', fake.fetch);
  skipTheWait(t);
  const progress = [];
  const result = await mb.getDiscography('a1', (p) => progress.push([p.step, p.loaded, p.total]));
  assert.deepEqual(fake.calls.map((u) => `${u.pathname}@${u.searchParams.get('offset') || 0}`),
    ['/ws/2/release-group@0', '/ws/2/release-group@0', '/ws/2/release-group@100', '/ws/2/release@0']);
  assert.deepEqual(progress, [['groups', 100, 150], ['groups', 150, 150], ['releases', 1, 1]]);
  assert.equal(result.groups.length, 150);
  assert.equal(result.groups[149].vinyl, true);
  assert.deepEqual([result.total, result.truncated, result.allGroups], [150, false, true]);
});

test('addAllReleaseGroups adds the groups with no official release and keeps what was found', async (t) => {
  const groups = [albumGroup('g0'), albumGroup('g1', { secondary: ['Live'] }), albumGroup('g2', { type: 'Single' })];
  const fake = fakeDiscographyServer({ groups, releases: [] });
  t.mock.method(globalThis, 'fetch', fake.fetch);
  skipTheWait(t);
  const before = { groups: [{ id: 'g0', title: 'Title 0', vinyl: true, small: false, deluxe: null }], total: 1, truncated: false, releasesComplete: true, allGroups: false };
  const progress = [];
  const after = await mb.addAllReleaseGroups(before, 'a1', (p) => progress.push(p));
  assert.deepEqual(after.groups.map((group) => [group.id, group.vinyl]), [['g0', true], ['g1', false], ['g2', false]]);
  assert.deepEqual([after.total, after.truncated, after.releasesComplete, after.allGroups], [3, false, true, true]);
  assert.deepEqual(progress, [{ step: 'groups', loaded: 3, total: 3 }]);
  assert.equal(before.groups.length, 1, 'the discography passed in is left as it was');
});

test('a discography load that is cancelled stops asking MusicBrainz', async (t) => {
  const groups = [albumGroup('g0')];
  const fake = fakeDiscographyServer({ groups, releases: [browsed('r1', groups[0], {}, '12" Vinyl')] });
  t.mock.method(globalThis, 'fetch', fake.fetch);
  skipTheWait(t);
  const controller = new AbortController();
  const pending = mb.getDiscography('a1', ({ step }) => step === 'studio' && controller.abort(), { signal: controller.signal });
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(fake.calls.length, 1, 'the release browse never went out');
});

test('a burst of 503s is waited out, longer each time', async (t) => {
  const answers = [503, 503, 503, 503, 200];
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => jsonResponse({ artists: [{ id: 'low' }] }, answers.shift()));
  const waits = skipTheWait(t);
  const found = await mb.searchArtists('Low');
  assert.equal(found[0].id, 'low');
  assert.equal(fetchMock.mock.callCount(), 5);
  assert.deepEqual(retryWaits(waits), [2, 4, 8, 16]);
});

test('a dropped connection is tried again, including one cut off partway through the response', async (t) => {
  const answers = [
    () => { throw new TypeError('Failed to fetch'); },
    () => ({ ...jsonResponse({}), json: async () => { throw new TypeError('terminated'); } }),
    () => jsonResponse({ artists: [{ id: 'low' }] }),
  ];
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => answers.shift()());
  const waits = skipTheWait(t);
  const found = await mb.searchArtists('Low');
  assert.equal(found[0].id, 'low');
  assert.equal(fetchMock.mock.callCount(), 3);
  assert.deepEqual(retryWaits(waits), [2, 4]);
});

test('a long discography load rides out 503s and dropped connections', async (t) => {
  const groups = Array.from({ length: 250 }, (_, i) => albumGroup(`g${i}`, { type: 'Single' }));
  const fake = fakeDiscographyServer({ groups, releases: groups.map((group, i) => browsed(`r${i}`, group, {}, '7" Vinyl')), studio: [] });
  let call = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    call += 1;
    if ([2, 3, 4].includes(call)) return jsonResponse({}, 503);
    if (call === 6) throw new TypeError('Failed to fetch');
    return fake.fetch(url);
  });
  const waits = skipTheWait(t);
  const result = await mb.getDiscography('a1');
  assert.equal(result.groups.filter((group) => group.small).length, 250);
  assert.equal(result.releasesComplete, true);
  assert.deepEqual(retryWaits(waits), [2, 4, 8, 2]);
});

test('network errors that never stop give up after 5 attempts and about 30 seconds', async (t) => {
  const waits = skipTheWait(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(mb.searchArtists('Low'), /Couldn't reach MusicBrainz/);
  assert.equal(fetchMock.mock.callCount(), 5);
  assert.deepEqual(retryWaits(waits), [2, 4, 8, 16]);
});

test('503s that never stop give up after 5 attempts and say MusicBrainz is busy', async (t) => {
  skipTheWait(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => jsonResponse({}, 503));
  await assert.rejects(mb.searchArtists('Low'), /MusicBrainz is busy/);
  assert.equal(fetchMock.mock.callCount(), 5);
});

test('an error other than 503 is not tried again', async (t) => {
  skipTheWait(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => jsonResponse({}, 400));
  await assert.rejects(mb.searchArtists('Low'), /error \(400\)/);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('on a device that says it is offline, a network error gives up after the first wait', async (t) => {
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
  t.after(() => delete navigator.onLine);
  const waits = skipTheWait(t);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(mb.searchArtists('Low'), /Couldn't reach MusicBrainz/);
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.deepEqual(retryWaits(waits), [2]);
});

test('a search cancelled while it waits to try again stops at once', async (t) => {
  const controller = new AbortController();
  let answeredAt = 0;
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    answeredAt = Date.now();
    setTimeout(() => controller.abort(), 50);
    return jsonResponse({}, 503);
  });
  await assert.rejects(mb.search('radiohead', controller.signal), { name: 'AbortError' });
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.ok(Date.now() - answeredAt < 1000, 'it does not sit out the 2-second wait');
});

test('a search cancelled while another request waits to try again stops at once', async (t) => {
  const answers = [503, 200];
  let busy;
  const answeredBusy = new Promise((resolve) => { busy = resolve; });
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!new URL(url).pathname.endsWith('/artist')) return jsonResponse({ 'release-groups': [] });
    const status = answers.shift();
    if (status === 503) setTimeout(busy, 50);
    return jsonResponse({ artists: [] }, status);
  });
  const backingOff = mb.searchArtists('Low');
  await answeredBusy;
  const controller = new AbortController();
  const startedAt = Date.now();
  const pending = mb.search('radiohead', controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  const took = Date.now() - startedAt;
  await backingOff;
  assert.ok(took < 500, 'it does not wait for the other request to try again');
});

test('searchAlbumCandidates searches by artist and title, then by alias when the name finds nothing', async (t) => {
  const calls = [];
  const group = { id: 'rg9', title: 'SEYCHELLES', 'primary-type': 'Album', 'first-release-date': '1976-07-25', 'artist-credit': [{ name: '高中正義', artist: { id: 'mt' } }] };
  t.mock.method(globalThis, 'fetch', async (url) => {
    const parsed = new URL(url);
    calls.push(parsed);
    if (parsed.pathname.endsWith('/artist')) return jsonResponse({ artists: [{ id: 'mt', score: 100 }, { id: 'other', score: 40 }] });
    const query = parsed.searchParams.get('query');
    return jsonResponse({ 'release-groups': query.startsWith('arid:') ? [group] : [] });
  });
  const found = await mb.searchAlbumCandidates('Masayoshi Takanaka', 'Seychelles');
  assert.equal(calls[0].searchParams.get('query'),
    '(artist:"Masayoshi Takanaka"^3 OR artist:(masayoshi~ takanaka~))'
    + ' AND ((releasegroup:"Seychelles"^3 OR releasegroup:(seychelles~)) OR (alias:"Seychelles"^3 OR alias:(seychelles~)))');
  assert.equal(calls[1].searchParams.get('query'), 'alias:"Masayoshi Takanaka" OR artist:"Masayoshi Takanaka"');
  assert.match(calls[2].searchParams.get('query'), /^arid:\("mt"\) AND /, 'only artists that clearly match');
  assert.deepEqual(found, [{
    releaseGroupId: 'rg9', title: 'SEYCHELLES', artist: '高中正義', artistId: 'mt', year: 1976, primaryType: 'Album', secondaryTypes: [], artistFound: true,
  }]);
});

test('getPressings lists an album\'s vinyl pressings, 100 releases at a time, with their labels and disc photos', async (t) => {
  const release = (id, format, extra = {}) => ({
    id, title: 'Kind of Blue', status: 'Official', date: '1959-08-17', country: 'US', media: [{ format }], disambiguation: '', annotation: '',
    'label-info': [{ 'catalog-number': 'CL 1355', label: { name: 'Columbia' } }], 'cover-art-archive': { count: 2, front: true, back: true }, ...extra,
  });
  const releases = [
    release('lp', '12" Vinyl', { 'cover-art-archive': { count: 5, front: true, back: true } }),
    release('cd', 'CD'),
    ...Array.from({ length: 120 }, (_, i) => release(`r${i}`, i % 2 ? 'CD' : 'Vinyl', {
      disambiguation: i === 4 ? 'blue marbled' : '',
      'label-info': [{ 'catalog-number': 'KLP-893', label: { name: 'Columbia' } }, { 'catalog-number': 'KLP 893', label: { name: 'Legacy' } }, { 'catalog-number': 'KLP893', label: { name: 'Columbia' } }],
    })),
    release('pseudo', '12" Vinyl', { status: 'Pseudo-Release' }),
  ];
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = new URL(url);
    calls.push(u);
    const offset = Number(u.searchParams.get('offset'));
    return jsonResponse({ 'release-count': releases.length, releases: releases.slice(offset, offset + 100) });
  });
  const pages = [];
  const found = await mb.getPressings('rg-kob', (items, progress) => pages.push([items.length, progress]));
  assert.equal(calls.length, 2);
  assert.equal(calls[0].searchParams.get('release-group'), 'rg-kob');
  assert.equal(calls[0].searchParams.get('inc'), 'media+annotation+labels');
  assert.deepEqual(pages.map(([, p]) => p), [{ loaded: 100, total: 123 }, { loaded: 123, total: 123 }]);
  assert.equal(found.length, 61, 'vinyl only, without the pseudo-release');
  assert.deepEqual(found[0], {
    id: 'lp', title: 'Kind of Blue', date: '1959-08-17', country: 'US', labels: 'Columbia CL 1355', media: '12" Vinyl', disambiguation: '', annotation: '', front: true, extraArt: true,
  });
  assert.equal(found[1].extraArt, false, 'only a front and a back');
  assert.equal(found[1].labels, 'Columbia / Legacy KLP-893');
  assert.equal(found[3].disambiguation, 'blue marbled');
  const cds = await mb.getPressings('rg-kob', null, { medium: 'cd' });
  assert.deepEqual([cds.length, cds.every((item) => item.media === 'CD')], [61, true], 'the CDs, when asked for');
});

test('findReleaseArt finds a release\'s disc photo and its own front cover in the Cover Art Archive', async (t) => {
  const answers = {
    'https://coverartarchive.org/release/with': jsonResponse({ images: [{ id: 1, types: ['Front'], front: true }, { id: 44145879720, types: ['Medium'], front: false }] }),
    'https://coverartarchive.org/release/without': jsonResponse({ images: [{ id: 7, types: ['Back'], front: false }] }),
    'https://coverartarchive.org/release/none': jsonResponse(null, 404),
    'https://coverartarchive.org/release/broken': jsonResponse(null, 502),
  };
  t.mock.method(globalThis, 'fetch', async (url) => answers[url]);
  assert.deepEqual(await mb.findReleaseArt('with'), { disc: '44145879720', front: '1', discs: ['44145879720'] });
  assert.deepEqual(await mb.findReleaseArt('without'), { disc: null, front: null, discs: [] });
  assert.deepEqual(await mb.findReleaseArt('none'), { disc: null, front: null, discs: [] });
  const image = (id, comment) => ({ id, types: ['Medium'], comment });
  answers['https://coverartarchive.org/release/set'] = jsonResponse({ images: [image(5, 'Disc 2'), image(6, 'CD two'), image(7, 'Disc 1'), image(8, '')] });
  assert.deepEqual((await mb.findReleaseArt('set')).discs, ['7', '8', '5', '6'], 'a set\'s later discs come last');
  await assert.rejects(mb.findReleaseArt('broken'));
});

// ---------- The record page ----------

const lookups = require('./fixtures/release-lookups.js');

test('trimRelease keeps what the record page shows, and leaves the rest', () => {
  const raw = lookups.rumours();
  const trimmed = mb.trimRelease(raw);
  assert.deepEqual(
    { ...trimmed, media: undefined, credits: undefined },
    {
      id: 'rel-rumours', title: 'Rumours', date: '1977-02-04', country: 'US', barcode: '', label: 'Warner Bros. Records', catalog: 'BSK 3010',
      format: '12" Vinyl', note: '', groupDate: '1977-02-04', media: undefined, credits: undefined,
      genres: ['rock', 'soft rock', 'pop rock'],
      links: {
        musicbrainz: 'https://musicbrainz.org/release/rel-rumours',
        discogs: 'https://www.discogs.com/release/1873013',
        wikipedia: 'https://www.wikidata.org/wiki/Special:GoToLinkedPage/enwiki/Q207000',
      },
    },
  );
  assert.deepEqual(trimmed.media[0].tracks[0], { number: 'ONE 1', title: 'Second Hand News', length: 163000 });
  assert.equal(trimmed.media[0].tracks.length, 11);
  assert.deepEqual(trimmed.credits, [
    { role: 'Producer', names: ['Ken Caillat', 'Richard Dashut', 'Fleetwood Mac'] },
    { role: 'Recorded at', names: ['Zellerbach Auditorium'] },
    { role: 'Engineer', names: ['Ken Caillat'] },
    { role: 'Mastered by', names: ['Ken Perry'] },
    { role: 'Photography', names: ['Herbert Worthington'] },
    { role: 'Lead vocals', names: ['Stevie Nicks'] },
    { role: 'Guitar', names: ['Lindsey Buckingham'] },
    { role: 'Bass guitar', names: ['John McVie'] },
  ], 'studio credits first, then the rest as they come, the recordings\' last');
  assert.ok(JSON.stringify(trimmed).length < JSON.stringify(raw).length / 2, 'much smaller than the lookup');
});

test('trimRelease names roles with their attributes, and prefers a release\'s own links', () => {
  const trimmed = mb.trimRelease(lookups.randomAccessMemories());
  assert.deepEqual(trimmed.credits.map((c) => c.role), ['Producer', 'Mixed by', 'Executive producer']);
  assert.deepEqual(trimmed.links, { musicbrainz: 'https://musicbrainz.org/release/rel-ram' });
  assert.equal(trimmed.format, '2 x 12" Vinyl');
  assert.equal(trimmed.barcode, '888837168618');
  const withWikipedia = mb.trimRelease({
    id: 'r', 'release-group': { relations: [{ type: 'wikipedia', url: { resource: 'https://en.wikipedia.org/wiki/Rumours_(album)' } }, { type: 'wikidata', url: { resource: 'https://www.wikidata.org/wiki/Q1' } }] },
  });
  assert.equal(withWikipedia.links.wikipedia, 'https://en.wikipedia.org/wiki/Rumours_(album)');
  const bare = mb.trimRelease({ id: 'r', 'label-info': [{ 'catalog-number': '[none]', label: { name: '[no label]' } }] });
  assert.deepEqual([bare.label, bare.catalog, bare.media, bare.genres, bare.credits], ['', '', [], [], []]);
});

test('trimRelease shows a catalog number once however it is spelled', () => {
  const trimmed = mb.trimRelease({
    id: 'r',
    'label-info': [
      { 'catalog-number': 'KLP-893', label: { name: 'Columbia' } },
      { 'catalog-number': 'KLP 893', label: { name: 'Legacy' } },
      { 'catalog-number': 'XYZ 1', label: { name: 'Columbia' } },
    ],
  });
  assert.equal(trimmed.label, 'Columbia / Legacy');
  assert.equal(trimmed.catalog, 'KLP-893, XYZ 1');
});

test('groupSides groups tracks by side letter, with each side\'s length', () => {
  const groups = mb.groupSides(mb.trimRelease(lookups.randomAccessMemories()).media);
  assert.deepEqual(groups.map((g) => [g.label, g.tracks.length, mb.duration(g.length)]), [
    ['Side A', 3, '18:59'], ['Side B', 3, '15:18'], ['Side C', 3, '19:15'], ['Side D', 4, '20:52'],
  ]);
  assert.deepEqual(groups[0].tracks[0], { number: 'A1', title: 'Give Life Back to Music', length: 274000 });
});

test('groupSides reads sides spelled out as on the sleeve, like ONE 1 and TWO 1', () => {
  const groups = mb.groupSides(mb.trimRelease(lookups.rumours()).media);
  assert.deepEqual(groups.map((g) => [g.side, g.label, g.tracks.map((t) => t.number).join(' ')]), [
    ['ONE', 'Side One', '1 2 3 4 5 6'], ['TWO', 'Side Two', '1 2 3 4 5'],
  ]);
  assert.equal(mb.duration(groups[0].length + groups[1].length), '39:03');
});

test('groupSides falls back to discs, and leaves out a side\'s length when a track has none', () => {
  const t = (number, length = 60000) => ({ number, title: `Track ${number}`, length });
  assert.deepEqual(mb.groupSides([{ tracks: [t('1'), t('2')] }]).map((g) => [g.side, g.label, g.tracks.length, g.length]), [[null, '', 2, 120000]]);
  assert.deepEqual(mb.groupSides([{ tracks: [t('1')] }, { tracks: [t('1'), t('2', null)] }]).map((g) => [g.label, g.length]), [['Disc 1', 60000], ['Disc 2', null]]);
  assert.deepEqual(mb.groupSides([{ tracks: [t('A'), t('AA')] }]).map((g) => g.label), ['Side A', 'Side AA'], 'a single\'s A and AA sides');
  assert.deepEqual(mb.groupSides([{ tracks: [t('A1'), t('2')] }]).map((g) => g.label), [''], 'mixed numbering is one list');
  assert.deepEqual(mb.groupSides([{ tracks: [t('A1'), t('B1')] }, { tracks: [t('1'), t('2')] }]).map((g) => [g.label, g.tracks.length]), [['Side A', 1], ['Side B', 1], ['Disc 2', 2]], 'an LP and a CD in one set');
  assert.deepEqual(mb.groupSides([]), []);
  assert.deepEqual(mb.groupSides(undefined), []);
});

test('duration writes minutes and seconds, and hours past an hour', () => {
  assert.equal(mb.duration(263000), '4:23');
  assert.equal(mb.duration(3725000), '1:02:05');
  assert.equal(mb.duration(null), '');
});

test('getReleaseDetails asks for the tracklist, credits, links and genres in one lookup', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(new URL(url));
    return jsonResponse(lookups.rumours('rel-x'));
  });
  const details = await mb.getReleaseDetails('rel-x');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].pathname, '/ws/2/release/rel-x');
  assert.equal(calls[0].searchParams.get('inc'), 'recordings+artist-credits+labels+artist-rels+place-rels+url-rels+release-groups+genres+release-group-level-rels+recording-level-rels');
  assert.equal(details.id, 'rel-x');
  assert.equal(details.catalog, 'BSK 3010');
});

test('pickAlbumRelease takes the earliest vinyl release, and counts the vinyl pressings', async (t) => {
  const release = (id, date, format, status = 'Official') => ({ id, date, status, media: [{ format }] });
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({
    'release-count': 5,
    releases: [release('cd', '1977-01-01', 'CD'), release('lp-2', '1980', '12" Vinyl'), release('boot', '1976', '12" Vinyl', 'Bootleg'), release('lp-1', '1977-02-04', '12" Vinyl'), release('nodate', '', 'Vinyl')],
  }));
  const { editions, ...picked } = await mb.pickAlbumRelease('rg');
  assert.deepEqual(picked, { releaseId: 'lp-1', pressings: 3, total: 5 });
  assert.deepEqual(editions.map((item) => item.id), ['lp-2', 'lp-1', 'nodate']);
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({ releases: [release('cd2', '2001', 'CD'), release('cd1', '1999', 'CD')] }));
  assert.equal((await mb.pickAlbumRelease('rg')).releaseId, 'cd1', 'the earliest release when none is on vinyl');
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({ releases: [{ id: 'box', date: '2007-12-03', status: 'Official', media: [{ format: '12" Vinyl' }, { format: 'CD' }] }, release('lp', '2008-01-01', '12" Vinyl')] }));
  assert.equal((await mb.pickAlbumRelease('rg')).releaseId, 'lp', 'a plain LP over an earlier box set with a CD');
  t.mock.method(globalThis, 'fetch', async () => jsonResponse({ releases: [release('lp', '1977', '12" Vinyl'), release('cd', '1984', 'CD'), release('sacd', '2003', 'Hybrid SACD')] }));
  const onCd = await mb.pickAlbumRelease('rg', { medium: 'cd' });
  assert.deepEqual([onCd.releaseId, onCd.pressings, onCd.editions.map((item) => item.id)], ['cd', 2, ['cd', 'sacd']]);
});

test('editionsWithPhotos starts at your edition, then goes by year and country', () => {
  const edition = (id, date, country, extraArt = true) => ({ id, date, country, extraArt });
  const editions = [edition('far', '2016', 'GB'), edition('covers', '1997', 'GB', false), edition('abroad', '1997', 'US'), edition('near', '1998', 'GB'), edition('mine', '1997', 'GB'), edition('nodate', '', 'GB')];
  assert.deepEqual(mb.editionsWithPhotos(editions, 'mine'), ['mine', 'abroad', 'near', 'far', 'nodate']);
  assert.deepEqual(mb.editionsWithPhotos(editions, 'covers'), ['mine', 'abroad', 'near', 'far', 'nodate'], 'like an edition with no photos of its own');
});

test('getCoverArtList trims the archive\'s list of photos', async (t) => {
  const answers = {
    'https://coverartarchive.org/release/with': jsonResponse({
      images: [
        { id: 1, types: ['Front'], front: true, comment: '', thumbnails: { 250: 'x' }, image: 'big' },
        { id: 44145879720, types: ['Medium'], comment: 'Side A' },
      ],
    }),
    'https://coverartarchive.org/release/none': jsonResponse(null, 404),
    'https://coverartarchive.org/release/broken': jsonResponse(null, 502),
  };
  t.mock.method(globalThis, 'fetch', async (url) => answers[url]);
  assert.deepEqual(await mb.getCoverArtList('with'), [{ id: '1', types: ['Front'], comment: '' }, { id: '44145879720', types: ['Medium'], comment: 'Side A' }]);
  assert.deepEqual(await mb.getCoverArtList('none'), []);
  await assert.rejects(mb.getCoverArtList('broken'), /Cover Art Archive returned an error \(502\)/);
  assert.equal(mb.trimCoverArt({ images: Array.from({ length: 30 }, (_, i) => ({ id: i })) }).length, 12, 'twelve at most');
  assert.equal(mb.releaseImageUrl('r', '5', 1200), 'https://coverartarchive.org/release/r/5-1200.jpg');
});


test('genres come from the release group, and from its artist only when it has none', async (t) => {
  const calls = [];
  const answers = {
    '/ws/2/release-group/rg-okc': { genres: [{ name: 'alternative rock', count: 28 }], 'artist-credit': [{ name: 'Radiohead', artist: { id: 'a-radiohead', name: 'Radiohead' } }] },
    '/ws/2/release-group/rg-aja': { genres: [], 'artist-credit': [{ name: 'Steely Dan', artist: { id: 'a-sd', name: 'Steely Dan' } }] },
    '/ws/2/release-group/rg-gaucho': { genres: [{ name: 'rock', count: 0 }], 'artist-credit': [{ name: 'Steely Dan', artist: { id: 'a-sd', name: 'Steely Dan' } }] },
    '/ws/2/artist/a-sd': { genres: [{ name: 'yacht rock', count: 6 }] },
  };
  t.mock.method(globalThis, 'fetch', async (url) => {
    const parsed = new URL(url);
    calls.push(parsed);
    if (parsed.pathname === '/ws/2/release-group/rg-gone') return jsonResponse(null, 404);
    return jsonResponse(answers[parsed.pathname]);
  });

  const okc = await mb.lookupGenres({ releaseGroupId: 'rg-okc', artistId: 'a-radiohead' });
  assert.deepEqual(okc, { album: [{ name: 'alternative rock', count: 28 }], artist: [] });
  assert.equal(calls.length, 1, 'one request when the album has genres');
  assert.equal(calls[0].searchParams.get('inc'), 'genres+artist-credits');

  const artists = new Map();
  const aja = await mb.lookupGenres({ releaseGroupId: 'rg-aja' }, { artists });
  assert.deepEqual(aja.artist, [{ name: 'yacht rock', count: 6 }], 'the artist from the album\'s credit');
  assert.deepEqual(calls.slice(1).map((url) => url.pathname), ['/ws/2/release-group/rg-aja', '/ws/2/artist/a-sd']);
  const gaucho = await mb.lookupGenres({ releaseGroupId: 'rg-gaucho' }, { artists });
  assert.deepEqual(gaucho.artist, [{ name: 'yacht rock', count: 6 }], 'a genre with no votes left counts as none');
  assert.equal(calls.length, 4, 'the artist is looked up once for both albums');

  const weak = await mb.lookupGenres({ releaseGroupId: 'rg-okc' }, { artists, enough: () => false });
  assert.deepEqual(calls.at(-1).pathname, '/ws/2/artist/a-radiohead', 'the artist too, when the album\'s genres are not enough');
  assert.deepEqual(weak, { album: [{ name: 'alternative rock', count: 28 }], artist: [] });

  const gone = await mb.lookupGenres({ releaseGroupId: 'rg-gone' });
  assert.deepEqual(gone, { album: [], artist: [] }, 'an album gone from MusicBrainz has none');
  assert.equal(mb.busy(), false);
});


// ---------- Discogs, when MusicBrainz has no release with a barcode ----------

// Answers MusicBrainz and Discogs requests from small tables. discogs is a reply body, a status
// number, 'throw' for a network error, or 'hang' for a reply that never comes (until aborted).
function fakeServices(t, { discogs, byName = [] }) {
  const calls = { mb: [], discogs: [] };
  const realSetTimeout = setTimeout;
  // MusicBrainz's one-a-second pauses end at once; Discogs' 5 second timeout runs for real.
  t.mock.method(globalThis, 'setTimeout', (callback, ms) => (ms === 5000 ? realSetTimeout(callback, 0) : (callback(), 0)));
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const u = new URL(url);
    if (u.host === 'api.discogs.com') {
      calls.discogs.push({ url: u, options });
      if (discogs === 'throw') throw new TypeError('Failed to fetch');
      if (discogs === 'hang') {
        return new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        });
      }
      if (typeof discogs === 'number') return jsonResponse({ message: 'nope' }, discogs);
      return jsonResponse(discogs);
    }
    calls.mb.push(u);
    const query = u.searchParams.get('query') || '';
    return jsonResponse({ releases: query.startsWith('barcode:') ? [] : byName });
  });
  return calls;
}

const discogsResult = (title, format, extra = {}) => ({ title, format, year: '2023', id: 28053432, ...extra });
const unrealUnearth = (id, format) => ({
  id, status: 'Official', score: 100, title: 'Unreal Unearth', date: '2023-08-18',
  'release-group': { id: 'rg-uu', title: 'Unreal Unearth', 'primary-type': 'Album', 'secondary-types': [] },
  'artist-credit': [{ name: 'Hozier', artist: { id: 'a-hozier', name: 'Hozier' } }], media: [{ format }],
});

test('a barcode MusicBrainz lacks is looked up on Discogs, then searched by its name', async (t) => {
  const calls = fakeServices(t, {
    discogs: { results: [
      discogsResult('Hozier - Unreal Unearth / Greatest Hits', ['Vinyl', 'LP', 'Mispress']),
      discogsResult('Hozier - Unreal Unearth', ['Vinyl', 'LP', 'Album']),
    ] },
    byName: [unrealUnearth('rel-uu-cd', 'CD')],
  });
  const out = await mb.search('0 602455 238054');
  assert.equal(calls.mb[0].searchParams.get('query'), 'barcode:0602455238054');
  assert.equal(calls.discogs.length, 1, 'one Discogs request per failed lookup');
  const asked = calls.discogs[0];
  assert.equal(`${asked.url.origin}${asked.url.pathname}`, 'https://api.discogs.com/database/search');
  assert.deepEqual([...asked.url.searchParams], [['barcode', '0602455238054']], 'only the digits go to Discogs');
  assert.equal(asked.options.credentials, 'omit');
  assert.equal(asked.options.referrerPolicy, 'no-referrer');
  assert.equal(asked.options.headers, undefined);
  assert.deepEqual(out.discogs, { artist: 'Hozier', title: 'Unreal Unearth', year: 2023, medium: 'vinyl', formats: ['Vinyl', 'LP', 'Album'], discogsId: 28053432 }, 'a regular pressing wins over a mispress');
  assert.equal(out.discogsAnswered, true);
  assert.match(calls.mb[1].searchParams.get('query'), /hozier unreal unearth/);
  assert.deepEqual(out.results.map((r) => [r.title, r.artist, r.listed]), [['Unreal Unearth', 'Hozier', false]], 'the studio album shows as Vinyl not confirmed');
});

test('a Discogs record keeps its format\'s free text, which often names the vinyl\'s color', async (t) => {
  fakeServices(t, { discogs: { results: [discogsResult('Olivia Rodrigo - Guts', ['Vinyl', 'LP', 'Album', 'Limited Edition'], {
    formats: [{ name: 'Vinyl', qty: '1', text: 'Purple, Alternative Artwork', descriptions: ['LP', 'Album', 'Limited Edition'] }],
  })] } });
  const out = await mb.search('602455977427');
  assert.deepEqual(out.discogs.formats, ['Vinyl', 'LP', 'Album', 'Limited Edition', 'Purple, Alternative Artwork']);
});

test('a Discogs record MusicBrainz has nothing for comes back with no results', async (t) => {
  const calls = fakeServices(t, { discogs: { results: [discogsResult('Obscure Band (2) - Basement Tapes', ['Vinyl', 'LP'], { year: '2019' })] } });
  const out = await mb.search('5012345678900');
  assert.deepEqual(out.results, []);
  assert.deepEqual(out.discogs, { artist: 'Obscure Band', title: 'Basement Tapes', year: 2019, medium: 'vinyl', formats: ['Vinyl', 'LP'], discogsId: 28053432 }, 'Discogs\' "(2)" goes');
  assert.equal(calls.mb.length, 2);
});

test('albums MusicBrainz finds for Discogs\' name show only when the title matches', async (t) => {
  const other = { ...unrealUnearth('rel-other', '12" Vinyl'), title: 'Wasteland, Baby!', 'release-group': { id: 'rg-wb', title: 'Wasteland, Baby!', 'primary-type': 'Album', 'secondary-types': [] } };
  fakeServices(t, { discogs: { results: [discogsResult('Hozier - Unreal Unearth', ['Vinyl', 'LP'])] }, byName: [other] });
  const out = await mb.search('602455238054');
  assert.deepEqual(out.results, [], 'another album by the same artist is not a match');
  assert.equal(out.discogs.title, 'Unreal Unearth');
});

test('an album counts as the one Discogs named only when artist and title both match', () => {
  const { sameRecord } = mb.internals;
  const named = (artist, title) => ({ artist, title });
  assert.equal(sameRecord(named('Hozier', 'Unreal Unearth'), named('Hozier', 'Unreal Unearth Unending')), true, 'an edition word after the title');
  assert.equal(sameRecord(named('Radiohead', 'Kid A (Deluxe)'), named('Radiohead', 'Kid A')), true, 'brackets don\'t count');
  assert.equal(sameRecord(named('Hozier', 'Unreal Unearth'), named('Hozier', 'Unreal Unearth Unending Companion Edition')), true, 'edition words don\'t count');
  assert.equal(sameRecord(named('Mavis Staples', 'Sad and Beautiful World'), named('Mavis Staples', 'Sad And Beautiful World')), true);
  assert.equal(sameRecord(named('Bob Marley & The Wailers', 'Exodus'), named('Bob Marley & The Wailers', 'Exodus')), true);
  assert.equal(sameRecord(named('Juice Newton', 'Juice Newton’s Greatest Hits (and More)'), named('Juice Newton', 'Juice')), false);
  assert.equal(sameRecord(named('Sun', 'Sun'), named('Art Department', 'Sun Comes Up')), false);
  assert.equal(sameRecord(named('Roll', 'Roll'), named('Various', '2009-2019 // Ten Years Of Rock & Roll')), false);
  assert.equal(sameRecord(named('Hozier', 'Wasteland, Baby!'), named('Hozier', 'Unreal Unearth')), false);
  assert.equal(sameRecord(named('Various Artists', 'Now 100'), named('Various', 'Now 100')), true, 'Discogs\' "Various" matches any compilation credit');
});

test('a barcode Discogs lists only on the other medium is searched by name as that', async (t) => {
  const calls = fakeServices(t, { discogs: { results: [discogsResult('Hozier - Unreal Unearth', ['CD', 'Album'])] }, byName: [unrealUnearth('rel-uu-cd', 'CD')] });
  const out = await mb.search('602455237989');
  assert.equal(out.discogs.medium, 'cd');
  assert.deepEqual(out.results.map((r) => [r.title, r.medium, r.listed]), [['Unreal Unearth', 'cd', true]]);
  assert.match(calls.mb[1].searchParams.get('query'), /format:\(cd OR/);
});

test('a cassette\'s barcode and a search on cassette ask for cassettes', async (t) => {
  const calls = fakeServices(t, { discogs: { results: [discogsResult('Hozier - Unreal Unearth', ['Cassette', 'Album'])] }, byName: [unrealUnearth('rel-uu-mc', 'Cassette')] });
  const out = await mb.search('602455237989', undefined, { medium: 'cd' });
  assert.equal(out.discogs.medium, 'cassette');
  assert.deepEqual(out.results.map((r) => [r.title, r.medium, r.listed]), [['Unreal Unearth', 'cassette', true]]);
  assert.match(calls.mb[1].searchParams.get('query'), /AND \(format:\(cassette\) OR primarytype:album\)$/);
});

test('Discogs\' answer on the medium you are adding wins over the other one', async (t) => {
  const both = [discogsResult('Hozier - Unreal Unearth', ['Vinyl', 'LP']), discogsResult('Hozier - Unreal Unearth', ['CD', 'Album'])];
  fakeServices(t, { discogs: { results: both } });
  assert.equal((await mb.search('602455237989', undefined, { medium: 'cd' })).discogs.medium, 'cd');
  assert.equal((await mb.search('602455237989')).discogs.medium, 'vinyl');
});

test('a barcode Discogs lists on no medium the app keeps is not searched by name', async (t) => {
  const calls = fakeServices(t, { discogs: { results: [discogsResult('Hozier - Unreal Unearth', ['DVD', 'Album'])] } });
  const out = await mb.search('602455237989');
  assert.equal(out.discogs.medium, null);
  assert.equal(out.discogsAnswered, true);
  assert.deepEqual(out.results, []);
  assert.equal(calls.mb.length, 1);
});

test('a barcode Discogs doesn\'t know either says so', async (t) => {
  fakeServices(t, { discogs: { pagination: { items: 0 }, results: [] } });
  const out = await mb.search('5000000000999');
  assert.equal(out.discogs, null);
  assert.equal(out.discogsAnswered, true);
  assert.deepEqual(out.results, []);
});

for (const [name, discogs] of [['refuses with 429', 429], ['fails with 500', 500], ['can\'t be reached', 'throw'], ['takes too long', 'hang'], ['sends something odd', { message: 'Unauthorized' }]]) {
  test(`when Discogs ${name}, the lookup ends quietly as not found`, async (t) => {
    const calls = fakeServices(t, { discogs });
    const out = await mb.search('5000000000999');
    assert.equal(calls.discogs.length, 1);
    assert.equal(out.discogs, null);
    assert.equal(out.discogsAnswered, false);
    assert.deepEqual(out.results, []);
  });
}

test('a search cancelled while Discogs answers is cancelled', async (t) => {
  fakeServices(t, { discogs: 'hang' });
  const controller = new AbortController();
  const pending = mb.search('5000000000999', controller.signal);
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('Discogs is asked at most 25 times a minute', async (t) => {
  let now = Date.now() + 3600000; // past anything earlier tests asked
  t.mock.method(Date, 'now', () => now);
  const calls = fakeServices(t, { discogs: { results: [] } });
  for (let i = 0; i < 25; i++) assert.deepEqual(await mb.discogsBarcode('5000000000999'), { record: null });
  assert.equal(await mb.discogsBarcode('5000000000999'), null, 'the 26th in a minute isn\'t sent');
  assert.equal(calls.discogs.length, 25);
  now += 60001;
  assert.deepEqual(await mb.discogsBarcode('5000000000999'), { record: null });
  assert.equal(calls.discogs.length, 26);
});

test('a barcode MusicBrainz has never goes to Discogs', async (t) => {
  const calls = { discogs: 0 };
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (new URL(url).host === 'api.discogs.com') calls.discogs += 1;
    return jsonResponse({ releases: [{ id: 'r1', title: 'Pinkerton', 'release-group': { id: 'g1' }, media: [{ format: 'CD' }] }] });
  });
  const out = await mb.search('0724352775324');
  assert.equal(calls.discogs, 0);
  assert.equal(out.results[0].medium, 'cd');
  assert.equal(out.discogsAnswered, false);
});
