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
  assert.deepEqual(V.discLook(plain).vinyl, { color: '#111111', accent: '#111111', pattern: 'solid', source: 'default' });

  const pressed = { ...plain, releaseId: 'rel-1', pressing: pressing({ colors: ['#1f5fbf'], pattern: 'marbled' }) };
  assert.equal(V.discLook(pressed).vinyl.source, 'pressing');
  assert.equal(V.discLook(pressed).vinyl.color, '#1f5fbf');
  assert.equal(V.discLook(pressed).vinyl.pattern, 'marbled');

  const chosen = { ...pressed, vinyl: { color: '#c8102e', pattern: 'splatter' } };
  assert.deepEqual(V.discLook(chosen).vinyl, { color: '#c8102e', accent: '#f4f1ea', pattern: 'splatter', source: 'manual' });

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
  const splatter = V.discStyle(look({ color: '#f2f2f2', pattern: 'splatter' }), 'r1');
  assert.match(splatter.props['--vinyl-pattern'], /^url\("data:image\/svg\+xml,/);
  assert.equal(splatter.props['--vinyl-pattern'], V.discStyle(look({ color: '#f2f2f2', pattern: 'splatter' }), 'r1').props['--vinyl-pattern']);
  assert.notEqual(splatter.props['--vinyl-pattern'], V.discStyle(look({ color: '#f2f2f2', pattern: 'splatter' }), 'r2').props['--vinyl-pattern']);
  assert.match(V.discStyle(look({ color: '#1f5fbf', pattern: 'marbled' })).props['--vinyl-pattern'], /feTurbulence/);
  assert.equal(V.discStyle(look({ color: '#f28a1e', pattern: 'clear' })).props['--vinyl-color'], '#f28a1e8c', 'clear vinyl lets the background through');
});

test('saved vinyl choices and pressings are checked when read', () => {
  assert.deepEqual(V.cleanVinyl({ color: '#c8102e', pattern: 'splatter' }), { color: '#c8102e', pattern: 'splatter' });
  assert.deepEqual(V.cleanVinyl({ color: '#c8102e', pattern: 'paisley' }), { color: '#c8102e', pattern: 'solid' });
  assert.equal(V.cleanVinyl({ color: 'red' }), null);
  assert.equal(V.cleanVinyl(null), null);

  assert.equal(V.cleanPressing({ colors: ['#ffffff'] }), null, 'a pressing needs its release id');
  assert.deepEqual(V.cleanPressing({ id: 'rel-1', colors: ['#ffffff', 'blue', '#000000', '#111111'], pattern: 'nope', note: 7 }), pressing({ colors: ['#ffffff', '#000000'] }));
  assert.deepEqual(V.cleanPressing({ id: 'rel-1', label: { image: 44145879720, crop: [0.5, 0.5, 0.49], color: '#c53444' } }).label, { image: '44145879720', crop: [0.5, 0.5, 0.49], color: '#c53444' });
  assert.deepEqual(V.cleanPressing({ id: 'rel-1', label: { image: '../x', crop: [0.5, 'x', 1], color: 'red' } }).label, { image: null, crop: null, color: null });
});
