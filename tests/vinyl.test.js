const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../js/vinyl.js');

// What a pressing's text says, in short: its words, colors and pattern.
const read = (text, options) => {
  const found = V.parseVinylText(text, options);
  return found && { words: found.words, pattern: found.pattern };
};

test('reads the vinyl color from a release disambiguation', () => {
  assert.deepEqual(read('Target exclusive, bubblegum marbled vinyl'), { words: ['bubblegum'], pattern: 'marbled' });
  assert.deepEqual(read('Rough Trade exclusive blue/white splatter vinyl'), { words: ['blue', 'white'], pattern: 'splatter' });
  assert.deepEqual(read('jade green'), { words: ['jade', 'green'], pattern: null });
  assert.deepEqual(read('‘meet me behind the mall’, Target red'), { words: ['red'], pattern: null });
  assert.deepEqual(read('pink/white marble'), { words: ['pink', 'white'], pattern: 'marbled' });
  assert.deepEqual(read('Ryko remaster, clear vinyl limited edition'), { words: ['clear'], pattern: 'clear' });
  assert.deepEqual(read('coke bottle green'), { words: ['coke bottle', 'green'], pattern: null });
  assert.equal(read('Remastered 2009'), null);
});

test('reads split and color-in-color pressings, with the base color first', () => {
  assert.deepEqual(read('red/black split'), { words: ['red', 'black'], pattern: 'split' });
  assert.deepEqual(read('Half and half red and black'), { words: ['red', 'black'], pattern: 'split' });
  assert.deepEqual(read('half orange half white vinyl'), { words: ['orange', 'white'], pattern: 'split' });
  assert.deepEqual(read('A-side/B-side split, red and blue'), { words: ['red', 'blue'], pattern: 'split' });
  assert.equal(read('split LP with Thou'), null, 'a split album by two bands is not a split disc');
  assert.equal(read('half-speed master'), null);
  assert.deepEqual(read('yellow in red'), { words: ['red', 'yellow'], pattern: 'color-in-color' }, 'red outside, yellow inside');
  assert.deepEqual(read('Indie exclusive orange-in-blue vinyl'), { words: ['blue', 'orange'], pattern: 'color-in-color' });
  assert.deepEqual(read('colour in colour, white in green'), { words: ['green', 'white'], pattern: 'color-in-color' });
  assert.deepEqual(read('green splatter on red'), { words: ['red', 'green'], pattern: 'splatter' });
  assert.deepEqual(read('red with green splatter'), { words: ['red', 'green'], pattern: 'splatter' });
  assert.deepEqual(read('Pressed in red vinyl', { loose: false }), { words: ['red'], pattern: null }, 'pressed in is not color in color');
  assert.deepEqual(read('Limited to 500 copies on half black half gold vinyl.', { loose: false }), { words: ['black', 'gold'], pattern: 'split' });
});

test('leaves out words that name something else', () => {
  assert.equal(read('Blue Note Tone Poet series'), null, 'a record label');
  assert.equal(read('Back to Black, 2008 reissue'), null);
  assert.deepEqual(read('white label'), null, 'the center label, not the vinyl');
  assert.equal(read('2021 reissue', { title: 'Blue' }), null);
  assert.equal(read('Blue', { title: 'Blue' }), null, "Joni Mitchell's Blue isn't blue vinyl");
});

test('a long annotation counts only where a color comes right before vinyl, wax, LP, disc or pressing', () => {
  assert.equal(read('Recorded in a red barn. Pressed at GZ.', { loose: false }), null);
  assert.deepEqual(read('Limited edition with an alternate cover, a poster and a blue translucent vinyl.', { loose: false }), { words: ['blue'], pattern: 'clear' });
  assert.deepEqual(read('Exclusive "eco-mix" yellow pressing. The vinyl is 100% recycled.', { loose: false }), { words: ['yellow'], pattern: null });
});

