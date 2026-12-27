const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../js/store.js');
const V = require('../js/vinyl.js');

// What choosing a backup file in the import dialog does.
const restore = (store, text) => store.importBackup(S.readImport(text));

test('normTitle ignores case, accents, punctuation and edition notes', () => {
  assert.equal(S.normTitle('OK Computer (Remastered 2009)'), S.normTitle('ok computer'));
  assert.equal(S.normTitle('Rumours [Deluxe Edition]'), 'rumours');
  assert.equal(S.normTitle('Ágætis byrjun'), S.normTitle('Agaetis Byrjun'));
  assert.notEqual(S.normTitle('Help! (Live)'), S.normTitle('Help!'));
  assert.equal(S.normTitle('風の谷のナウシカ'), '風の谷のナウシカ');
});

test('normArtist drops a leading "The" and treats & as "and"', () => {
  assert.equal(S.normArtist('The Beatles'), S.normArtist('beatles'));
  assert.equal(S.normArtist('Simon & Garfunkel'), S.normArtist('Simon and Garfunkel'));
  assert.equal(S.normArtist('!!!'), '!!!');
});

test('records are cleaned, saved and read back', () => {
  const storage = S.memoryStorage();
  const first = S.createStore(storage);
  const record = first.add({ artist: ' Radiohead ', title: 'OK Computer', year: '1997-05-21' });
  assert.equal(record.artist, 'Radiohead');
  assert.equal(record.year, 1997);
  assert.equal(record.format, 'LP');

  const second = S.createStore(storage);
  assert.equal(second.all().length, 1);
  second.update(record.id, { format: 'CD', notes: 'Japan pressing' });
  assert.equal(second.get(record.id).format, 'CD');
  assert.equal(second.get(record.id).addedAt, record.addedAt);

  assert.throws(() => second.add({ artist: '', title: 'No artist' }), /required/);
  assert.throws(() => second.update(record.id, { title: ' ' }), /required/);
  assert.equal(second.get(record.id).title, 'OK Computer');

  second.remove(record.id);
  assert.equal(S.createStore(storage).all().length, 0);
});

test('you can only add one copy of an album', () => {
  const store = S.createStore(S.memoryStorage());
  store.add({ artist: 'Weezer', title: 'Pinkerton', releaseGroupId: 'pink', format: 'LP' });
  store.add({ artist: 'Radiohead', title: 'The Bends', format: 'LP' });

  assert.throws(() => store.add({ artist: 'Weezer', title: 'Pinkerton', releaseGroupId: 'pink', format: 'EP' }), /"Pinkerton" is already in your collection/);
  assert.throws(() => store.add({ artist: 'weezer', title: 'pinkerton' }), /already/, 'typed in by hand');
  assert.throws(() => store.add({ artist: 'Radiohead', title: 'The Bends (Remastered)' }), /already/, 'a remaster is the same album');
  assert.ok(store.findCopy({ artist: 'Radiohead', title: 'The Bends', releaseGroupId: 'bends' }));

  // Different albums are fine: a deluxe edition, and a different album with the same title
  store.add({ artist: 'Weezer', title: 'Pinkerton (Deluxe Edition)', releaseGroupId: 'pink' });
  store.add({ artist: 'Weezer', title: 'Weezer', releaseGroupId: 'blue' });
  store.add({ artist: 'Weezer', title: 'Weezer', releaseGroupId: 'green' });
  assert.equal(store.all().length, 5);
  assert.equal(store.findCopy({ artist: 'Weezer', title: 'Weezer', releaseGroupId: 'red' }), null);
});

test('formats are offered by medium, and a record\'s format decides its medium', () => {
  assert.deepEqual(S.FORMATS, {
    vinyl: ['LP', 'Double LP', 'EP', '45', '10"', '12" single', 'Box set', 'Other'],
    cd: ['CD', 'Double CD', 'CD single', 'CD box set'],
    cassette: ['Cassette', 'Double cassette', 'Cassette single'],
  });
  assert.deepEqual(S.SMALL_FORMATS, ['45', '10"']);
  for (const format of S.FORMATS.cd) assert.equal(S.mediumOf({ format }), 'cd', format);
  for (const format of S.FORMATS.cassette) assert.equal(S.mediumOf({ format }), 'cassette', format);
  for (const format of [...S.FORMATS.vinyl, 'MiniDisc', undefined]) assert.equal(S.mediumOf({ format }), 'vinyl', String(format));
});

const aja = (extra) => ({ artist: 'Steely Dan', title: 'Aja', releaseGroupId: 'rg-aja', ...extra });

test('you can own an album on vinyl, on CD and on cassette, one copy of each', () => {
  for (const link of [{}, { releaseGroupId: null }]) {
    const store = S.createStore(S.memoryStorage());
    const lp = store.add(aja({ format: 'LP', ...link }));
    const cd = store.add(aja({ format: 'CD', ...link }));
    const tape = store.add(aja({ format: 'Cassette', ...link }));
    assert.throws(() => store.add(aja({ format: 'Double cassette', ...link })), /already in your collection/);
    assert.equal(store.findCopy(aja({ format: 'Cassette single', ...link })).id, tape.id);
    assert.throws(() => store.update(tape.id, { format: 'LP' }), /already in your collection on vinyl/);
    assert.throws(() => store.update(lp.id, { format: 'Cassette' }), /already in your collection on cassette/);
    assert.throws(() => store.add(aja({ format: 'CD box set', ...link })), /already in your collection/);
    assert.throws(() => store.add(aja({ format: 'Box set', ...link })), /already in your collection/);
    assert.equal(store.findCopy(aja({ format: 'Double CD', ...link })).id, cd.id);
    assert.equal(store.findCopy(aja({ format: 'Double LP', ...link })).id, lp.id);
    assert.deepEqual(store.notInCollection([aja({ format: 'CD', ...link }), aja({ format: 'LP', ...link })]), []);
  }
});

test('a wish for an album on one medium stays while you own it on the other', () => {
  const store = S.createStore(S.memoryStorage());
  store.add(aja({ format: 'LP' }));
  const wish = store.addToWishlist(aja({ format: 'CD' }));
  assert.throws(() => store.addToWishlist(aja({ format: 'LP' })), /already in your collection/);
  assert.throws(() => store.addToWishlist(aja({ format: 'Double CD' })), /already on your wishlist/);
  store.add({ artist: 'Can', title: 'Tago Mago', format: 'LP' });
  assert.equal(store.findWish(aja({ format: 'CD' })).id, wish.id);
  assert.equal(store.findWish(aja({ format: 'LP' })), null);
  store.add(aja({ format: 'Double CD' }));
  assert.deepEqual(store.wishlist(), [], 'getting the CD ticks it off');
});

test('a CD or a cassette saved earlier is one now', () => {
  const storage = S.memoryStorage();
  storage.setItem(S.KEYS.records, JSON.stringify([{ id: 'r1', ...aja({ format: 'CD' }) }, { id: 'r2', artist: 'Prince', title: '1999', format: 'Cassette' }]));
  const store = S.createStore(storage);
  assert.deepEqual(store.all().map((r) => [r.title, r.format, S.mediumOf(r)]), [['Aja', 'CD', 'cd'], ['1999', 'Cassette', 'cassette']]);
  assert.ok(store.add(aja({ format: 'LP' })));
  assert.ok(store.add({ artist: 'Prince', title: '1999', format: 'LP' }));
});

test('CDs and cassettes keep their title and album link through saving, syncing and a backup', () => {
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  store.add(aja({ format: 'CD' }));
  store.add(aja({ format: 'Double cassette' }));
  store.addToWishlist({ artist: 'Rush', title: 'Signals', format: 'CD' });
  store.addToWishlist({ artist: 'Rush', title: 'Signals', format: 'Cassette' });
  const expected = [['Aja', 'rg-aja', 'CD'], ['Aja', 'rg-aja', 'Double cassette']];
  const wishes = [['Signals', null, 'CD'], ['Signals', null, 'Cassette']];
  const seen = (list) => list.map((r) => [r.title, r.releaseGroupId, r.format]);
  assert.deepEqual(seen(S.createStore(storage).all()), expected);
  assert.deepEqual(seen(S.createStore(storage).wishlist()), wishes);
  assert.deepEqual(JSON.parse(storage.getItem(S.KEYS.records)).map((r) => [r.title, r.releaseGroupId]),
    [['Aja\u00a0(CD)', 'cd:rg-aja'], ['Aja\u00a0(Cassette)', 'cassette:rg-aja']], 'versions from before them read another album');
  assert.deepEqual(seen(JSON.parse(store.exportJSON()).records), expected);
  const other = S.createStore(S.memoryStorage());
  assert.deepEqual(other.importBackup(S.readImport(store.exportJSON())), { added: 2, skipped: 0, wishes: 2 });
  assert.deepEqual(seen(other.all()), expected);
});

test('a CD has no vinyl color, and changing a record\'s medium drops its pressing', () => {
  const store = S.createStore(S.memoryStorage());
  const red = { color: '#c8102e', pattern: 'solid' };
  const record = store.add(aja({ format: 'LP', releaseId: 'rel-lp', vinyl: red, pressing: { id: 'rel-lp', colors: ['#c8102e'] } }));
  assert.equal(store.update(record.id, { format: 'Double LP' }).releaseId, 'rel-lp');
  const cd = store.update(record.id, { format: 'CD' });
  assert.deepEqual([cd.vinyl, cd.releaseId, cd.pressing, cd.releaseGroupId], [null, null, null, 'rg-aja']);
  assert.equal(S.needsColorCheck(cd), false, 'the colored pressing finder is for vinyl');
  store.add(aja({ format: 'LP' }));
  assert.throws(() => store.update(record.id, { format: 'LP' }), /already in your collection on vinyl/, 'or a sync would drop one of them');
  assert.equal(store.get(record.id).format, 'CD');
});

test('records saved as 7" singles are called 45s now', () => {
  const storage = S.memoryStorage();
  storage.setItem(S.KEYS.records, JSON.stringify([{ id: 'r1', artist: 'The Beatles', title: 'Help!', format: '7" single' }]));
  storage.setItem(S.KEYS.wishlist, JSON.stringify([{ id: 'w1', artist: 'The Beatles', title: 'Ticket to Ride', format: '7" single' }]));
  const store = S.createStore(storage);
  assert.equal(store.get('r1').format, '45');
  assert.equal(store.wishlist()[0].format, '45');
  assert.equal(store.add({ artist: 'The Beatles', title: 'Day Tripper', format: '7" single' }).format, '45');
});

test('the wishlist holds records you want, apart from the collection', () => {
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  store.add({ artist: 'Weezer', title: 'Weezer', releaseGroupId: 'blue' });
  const wish = store.addToWishlist({ artist: 'Weezer', title: 'Pinkerton', releaseGroupId: 'pink' });
  store.addToWishlist({ artist: 'Weezer', title: 'Pinkerton (Deluxe Edition)', releaseGroupId: 'pink' });

  assert.equal(store.all().length, 1, 'wishes are not in the collection');
  assert.deepEqual(store.wishlist().map((w) => w.title), ['Pinkerton', 'Pinkerton (Deluxe Edition)']);
  assert.equal(store.findWish({ artist: 'weezer', title: 'pinkerton' }).id, wish.id);
  assert.throws(() => store.addToWishlist({ artist: 'Weezer', title: 'Pinkerton', releaseGroupId: 'pink' }), /already on your wishlist/);
  assert.throws(() => store.addToWishlist({ artist: 'Weezer', title: 'Weezer', releaseGroupId: 'blue' }), /already in your collection/);
  assert.equal(S.createStore(storage).wishlist().length, 2, 'the wishlist is saved');

  // Getting a record takes it off the wishlist, edition by edition
  store.add({ artist: 'Weezer', title: 'Pinkerton', releaseGroupId: 'pink' });
  assert.deepEqual(store.wishlist().map((w) => w.title), ['Pinkerton (Deluxe Edition)']);

  const [deluxe] = store.wishlist();
  assert.equal(store.removeFromWishlist(deluxe.id).title, 'Pinkerton (Deluxe Edition)');
  assert.deepEqual(store.wishlist(), []);
  assert.equal(store.removeFromWishlist('gone'), null);
});

test('you can confirm a release came out on vinyl, and owning it on vinyl confirms it too', () => {
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  assert.equal(S.releaseKey('gone-now', false), 'gone-now');
  assert.equal(S.releaseKey('gone-now', true), 'gone-now:deluxe');
  assert.equal(S.releaseKey(null, false), null);

  assert.equal(store.isConfirmed('gone-now'), false);
  store.confirm('gone-now');
  assert.equal(store.isConfirmed('gone-now'), true);
  assert.equal(store.confirmedByYou('gone-now'), true);
  assert.equal(store.isConfirmed('gone-now:deluxe'), false, 'the deluxe edition is confirmed separately');
  assert.equal(S.createStore(storage).isConfirmed('gone-now'), true, 'confirmations are saved');
  store.unconfirm('gone-now');
  assert.equal(store.isConfirmed('gone-now'), false);

  // Owning it on vinyl counts, edition by edition; a record of format "Other" doesn't
  store.add({ artist: 'Bleachers', title: 'Strange Desire', releaseGroupId: 'strange', format: 'LP' });
  store.add({ artist: 'Bleachers', title: 'Bleachers (Deluxe Edition)', releaseGroupId: 'bleachers', format: 'Double LP' });
  store.add({ artist: 'Bleachers', title: 'Terrible Thrills', releaseGroupId: 'thrills', format: 'Other' });
  assert.equal(store.isConfirmed('strange'), true);
  assert.equal(store.confirmedByYou('strange'), false, 'not something you confirmed by hand');
  assert.equal(store.isConfirmed('bleachers:deluxe'), true);
  assert.equal(store.isConfirmed('bleachers'), false);
  assert.equal(store.isConfirmed('thrills'), false);
});

test('a confirmation is for one medium, and owning a CD says nothing about vinyl', () => {
  const store = S.createStore(S.memoryStorage());
  const [vinyl, cd] = S.MEDIA.map((medium) => S.releaseKey('strange', false, medium));
  store.add({ artist: 'Bleachers', title: 'Strange Desire', releaseGroupId: 'strange', format: 'CD' });
  assert.deepEqual([store.isConfirmed(vinyl), store.isConfirmed(cd)], [false, true]);
  store.confirm(vinyl);
  assert.deepEqual([store.confirmedByYou(vinyl), store.confirmedByYou(cd)], [true, false]);
});

test('backups carry vinyl confirmations', () => {
  const source = S.createStore(S.memoryStorage());
  source.confirm('gone-now');
  const target = S.createStore(S.memoryStorage());
  restore(target, source.exportJSON());
  assert.equal(target.confirmedByYou('gone-now'), true);
});

test('backups carry the wishlist too', () => {
  const source = S.createStore(S.memoryStorage());
  source.add({ artist: 'Weezer', title: 'Weezer', releaseGroupId: 'blue' });
  source.addToWishlist({ artist: 'Weezer', title: 'Pinkerton', releaseGroupId: 'pink' });
  source.addToWishlist({ artist: 'Weezer', title: 'Maladroit', releaseGroupId: 'mal' });

  const target = S.createStore(S.memoryStorage());
  target.add({ artist: 'Weezer', title: 'Maladroit', releaseGroupId: 'mal' }); // already have it here
  assert.deepEqual(restore(target, source.exportJSON()), { added: 1, skipped: 0, wishes: 1 });
  assert.deepEqual(target.wishlist().map((w) => w.title), ['Pinkerton'], 'albums you already have stay off the wishlist');
});

