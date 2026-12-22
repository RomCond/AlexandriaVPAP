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