test('pressingVinyl gives a pressing its colors, pattern and a short note', () => {
  assert.deepEqual(V.pressingVinyl({ title: 'Kind of Blue', disambiguation: 'blue marbled' }), { colors: ['#1f5fbf'], pattern: 'marbled', note: 'Blue marbled' });
  assert.deepEqual(V.pressingVinyl({ title: 'Bleachers', disambiguation: 'white colored vinyl' }), { colors: ['#f2f2f2'], pattern: null, note: 'White' });
  assert.deepEqual(V.pressingVinyl({ title: 'Born to Run', disambiguation: 'colored vinyl' }), { colors: [], pattern: null, note: 'Colored vinyl' });
  assert.deepEqual(V.pressingVinyl({ title: 'Nevermind', disambiguation: '', annotation: 'Includes a blue/white splatter vinyl and a poster.' }).pattern, 'splatter');
  assert.deepEqual(V.pressingVinyl({ title: 'Rumours', disambiguation: '', annotation: '' }), { colors: [], pattern: null, note: '' });
  assert.deepEqual(V.pressingVinyl({ title: 'SOUR', disambiguation: 'picture disc' }), { colors: [], pattern: null, note: 'Picture disc' });
  assert.deepEqual(V.pressingVinyl({ title: 'x', disambiguation: 'half and half red and black' }), { colors: ['#c8102e', '#111111'], pattern: 'split', note: 'Red/black split' });
  assert.deepEqual(V.pressingVinyl({ title: 'x', disambiguation: 'yellow in clear' }), { colors: ['#dfe3e8', '#f5d000'], pattern: 'color-in-color', note: 'Yellow in clear' });
});

// A photo as canvas getImageData gives it, drawn by a function from (x, y) to [r, g, b].
function photo(width, height, draw) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = draw(x + 0.5, y + 0.5);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}
const RED = [200, 40, 50];
const WHITE = [240, 240, 240];
const BLACK = [12, 12, 14];

test('finds the label in a close-up that fills the photo', () => {
  // A red label with lines of white print, black vinyl in the corners.
  const found = V.analyzeLabelPhoto(photo(120, 120, (x, y) => {
    const d = Math.hypot(x - 60, y - 60);
    if (d > 59) return BLACK;
    if (d < 2.5) return BLACK;
    return Math.floor(y / 6) % 3 === 0 && Math.abs(x - 60) < 40 ? WHITE : RED;
  }));
  assert.equal(found.kind, 'closeup');
  assert.deepEqual(found.crop, [0.5, 0.5, 0.49]);
  assert.equal(found.color, '#c82832');
});

test('finds the label in a photo of the whole disc, and crops to it', () => {
  // White vinyl on a grey table, with a black label a third of the disc wide.
  const found = V.analyzeLabelPhoto(photo(200, 200, (x, y) => {
    const d = Math.hypot(x - 100, y - 100);
    if (d > 98) return [90, 90, 90];
    return d < 32 ? BLACK : WHITE;
  }), { vinylColor: '#f2f2f2' });
  assert.equal(found.kind, 'disc');
  assert.ok(Math.abs(found.crop[2] - 32 / 200) < 0.02, `label radius ${found.crop[2]}`);
  assert.equal(found.color, '#0c0c0e');
});