test('changing the artist name drops the old MusicBrainz artist link', () => {
  const store = S.createStore(S.memoryStorage());
  const record = store.add({ artist: 'Radiohead', title: 'Kid A', artistId: 'a1' });
  assert.equal(store.update(record.id, { artist: 'radiohead' }).artistId, 'a1');
  assert.equal(store.update(record.id, { artist: 'Thom Yorke' }).artistId, null);
});

test('a cover color is saved with the record without redrawing anything', () => {
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  const record = store.add({ artist: 'Radiohead', title: 'Kid A', releaseGroupId: 'rg-kida' });
  assert.equal(record.coverColor, null);
  let changes = 0;
  store.onChange(() => changes++);
  store.setCoverColor(record.id, 'rgb(12 34 56)');
  assert.equal(changes, 0, 'nothing on screen depends on it');
  assert.equal(store.get(record.id).coverColor, 'rgb(12 34 56)');
  assert.equal(S.createStore(storage).get(record.id).coverColor, 'rgb(12 34 56)', 'saved for next time');
  // Only colors in the form the app reads them are kept
  store.setCoverColor(record.id, 'red; background: url(x)');
  store.setCoverColor('no-such-record', 'rgb(1 2 3)');
  assert.equal(store.get(record.id).coverColor, 'rgb(12 34 56)');
  assert.equal(store.add({ artist: 'Radiohead', title: 'Amnesiac', coverColor: 'url(x)' }).coverColor, null);
});

test('a cover color goes with a new cover, and backups carry it', () => {
  const store = S.createStore(S.memoryStorage());
  const record = store.add({ artist: 'Radiohead', title: 'Kid A', releaseGroupId: 'rg-kida' });
  store.setCoverColor(record.id, 'rgb(12 34 56)');
  assert.equal(store.update(record.id, { notes: 'First pressing' }).coverColor, 'rgb(12 34 56)');

  const copy = S.createStore(S.memoryStorage());
  restore(copy, store.exportJSON());
  assert.equal(copy.all()[0].coverColor, 'rgb(12 34 56)');
  // Backups made before colors were saved still load
  restore(copy, JSON.stringify([{ artist: 'Portishead', title: 'Dummy' }]));
  assert.equal(copy.all()[1].coverColor, null);

  assert.equal(store.update(record.id, { releaseGroupId: 'rg-kida-deluxe' }).coverColor, null, 'the old color belongs to the old cover');
});

test('linkArtist fills in the artist id only on unlinked records with that name', () => {
  const store = S.createStore(S.memoryStorage());
  store.add({ artist: 'Nirvana', title: 'Nevermind' });
  store.add({ artist: 'nirvana', title: 'In Utero' });
  store.add({ artist: 'Nirvana', title: 'Local Anaesthetic', artistId: 'uk-nirvana' });
  store.add({ artist: 'Hole', title: 'Live Through This' });
  assert.equal(store.linkArtist('Nirvana', 'us-nirvana'), 2);
  const ids = store.all().map((r) => r.artistId);
  assert.deepEqual(ids, ['us-nirvana', 'us-nirvana', 'uk-nirvana', null]);
});

test('backups round trip and do not create duplicates', () => {
  const source = S.createStore(S.memoryStorage());
  source.add({ artist: 'Björk', title: 'Homogenic', format: 'Double LP' });
  source.add({ artist: 'Portishead', title: 'Dummy' });
  const backup = source.exportJSON();

  const target = S.createStore(S.memoryStorage());
  assert.deepEqual(restore(target, backup), { added: 2, skipped: 0, wishes: 0 });
  assert.deepEqual(restore(target, backup), { added: 0, skipped: 2, wishes: 0 });
  assert.equal(target.all()[0].format, 'Double LP');
  assert.deepEqual(restore(target, JSON.stringify([{ artist: 'Low', title: 'Things We Lost in the Fire' }, { title: 'No artist' }, { artist: 'low', title: 'things we lost in the fire' }])), { added: 1, skipped: 2, wishes: 0 });
  // A backup from another device skips albums you already have, even with different ids
  assert.deepEqual(restore(target, JSON.stringify([{ id: 'other-device', artist: 'portishead', title: 'Dummy' }])), { added: 0, skipped: 1, wishes: 0 });
  assert.throws(() => restore(target, '{"records": [}'), /valid backup/);
  assert.throws(() => restore(target, '{"hello": 1}'), /look like/);
});

test('fileContent reads UTF-8 and the encodings Excel saves text in', async () => {
  assert.equal(await S.fileContent(new TextEncoder().encode('﻿Artist,Title\nMotörhead,Ace of Spades')), 'Artist,Title\nMotörhead,Ace of Spades');
  const windows1252 = Uint8Array.from([...'Motörhead - Ace of Spades\nGuns N’ Roses - Appetite'], (ch) => (ch === '’' ? 0x92 : ch.charCodeAt(0)));
  assert.equal(await S.fileContent(windows1252), 'Motörhead - Ace of Spades\nGuns N’ Roses - Appetite', 'CSV saved by Excel on Windows');
  const utf16 = Uint8Array.from([0xff, 0xfe, ...Buffer.from('Artist\tTitle\nBjörk\tPost', 'utf16le')]);
  assert.equal(await S.fileContent(utf16), 'Artist\tTitle\nBjörk\tPost', 'Unicode Text saved by Excel');
});

const fixture = (name) => new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', name)));

test('fileContent reads the first sheet of an .xlsx file, and readImport reads it like a CSV', async () => {
  const read = S.readImport(await S.fileContent(fixture('records-xlsxwriter.xlsx')));
  assert.equal(read.kind, 'table');
  assert.deepEqual(read.columns, ['Artist', 'Album', 'Year', 'Format', 'Label', 'Notes']);
  assert.deepEqual(read.items, [
    { artist: 'Steely Dan', title: 'Aja', year: 1977, format: 'LP', notes: 'Label: ABC' },
    { artist: 'Motörhead', title: 'Ace of Spades', year: 1980, format: '45', notes: 'Signed; Label: Bronze' },
    { artist: 'Crosby, Stills & Nash', title: 'Crosby, Stills & Nash', year: 1969, format: 'LP', notes: 'Gatefold\nfirst press; Label: Atlantic' },
    { artist: 'Björk', title: 'Post', year: 1995, format: 'CD', notes: '' },
    { artist: 'Rush', title: 'Moving Pictures', year: 1981, format: 'Double LP', notes: '' },
    { artist: 'Weezer', title: 'Pinkerton', year: 1996, format: 'LP', notes: '' },
  ], 'a date in the Year column gives its year, and the second sheet is not read');
});

test('fileContent gives every cell of an .xlsx row as text, and reads a number as a date only when its format is a date', async () => {
  const rows = await S.fileContent(fixture('records-xlsxwriter-gaps.xlsx'));
  assert.deepEqual(rows, [['Artist', 'Album', 'Year', 'Format'], ['Portishead', 'Portishead', '', 'LP'], ['Steely Dan', 'Gaucho', '1980', 'LP']],
    'an empty cell in the middle is an empty string, and 0 "AD" is a number format, not a date');
});

test('fileContent reads the first sheet whose first row names the columns, or else the first sheet', async () => {
  const summaryFirst = S.readImport(await S.fileContent(fixture('records-summary-first.xlsx')));
  assert.deepEqual([summaryFirst.kind, summaryFirst.items.map((item) => `${item.artist} - ${item.title}`)], ['table', ['Steely Dan - Aja', 'Rush - Signals']],
    'a Summary sheet before the records is passed over');
  const noNames = S.readImport(await S.fileContent(fixture('records-no-column-names.xlsx')));
  assert.deepEqual([noNames.kind, noNames.items.map((item) => `${item.artist} - ${item.title}`)], ['list', ['Steely Dan - Gaucho']],
    'with no column names anywhere, the first sheet reads like two columns pasted in');
});

test('fileContent reads .xlsx files from LibreOffice and from workbooks dated from 1904', async () => {
  const libreoffice = S.readImport(await S.fileContent(fixture('records-libreoffice.xlsx')));
  assert.deepEqual(libreoffice.items.map((item) => [item.title, item.year]), [['Dummy', 1994], ['Kid A', 2000]]);
  const mac = S.readImport(await S.fileContent(fixture('records-openpyxl-1904.xlsx')));
  assert.deepEqual(mac.items, [{ artist: 'Pink Floyd', title: 'The Dark Side of the Moon', year: 1973, format: null, notes: '' }]);
});

test('fileContent says to save as CSV for Numbers, old Excel, damaged files and browsers that cannot unzip', async () => {
  await assert.rejects(S.fileContent(fixture('records.numbers')), /can't read Numbers or old Excel \(\.xls\) files/);
  await assert.rejects(S.fileContent(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1])), /can't read Numbers or old Excel \(\.xls\) files/);
  await assert.rejects(S.fileContent(fixture('records-xlsxwriter.xlsx').slice(0, 2000)), /couldn't be read\. Save the sheet as CSV/);
  const unzip = globalThis.DecompressionStream;
  delete globalThis.DecompressionStream;
  try {
    await assert.rejects(S.fileContent(fixture('records-xlsxwriter.xlsx')), /This browser can't open Excel files\. Save the sheet as CSV/);
  } finally {
    globalThis.DecompressionStream = unzip;
  }
});

test('readImport knows a backup from a list that starts with a bracket', () => {
  const source = S.createStore(S.memoryStorage());
  source.add({ artist: 'Portishead', title: 'Dummy', releaseGroupId: 'rg-dummy' });
  source.addToWishlist({ artist: 'Portishead', title: 'Third' });
  const backup = S.readImport(source.exportJSON());
  assert.equal(backup.kind, 'backup');
  assert.deepEqual([backup.records.map((r) => r.releaseGroupId), backup.wishlist.map((w) => w.title)], [['rg-dummy'], ['Third']]);
  assert.deepEqual(S.readImport('[]').records, [], 'an empty backup from an early version');
  const list = S.readImport('[Signed] Rush - 2112');
  assert.deepEqual([list.kind, list.items[0].artist], ['list', '[Signed] Rush']);
});

test('records remember when they last changed', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01T00:00:00Z') });
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  const record = store.add({ artist: 'Steely Dan', title: 'Aja' });
  assert.equal(record.updatedAt, '2026-01-01T00:00:00.000Z');

  t.mock.timers.setTime(Date.parse('2026-02-01T00:00:00Z'));
  store.update(record.id, { notes: 'Signed' });
  t.mock.timers.setTime(Date.parse('2026-03-01T00:00:00Z'));
  const saved = S.createStore(storage).get(record.id);
  assert.equal(saved.updatedAt, '2026-02-01T00:00:00.000Z');
  assert.equal(saved.addedAt, '2026-01-01T00:00:00.000Z');

  store.linkArtist('Steely Dan', 'sd');
  assert.equal(store.get(record.id).updatedAt, '2026-03-01T00:00:00.000Z');

  t.mock.timers.setTime(Date.parse('2026-04-01T00:00:00Z'));
  const wish = store.addToWishlist({ artist: 'Can', title: 'Ege Bamyasi' });
  t.mock.timers.setTime(Date.parse('2026-05-01T00:00:00Z'));
  store.removeFromWishlist(wish.id);
  const got = store.add({ ...wish, id: null, addedAt: null });
  assert.equal(got.updatedAt, '2026-05-01T00:00:00.000Z', 'a wish you got counts as changed when you got it');
});

test('backups keep the time each record last changed', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01T00:00:00Z') });
  const source = S.createStore(S.memoryStorage());
  source.add({ artist: 'Steely Dan', title: 'Aja' });

  t.mock.timers.setTime(Date.parse('2026-06-01T00:00:00Z'));
  const target = S.createStore(S.memoryStorage());
  restore(target, source.exportJSON());
  restore(target, JSON.stringify([{ artist: 'Can', title: 'Tago Mago', addedAt: '2020-05-05T00:00:00.000Z' }]));
  const byTitle = Object.fromEntries(target.all().map((r) => [r.title, r.updatedAt]));
  assert.equal(byTitle.Aja, '2026-01-01T00:00:00.000Z');
  assert.equal(byTitle['Tago Mago'], '2020-05-05T00:00:00.000Z', 'an older backup counts from when the record was added');
});

test('deleting leaves a marker with the time, and adding it back clears the marker', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01T00:00:00Z') });
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  const aja = store.add({ artist: 'Steely Dan', title: 'Aja' });
  const gaucho = store.add({ artist: 'Steely Dan', title: 'Gaucho' });
  const wish = store.addToWishlist({ artist: 'Can', title: 'Tago Mago' });
  const gotIt = store.addToWishlist({ artist: 'Can', title: 'Ege Bamyasi' });
  store.confirm('rg-x');

  t.mock.timers.setTime(Date.parse('2026-02-01T00:00:00Z'));
  const at = '2026-02-01T00:00:00.000Z';
  store.remove(aja.id);
  store.removeMany([gaucho.id]);
  store.removeFromWishlist(wish.id);
  store.add({ ...gotIt, id: null, addedAt: null });
  store.unconfirm('rg-x');
  assert.deepEqual(S.createStore(storage).syncState().deleted, {
    records: { [aja.id]: at, [gaucho.id]: at },
    wishlist: { [wish.id]: at, [gotIt.id]: at },
    confirmed: { 'rg-x': at },
  });

  t.mock.timers.setTime(Date.parse('2026-03-01T00:00:00Z'));
  store.add(aja);
  store.addToWishlist(wish);
  store.confirm('rg-x');
  const state = S.createStore(storage).syncState();
  assert.deepEqual(state.deleted, { records: { [gaucho.id]: at }, wishlist: { [gotIt.id]: at }, confirmed: {} });
  assert.equal(state.confirmed['rg-x'], '2026-03-01T00:00:00.000Z');
});

test('confirmations saved before they had times are kept, with an unknown time', () => {
  const storage = S.memoryStorage();
  storage.setItem('recordcatalog.confirmed.v1', JSON.stringify(['rg-a', 'rg-b:deluxe']));
  const store = S.createStore(storage);
  assert.equal(store.confirmedByYou('rg-a'), true);
  assert.deepEqual(store.syncState().confirmed, { 'rg-a': '1970-01-01T00:00:00.000Z', 'rg-b:deluxe': '1970-01-01T00:00:00.000Z' });
  assert.equal(S.createStore(storage).confirmedByYou('rg-b:deluxe'), true, 'still there the next time the app opens');
});

