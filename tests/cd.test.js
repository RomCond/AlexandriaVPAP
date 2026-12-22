const test = require('node:test');
const assert = require('node:assert/strict');
const CD = require('../js/cd.js');

// Where the case, its lid and its disc are `s` seconds in, on a stage 360 pixels wide.
function at(s) {
  const number = (text, pattern) => Number(pattern.exec(text)[1]);
  const { box, lid, disc } = CD.pose(s);
  const width = 0.66 * 360;
  const x = (number(box.transform, /X\(([-\d.]+)%/) / 100) * width;
  const scale = number(box.transform, /scale\(([\d.]+)/);
  return { x, lid: number(lid.transform, /\(([-\d.]+)deg/), disc: x + (number(disc.transform, /3d\(([-\d.]+)%/) / 100) * 0.845 * width * scale };
}

test('a CD case opens without a jump: nothing starts, stops or changes speed at once', () => {
  const frame = 1 / 60;
  for (const [part, most] of [['x', 1], ['disc', 1], ['lid', 1]]) {
    for (let s = -frame; s <= CD.LENGTH + frame; s += frame) {
      const change = Math.abs(at(s + frame)[part] - 2 * at(s)[part] + at(s - frame)[part]);
      assert.ok(change < most, `${part} changes speed by ${change.toFixed(2)} a frame, ${s.toFixed(2)} s in`);
    }
  }
});

test('a CD case ends shut at the left, with the disc out to the right edge', () => {
  const end = at(CD.LENGTH);
  assert.equal(end.x, 0);
  assert.equal(Math.abs(end.lid), 0);
  assert.ok(Math.abs(end.disc + 0.845 * 0.66 * 360 - 360) < 0.1);
});

// A drawn photo: `paint(x, y)` gives each pixel's color.
function photo(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...paint(x, y), 255], (y * width + x) * 4);
  return { data, width, height };
}
// A disc with stripes of print, a ring inside its rim, and clear plastic around the hole.
const disc = (cx, cy, r, { back = [255, 255, 255], print = [180, 40, 40], hub = [225, 225, 230] } = {}) => (x, y) => {
  const d = Math.hypot(x - cx, y - cy) / r;
  if (d > 1) return back;
  if (d < 0.3) return hub;
  if (d > 0.94) return [90, 90, 100];
  return Math.floor(y / 17) % 3 ? print : [240, 230, 200];
};
const near = (found, expected) => {
  assert.ok(found, 'found');
  found.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) <= 0.012, `${found} should be ${expected}`));
};

test('findDisc finds a whole disc on white, black and grey, off center and smaller than the frame', () => {
  near(CD.findDisc(photo(300, 300, disc(150, 150, 146))), [0.5, 0.5, 0.487]);
  near(CD.findDisc(photo(300, 300, disc(154, 147, 143, { back: [8, 8, 10] }))), [0.513, 0.49, 0.477]);
  near(CD.findDisc(photo(300, 286, disc(150, 143, 122, { back: [150, 150, 150] }))), [0.5, 0.477, 0.407]);
});

test('findDisc finds a disc whose rim the frame cuts off', () => {
  near(CD.findDisc(photo(300, 294, disc(150, 147, 150))), [0.5, 0.49, 0.5]);
});

test('findDisc is unsure of anything else', () => {
  assert.equal(CD.findDisc(photo(300, 150, disc(220, 75, 70))), null, 'an open case');
  assert.equal(CD.findDisc(photo(300, 300, () => [200, 30, 30])), null, 'a plain square');
  assert.equal(CD.findDisc(photo(300, 300, (x, y) => (Math.floor(x / 25) % 2 === Math.floor(y / 40) % 2 ? [20, 40, 90] : [230, 200, 60]))), null, 'a printed back cover');
  assert.equal(CD.findDisc(photo(300, 300, (x, y) => (Math.hypot(x - 150, y - 150) < 140 ? [180, 40, 40] : [255, 255, 255]))), null, 'a round picture with no hole');
  assert.equal(CD.findDisc(photo(60, 60, disc(30, 30, 28))), null, 'too small to tell');
});