test('gives only a color when it can not tell where the label is', () => {
  const noise = V.analyzeLabelPhoto(photo(100, 100, (x, y) => [(x * 37 + y * 91) % 255, (x * 13) % 255, (y * 57) % 255]));
  assert.equal(noise.kind, 'unsure');
  assert.equal(noise.crop, null);
  assert.match(noise.color, /^#[0-9a-f]{6}$/);
  const wide = V.analyzeLabelPhoto(photo(200, 100, () => RED));
  assert.equal(wide.kind, 'unsure', 'a photo far from square');
});

const pressing = (extra = {}) => ({ id: 'rel-1', colors: [], pattern: null, note: '', about: '', label: null, ...extra });

test('discLook: your own color wins, then the pressing, then black', () => {
  const plain = { id: 'r', releaseId: null, vinyl: null, pressing: null };
  assert.deepEqual(V.discLook(plain).vinyl, { color: '#111111', color2: '#111111', pattern: 'solid', source: 'default' });

  const pressed = { ...plain, releaseId: 'rel-1', pressing: pressing({ colors: ['#1f5fbf'], pattern: 'marbled' }) };
  assert.equal(V.discLook(pressed).vinyl.source, 'pressing');
  assert.equal(V.discLook(pressed).vinyl.color, '#1f5fbf');
  assert.equal(V.discLook(pressed).vinyl.pattern, 'marbled');

  const chosen = { ...pressed, vinyl: { color: '#c8102e', pattern: 'splatter' } };
  assert.deepEqual(V.discLook(chosen).vinyl, { color: '#c8102e', color2: '#f4f1ea', pattern: 'splatter', source: 'manual' }, 'a second color that goes with the first');
  const redGreen = { ...pressed, vinyl: { color: '#c8102e', color2: '#2e8b3a', pattern: 'splatter' } };
  assert.equal(V.discLook(redGreen).vinyl.color2, '#2e8b3a', 'your second color');
  const named = { ...plain, releaseId: 'rel-1', pressing: pressing({ colors: ['#c8102e', '#111111'], pattern: 'split' }) };
  assert.deepEqual(V.discLook(named).vinyl, { color: '#c8102e', color2: '#111111', pattern: 'split', source: 'pressing' }, "the pressing's second color");

  const stale = { ...pressed, releaseId: 'rel-2' };
  assert.equal(V.discLook(stale).vinyl.source, 'default', 'a lookup for another pressing is ignored');

  const clear = { ...plain, releaseId: 'rel-1', pressing: pressing({ pattern: 'clear' }) };
  assert.equal(V.discLook(clear).vinyl.pattern, 'clear');
  assert.equal(V.discLook(clear).vinyl.source, 'pressing');
});

test('discLook: the label is the photo, or its color, or the cover color', () => {
  const label = { image: '123', crop: [0.5, 0.5, 0.49], color: '#c53444' };
  const record = { id: 'r', releaseId: 'rel-1', vinyl: null, pressing: pressing({ label }) };
  assert.deepEqual(V.discLook(record, { coverColor: 'rgb(1 2 3)' }).label, {
    color: '#c53444', photo: { url: 'https://coverartarchive.org/release/rel-1/123-250.jpg', crop: [0.5, 0.5, 0.49] }, source: 'photo',
  });
  assert.deepEqual(V.discLook(record, { labelMode: 'color' }).label, { color: '#c53444', photo: null, source: 'pressing' });

  const unsure = { ...record, pressing: pressing({ label: { image: '123', crop: null, color: '#c53444' } }) };
  assert.equal(V.discLook(unsure).label.source, 'pressing', 'no crop, so no photo');

  const none = { ...record, pressing: pressing({ label: { image: null, crop: null, color: null } }) };
  assert.deepEqual(V.discLook(none, { coverColor: 'rgb(1 2 3)' }).label, { color: 'rgb(1 2 3)', photo: null, source: 'cover' });
  assert.equal(V.discLook({ id: 'r' }, { coverColor: 'rgb(1 2 3)' }).label.source, 'cover');
});

test('discStyle draws each pattern, the same way each time for a record', () => {
  const look = (vinyl) => V.discLook({ id: 'r', vinyl });
  assert.equal(V.discStyle(look(null)).props['--vinyl-color'], 'var(--vinyl)', 'plain black keeps the theme black');
  assert.equal(V.discStyle(look(null)).props['--vinyl-pattern'], 'none');
  assert.equal(V.discStyle(look(null)).props['--vinyl-edge'], 'var(--black-edge)', 'only plain black has an edge on dark covers');
  assert.equal(V.discStyle(look({ color: '#c8102e', pattern: 'solid' })).props['--vinyl-edge'], 'none');
  const splatter = V.discStyle(look({ color: '#f2f2f2', pattern: 'splatter' }), 'r1');
  assert.match(splatter.props['--vinyl-pattern'], /^url\("data:image\/svg\+xml,/);
  assert.equal(splatter.props['--vinyl-pattern'], V.discStyle(look({ color: '#f2f2f2', pattern: 'splatter' }), 'r1').props['--vinyl-pattern']);
  assert.notEqual(splatter.props['--vinyl-pattern'], V.discStyle(look({ color: '#f2f2f2', pattern: 'splatter' }), 'r2').props['--vinyl-pattern']);
  assert.match(V.discStyle(look({ color: '#c8102e', color2: '#111111', pattern: 'split' }), 'r1').props['--vinyl-pattern'], /^linear-gradient\(\d+deg, #c8102e 48.5%, #111111 51.5%\)$/, 'two halves with a soft line between');
  assert.equal(V.discStyle(look({ color: '#f28a1e', pattern: 'clear' })).props['--vinyl-color'], '#f28a1e8c', 'clear vinyl lets the background through');
});

test('paints marbled and color-in-color discs the same way each time for a record', () => {
  const marble = V.paintPattern('marbled', '#1f5fbf', '#f2f2f2', 'r1', 64);
  assert.deepEqual(marble, V.paintPattern('marbled', '#1f5fbf', '#f2f2f2', 'r1', 64));
  assert.notDeepEqual(marble, V.paintPattern('marbled', '#1f5fbf', '#f2f2f2', 'r2', 64));
  // Between the label and the rim it is mostly the first color, with the second showing in places.
  const grooves = (pixels, size) => {
    const out = [];
    for (let i = 0; i < size * size; i++) {
      const r = Math.hypot((i % size) + 0.5 - size / 2, Math.floor(i / size) + 0.5 - size / 2) / (size / 2);
      if (r > 0.45 && r < 0.95) out.push(pixels[i * 4 + 2] - pixels[i * 4]);
    }
    return out;
  };
  const tint = grooves(V.paintPattern('marbled', '#1f5fbf', '#f2f2f2', 'r1', 320), 320);
  const blue = tint.filter((d) => d > 136).length / tint.length;
  const white = tint.filter((d) => d < 34).length / tint.length;
  assert.ok(blue > 0.4 && white > 0.03, `blue ${blue}, white ${white}`);

  // Yellow inside, red around it.
  const ring = V.paintPattern('color-in-color', '#c8102e', '#f5d000', 'r1', 100);
  const at = (x, y) => Array.from(ring.slice((y * 100 + x) * 4, (y * 100 + x) * 4 + 3));
  assert.deepEqual(at(50, 25).map((v) => Math.round(v / 40)), [6, 5, 0], 'yellow just past the label');
  assert.deepEqual(at(50, 2).map((v) => Math.round(v / 40)), [5, 0, 1], 'red at the rim');
});

test('a hex code is #rgb or #rrggbb', () => {
  assert.equal(V.parseHex('#C8102E'), '#c8102e');
  assert.equal(V.parseHex(' #f0a '), '#ff00aa');
  assert.equal(V.parseHex('2e8b3a'), '#2e8b3a', 'the # can be left out');
  for (const bad of ['', '#12', '#1234', '#12345g', 'red', '#c8102e0', null]) assert.equal(V.parseHex(bad), null, String(bad));
});

test('saved vinyl choices and pressings are checked when read', () => {
  assert.deepEqual(V.cleanVinyl({ color: '#c8102e', pattern: 'splatter' }), { color: '#c8102e', pattern: 'splatter' });
  assert.deepEqual(V.cleanVinyl({ color: '#c8102e', pattern: 'paisley' }), { color: '#c8102e', pattern: 'solid' });
  assert.deepEqual(V.cleanVinyl({ color: '#c8102e', color2: '#2e8b3a', pattern: 'splatter' }), { color: '#c8102e', color2: '#2e8b3a', pattern: 'splatter' });
  assert.deepEqual(V.cleanVinyl({ color: '#c8102e', color2: 'green', pattern: 'color-in-color' }), { color: '#c8102e', pattern: 'color-in-color' });
  assert.deepEqual(V.cleanPressing({ id: 'rel-1', colors: ['#c8102e', '#111111'], pattern: 'split' }), pressing({ colors: ['#c8102e', '#111111'], pattern: 'split' }));
  assert.equal(V.cleanVinyl({ color: 'red' }), null);
  assert.equal(V.cleanVinyl(null), null);

  assert.equal(V.cleanPressing({ colors: ['#ffffff'] }), null, 'a pressing needs its release id');
  assert.deepEqual(V.cleanPressing({ id: 'rel-1', colors: ['#ffffff', 'blue', '#000000', '#111111'], pattern: 'nope', note: 7 }), pressing({ colors: ['#ffffff', '#000000'] }));
  assert.deepEqual(V.cleanPressing({ id: 'rel-1', label: { image: 44145879720, crop: [0.5, 0.5, 0.49], color: '#c53444' } }).label, { image: '44145879720', crop: [0.5, 0.5, 0.49], color: '#c53444' });
  assert.deepEqual(V.cleanPressing({ id: 'rel-1', label: { image: '../x', crop: [0.5, 'x', 1], color: 'red' } }).label, { image: null, crop: null, color: null });
});

test('a pressing keeps its own front cover once the Cover Art Archive was asked', () => {
  assert.equal(V.cleanPressing({ id: 'rel-1', front: 38249220993 }).front, '38249220993');
  assert.equal(V.cleanPressing({ id: 'rel-1', front: null }).front, null, 'asked, and it has none');
  assert.ok(!('front' in V.cleanPressing({ id: 'rel-1' })), 'not asked yet');
  assert.ok(!('front' in V.cleanPressing({ id: 'rel-1', front: '../x' })));
  assert.ok(!('front' in V.cleanPressing({ id: 'rel-1', front: true })));
});

test('a record shows its pressing\'s own front cover unless you chose the album cover', () => {
  const record = (fields) => ({ releaseGroupId: 'rg-1', releaseId: 'rel-1', pressing: V.cleanPressing({ id: 'rel-1', front: '777' }), ...fields });
  assert.equal(V.shownFront(record()), '777');
  assert.equal(V.shownFront(record({ albumCover: true })), null, 'you chose the album cover');
  assert.equal(V.shownFront(record({ pressing: V.cleanPressing({ id: 'rel-1', front: null }) })), null, 'no front of its own');
  assert.equal(V.shownFront(record({ pressing: V.cleanPressing({ id: 'rel-1' }) })), null, 'not looked up yet');
  assert.equal(V.shownFront(record({ releaseId: 'rel-2' })), null, 'a front looked up for another pressing');
  assert.equal(V.shownFront({ releaseGroupId: 'rg-1', title: 'A search result' }), null);
});

// Pressings as musicbrainz.js getPressings lists them.
test('a pressing\'s row shows its MusicBrainz note once, and only when it adds something', () => {
  const row = (disambiguation, extra = {}) => {
    const pressing = { title: 'Bleachers', date: '2024-03-08', country: 'US', labels: 'Dirty Hit DH02', media: '12" Vinyl', disambiguation, annotation: '', ...extra };
    return V.pressingText(pressing, V.pressingVinyl(pressing).note);
  };
  assert.deepEqual(row(''), { vinyl: '', note: '' });
  assert.deepEqual(row('Dirty Hit alternative cover'), { vinyl: '', note: 'Dirty Hit alternative cover' });
  assert.deepEqual(row('blue marbled vinyl'), { vinyl: 'Blue marbled', note: '' });
  assert.deepEqual(row('2024 Dirty Hit pressing'), { vinyl: '', note: '' }, 'the row has the year and the label');
  assert.deepEqual(row('shop exclusive red vinyl'), { vinyl: '', note: 'shop exclusive red vinyl' }, 'the color shows once');
  assert.deepEqual(row('mono', { annotation: 'Pressed on red vinyl.' }), { vinyl: 'Red', note: 'mono' }, 'a color from the annotation stays beside the note');
  // A CD's own note is what its row shows as it is.
  assert.deepEqual(V.pressingText({ title: 'Aja', date: '2011', country: 'US', labels: '', media: 'CD', disambiguation: '2011 remaster' }, '2011 remaster'), { vinyl: '2011 remaster', note: '' });
});

const release = (id, date, country, disambiguation, extra = {}) => ({ id, title: 'Bleachers', date, country, labels: 'Dirty Hit', disambiguation, annotation: '', extraArt: false, ...extra });

test('pressingLooks groups an album\'s pressings by how the disc looks, leaving out black ones', () => {
  const looks = V.pressingLooks([
    release('black-24', '2024-03-08', 'US', ''),
    release('black-noted', '2024-03-08', 'GB', 'black vinyl'),
    release('red-us', '2024-03-08', 'US', 'red vinyl'),
    release('red-indie', '2024-03-08', 'US', 'indie exclusive red', { extraArt: true }),
    release('red-eu', '2024-04-01', 'XE', 'red'),
    release('clear-23', '2023-11-10', 'GB', 'clear vinyl'),
    release('splatter', '2024-06-01', 'US', 'blue/white splatter vinyl'),
    release('picture', '2024-06-01', 'US', 'picture disc'),
  ]);
  assert.deepEqual(looks.map((look) => [look.note, look.releaseId, look.year, look.country]), [
    ['Clear', 'clear-23', '2023', 'GB'],
    ['Red', 'red-indie', '2024', 'US'],
    ['Blue white splatter', 'splatter', '2024', 'US'],
  ], 'one look per color and pattern, in date order');
  assert.deepEqual(looks[1].colors, ['#c8102e']);
  assert.equal(looks[1].about, '2024 · US · Dirty Hit');
  assert.equal(looks[0].pattern, 'clear');
  assert.deepEqual(V.pressingLooks([release('a', '1977', 'US', ''), release('b', '1977', 'GB', 'black vinyl')]), [], 'an album of black pressings has no looks');
});

test('pressingLooks picks the pressing with a possible disc photo, then the earliest, to stand for a look', () => {
  const pick = (list) => V.pressingLooks(list)[0].releaseId;
  assert.equal(pick([release('late', '2021', 'US', 'red'), release('early', '2019', 'US', 'red')]), 'early');
  assert.equal(pick([release('early', '2019', 'US', 'red'), release('photo', '2021', 'US', 'red', { extraArt: true })]), 'photo');
  assert.equal(pick([release('undated', '', 'US', 'red'), release('dated', '2021', 'US', 'red')]), 'dated');
  // Many looks: the ones with the most pressings stay.
  const many = Array.from({ length: 10 }, (_, i) => release(`c${i}`, `20${10 + i}`, 'US', ['red', 'blue', 'green', 'yellow', 'pink', 'orange', 'purple', 'white', 'gold', 'silver'][i]));
  const kept = V.pressingLooks([...many, release('red-2', '2030', 'US', 'red'), release('silver-2', '2030', 'US', 'silver')]);
  assert.equal(kept.length, 8);
  assert.ok(kept.some((look) => look.note === 'Silver'), 'a look with two pressings stays');
});

test('cleanLooks keeps only well-formed colored looks', () => {
  const [look] = V.pressingLooks([release('red', '2024-03-08', 'US', 'red')]);
  assert.deepEqual(V.cleanLooks([look]), [look]);
  assert.deepEqual(V.cleanLooks([{ ...look, colors: ['red'] }, { releaseId: '' }, null, 'x']), []);
  assert.deepEqual(V.cleanLooks('nothing'), []);
});

test('a look says whether its pressing has its own front cover, through saving too', () => {
  const [plain, own] = V.pressingLooks([release('red', '2023', 'US', 'red'), release('alt', '2024', 'XW', 'blue vinyl', { front: true })]);
  assert.equal(plain.front, false);
  assert.equal(own.front, true);
  assert.deepEqual(V.cleanLooks([own, { ...plain, front: 'yes' }]).map((look) => look.front), [true, false]);
});

test('the vinyl color you type wins over the pressing\'s, and a color you pick wins over both', () => {
  const green = { releaseId: 'rel-1', pressing: V.cleanPressing({ id: 'rel-1', colors: ['#2e8b3a'], pattern: 'solid' }) };
  const typed = { ...green, ownPressing: { note: 'Red and white splatter' } };
  const { vinyl } = V.discLook(typed);
  assert.deepEqual([vinyl.color, vinyl.color2, vinyl.pattern, vinyl.source], ['#c8102e', '#f2f2f2', 'splatter', 'typed']);
  assert.equal(V.discLook({ ...typed, vinyl: { color: '#1f5fbf', pattern: 'solid' } }).vinyl.color, '#1f5fbf');
  assert.deepEqual(V.discLook({ ...green, ownPressing: { note: 'Heavy' } }).vinyl, V.discLook(green).vinyl, 'words that name no color change nothing');
});