test('importing a backup brings back what you deleted, as a change made now', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01T00:00:00Z') });
  const store = S.createStore(S.memoryStorage());
  const aja = store.add({ artist: 'Steely Dan', title: 'Aja' });
  const wish = store.addToWishlist({ artist: 'Can', title: 'Tago Mago' });
  store.confirm('rg-x');
  const backup = store.exportJSON();

  t.mock.timers.setTime(Date.parse('2026-02-01T00:00:00Z'));
  store.remove(aja.id);
  store.removeFromWishlist(wish.id);
  store.unconfirm('rg-x');
  t.mock.timers.setTime(Date.parse('2026-03-01T00:00:00Z'));
  restore(store, backup);
  const state = store.syncState();
  assert.equal(state.records[0].updatedAt, '2026-03-01T00:00:00.000Z');
  assert.equal(state.wishlist[0].updatedAt, '2026-03-01T00:00:00.000Z');
  assert.equal(state.confirmed['rg-x'], '2026-03-01T00:00:00.000Z');
  assert.deepEqual(state.deleted, { records: {}, wishlist: {}, confirmed: {} });

  const elsewhere = S.createStore(S.memoryStorage());
  restore(elsewhere, backup);
  assert.equal(elsewhere.syncState().confirmed['rg-x'], '1970-01-01T00:00:00.000Z', 'a backup does not say when you confirmed');
});

const at = (month) => `2026-${String(month).padStart(2, '0')}-01T00:00:00.000Z`;
const steelyDan = (id, title, fields = {}) => ({ id, artist: 'Steely Dan', title, format: 'LP', addedAt: at(1), ...fields });
function syncState({ records = [], wishlist = [], confirmed = {}, deleted = {} } = {}) {
  return { records, wishlist, confirmed, deleted: { records: {}, wishlist: {}, confirmed: {}, ...deleted } };
}
const titles = (list) => list.map((record) => record.title);

test('a merge keeps the newer copy of each record, as a whole, and every record from either side', () => {
  const mine = syncState({ records: [steelyDan('aja', 'Aja', { notes: 'Signed', updatedAt: at(2) }), steelyDan('gaucho', 'Gaucho')] });
  const theirs = syncState({ records: [steelyDan('aja', 'Aja', { format: 'Double LP', notes: '', updatedAt: at(3) }), steelyDan('katy', 'Katy Lied')] });
  const merged = S.mergeSyncStates(mine, theirs);
  assert.deepEqual(merged.records.find((r) => r.id === 'aja'), theirs.records[0]);
  assert.deepEqual(merged.records.map((r) => r.id).sort(), ['aja', 'gaucho', 'katy']);
});

test('a record saved before records had a change time counts from when it was added', () => {
  const mine = syncState({ records: [steelyDan('aja', 'Aja', { addedAt: at(3) }), steelyDan('gaucho', 'Gaucho', { addedAt: at(1) })] });
  const theirs = syncState({ deleted: { records: { aja: at(2), gaucho: at(2) } } });
  assert.deepEqual(titles(S.mergeSyncStates(mine, theirs).records), ['Aja']);
});

test('a deletion wins over any copy that is not newer, and a later edit brings the record back', () => {
  const mine = syncState({ records: [steelyDan('aja', 'Aja', { updatedAt: at(2) }), steelyDan('gaucho', 'Gaucho', { updatedAt: at(4) }), steelyDan('katy', 'Katy Lied', { updatedAt: at(3) })] });
  const theirs = syncState({ deleted: { records: { aja: at(3), gaucho: at(3), katy: at(3) } } });
  const merged = S.mergeSyncStates(mine, theirs);
  assert.deepEqual(titles(merged.records), ['Gaucho']);
  assert.deepEqual(merged.deleted.records, { aja: at(3), katy: at(3) }, 'a deletion at the same moment as an edit wins');

  const deletedTwice = S.mergeSyncStates(syncState({ deleted: { records: { aja: at(2) } } }), syncState({ deleted: { records: { aja: at(4) } } }));
  const editedBetween = syncState({ records: [steelyDan('aja', 'Aja', { updatedAt: at(3) })] });
  assert.deepEqual(S.mergeSyncStates(deletedTwice, editedBetween).records, [], 'the later of two deletions counts');
});

test('the wishlist merges the same way as the records', () => {
  const mine = syncState({ wishlist: [steelyDan('w1', 'Aja', { notes: 'Any pressing', updatedAt: at(2) }), steelyDan('w2', 'Gaucho', { updatedAt: at(2) })] });
  const theirs = syncState({ wishlist: [steelyDan('w1', 'Aja', { notes: 'Japan pressing', updatedAt: at(3) })], deleted: { wishlist: { w2: at(3) } } });
  const merged = S.mergeSyncStates(mine, theirs);
  assert.deepEqual(merged.wishlist.map((w) => w.notes), ['Japan pressing']);
  assert.deepEqual(merged.deleted.wishlist, { w2: at(3) });
});

test('a vinyl confirmation follows the latest change on either device', () => {
  const mine = syncState({ confirmed: { 'rg-a': at(1), 'rg-old': '1970-01-01T00:00:00.000Z' }, deleted: { confirmed: { 'rg-b': at(2) } } });
  const theirs = syncState({ confirmed: { 'rg-b': at(3), 'rg-c': at(1) }, deleted: { confirmed: { 'rg-a': at(2), 'rg-old': at(1) } } });
  const merged = S.mergeSyncStates(mine, theirs);
  assert.deepEqual(merged.confirmed, { 'rg-b': at(3), 'rg-c': at(1) });
  assert.deepEqual(merged.deleted.confirmed, { 'rg-a': at(2), 'rg-old': at(1) });
});

test('a merge keeps one copy per album, the one added first', () => {
  const mine = syncState({ records: [
    steelyDan('m-aja', 'Aja', { releaseGroupId: 'rg-aja', addedAt: at(2) }),
    steelyDan('m-gaucho', 'gaucho', { addedAt: at(1) }),
  ] });
  const theirs = syncState({ records: [
    steelyDan('t-aja', 'Aja', { releaseGroupId: 'rg-aja', notes: 'Second copy', addedAt: at(1) }),
    steelyDan('t-gaucho', 'Gaucho (Remastered)', { releaseGroupId: 'rg-gaucho', addedAt: at(2) }),
    steelyDan('t-aja-deluxe', 'Aja (Deluxe Edition)', { releaseGroupId: 'rg-aja', addedAt: at(3) }),
    { id: 't-blue', artist: 'Weezer', title: 'Weezer', releaseGroupId: 'rg-blue', addedAt: at(1) },
    { id: 't-green', artist: 'Weezer', title: 'Weezer', releaseGroupId: 'rg-green', addedAt: at(2) },
    { id: 't-typed', artist: 'weezer', title: 'weezer', addedAt: at(3) },
  ] });
  const merged = S.mergeSyncStates(mine, theirs);
  assert.deepEqual(merged.records.map((r) => r.id), ['m-gaucho', 't-aja', 't-blue', 't-green', 't-aja-deluxe']);
  for (const [i, a] of merged.records.entries()) {
    for (const b of merged.records.slice(i + 1)) assert.equal(S.sameAlbum(a, b), false, `${a.id} and ${b.id} are the same album`);
  }
  const wishes = S.mergeSyncStates(syncState({ wishlist: [steelyDan('w1', 'Aja', { addedAt: at(2) })] }), syncState({ wishlist: [steelyDan('w2', 'aja', { addedAt: at(1) })] }));
  assert.deepEqual(wishes.wishlist.map((w) => w.id), ['w2'], 'the wishlist keeps one copy too');
});

test('a merge keeps an album on both media, whichever device added which, in either order', () => {
  const lp = syncState({ records: [steelyDan('lp', 'Aja', { releaseGroupId: 'rg-aja', format: 'LP', addedAt: at(1) })], wishlist: [steelyDan('w-cd', 'Gaucho', { format: 'CD', addedAt: at(1) })] });
  const cd = syncState({ records: [
    steelyDan('cd', 'Aja', { releaseGroupId: 'rg-aja', format: 'CD', addedAt: at(2) }),
    steelyDan('cd-typed', 'aja', { format: 'Double CD', addedAt: at(3) }),
    steelyDan('lp-gaucho', 'Gaucho', { format: 'LP', addedAt: at(1) }),
  ] });
  const merged = S.mergeSyncStates(lp, cd);
  assert.deepEqual(merged.records.map((r) => r.id).sort(), ['cd', 'lp', 'lp-gaucho'], 'one copy on each medium');
  assert.deepEqual(merged.wishlist.map((w) => w.id), ['w-cd'], 'owning the vinyl keeps the wish for the CD');
  assert.deepEqual(S.mergeSyncStates(cd, lp), merged);
  assert.deepEqual(S.mergeSyncStates(merged, cd), merged);
});

test('a merge takes a wish off the wishlist when you own the album', () => {
  const mine = syncState({ records: [steelyDan('aja', 'Aja', { releaseGroupId: 'rg-aja' })] });
  const theirs = syncState({ wishlist: [steelyDan('w1', 'Aja', { releaseGroupId: 'rg-aja' }), steelyDan('w2', 'Aja (Deluxe Edition)', { releaseGroupId: 'rg-aja' })] });
  assert.deepEqual(titles(S.mergeSyncStates(mine, theirs).wishlist), ['Aja (Deluxe Edition)']);
});

test('a merge gives the same result in either order, and merging again changes nothing', () => {
  const mine = syncState({
    records: [steelyDan('aja', 'Aja', { notes: 'mine' }), steelyDan('gaucho', 'Gaucho', { updatedAt: at(2) }), steelyDan('m-katy', 'Katy Lied', { addedAt: at(2) })],
    wishlist: [steelyDan('w1', 'Pretzel Logic')],
    confirmed: { 'rg-a': at(2) },
    deleted: { records: { royal: at(2) } },
  });
  const theirs = syncState({
    records: [steelyDan('aja', 'Aja', { notes: 'theirs' }), steelyDan('royal', 'The Royal Scam', { updatedAt: at(1) }), steelyDan('t-katy', 'Katy Lied')],
    wishlist: [steelyDan('w2', 'Gaucho')],
    confirmed: { 'rg-b': at(1) },
    deleted: { records: { gaucho: at(3) }, confirmed: { 'rg-a': at(3) } },
  });
  const merged = S.mergeSyncStates(mine, theirs);
  assert.deepEqual(S.mergeSyncStates(theirs, mine), merged, 'either order');
  assert.equal(JSON.stringify(S.mergeSyncStates(theirs, mine)), JSON.stringify(merged), 'written the same way');
  assert.deepEqual(S.mergeSyncStates(merged, theirs), merged, 'merging again');
  assert.deepEqual(S.mergeSyncStates(merged, mine), merged);
  assert.deepEqual(S.mergeSyncStates(merged, merged), merged);
});

test('merging thousands of records stays fast', () => {
  const big = (prefix, offset) => syncState({ records: Array.from({ length: 3000 }, (_, i) => ({
    id: `${prefix}${i}`, artist: `Artist ${(i + offset) % 400}`, title: `Album ${i + offset}`, releaseGroupId: i % 3 ? `rg-${i + offset}` : null, addedAt: at(1),
  })) });
  const start = process.hrtime.bigint();
  const merged = S.mergeSyncStates(big('m', 0), big('t', 1500));
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  assert.equal(merged.records.length, 4500);
  assert.ok(ms < 1000, `took ${ms.toFixed(0)} ms`);
});

test('two devices that sync end up with the same collection', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(at(1)) });
  const pc = S.createStore(S.memoryStorage());
  pc.add({ artist: 'Steely Dan', title: 'Aja' });
  pc.add({ artist: 'Steely Dan', title: 'Gaucho' });
  const phone = S.createStore(S.memoryStorage());
  restore(phone, pc.exportJSON());
  phone.add({ artist: 'Can', title: 'Tago Mago' });
  t.mock.timers.setTime(Date.parse('2026-01-02T00:00:00.000Z'));
  pc.add({ artist: 'Can', title: 'tago mago' });
  let copy = null;
  const sync = (device) => {
    if (copy) device.applySyncState(JSON.parse(JSON.stringify(copy)));
    copy = device.syncState();
  };

  sync(phone);
  sync(pc);
  sync(phone);
  assert.deepEqual(titles(phone.all()).sort(), ['Aja', 'Gaucho', 'Tago Mago']);
  assert.deepEqual(phone.all(), pc.all());

  t.mock.timers.setTime(Date.parse(at(2)));
  phone.remove(phone.all().find((r) => r.title === 'Gaucho').id);
  pc.update(pc.all().find((r) => r.title === 'Aja').id, { notes: 'Signed' });
  sync(phone);
  sync(pc);
  sync(phone);
  assert.deepEqual(pc.all().map((r) => [r.title, r.notes]).sort(), [['Aja', 'Signed'], ['Tago Mago', '']]);
  assert.deepEqual(phone.all(), pc.all());
});

test('applySyncState saves the merge and tells the app only when something changed', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(at(1)) });
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  const gaucho = store.add({ artist: 'Steely Dan', title: 'Gaucho' });
  let changes = 0;
  store.onChange(() => changes++);
  const theirs = syncState({ records: [steelyDan('katy', 'Katy Lied')], deleted: { records: { [gaucho.id]: at(2) } } });

  store.applySyncState(theirs);
  assert.deepEqual(titles(S.createStore(storage).all()), ['Katy Lied']);
  assert.equal(changes, 1);
  store.applySyncState(theirs);
  assert.equal(changes, 1, 'nothing new the second time');
});

test('applySyncState leaves out what it cannot read from the other device', () => {
  const store = S.createStore(S.memoryStorage());
  store.applySyncState({
    records: [null, { id: 5, artist: 'Can', title: 'Future Days' }, { id: 'no-title', artist: 'Can' }, steelyDan('aja', 'Aja')],
    wishlist: 'not a list',
    confirmed: { 'rg-a': 5, 'rg-b': at(1) },
    deleted: 'not markers',
  });
  store.applySyncState(null);
  assert.deepEqual(titles(store.all()), ['Aja']);
  assert.deepEqual(store.syncState().confirmed, { 'rg-b': at(1) });
});

test('saving a cover color does not count as a change to the record', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(at(1)) });
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  const record = store.add({ artist: 'Steely Dan', title: 'Aja' });
  t.mock.timers.setTime(Date.parse(at(2)));
  store.setCoverColor(record.id, 'rgb(12 34 56)');
  const saved = S.createStore(storage).get(record.id);
  assert.equal(saved.coverColor, 'rgb(12 34 56)');
  assert.equal(saved.updatedAt, at(1));
});

test('two tabs open at once keep both their changes', () => {
  const shared = S.memoryStorage();
  const first = S.createStore(shared);
  const second = S.createStore(shared);
  let shown = 0;
  second.onChange(() => shown++);

  first.setPref('sort', 'year');
  second.reload();
  assert.equal(shown, 0, 'a preference saved in the other tab changes nothing that syncs');

  first.add({ artist: 'Steely Dan', title: 'Aja' });
  second.reload();
  assert.equal(shown, 1, 'the other tab shows the new record');
  second.add({ artist: 'Radiohead', title: 'OK Computer' });
  assert.deepEqual(titles(S.createStore(shared).all()), ['Aja', 'OK Computer']);
});

test('unreadable saved data is set aside instead of overwritten', () => {
  const storage = S.memoryStorage();
  storage.setItem(S.KEYS.records, '{oops');
  const store = S.createStore(storage);
  assert.equal(store.all().length, 0);
  assert.equal(storage.getItem(`${S.KEYS.records}.unreadable`), '{oops');
});

test('a store without storage still works for the visit', () => {
  const store = S.createStore(null);
  assert.equal(store.persistent, false);
  store.add({ artist: 'Can', title: 'Tago Mago' });
  assert.equal(store.all().length, 1);
});

test('a saved discography goes stale after a week and is dropped after four', (t) => {
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  store.saveDiscography('a1', { name: 'Radiohead', groups: [] });
  assert.equal(store.getDiscography('a1').name, 'Radiohead');
  assert.equal(store.discographyStale(store.getDiscography('a1')), false);
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const clock = t.mock.method(Date, 'now', () => now + 8 * day);
  assert.equal(store.getDiscography('a1').name, 'Radiohead', 'still shown while a new copy loads');
  assert.equal(store.discographyStale(store.getDiscography('a1')), true);
  clock.mock.mockImplementation(() => now + 29 * day);
  assert.equal(store.getDiscography('a1'), null);
  store.saveDiscography('a2', { name: 'Portishead', groups: [] });
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(S.KEYS.discographies))), ['a2'], 'saving clears out copies older than four weeks');
});

test('saving a discography keeps the time it was fetched, when it has one', () => {
  const store = S.createStore(S.memoryStorage());
  const fetchedAt = Date.now() - 3 * 24 * 60 * 60 * 1000;
  assert.equal(store.saveDiscography('a1', { name: 'Radiohead', groups: [], fetchedAt }).fetchedAt, fetchedAt);
});

test('discographies cached under older rules are cleared', () => {
  const storage = S.memoryStorage();
  const old = [...[1, 2, 3, 4, 5, 6].map((v) => `recordcatalog.discographies.v${v}`), 'alexandria.discographies.v6'];
  for (const key of old) storage.setItem(key, '{"a1":{"groups":[]}}');
  const store = S.createStore(storage);
  for (const key of old) assert.equal(storage.getItem(key), null, key);
  assert.equal(store.getDiscography('a1'), null, 'a copy that says nothing about CDs is not used');
});

// What the app saved before it was called Alexandria: the same state, under recordcatalog. keys.
const PRE_ALEXANDRIA = {
  'recordcatalog.records.v1': JSON.stringify([{ id: 'r1', artist: 'Can', title: 'Ege Bamyasi', year: 1972, format: 'LP', notes: '', addedAt: '2020-01-01T00:00:00.000Z', updatedAt: '2021-01-01T00:00:00.000Z' }]),
  'recordcatalog.wishlist.v1': JSON.stringify([{ id: 'w1', artist: 'Neu!', title: 'Neu! 75', format: 'LP', notes: '', addedAt: '2020-02-01T00:00:00.000Z', updatedAt: '2020-02-01T00:00:00.000Z' }]),
  'recordcatalog.confirmed.v2': JSON.stringify({ 'rg-a': '2022-01-01T00:00:00.000Z' }),
  'recordcatalog.deleted.v1': JSON.stringify({ records: { gone: '2022-02-01T00:00:00.000Z' }, wishlist: {}, confirmed: {} }),

  'recordcatalog.prefs.v1': JSON.stringify({ sort: 'artist', vinylOnly: false }),
  'recordcatalog.records.v1.unreadable': '[{"id": broken',
};
const renamed = (old) => old.replace(/^recordcatalog\./, 'alexandria.');

// Like localStorage, and it can list what it holds.
function memoryStorageWith(entries) {
  const data = new Map(Object.entries(entries));
  return {
    keys: () => [...data.keys()].sort(),
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => void data.set(key, String(value)),
    removeItem: (key) => void data.delete(key),
  };
}
const contents = (storage) => Object.fromEntries(storage.keys().map((key) => [key, storage.getItem(key)]));

test('what was saved under the old recordcatalog. keys moves to the alexandria. keys unchanged', () => {
  const storage = memoryStorageWith(PRE_ALEXANDRIA);
  const store = S.createStore(storage);
  for (const [old, value] of Object.entries(PRE_ALEXANDRIA)) {
    assert.equal(storage.getItem(renamed(old)), value, `${renamed(old)} holds what ${old} held`);
    assert.equal(storage.getItem(old), null, `${old} is gone`);
  }
  assert.deepEqual(store.all().map((r) => [r.title, r.updatedAt]), [['Ege Bamyasi', '2021-01-01T00:00:00.000Z']]);
  assert.deepEqual(store.wishlist().map((w) => w.title), ['Neu! 75']);
  assert.equal(store.confirmedByYou('rg-a'), true);
  assert.deepEqual(store.syncState().deleted.records, { gone: '2022-02-01T00:00:00.000Z' });
  assert.equal(store.getPref('sort', 'added'), 'artist');
});

test('when both an old and a new key are saved, the new one is kept and the old one dropped', () => {
  const storage = memoryStorageWith(PRE_ALEXANDRIA);
  const newer = JSON.stringify([{ id: 'r2', artist: 'Faust', title: 'IV', format: 'LP', notes: '', addedAt: '2023-01-01T00:00:00.000Z', updatedAt: '2023-01-01T00:00:00.000Z' }]);
  storage.setItem('alexandria.records.v1', newer);
  const store = S.createStore(storage);
  assert.equal(storage.getItem('alexandria.records.v1'), newer);
  assert.equal(storage.getItem('recordcatalog.records.v1'), null);
  assert.deepEqual(store.all().map((r) => r.title), ['IV']);
});

test('opening the app again after the move changes nothing', () => {
  const storage = memoryStorageWith(PRE_ALEXANDRIA);
  S.createStore(storage);
  const after = contents(storage);
  S.createStore(storage);
  assert.deepEqual(contents(storage), after);
  assert.ok(storage.keys().every((key) => key.startsWith('alexandria.')), storage.keys().join(', '));
});

test('old confirmations and old discography caches from before Alexandria are still upgraded and cleared', () => {
  const storage = memoryStorageWith({ 'recordcatalog.confirmed.v1': JSON.stringify(['rg-a']) });
  for (const v of [1, 2, 3, 4, 5]) storage.setItem(`recordcatalog.discographies.v${v}`, '{"a1":{"groups":[]}}');
  const store = S.createStore(storage);
  assert.equal(store.confirmedByYou('rg-a'), true);
  assert.deepEqual(JSON.parse(storage.getItem('alexandria.confirmed.v2')), { 'rg-a': '1970-01-01T00:00:00.000Z' });
  assert.equal(storage.getItem('recordcatalog.confirmed.v1'), null);
  for (const v of [1, 2, 3, 4, 5]) assert.equal(storage.getItem(`recordcatalog.discographies.v${v}`), null);
});

test('a confirmed.v2 saved under the old name wins over a confirmed.v1 saved even earlier', () => {
  const storage = memoryStorageWith({
    'recordcatalog.confirmed.v1': JSON.stringify(['rg-old']),
    'recordcatalog.confirmed.v2': JSON.stringify({ 'rg-new': '2022-01-01T00:00:00.000Z' }),
  });
  const store = S.createStore(storage);
  assert.equal(store.confirmedByYou('rg-new'), true);
  assert.equal(store.confirmedByYou('rg-old'), false);
  assert.equal(storage.getItem('recordcatalog.confirmed.v2'), null);
  assert.deepEqual(storage.keys(), ['alexandria.confirmed.v2']);
});

test('storage that refuses every call still opens, with nothing saved', () => {
  const refuse = () => {
    throw new Error('SecurityError');
  };
  const store = S.createStore({ getItem: refuse, setItem: refuse, removeItem: refuse });
  assert.deepEqual(store.all(), []);
});

test('a backup made before Alexandria, or with no app name, still imports', () => {
  const record = { artist: 'Can', title: 'Tago Mago' };
  for (const app of ['recordcatalog', 'alexandria', undefined]) {
    const target = S.createStore(S.memoryStorage());
    const text = JSON.stringify({ app, version: 3, records: [record], wishlist: [], vinylConfirmed: [] });
    assert.deepEqual(restore(target, text), { added: 1, skipped: 0, wishes: 0 }, `app: ${app}`);
  }
  assert.equal(JSON.parse(S.createStore(S.memoryStorage()).exportJSON()).app, 'alexandria');
});

test('categoryOf sorts release groups into filter buckets', () => {
  assert.equal(S.categoryOf({ primaryType: 'Album', secondaryTypes: [] }), 'album');
  assert.equal(S.categoryOf({ primaryType: 'EP' }), 'ep');
  assert.equal(S.categoryOf({ primaryType: 'Single', secondaryTypes: [] }), 'single');
  assert.equal(S.categoryOf({ primaryType: 'Album', secondaryTypes: ['Live'] }), 'live');
  assert.equal(S.categoryOf({ primaryType: 'Album', secondaryTypes: ['Compilation'] }), 'compilation');
  assert.equal(S.categoryOf({ primaryType: 'Album', secondaryTypes: ['Soundtrack'] }), 'other');
  assert.equal(S.categoryOf({ primaryType: 'Broadcast', secondaryTypes: [] }), 'other');
});

const radiohead = { id: 'a1', name: 'Radiohead' };
const album = (id, title, date, secondaryTypes = []) => ({ id, title, date, primaryType: 'Album', secondaryTypes });

test('compareDiscography matches by release group id, then by title', () => {
  const groups = [
    album('g1', 'Pablo Honey', '1993-02-22'),
    album('g2', 'The Bends', '1995-03-13'),
    album('g3', 'OK Computer', '1997-05-21'),
    album('g4', 'I Might Be Wrong', '2001-11-12', ['Live']),
  ];
  const records = [
    { id: 'r1', artist: 'Radiohead', title: 'OK Computer OKNOTOK', releaseGroupId: 'g3', format: 'LP' },
    { id: 'r2', artist: 'radiohead', title: 'The Bends (Remastered)', format: 'LP' },
    { id: 'r3', artist: 'Radiohead', title: 'Kid A Mnesia', format: 'LP' },
    { id: 'r4', artist: 'Portishead', title: 'Pablo Honey', format: 'LP' },
    { id: 'r5', artist: 'The Other Radiohead', title: 'Pablo Honey', artistId: 'a2', format: 'LP' },
  ];
  const { items, unmatched } = S.compareDiscography(groups, records, radiohead);
  const owned = Object.fromEntries(items.map((item) => [item.group.id, item.records.map((r) => r.id)]));
  assert.deepEqual(owned, { g1: [], g2: ['r2'], g3: ['r1'], g4: [] });
  assert.deepEqual(unmatched.map((r) => r.id), ['r3']);
});

test('a record whose artist id belongs to someone else is not matched by name', () => {
  const groups = [album('g1', 'Bleach', '1989')];
  const records = [{ id: 'r1', artist: 'Nirvana', title: 'Bleach', artistId: 'uk-nirvana' }];
  const { items } = S.compareDiscography(groups, records, { id: 'us-nirvana', name: 'Nirvana' });
  assert.deepEqual(items[0].records, []);
});

test('a 45 goes to the single when an album shares its title', () => {
  const groups = [album('lp', 'Help!', '1965'), { id: 'sg', title: 'Help!', date: '1965', primaryType: 'Single', secondaryTypes: [] }];
  const records = [
    { id: 'r1', artist: 'The Beatles', title: 'Help!', format: '45' },
    { id: 'r2', artist: 'Beatles', title: 'Help!', format: 'LP' },
  ];
  const { items } = S.compareDiscography(groups, records, { id: 'b', name: 'The Beatles' });
  assert.deepEqual(items.map((item) => item.records.map((r) => r.id)), [['r2'], ['r1']]);
  const cds = [{ id: 'c1', artist: 'The Beatles', title: 'Help!', format: 'CD single' }, { id: 'c2', artist: 'The Beatles', title: 'Help!', format: 'CD' }];
  const onCd = S.compareDiscography(groups, [...records, ...cds], { id: 'b', name: 'The Beatles' }, 'cd');
  assert.deepEqual(onCd.items.map((item) => item.records.map((r) => r.id)), [['c2'], ['c1']], 'so does a CD single');
});

test('a discography compares with the records on one medium', () => {
  const groups = [
    { ...album('okc', 'OK Computer', '1997'), vinyl: true, cd: true, cassette: true, deluxe: { title: 'OK Computer (Deluxe Edition)', date: '2009', vinyl: false, cd: true, releaseIds: [] } },
    { ...album('kida', 'Kid A', '2000'), vinyl: true, small: true, cd: false },
  ];
  const records = [
    { id: 'lp', artist: 'Radiohead', title: 'OK Computer', releaseGroupId: 'okc', format: 'LP' },
    { id: 'cd', artist: 'Radiohead', title: 'Kid A', releaseGroupId: 'kida', format: 'CD' },
    { id: 'stray', artist: 'Radiohead', title: 'A Fan Mix', format: 'CD' },
    { id: 'tape', artist: 'Radiohead', title: 'OK Computer', format: 'Cassette' },
  ];
  const lines = (medium) => {
    const { items, unmatched } = S.compareDiscography(groups, records, radiohead, medium);
    return [items.map((item) => [item.key, item.listed, item.small, item.records.map((r) => r.id)]), unmatched.map((r) => r.id)];
  };
  assert.deepEqual(lines('vinyl'), [[['okc', true, false, ['lp']], ['okc:deluxe', false, false, []], ['kida', true, true, []]], []]);
  assert.deepEqual(lines('cd'), [[['okc:cd', true, false, []], ['okc:deluxe:cd', true, false, []], ['kida:cd', false, false, ['cd']]], ['stray']]);
  assert.deepEqual(lines('cassette'), [[['okc:cassette', true, false, ['tape']], ['okc:deluxe:cassette', false, false, []], ['kida:cassette', false, false, []]], []]);
});

test('a deluxe edition is its own entry, right after the original', () => {
  const weezer = { id: 'w', name: 'Weezer' };
  const groups = [
    { ...album('blue', 'Weezer', '1994'), vinyl: true },
    { ...album('pink', 'Pinkerton', '1996'), vinyl: true, deluxe: { title: 'Pinkerton (Deluxe Edition)', date: '2010', vinyl: false, releaseIds: ['pink-dlx-cd'] } },
  ];
  const records = [
    { id: 'r1', artist: 'Weezer', title: 'Pinkerton', releaseGroupId: 'pink', format: 'LP' },
    { id: 'r2', artist: 'Weezer', title: 'Pinkerton (Deluxe Edition)', format: 'Double LP' }, // typed in by hand
    { id: 'r3', artist: 'Weezer', title: 'Pinkerton', releaseGroupId: 'pink', releaseId: 'pink-dlx-cd', format: 'LP' }, // added by barcode
    { id: 'r4', artist: 'Weezer', title: 'Weezer (Deluxe Edition)', format: 'LP' }, // no deluxe known for this one
  ];
  const { items } = S.compareDiscography(groups, records, weezer);
  assert.deepEqual(items.map((item) => [item.key, item.title, item.listed, item.records.map((r) => r.id)]), [
    ['blue', 'Weezer', true, ['r4']],
    ['pink', 'Pinkerton', true, ['r1']],
    ['pink:deluxe', 'Pinkerton (Deluxe Edition)', false, ['r2', 'r3']],
  ]);
});

test('pickRandom avoids recent picks until it runs out of others', () => {
  const pool = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  for (let i = 0; i < 30; i++) assert.equal(S.pickRandom(pool, ['a', 'b']).id, 'c');
  assert.ok(pool.includes(S.pickRandom(pool, ['a', 'b', 'c'])));
  assert.equal(S.pickRandom(pool, [], () => 0.99).id, 'c');
  assert.equal(S.pickRandom([], []), null);
});

test('readImport reads "Artist - Title" lines, keeps notes and folds repeats', () => {
  const { kind, items, unreadable, merged } = S.readImport([
    'Steely Dan - Aja',
    '  2. Rush – Moving Pictures (Signed)',
    'Bleachers - everyone for ten minutes',
    'Bleachers - everyone for ten minutes (Electric Lady)',
    'T.Rex - Teenage Dream (Single/45)',
    'Weezer - Pinkerton (Deluxe Edition)',
    'Lumineers - BRIGHTSIDE (I have 2)',
    'Glen Campbell\tBy The Time I Get To Phoenix',
    'Glen Campbell - By the Time I Get to Phoenix',
    '',
    'Just a title',
  ].join('\r\n'));
  assert.deepEqual([kind, unreadable], ['list', ['Just a title']]);
  assert.equal(merged, 2);
  const byTitle = Object.fromEntries(items.map((item) => [item.title, item]));
  assert.equal(items.length, 7);
  assert.deepEqual(byTitle.Aja, { artist: 'Steely Dan', title: 'Aja', year: null, notes: '', format: null });
  assert.equal(byTitle['Moving Pictures'].notes, 'Signed', 'numbering and other dashes are fine');
  assert.equal(byTitle['everyone for ten minutes'].notes, 'Electric Lady; 2 copies');
  assert.deepEqual([byTitle['Teenage Dream'].format, byTitle['Teenage Dream'].notes], ['45', ''], 'a note that only names the format is dropped');
  assert.equal(byTitle['Pinkerton (Deluxe Edition)'].notes, '', 'a deluxe edition keeps it in the title');
  assert.equal(byTitle.BRIGHTSIDE.notes, 'I have 2');
  assert.equal(byTitle['By The Time I Get To Phoenix'].notes, '2 copies', 'tab-separated lines work too');
});

test('readImport reads a spreadsheet saved as CSV by the names in its first row', () => {
  const read = S.readImport([
    'Artist,Album,Year,Format,Label,Notes,Price',
    'Steely Dan,Aja,1977,LP,ABC,',
    '"Crosby, Stills & Nash",Crosby Stills & Nash,1969-05-29,Vinyl,Atlantic,"Gatefold, ""first press"""',
    'T. Rex,Teenage Dream,1974,"7""",EMI,"Bought in',
    'London"',
    'Rush,Moving Pictures (Signed),5/29/1981,2xLP,Mercury,VG+',
    'Rush,Moving Pictures,,,,',
    ',No Artist,2000,LP,,',
    ',,,,,',
    'Weezer,Pinkerton (Deluxe Edition),2010,"Box Set, 2xLP",,',
    'Prince,Purple Rain,1984,Cassette,,',
    'Björk,Post,1995,"CD, Single",,',
    'Radiohead,In Rainbows,2007,"2xLP + CD",,',
    'Portishead,Third,2008,Flexi-disc,,',
    '',
  ].join('\r\n'));
  assert.equal(read.kind, 'table');
  assert.deepEqual(read.columns, ['Artist', 'Album', 'Year', 'Format', 'Label', 'Notes']);
  assert.deepEqual(read.ignored, ['Price']);
  assert.deepEqual(read.unreadable, ['No Artist, 2000, LP'], 'a blank row is skipped, a row without an artist is listed');
  assert.equal(read.merged, 1);
  const byTitle = Object.fromEntries(read.items.map((item) => [item.title, item]));
  assert.equal(read.items.length, 9);
  assert.equal(byTitle['Purple Rain'].format, 'Cassette');
  assert.equal(byTitle.Post.format, 'CD single');
  assert.equal(byTitle['In Rainbows'].format, 'Double LP', 'a vinyl record with a CD inside is vinyl');
  assert.equal(byTitle.Third.format, null, 'a format the app has no name for is left to Add as');
  assert.deepEqual(byTitle.Aja, { artist: 'Steely Dan', title: 'Aja', year: 1977, format: 'LP', notes: 'Label: ABC' });
  assert.deepEqual(byTitle['Crosby Stills & Nash'], {
    artist: 'Crosby, Stills & Nash', title: 'Crosby Stills & Nash', year: 1969, format: 'LP', notes: 'Gatefold, "first press"; Label: Atlantic',
  }, 'quoted cells keep their commas and quotes');
  assert.deepEqual([byTitle['Teenage Dream'].format, byTitle['Teenage Dream'].notes], ['45', 'Bought in\nLondon; Label: EMI']);
  assert.deepEqual(byTitle['Moving Pictures'], {
    artist: 'Rush', title: 'Moving Pictures', year: 1981, format: 'Double LP', notes: 'Signed; VG+; Label: Mercury; 2 copies',
  }, 'brackets become notes and repeats fold, as in a typed list');
  assert.deepEqual([byTitle['Pinkerton (Deluxe Edition)'].format, byTitle['Pinkerton (Deluxe Edition)'].year], ['Box set', 2010]);
});

test('readImport reads CD and cassette formats, and keeps the same album on each apart', () => {
  const formats = { CD: 'CD', 'CD, Album, RE': 'CD', '2xCD, Album': 'Double CD', '2 CD': 'Double CD', '4xCD, Comp': 'CD box set', 'Box, CD': 'CD box set', 'CD, Maxi': 'CD single', 'SACD, Hybrid': 'CD', CDr: 'CD', 'Compact Disc': 'CD', 'CD + Cassette': 'CD',
    Cassette: 'Cassette', 'Cass, Album': 'Cassette', '2xCass, Album': 'Double cassette', 'Cass, Single': 'Cassette single' };
  const rows = Object.keys(formats).map((format, i) => ['Various', `Album number ${i}`, format]);
  const read = S.readImport([['Artist', 'Title', 'Format'], ...rows]);
  assert.deepEqual(Object.fromEntries(read.items.map((item, i) => [rows[i][2], item.format])), formats);

  const both = [['Artist', 'Title', 'Format'], ['Rush', 'Signals', 'LP'], ['Rush', 'Signals', 'CD'], ['Rush', 'Signals', '']];
  assert.deepEqual(S.readImport(both, 'cd').items.map((item) => [item.format, item.notes]), [['LP', ''], ['CD', '2 copies']], 'a row with no format counts as what the import adds');
  assert.deepEqual(S.readImport(both, 'vinyl').items.map((item) => [item.format, item.notes]), [['LP', '2 copies'], ['CD', '']]);
  assert.deepEqual(S.readImport('Rush - Signals (Single)\nRush - 2112\nRush - Moving Pictures (45)', 'cd').items.map((item) => item.format), ['CD single', null, '45']);
  assert.deepEqual(S.readImport('Rush - Signals (Single)\nRush - 2112 (Box)\nRush - Moving Pictures', 'cassette').items.map((item) => item.format), ['Cassette single', 'Cassette', null]);
});

test('readImport keeps label, catalog number and condition columns in the notes', () => {
  const read = S.readImport('Artist,Title,Record Label,Cat. No.,Media Condition,Comments\nRush,2112,Mercury,SRM-1-1079,VG+,Gatefold\nRush,Signals,,,,');
  assert.deepEqual(read.ignored, []);
  assert.deepEqual(read.items.map((item) => item.notes), ['Gatefold; Label: Mercury; Catalog number: SRM-1-1079; Condition: VG+', '']);
  assert.equal(read.app, null);
});

// A Discogs collection export, written from memory and from the columns other projects' parsers read.
// A real export is needed to confirm the columns and the values.
const DISCOGS_EXPORT = [
  'Catalog#,Artist,Title,Label,Format,Rating,Released,release_id,CollectionFolder,Date Added,Collection Media Condition,Collection Sleeve Condition,Collection Notes',
  'AA-1006,Steely Dan,Aja,ABC Records,"LP, Album, Gat",,1977,1234567,Uncategorized,2023-01-05 10:00:00,Very Good Plus (VG+),Very Good (VG),Signed',
  'SRM-1-4013,Rush,Moving Pictures,Anthem,"2xLP, Album, RE, 180",5,2015-03-30,7654321,Uncategorized,2023-01-06 10:00:00,Mint (M),Generic,',
  'DGC-24425,Nirvana (2),Nevermind,DGC,"LP, Album",,1991,1111111,Uncategorized,2023-01-07 10:00:00,,,',
  'KCS 9914,Simon & Garfunkel,Bridge Over Troubled Water,Columbia,"CD, Album",,1970,2222222,Uncategorized,2023-01-08 10:00:00,,,',
].join('\n');

test('readImport reads a Discogs collection export', () => {
  const read = S.readImport(DISCOGS_EXPORT);
  assert.deepEqual([read.kind, read.app], ['table', 'Discogs']);
  assert.deepEqual(read.ignored, ['Rating', 'release_id', 'CollectionFolder', 'Date Added']);
  assert.deepEqual(read.items, [
    {
      artist: 'Steely Dan', title: 'Aja', year: null, format: 'LP',
      notes: 'Signed; Label: ABC Records; Catalog number: AA-1006; Pressing year: 1977; Media condition: VG+; Sleeve condition: VG',
    },
    {
      artist: 'Rush', title: 'Moving Pictures', year: null, format: 'Double LP',
      notes: 'Label: Anthem; Catalog number: SRM-1-4013; Pressing year: 2015; Media condition: M; Sleeve condition: Generic',
    },
    { artist: 'Nirvana', title: 'Nevermind', year: null, format: 'LP', notes: 'Label: DGC; Catalog number: DGC-24425; Pressing year: 1991' },
    { artist: 'Simon & Garfunkel', title: 'Bridge Over Troubled Water', year: null, format: 'CD', notes: 'Label: Columbia; Catalog number: KCS 9914; Pressing year: 1970' },
  ], 'no year, so MusicBrainz fills in the original one, and the " (2)" Discogs adds to tell artists apart is gone');
});

test('readImport reads TSV and semicolon CSV, and lines without column names as a typed list', () => {
  const tsv = S.readImport('Band\tTitle\tMedia\nPortishead\tDummy\t12"\n');
  assert.equal(tsv.kind, 'table');
  assert.deepEqual(tsv.items, [{ artist: 'Portishead', title: 'Dummy', year: null, format: 'LP', notes: '' }]);
  const semicolons = S.readImport('artist;title;released\nBjörk;Debut;1993');
  assert.deepEqual(semicolons.items, [{ artist: 'Björk', title: 'Debut', year: 1993, format: null, notes: '' }]);
  const pasted = S.readImport('Artist\tTitle\nSteely Dan\tAja');
  assert.deepEqual(pasted.items.map((item) => item.title), ['Aja'], 'a pasted header row is not a record');

  assert.equal(S.readImport('Steely Dan - Aja\nRush - 2112').kind, 'list');
  assert.equal(S.readImport('Steely Dan\tAja').kind, 'list', 'two pasted columns without names');
  const commas = S.readImport('Earth, Wind & Fire - Spirit\nCrosby, Stills & Nash - CSN');
  assert.deepEqual([commas.kind, commas.items.length], ['list', 2], 'commas in a typed list are not columns');
  assert.equal(S.readImport('').kind, 'list');
});

const candidate = (title, extra = {}) => ({
  releaseGroupId: extra.id || title, title, artist: 'Weezer', artistId: 'w', year: 2001, primaryType: 'Album', secondaryTypes: [], ...extra,
});

test('bestAlbumMatch forgives typos but not different numbers', () => {
  const found = [candidate('Maladroit'), candidate('Make Believe')];
  assert.equal(S.bestAlbumMatch({ artist: 'Weezer', title: 'Maladriot' }, found).title, 'Maladroit');
  assert.equal(S.bestAlbumMatch({ artist: 'Weeser', title: 'Maladroit' }, found).renameArtist, true, 'a misspelled artist takes the MusicBrainz spelling');
  assert.equal(S.bestAlbumMatch({ artist: 'Weezer', title: 'Pinkerton' }, found), null);
  assert.equal(S.bestAlbumMatch({ artist: 'Toto', title: 'Toto' }, [candidate('Toto IV', { artist: 'Toto' })]), null);
  assert.equal(S.bestAlbumMatch({ artist: 'Moody Blues', title: 'Octave' }, [candidate('Octave', { artist: 'The Moody Blues' })]).renameArtist, true);
  const prince = candidate('Purple Rain', { artist: 'Prince and The Revolution', secondaryTypes: ['Soundtrack'] });
  assert.equal(S.bestAlbumMatch({ artist: 'Prince', title: 'Purple Rain' }, [prince]).renameArtist, false, 'a longer credit keeps your spelling');
});

test('bestAlbumMatch prefers albums, and gives up when it is too close to call', () => {
  const single = candidate('Buddy Holly', { id: 'single', primaryType: 'Single' });
  const album = candidate('Buddy Holly', { id: 'album' });
  assert.equal(S.bestAlbumMatch({ artist: 'Weezer', title: 'Buddy Holly' }, [single, album]).releaseGroupId, 'album');
  assert.equal(S.bestAlbumMatch({ artist: 'Weezer', title: 'Buddy Holly', format: '45' }, [single, album]).releaseGroupId, 'single', 'a 45 is a single');
  assert.equal(S.bestAlbumMatch({ artist: 'Weezer', title: 'Weezer' }, [candidate('Weezer', { id: 'blue' }), candidate('Weezer', { id: 'green' })]), null);
  const live = candidate("Get Yer Ya-Ya's Out! The Rolling Stones in Concert", { id: 'live', secondaryTypes: ['Live'] });
  const ep = candidate("Get Yer Ya-Ya's Out", { id: 'ep', primaryType: 'EP' });
  assert.equal(S.bestAlbumMatch({ artist: 'Weezer', title: "Get Yer Ya-Ya's Out!" }, [ep, live]).releaseGroupId, 'live', 'a subtitle can pick the album');
  assert.equal(S.bestAlbumMatch({ artist: 'Weezer', title: 'Chicago II' }, [candidate('Chicago II: Live on Soundstage', { secondaryTypes: ['Live'] })]), null,
    'but a live album found only by its subtitle is not enough');
  assert.equal(S.bestAlbumMatch({ artist: 'Weezer', title: 'Labyrinth' }, [candidate('Labyrinth: From the Original Soundtrack', { secondaryTypes: ['Soundtrack'] })]).title,
    'Labyrinth: From the Original Soundtrack');
  assert.equal(S.bestAlbumMatch({ artist: 'Masayoshi Takanaka', title: 'Seychelles' }, [candidate('SEYCHELLES', { artist: '高中正義', artistFound: true })]).renameArtist, false,
    'an artist found by alias keeps your spelling');
});

test('addMany adds several records at once and removeMany takes them back', () => {
  const store = S.createStore(S.memoryStorage());
  store.add({ artist: 'Steely Dan', title: 'Aja' });
  store.addToWishlist({ artist: 'Rush', title: '2112' });
  let changes = 0;
  store.onChange(() => changes++);
  const { added, skipped } = store.addMany([
    { artist: 'Steely Dan', title: 'aja' },
    { artist: 'Rush', title: '2112', pendingLookup: true },
    { artist: 'Rush', title: 'Moving Pictures', pendingLookup: true },
    { artist: '', title: 'No artist' },
    { artist: 'rush', title: 'moving pictures' },
  ]);
  assert.equal(added.length, 2);
  assert.equal(skipped.length, 3, 'including a second copy of an album added a moment ago');
  assert.equal(changes, 1, 'one save for the lot');
  assert.equal(store.wishlist().length, 0, 'owning it takes it off the wishlist');
  assert.equal(store.get(added[0].id).pendingLookup, true);
  store.removeMany(added.map((record) => record.id));
  assert.deepEqual(store.all().map((record) => record.title), ['Aja']);
});

test('notInCollection keeps the albums you do not have yet, by the same rules as findCopy', () => {
  const store = S.createStore(S.memoryStorage());
  store.add({ artist: 'Radiohead', title: 'OK Computer', releaseGroupId: 'rg-okc' });
  store.add({ artist: 'Weezer', title: 'Weezer' });
  store.add({ artist: 'Bleachers', title: 'Strange Desire', releaseGroupId: 'rg-strange' });
  store.add({ artist: 'Weezer', title: 'Pinkerton (Deluxe Edition)' });
  const inputs = [
    { artist: 'radiohead', title: 'ok computer' },
    { artist: 'Radiohead', title: 'OKC', releaseGroupId: 'rg-okc' },
    { artist: 'Weezer', title: 'Weezer', releaseGroupId: 'rg-blue' },
    { artist: 'Bleachers', title: 'Strange Desire', releaseGroupId: 'rg-other' },
    { artist: 'Weezer', title: 'Pinkerton' },
    { artist: 'The Weezer', title: 'Pinkerton (Deluxe)' },
    { artist: 'Bleachers', title: 'Strange Desire (Deluxe)', releaseGroupId: 'rg-strange' },
  ];
  const fresh = store.notInCollection(inputs);
  assert.deepEqual(fresh.map((input) => input.title), ['Strange Desire', 'Pinkerton', 'Strange Desire (Deluxe)'],
    'a typed name matches a linked record, release groups decide between linked ones, and editions never match');
  assert.deepEqual(fresh, inputs.filter((input) => !store.findCopy(input)));
});

test('checking 1,000 imported records against 1,000 owned ones stays fast', (t) => {
  const collection = () => {
    const store = S.createStore(S.memoryStorage());
    store.addMany(Array.from({ length: 1000 }, (_, i) => ({ artist: `Owned ${i}`, title: `Album ${i}`, releaseGroupId: i % 2 ? `rg-${i}` : null })));
    return store;
  };
  const inputs = Array.from({ length: 1000 }, (_, i) => (i % 10 ? { artist: `New ${i}`, title: `Album ${i}` } : { artist: `owned ${i}`, title: `album ${i}` }));
  const source = S.createStore(S.memoryStorage());
  source.addMany(inputs);
  const backup = S.readImport(source.exportJSON());
  const timed = (run) => {
    const store = collection();
    const start = process.hrtime.bigint();
    const result = run(store);
    return [result, Number(process.hrtime.bigint() - start) / 1e6];
  };

  const [fresh, preview] = timed((store) => store.notInCollection(inputs));
  const [{ added }, adding] = timed((store) => store.addMany(inputs));
  const [merged, merging] = timed((store) => store.importBackup(backup));
  t.diagnostic(`notInCollection ${preview.toFixed(1)} ms, addMany ${adding.toFixed(1)} ms, importBackup ${merging.toFixed(1)} ms`);
  assert.deepEqual([fresh.length, added.length, merged.added], [900, 900, 900]);
  for (const [name, took] of [['notInCollection', preview], ['addMany', adding], ['importBackup', merging]]) {
    assert.ok(took < 250, `${name} took ${took.toFixed(0)} ms, where comparing every pair took over a second`);
  }
});

test('changing the artist name drops the old MusicBrainz artist link', () => {
  const store = S.createStore(S.memoryStorage());
  const record = store.add({ artist: 'Little Feet', title: 'Time Loves a Hero', artistId: 'wrong' });
  assert.equal(store.update(record.id, { notes: 'Signed' }).artistId, 'wrong');
  assert.equal(store.update(record.id, { artist: 'Little Feat' }).artistId, null);
  assert.equal(store.update(record.id, { artist: 'Little Feet', artistId: 'lf' }).artistId, 'lf');
});

// ---------- Vinyl colors and pressings ----------

const kindOfBlue = { id: 'kob', artist: 'Miles Davis', title: 'Kind of Blue', releaseGroupId: 'rg-kob', releaseId: 'rel-kob' };
const lookedUp = (extra = {}) => ({ id: 'rel-kob', colors: ['#1f5fbf'], pattern: 'marbled', note: 'Blue marbled', about: '2018 · XE · Columbia', label: null, ...extra });
const labelFound = { image: '44145879720', crop: [0.5, 0.5, 0.49], color: '#c53444' };

test('a record keeps your vinyl color and what was looked up about its pressing', () => {
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  const record = store.add({ artist: 'Radiohead', title: 'Kid A' });
  assert.equal(record.vinyl, null, 'black until you or the pressing say otherwise');
  assert.equal(record.pressing, null);

  store.update(record.id, { vinyl: { color: '#c8102e', pattern: 'splatter' } });
  assert.deepEqual(S.createStore(storage).get(record.id).vinyl, { color: '#c8102e', pattern: 'splatter' });
  store.update(record.id, { vinyl: null });
  assert.equal(store.get(record.id).vinyl, null, 'back to automatic');
  assert.equal(store.add({ artist: 'Can', title: 'Tago Mago', vinyl: { color: 'url(x)' }, pressing: { colors: [] } }).vinyl, null);

  // Records saved before these fields existed still load.
  storage.setItem('alexandria.records.v1', JSON.stringify([{ id: 'old', artist: 'Can', title: 'Ege Bamyasi', addedAt: at(1) }]));
  const old = S.createStore(storage).get('old');
  assert.equal(old.vinyl, undefined);
  const touched = S.createStore(storage).update('old', { notes: 'x' });
  assert.equal(touched.vinyl, null);
  assert.equal(touched.pressing, null);
});

test('setPressing fills in the pressing without counting as a change, and only for the record\'s own pressing', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(at(1)) });
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  store.add(kindOfBlue);
  let changes = 0;
  store.onChange(() => changes++);
  t.mock.timers.setTime(Date.parse(at(2)));
  store.setPressing('kob', lookedUp());
  assert.equal(changes, 1, 'the disc on screen redraws');
  const saved = S.createStore(storage).get('kob');
  assert.deepEqual(saved.pressing, lookedUp());
  assert.equal(saved.updatedAt, at(1), 'not a change you made');

  store.setPressing('kob', lookedUp());
  assert.equal(changes, 1, 'the same lookup again changes nothing');
  store.setPressing('kob', lookedUp({ id: 'rel-other' }));
  assert.deepEqual(store.get('kob').pressing, lookedUp(), 'a lookup for a pressing you moved away from is dropped');
  store.setPressing('no-such-record', lookedUp());
});

test('choosing another pressing or album clears what was looked up for the old one', () => {
  const store = S.createStore(S.memoryStorage());
  store.add({ ...kindOfBlue, vinyl: { color: '#111111', pattern: 'solid' } });
  store.setPressing('kob', lookedUp({ label: labelFound }));
  store.setCoverColor('kob', 'rgb(1 2 3)');
  assert.deepEqual(store.update('kob', { notes: 'Mint' }).pressing.label, labelFound);

  const moved = store.update('kob', { releaseId: 'rel-2' });
  assert.equal(moved.pressing, null);
  assert.equal(moved.coverColor, 'rgb(1 2 3)', 'same album, same cover');

  const chosen = store.update('kob', { releaseId: 'rel-3', pressing: lookedUp({ id: 'rel-3' }) });
  assert.equal(chosen.pressing.id, 'rel-3', 'a pressing chosen with its lookup keeps it');

  const other = store.update('kob', { releaseGroupId: 'rg-other' });
  assert.equal(other.releaseId, null, 'a pressing belongs to its album');
  assert.equal(other.pressing, null);
  assert.equal(other.coverColor, null);
  assert.deepEqual(other.vinyl, { color: '#111111', pattern: 'solid' }, 'your own color describes your copy, so it stays');
});

test('backups carry vinyl colors and pressings', () => {
  const store = S.createStore(S.memoryStorage());
  store.add({ ...kindOfBlue, vinyl: { color: '#c8102e', pattern: 'clear' } });
  store.setPressing('kob', lookedUp({ label: labelFound }));
  const copy = S.createStore(S.memoryStorage());
  restore(copy, store.exportJSON());
  assert.deepEqual(copy.get('kob').vinyl, { color: '#c8102e', pattern: 'clear' });
  assert.deepEqual(copy.get('kob').pressing, lookedUp({ label: labelFound }));
});

test('a pressing looked up in the background never undoes a color chosen on another device', () => {
  const base = { ...kindOfBlue, format: 'LP', addedAt: at(1), updatedAt: at(1) };
  // The phone sets red vinyl. The computer, not yet synced, looks up the pressing a month later.
  const phone = syncState({ records: [{ ...base, vinyl: { color: '#c8102e', pattern: 'solid' }, updatedAt: at(2) }] });
  const computer = syncState({ records: [{ ...base, pressing: lookedUp({ label: labelFound }) }] });
  const merged = S.mergeSyncStates(phone, computer);
  assert.deepEqual(merged.records[0].vinyl, { color: '#c8102e', pattern: 'solid' }, 'your choice wins');
  assert.deepEqual(merged.records[0].pressing, lookedUp({ label: labelFound }), 'and the lookup comes along');
  assert.deepEqual(S.mergeSyncStates(computer, phone), merged, 'either order');
  assert.deepEqual(S.mergeSyncStates(merged, computer), merged, 'merging again');
  assert.deepEqual(S.mergeSyncStates(merged, phone), merged);

  // The more complete lookup wins when both devices looked it up, and an old one for another pressing doesn't come along.
  const halfway = syncState({ records: [{ ...base, pressing: lookedUp() }] });
  assert.deepEqual(S.mergeSyncStates(halfway, computer).records[0].pressing.label, labelFound);
  assert.deepEqual(S.mergeSyncStates(computer, halfway).records[0].pressing.label, labelFound);
  const repicked = syncState({ records: [{ ...base, releaseId: 'rel-new', updatedAt: at(3) }] });
  assert.ok(!S.mergeSyncStates(repicked, computer).records[0].pressing);
});

test('two stores that sync keep a color chosen on one and a pressing looked up on the other', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(at(1)) });
  const phone = S.createStore(S.memoryStorage());
  phone.add(kindOfBlue);
  const computer = S.createStore(S.memoryStorage());
  computer.applySyncState(phone.syncState());
  t.mock.timers.setTime(Date.parse(at(2)));
  phone.update('kob', { vinyl: { color: '#f5d000', pattern: 'splatter' } });
  t.mock.timers.setTime(Date.parse(at(3)));
  computer.setPressing('kob', lookedUp({ label: labelFound }));
  computer.applySyncState(JSON.parse(JSON.stringify(phone.syncState())));
  phone.applySyncState(JSON.parse(JSON.stringify(computer.syncState())));
  assert.deepEqual(phone.all(), computer.all());
  assert.deepEqual(phone.get('kob').vinyl, { color: '#f5d000', pattern: 'splatter' });
  assert.deepEqual(phone.get('kob').pressing.label, labelFound);
});

// ---------- Pressing covers ----------

test('a pressing\'s own front cover is filled in without counting as a change, and the cover color is read again', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(at(1)) });
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  store.add(kindOfBlue);
  store.setCoverColor('kob', 'rgb(1 2 3)');
  assert.equal(store.get('kob').coverColor, 'rgb(1 2 3)', 'read from the album cover');
  t.mock.timers.setTime(Date.parse(at(2)));

  store.setPressing('kob', lookedUp({ label: labelFound, front: null }));
  assert.equal(store.get('kob').coverColor, 'rgb(1 2 3)', 'no front of its own, so the album cover stays');
  store.setPressing('kob', lookedUp({ label: labelFound, front: 38249220993 }));
  const saved = S.createStore(storage).get('kob');
  assert.equal(saved.pressing.front, '38249220993');
  assert.equal(V.shownFront(saved), '38249220993');
  assert.equal(saved.updatedAt, at(1), 'not a change you made');
  assert.equal(saved.coverColor, null, 'the color of the cover no longer shown is dropped');

  store.setCoverColor('kob', 'rgb(9 9 9)');
  assert.equal(store.get('kob').coverColor, null, 'a color read from the album cover is ignored now');
  store.setCoverColor('kob', 'rgb(4 5 6)', '38249220993');
  assert.equal(store.get('kob').coverColor, 'rgb(4 5 6)');
});

test('choosing the album cover over the pressing\'s is your own change, and reads the cover color again', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(at(1)) });
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  store.add({ ...kindOfBlue, pressing: lookedUp({ front: '777' }) });
  assert.equal(store.get('kob').albumCover, false, 'the pressing\'s cover by default');
  assert.equal(V.shownFront(store.get('kob')), '777');
  store.setCoverColor('kob', 'rgb(4 5 6)', '777');

  t.mock.timers.setTime(Date.parse(at(2)));
  const album = store.update('kob', { albumCover: true });
  assert.equal(V.shownFront(album), null);
  assert.equal(album.coverColor, null);
  assert.equal(album.updatedAt, at(2), 'your choice syncs as a change');
  assert.equal(S.createStore(storage).get('kob').albumCover, true, 'saved');

  const copy = S.createStore(S.memoryStorage());
  restore(copy, store.exportJSON());
  assert.equal(copy.get('kob').albumCover, true, 'in a backup');
  assert.equal(copy.get('kob').pressing.front, '777');
  assert.equal(S.cleanRecord({ ...kindOfBlue, albumCover: 'yes' }).albumCover, false);
  assert.equal(store.update('kob', { notes: 'Mint' }).albumCover, true, 'kept through other edits');
});

const OWN_COVER = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

test('a cover and pressing details of your own are saved, backed up and synced with the record', () => {
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  const demo = store.add({
    artist: 'The Locals', title: 'Demo', genre: 'surf rock', ownCover: OWN_COVER,
    ownPressing: { year: 1984, label: '  Garage  Tapes ', catalog: '', price: 'no such field' },
  });
  assert.deepEqual(demo.ownPressing, { year: '1984', label: 'Garage Tapes' }, 'tidied, with the empty and unknown boxes left out');
  const same = (copy) => assert.deepEqual([copy.ownCover, copy.ownPressing, copy.genre], [OWN_COVER, demo.ownPressing, 'surf rock']);
  same(S.createStore(storage).get(demo.id));
  const backup = S.createStore(S.memoryStorage());
  restore(backup, store.exportJSON());
  same(backup.get(demo.id));
  const other = S.createStore(S.memoryStorage());
  other.applySyncState(JSON.parse(JSON.stringify(store.syncState())));
  same(other.get(demo.id));

  const plain = store.add(kindOfBlue);
  assert.ok(!('ownCover' in plain) && !('ownPressing' in plain), 'a record without them is saved as before');
  for (const bad of ['https://example.com/a.jpg', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,"><b>', `data:image/jpeg;base64,${'A'.repeat(S.OWN_COVER_LENGTH)}`]) {
    assert.equal(S.cleanRecord({ ...kindOfBlue, ownCover: bad }).ownCover, undefined);
  }
});

test('changing your own cover reads the cover color again, and taking it away brings back the other cover', () => {
  const store = S.createStore(S.memoryStorage());
  store.add(kindOfBlue);
  store.setCoverColor('kob', 'rgb(1 2 3)');
  assert.equal(store.update('kob', { ownCover: OWN_COVER }).coverColor, null);
  store.setCoverColor('kob', 'rgb(1 2 3)');
  assert.equal(store.get('kob').coverColor, null, 'the color of a cover it no longer shows');
  store.setCoverColor('kob', 'rgb(4 5 6)', OWN_COVER);
  assert.equal(store.update('kob', { notes: 'Mint' }).coverColor, 'rgb(4 5 6)', 'kept through other edits');
  const without = store.update('kob', { ownCover: null });
  assert.deepEqual([without.ownCover, without.coverColor], [undefined, null]);
});

test('a copy from a version of the app without your own cover and details does not win over the same edit with them', () => {
  const mine = { ...S.cleanRecord({ ...kindOfBlue, ownCover: OWN_COVER, ownPressing: { note: 'Blue' } }), updatedAt: at(3) };
  const { ownCover, ownPressing, ...dropped } = mine;
  for (const [a, b] of [[mine, dropped], [dropped, mine]]) {
    const [merged] = S.mergeSyncStates(syncState({ records: [a] }), syncState({ records: [b] })).records;
    assert.deepEqual([merged.ownCover, merged.ownPressing], [ownCover, ownPressing]);
  }
});

test('what a newer version of the app saved with a record is kept through edits, saves, backups and moves', () => {
  const saved = { ...S.packRecord({ ...S.cleanRecord({ ...kindOfBlue, format: 'CD' }), updatedAt: at(1) }), sleeve: { grade: 'VG+' }, playedAt: [at(1)] };
  const storage = S.memoryStorage();
  storage.setItem(S.KEYS.records, JSON.stringify([saved]));
  const store = S.createStore(storage);
  const kept = () => {
    const [record] = JSON.parse(storage.getItem(S.KEYS.records));
    return [record.sleeve, record.playedAt, Object.keys(record).slice(-2), 'newer' in record];
  };
  const expected = [{ grade: 'VG+' }, [at(1)], ['sleeve', 'playedAt'], false];
  assert.equal(store.hasNewer(), true);
  store.update('kob', { notes: 'Mint' });
  assert.deepEqual(kept(), expected);

  const copy = S.createStore(S.memoryStorage());
  restore(copy, store.exportJSON());
  assert.deepEqual(S.packRecord(copy.get('kob')).sleeve, { grade: 'VG+' });

  // To the wishlist and back, as the record page does it
  const wish = store.addToWishlist(store.remove('kob'));
  store.add({ ...wish, addedAt: null });
  assert.deepEqual(kept(), expected);

  const plain = S.createStore(S.memoryStorage());
  assert.ok(!('newer' in plain.add({ ...kindOfBlue, row: 7 })), 'only from saved records, not from anything passed in');
  assert.equal(plain.hasNewer(), false);
});

test('a cover that does not fit on the device leaves everything as it was', () => {
  const storage = S.memoryStorage();
  let full = false;
  const store = S.createStore({
    ...storage,
    getItem: (key) => storage.getItem(key),
    removeItem: (key) => storage.removeItem(key),
    setItem(key, value) {
      if (full && value.includes(OWN_COVER)) throw new Error('QuotaExceededError');
      storage.setItem(key, value);
    },
  });
  store.add(kindOfBlue);
  full = true;
  assert.throws(() => store.update('kob', { notes: 'Mint', ownCover: OWN_COVER }), /no room left/);
  assert.deepEqual([store.get('kob').notes, store.get('kob').ownCover], [S.cleanRecord(kindOfBlue).notes, undefined]);
  assert.throws(() => store.add({ artist: 'Can', title: 'Tago Mago', ownCover: OWN_COVER }), /no room left/);
  assert.equal(store.all().length, 1);
});

test('your own covers have a limit together, and replacing one does not count it twice', () => {
  const store = S.createStore(S.memoryStorage());
  const big = `data:image/jpeg;base64,${'A'.repeat(S.OWN_COVER_LENGTH - 40)}`;
  const fits = Math.floor(S.OWN_COVERS_TOTAL / big.length);
  for (let i = 0; i < fits; i++) store[i % 2 ? 'add' : 'addToWishlist']({ id: `r${i}`, artist: 'Can', title: `Live ${i}`, ownCover: big });
  assert.equal(store.hasRoomForCover(big), false);
  assert.equal(store.hasRoomForCover(big, 'r1'), true);
});

test('a merge brings a front cover looked up on the other device along, without making the record newer', () => {
  const base = { ...kindOfBlue, format: 'LP', addedAt: at(1) };
  // The phone picked the pressing before the app kept front covers and read the album cover's color.
  // The computer looked up the pressing's front since. The phone's later note wins the record.
  const phone = syncState({ records: [{ ...base, notes: 'Mint', pressing: lookedUp({ label: labelFound }), coverColor: 'rgb(1 2 3)', updatedAt: at(3) }] });
  const computer = syncState({ records: [{ ...base, pressing: lookedUp({ label: labelFound, front: '777' }), updatedAt: at(2) }] });
  const merged = S.mergeSyncStates(phone, computer);
  const record = merged.records[0];
  assert.equal(record.notes, 'Mint', 'your change wins');
  assert.equal(record.updatedAt, at(3), 'the lookup is not a change');
  assert.equal(record.pressing.front, '777', 'and the front comes along');
  assert.equal(record.coverColor, null, 'the album cover\'s color no longer applies');
  assert.deepEqual(S.mergeSyncStates(computer, phone), merged, 'either order');
  assert.deepEqual(S.mergeSyncStates(merged, computer), merged, 'merging again');

  // A front checked and found missing still counts as checked.
  const none = syncState({ records: [{ ...base, pressing: lookedUp({ label: labelFound, front: null }), coverColor: 'rgb(1 2 3)', updatedAt: at(3) }] });
  assert.equal(S.mergeSyncStates(none, phone).records[0].pressing.front, null);
  assert.equal(S.mergeSyncStates(none, phone).records[0].coverColor, 'rgb(1 2 3)');
});

test('a second vinyl color is kept through saving, backups and sync, and choices without one still load', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(at(1)) });
  const storage = S.memoryStorage();
  const phone = S.createStore(storage);
  phone.add(kindOfBlue);
  const computer = S.createStore(S.memoryStorage());
  computer.applySyncState(phone.syncState());

  t.mock.timers.setTime(Date.parse(at(2)));
  const redGreen = { color: '#c8102e', color2: '#2e8b3a', pattern: 'splatter' };
  phone.update('kob', { vinyl: redGreen });
  assert.deepEqual(S.createStore(storage).get('kob').vinyl, redGreen, 'saved');

  const copy = S.createStore(S.memoryStorage());
  restore(copy, phone.exportJSON());
  assert.deepEqual(copy.get('kob').vinyl, redGreen, 'in a backup');

  computer.applySyncState(JSON.parse(JSON.stringify(phone.syncState())));
  assert.deepEqual(computer.get('kob').vinyl, redGreen, 'synced');

  // A newer one-color choice on the other device replaces the pair as a whole.
  t.mock.timers.setTime(Date.parse(at(3)));
  computer.update('kob', { vinyl: { color: '#1f5fbf', pattern: 'solid' } });
  phone.applySyncState(JSON.parse(JSON.stringify(computer.syncState())));
  assert.deepEqual(phone.get('kob').vinyl, { color: '#1f5fbf', pattern: 'solid' });

  assert.deepEqual(phone.update('kob', { vinyl: { color: '#c8102e', color2: 'green', pattern: 'split' } }).vinyl, { color: '#c8102e', pattern: 'split' }, 'a second color that is not a hex code is dropped');
});

test('a record page\'s details go stale after a week and are dropped after four', (t) => {
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  assert.equal(store.getDetails('release:r1'), null);
  const saved = store.saveDetails('release:r1', { release: { id: 'r1', title: 'Rumours' }, photos: [] });
  assert.equal(typeof saved.fetchedAt, 'number');
  assert.equal(store.getDetails('release:r1').release.title, 'Rumours');
  assert.equal(store.detailsStale(store.getDetails('release:r1')), false);
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const clock = t.mock.method(Date, 'now', () => now + 8 * day);
  assert.equal(store.getDetails('release:r1').release.title, 'Rumours', 'still shown while a new copy loads');
  assert.equal(store.detailsStale(store.getDetails('release:r1')), true);
  clock.mock.mockImplementation(() => now + 29 * day);
  assert.equal(store.getDetails('release:r1'), null);
  store.saveDetails('group:g2', { release: null, photos: [] });
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(S.KEYS.details))), ['group:g2'], 'saving clears out copies older than four weeks');
  assert.equal(S.KEYS.details, 'alexandria.details.v1');
});

test('the details cache stays on this device: it is not part of what syncs or backs up', () => {
  const store = S.createStore(S.memoryStorage());
  store.add({ artist: 'Fleetwood Mac', title: 'Rumours', releaseId: 'r1' });
  store.saveDetails('release:r1', { release: { id: 'r1', title: 'Rumours' }, photos: [] });
  assert.doesNotMatch(JSON.stringify(store.syncState()), /fetchedAt/);
  assert.doesNotMatch(store.exportJSON(), /fetchedAt/);
});

test('when storage is full, the oldest details make room for new ones', () => {
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  const base = Date.now() - 1000;
  store.saveDetails('a', { release: null, fetchedAt: base });
  store.saveDetails('b', { release: null, fetchedAt: base + 1 });
  const setItem = storage.setItem.bind(storage);
  // Room for two copies at most.
  storage.setItem = (key, value) => {
    if (key === S.KEYS.details && Object.keys(JSON.parse(value)).length > 2) throw new Error('QuotaExceededError');
    setItem(key, value);
  };
  store.saveDetails('c', { release: null });
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(S.KEYS.details))).sort(), ['b', 'c']);
  assert.equal(store.getDetails('a'), null);
});


// ---------- Genres ----------

const voted = (pairs) => pairs.map(([name, count]) => ({ id: name, name, count, disambiguation: '' }));

test('the album\'s most voted genres win, then the artist\'s, then none', () => {
  const album = voted([['art rock', 15], ['alternative rock', 28], ['rock', 13], ['britpop', 1]]);
  const artist = voted([['yacht rock', 6], ['jazz rock', 5], ['rock', 4]]);
  assert.deepEqual(S.pickGenres(album, artist), ['alternative rock', 'art rock', 'rock'], 'the top three, most votes first');
  assert.deepEqual(S.pickGenres([], artist), ['yacht rock', 'jazz rock', 'rock'], 'an album with no genres takes its artist\'s');
  assert.deepEqual(S.pickGenres(voted([['pop', 0], ['rock', -1]]), artist), ['yacht rock', 'jazz rock', 'rock'], 'genres voted down to nothing do not count');
  assert.deepEqual(S.pickGenres(undefined, undefined), []);
  assert.deepEqual(S.pickGenres(voted([['Jazz', 3], ['jazz', 2]]), []), ['jazz'], 'one name once');
});

test('an album\'s genres with only a vote or two give way to the artist\'s', () => {
  // Heaven or Las Vegas and London Calling, as MusicBrainz had them.
  const cocteaus = voted([['dream pop', 19], ['ethereal wave', 10], ['shoegaze', 9]]);
  assert.deepEqual(S.pickGenres(voted([['downtempo', 2], ['ambient', 1], ['rock', 1]]), cocteaus), ['dream pop', 'ethereal wave', 'shoegaze']);
  assert.deepEqual(S.pickGenres(voted([['rock', 2], ['punk', 1]]), voted([['punk rock', 24], ['new wave', 9]]))[0], 'punk rock');
  assert.deepEqual(S.pickGenres(voted([['funk', 1], ['psychedelic rock', 1]]), []), ['funk', 'psychedelic rock'], 'the album\'s, when the artist has none, ties alphabetically');
  assert.deepEqual(S.pickGenres(voted([['heavy metal', 3], ['rock', 2]]), voted([['thrash metal', 67]])), ['heavy metal', 'rock'], 'three votes are enough');

  // A tie at the top goes to the genre the artist has more votes for: Goldberg Variations, Wu-Tang Clan.
  assert.deepEqual(S.pickGenres(voted([['baroque', 4], ['classical', 4]]), voted([['classical', 20], ['baroque', 14]])), ['classical', 'baroque']);
  assert.equal(S.pickGenres(voted([['boom bap', 6], ['hardcore hip hop', 6], ['hip hop', 6]]), voted([['hip hop', 10], ['boom bap', 5]]))[0], 'hip hop');

  // When the artist is worth looking up.
  assert.equal(S.albumGenresDecide(voted([['jazz', 28], ['cool jazz', 7]])), true);
  assert.equal(S.albumGenresDecide(voted([['downtempo', 2], ['ambient', 1]])), false, 'too few votes');
  assert.equal(S.albumGenresDecide(voted([['baroque', 4], ['classical', 4]])), false, 'a tie at the top');
  assert.equal(S.albumGenresDecide([]), false);
});

test('a record sorts under the genre you typed, or the top one looked up, shown with a capital', () => {
  assert.equal(S.primaryGenre({ genres: ['alternative rock', 'art rock'], genre: '' }), 'Alternative rock');
  assert.equal(S.primaryGenre({ genres: ['alternative rock'], genre: 'Britpop' }), 'Britpop');
  assert.equal(S.primaryGenre({ genres: ['r&b', 'soul'] }), 'R&B');
  assert.equal(S.primaryGenre({ genres: ['idm'] }), 'IDM');
  assert.equal(S.primaryGenre({ genres: ['synth-pop'] }), 'Synth-pop');
  assert.equal(S.primaryGenre({ genres: [], genre: 'jazz ' }), 'Jazz');
  assert.equal(S.primaryGenre({ genres: [], genre: 'ECM jazz' }), 'ECM jazz', 'capitals you typed stay');
  assert.equal(S.primaryGenre({ genres: [] }), null);
  assert.equal(S.primaryGenre({}), null, 'records saved before genres');
});

test('genres are cleaned with the record, and old records without them still load', () => {
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  const record = store.add({
    artist: 'Radiohead', title: 'OK Computer', releaseGroupId: 'rg-okc',
    genres: [' alternative  rock ', 'art rock', 'art rock', 5, 'rock', 'britpop'], genresCheckedAt: at(2), genre: '  Britpop ',
  });
  assert.deepEqual(record.genres, ['alternative rock', 'art rock', 'rock'], 'three at most, each once');
  assert.equal(record.genresCheckedAt, at(2));
  assert.equal(record.genre, 'Britpop');
  assert.equal(store.add({ artist: 'Can', title: 'Tago Mago', genresCheckedAt: 'soon', genre: 7 }).genresCheckedAt, null);
  assert.equal(store.add({ artist: 'Can', title: 'Ege Bamyasi', genre: 'x'.repeat(80) }).genre.length, 40);

  storage.setItem(S.KEYS.records, JSON.stringify([{ id: 'old', artist: 'Can', title: 'Future Days', releaseGroupId: 'rg-fd', addedAt: at(1) }]));
  const old = S.createStore(storage);
  assert.equal(old.get('old').genres, undefined, 'a saved record is read as it is');
  assert.equal(S.primaryGenre(old.get('old')), null);
  assert.equal(S.needsGenres(old.get('old')), true, 'and gets its genres looked up');
  assert.deepEqual(old.update('old', { notes: 'Signed' }).genres, [], 'an edit gives it the new fields');
});

test('which records need their genres looked up', () => {
  const now = Date.parse(at(6));
  assert.equal(S.needsGenres({ releaseGroupId: 'rg-1' }, now), true, 'never looked up');
  assert.equal(S.needsGenres({ artistId: 'a-1' }, now), true, 'linked to an artist only');
  assert.equal(S.needsGenres({ releaseGroupId: null, artistId: null }, now), false, 'typed in by hand, nothing to look up');
  assert.equal(S.needsGenres({ releaseGroupId: 'rg-1', genres: ['rock'], genresCheckedAt: at(1) }, now), false, 'found once is enough');
  assert.equal(S.needsGenres({ releaseGroupId: 'rg-1', genres: [], genresCheckedAt: at(5) }, now), false, 'found nothing a month ago');
  assert.equal(S.needsGenres({ releaseGroupId: 'rg-1', genres: [], genresCheckedAt: at(1) }, now), true, 'found nothing five months ago, so try again');
});

test('genres looked up in the background keep the record\'s change time, and backups carry them', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(at(1)) });
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  let heard = 0;
  store.onChange(() => heard++);
  const record = store.add({ artist: 'Radiohead', title: 'OK Computer', releaseGroupId: 'rg-okc', artistId: 'a-radiohead' });
  t.mock.timers.setTime(Date.parse(at(2)));
  assert.equal(store.setGenres(record.id, { releaseGroupId: 'rg-okc', artistId: 'a-radiohead', genres: ['alternative rock', 'art rock'] }), true);
  const saved = S.createStore(storage).get(record.id);
  assert.deepEqual(saved.genres, ['alternative rock', 'art rock']);
  assert.equal(saved.genresCheckedAt, at(2));
  assert.equal(saved.updatedAt, at(1), 'not an edit');
  assert.equal(heard, 1, 'only the add was heard');

  assert.equal(store.setGenres(record.id, { releaseGroupId: 'rg-other', genres: ['jazz'] }), false, 'genres for another album are dropped');
  assert.equal(store.setGenres('gone', { releaseGroupId: 'rg-okc', genres: ['jazz'] }), false);

  const copy = S.createStore(S.memoryStorage());
  restore(copy, store.exportJSON());
  assert.deepEqual(copy.all()[0].genres, ['alternative rock', 'art rock']);
  assert.equal(copy.all()[0].genresCheckedAt, at(2));

  store.update(record.id, { genre: 'Britpop' });
  restore((copy.remove(record.id), copy), store.exportJSON());
  assert.equal(copy.all()[0].genre, 'Britpop', 'and the genre you typed');

  assert.deepEqual(store.update(record.id, { releaseGroupId: 'rg-okc-deluxe' }).genres, [], 'genres belong to the album they were looked up for');
  assert.equal(store.get(record.id).genresCheckedAt, null);
  assert.equal(store.get(record.id).genre, 'Britpop', 'the genre you typed stays');
});

test('a merge keeps genres filled in on either device, but an edit made on the other device wins', () => {
  const base = steelyDan('aja', 'Aja', { releaseGroupId: 'rg-aja', artistId: 'a-sd', updatedAt: at(2) });
  const filled = { ...base, genres: ['yacht rock', 'jazz rock'], genresCheckedAt: at(3) };
  const unfilled = { ...base, genres: [], genresCheckedAt: null };

  // The same copy, with genres filled in on one device only.
  for (const [mine, theirs] of [[filled, unfilled], [unfilled, filled]]) {
    const merged = S.mergeSyncStates(syncState({ records: [mine] }), syncState({ records: [theirs] }));
    assert.deepEqual(merged.records[0].genres, ['yacht rock', 'jazz rock']);
    assert.equal(merged.records[0].updatedAt, at(2));
  }

  // The phone fills in genres while the computer, never having looked them up, sets a genre and a note.
  const edited = { ...unfilled, genre: 'Jazz', notes: 'Gatefold', updatedAt: at(4) };
  const one = S.mergeSyncStates(syncState({ records: [filled] }), syncState({ records: [edited] }));
  const other = S.mergeSyncStates(syncState({ records: [edited] }), syncState({ records: [filled] }));
  assert.deepEqual(one, other, 'either order gives the same');
  assert.equal(one.records[0].genre, 'Jazz', 'the edit wins');
  assert.equal(one.records[0].notes, 'Gatefold');
  assert.equal(one.records[0].updatedAt, at(4));
  assert.deepEqual(one.records[0].genres, ['yacht rock', 'jazz rock'], 'and keeps the genres the phone looked up');
  assert.equal(S.primaryGenre(one.records[0]), 'Jazz');
  assert.deepEqual(S.mergeSyncStates(one, syncState({ records: [filled] })), one, 'merging again changes nothing');

  // A later lookup on the other device replaces an earlier one.
  const later = { ...base, genres: ['jazz rock'], genresCheckedAt: at(5) };
  assert.deepEqual(S.mergeSyncStates(syncState({ records: [filled] }), syncState({ records: [later] })).records[0].genres, ['jazz rock']);

  // Genres looked up for another album don't come along: the edit that relinked the record wins.
  const relinked = { ...unfilled, releaseGroupId: 'rg-aja-deluxe', updatedAt: at(4) };
  assert.deepEqual(S.mergeSyncStates(syncState({ records: [filled] }), syncState({ records: [relinked] })).records[0].genres, []);
});

test('one merge brings along both a pressing and genres looked up on the other device, and keeps your choices', () => {
  const base = { ...kindOfBlue, format: 'LP', artistId: 'a-miles', addedAt: at(1), updatedAt: at(1) };
  // The phone sets red vinyl and types a genre. The computer, not yet synced, looks up the pressing and the genres.
  const phone = syncState({ records: [{ ...base, vinyl: { color: '#c8102e', pattern: 'solid' }, genre: 'Modal jazz', updatedAt: at(2) }] });
  const computer = syncState({ records: [{ ...base, pressing: lookedUp({ label: labelFound }), genres: ['jazz', 'cool jazz'], genresCheckedAt: at(3) }] });
  const merged = S.mergeSyncStates(phone, computer);
  const record = merged.records[0];
  assert.deepEqual(record.vinyl, { color: '#c8102e', pattern: 'solid' }, 'your color wins');
  assert.equal(record.genre, 'Modal jazz', 'your genre wins');
  assert.equal(record.updatedAt, at(2), 'the lookups are not edits');
  assert.deepEqual(record.pressing, lookedUp({ label: labelFound }), 'the pressing comes along');
  assert.deepEqual(record.genres, ['jazz', 'cool jazz'], 'the genres come along');
  assert.deepEqual(S.mergeSyncStates(computer, phone), merged, 'either order');
  assert.deepEqual(S.mergeSyncStates(merged, computer), merged, 'merging again');
});

// ---------- Colored pressing finder ----------

const redLook = { releaseId: 'rel-red', colors: ['#c8102e'], pattern: null, note: 'Red', about: '2024 · US · Dirty Hit', year: '2024', country: 'US', front: true };
const bleachers = (fields = {}) => ({ id: 'bl', artist: 'Bleachers', title: 'Bleachers', format: 'LP', releaseGroupId: 'rg-bl', addedAt: at(1), updatedAt: at(1), ...fields });

test('the finder checks each album you haven\'t given a pressing or color, once', () => {
  assert.equal(S.needsColorCheck(bleachers()), true);
  assert.equal(S.needsColorCheck(bleachers({ releaseGroupId: null })), false, 'typed in by hand');
  assert.equal(S.needsColorCheck(bleachers({ ownPressing: { note: 'Red' } })), false, 'you described the pressing');
  assert.equal(S.needsColorCheck(bleachers({ releaseId: 'rel-1' })), false, 'pressing chosen');
  assert.equal(S.needsColorCheck(bleachers({ vinyl: { color: '#111111', pattern: 'solid' } })), false, 'color chosen');
  const checked = bleachers({ colorCheck: { releaseGroupId: 'rg-bl', at: at(2), looks: [] } });
  assert.equal(S.needsColorCheck(S.cleanRecord(checked)), false, 'checked');
  assert.equal(S.needsColorCheck(S.cleanRecord({ ...checked, releaseGroupId: 'rg-other' })), true, 'checked for another album');
});

test('a color check keeps the record\'s change time, and the finder lists only undecided albums with colored pressings', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(at(1)) });
  const storage = S.memoryStorage();
  const store = S.createStore(storage);
  let heard = 0;
  store.onChange(() => heard++);
  const colored = store.add({ artist: 'Bleachers', title: 'Bleachers', releaseGroupId: 'rg-bl' });
  const black = store.add({ artist: 'Fleetwood Mac', title: 'Rumours', releaseGroupId: 'rg-rumours' });
  t.mock.timers.setTime(Date.parse(at(2)));
  assert.equal(store.setColorCheck(colored.id, { releaseGroupId: 'rg-bl', looks: [redLook] }), true);
  t.mock.timers.setTime(Date.parse(at(3)));
  assert.equal(store.setColorCheck(black.id, { releaseGroupId: 'rg-rumours', looks: [] }), true);
  const saved = S.createStore(storage).get(colored.id);
  assert.deepEqual(saved.colorCheck, { releaseGroupId: 'rg-bl', at: at(2), looks: [redLook] });
  assert.equal(saved.updatedAt, at(1), 'not an edit');
  assert.equal(heard, 2, 'only the adds were heard');
  assert.equal(store.all().some(S.needsColorCheck), false);
  assert.deepEqual(S.colorFinds(store.all()).map((record) => record.title), ['Bleachers'], 'an album of black pressings needs nothing');

  assert.equal(store.setColorCheck(colored.id, { releaseGroupId: 'rg-other', looks: [] }), false, 'a check of another album is dropped');
  assert.equal(store.setColorCheck('gone', { releaseGroupId: 'rg-bl', looks: [] }), false);

  store.update(colored.id, { vinyl: { color: '#111111', pattern: 'solid' } });
  assert.deepEqual(S.colorFinds(store.all()), [], 'decided');
  assert.equal(store.setColorCheck(colored.id, { releaseGroupId: 'rg-bl', looks: [redLook] }), false, 'nothing to check once decided');
});

test('a merge brings a color check along from either device, and a choice made on the other device wins', () => {
  const unchecked = bleachers();
  const checked = bleachers({ colorCheck: { releaseGroupId: 'rg-bl', at: at(2), looks: [redLook] } });
  for (const [mine, theirs] of [[checked, unchecked], [unchecked, checked]]) {
    const merged = S.mergeSyncStates(syncState({ records: [mine] }), syncState({ records: [theirs] }));
    assert.deepEqual(merged.records[0].colorCheck, checked.colorCheck);
    assert.equal(merged.records[0].updatedAt, at(1));
  }

  // The computer checks the album while the phone, never having checked it, marks it black.
  const black = bleachers({ vinyl: { color: '#111111', pattern: 'solid' }, updatedAt: at(3) });
  const one = S.mergeSyncStates(syncState({ records: [checked] }), syncState({ records: [black] }));
  assert.deepEqual(one, S.mergeSyncStates(syncState({ records: [black] }), syncState({ records: [checked] })), 'either order gives the same');
  assert.deepEqual(one.records[0].vinyl, { color: '#111111', pattern: 'solid' }, 'your choice wins');
  assert.equal(one.records[0].updatedAt, at(3));
  assert.deepEqual(one.records[0].colorCheck, checked.colorCheck, 'and the check comes along');
  assert.deepEqual(S.colorFinds(one.records), [], 'so the finder asks nothing');
  assert.deepEqual(S.mergeSyncStates(one, syncState({ records: [checked] })), one, 'merging again changes nothing');

  // A later check replaces an earlier one; a check of another album stays behind.
  const later = bleachers({ colorCheck: { releaseGroupId: 'rg-bl', at: at(4), looks: [] } });
  assert.deepEqual(S.mergeSyncStates(syncState({ records: [checked] }), syncState({ records: [later] })).records[0].colorCheck, later.colorCheck);
  const relinked = bleachers({ releaseGroupId: 'rg-bl-deluxe', updatedAt: at(3) });
  assert.equal(S.mergeSyncStates(syncState({ records: [checked] }), syncState({ records: [relinked] })).records[0].colorCheck, undefined);
});

test('a scanned barcode matches records by release group, then by artist and title', () => {
  const { sameRecord } = require('../js/musicbrainz.js').internals;
  const rumours = { id: 'r', artist: 'Fleetwood Mac', title: 'Rumours', releaseGroupId: 'rg-rumours' };
  const typed = { id: 't', artist: 'fleetwood mac', title: 'Tusk', releaseGroupId: null };
  const aja = { id: 'a', artist: 'Steely Dan', title: 'Aja', releaseGroupId: 'rg-aja' };
  const ajaAgain = { id: 'a2', artist: 'Steely Dan', title: 'Aja', releaseGroupId: 'rg-aja', format: '2LP' };
  const records = [rumours, typed, aja, ajaAgain];
  const ids = (found) => S.scanMatches(records, found, sameRecord).map(({ record, result }) => [record.id, result && result.releaseId]);

  const exact = { releaseGroupId: 'rg-rumours', releaseId: 'rel-rumours-us', artist: 'Fleetwood Mac', title: 'Rumours' };
  assert.deepEqual(ids({ results: [exact], discogs: null }), [['r', 'rel-rumours-us']], 'by release group');
  const tusk = { releaseGroupId: 'rg-tusk', releaseId: 'rel-tusk', artist: 'Fleetwood Mac', title: 'Tusk' };
  assert.deepEqual(ids({ results: [tusk], discogs: null }), [['t', 'rel-tusk']], 'a record typed in by hand, by artist and title');
  const renamed = { releaseGroupId: 'rg-rumours-2', releaseId: 'rel-x', artist: 'Fleetwood Mac', title: 'Rumours' };
  assert.deepEqual(ids({ results: [renamed], discogs: null }), [], 'a linked record never matches another album by name');
  assert.deepEqual(ids({ results: [], discogs: { artist: 'Fleetwood Mac', title: 'Rumours (Deluxe Edition)' } }), [['r', null]], 'Discogs, by artist and title');
  assert.deepEqual(ids({ results: [{ releaseGroupId: 'rg-aja', artist: 'Steely Dan', title: 'Aja' }], discogs: { artist: 'Steely Dan', title: 'Aja' } }).map(([id]) => id), ['a', 'a2'], 'several');
  assert.deepEqual(ids({ results: [{ releaseGroupId: 'rg-kob', releaseId: 'rel-kob', artist: 'Miles Davis', title: 'Kind of Blue' }], discogs: null }), [], 'none');
  assert.deepEqual(ids({ results: [], discogs: { artist: 'Various', title: 'Now 12' } }), []);
});
