const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/random.js');
const S = require('../js/store.js');
const V = require('../js/vinyl.js');

const shelf = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, updatedAt: 1 }));
const first = (pool, recent) => S.pickRandom(pool, recent, () => 0);

test('the next record stays the same until it is picked, and showing it counts for nothing', () => {
  const picker = R.createPicker(S.pickRandom);
  const pool = shelf(20);
  const next = picker.next(pool, 'all');
  for (let i = 0; i < 30; i++) assert.equal(picker.next(pool, 'all').id, next.id);
  // Thrown away without being picked, it can come up again at once.
  const again = R.createPicker(first);
  assert.equal(again.next(pool, 'a').id, 'r0');
  assert.equal(again.next(pool, 'b').id, 'r0');
  again.take('r0');
  assert.equal(again.next(pool, 'b').id, 'r1');
});

test('changing a filter, or editing or deleting the next record, chooses again', () => {
  let asked = 0;
  const picker = R.createPicker((pool, recent) => {
    asked += 1;
    return first(pool, recent);
  });
  const pool = shelf(4);
  picker.next(pool, 'a');
  picker.next(pool, 'a');
  assert.equal(asked, 1);
  picker.next(pool, 'b');
  assert.equal(asked, 2, 'another filter');
  picker.next(pool.map((record) => ({ ...record, updatedAt: record.id === 'r0' ? 2 : 1 })), 'b');
  assert.equal(asked, 3, 'edited');
  assert.equal(picker.next(pool.slice(1), 'b').id, 'r1', 'deleted');
  assert.equal(asked, 4);
  picker.next([...pool.slice(1), { id: 'new', updatedAt: 1 }], 'b');
  assert.equal(asked, 4, 'a change to another record keeps it');
});

test('no pick repeats any of the last five, or the last one on a small shelf', () => {
  for (const size of [2, 3, 6, 7, 30]) {
    const picker = R.createPicker(S.pickRandom);
    const pool = shelf(size);
    const picks = [];
    for (let i = 0; i < 60; i++) {
      const { id } = picker.next(pool);
      assert.ok(!picks.slice(-Math.min(5, size - 1)).includes(id), `${id} again, of ${size}`);
      picker.take(id);
      picks.push(id);
    }
  }
});

test('a filter with two records never gives the one just picked, whatever came before', () => {
  const picker = R.createPicker(S.pickRandom);
  for (const id of ['r3', 'r1', 'r0']) picker.take(id);
  for (let i = 0; i < 20; i++) assert.equal(picker.next(shelf(2), String(i)).id, 'r1');
});

test('with nothing else to pick there is no next record', () => {
  const picker = R.createPicker(S.pickRandom);
  assert.equal(picker.next([]), null);
  assert.equal(picker.next(shelf(1)).id, 'r0', 'the first pick of an only record');
  picker.take('r0');
  assert.equal(picker.next(shelf(1)), null);
  assert.equal(picker.next(shelf(2)).id, 'r1');
});

test('a planned record still stands after going back to another', () => {
  const picker = R.createPicker(first);
  const pool = shelf(8);
  for (const id of ['r0', 'r1']) picker.take(id);
  assert.equal(picker.next(pool).id, 'r2');
  picker.take('r0');
  assert.equal(picker.next(pool).id, 'r2');
  // Going back to a record makes it the last one picked, so it isn't picked again from there.
  const two = R.createPicker(first);
  for (const id of ['r0', 'r1', 'r0']) two.take(id);
  assert.equal(two.next(shelf(2)).id, 'r1');
});

const any = () => true;
function trailOf(...ids) {
  const trail = R.createTrail();
  ids.forEach(trail.add);
  return trail;
}
// Goes that way until there's nothing left, and says where it went.
function walk(trail, step, from, stands = any) {
  const went = [];
  for (let now = from; trail.peek(step, now, stands); went.push(now)) {
    const next = trail.peek(step, now, stands);
    assert.equal(trail.go(step, now, stands), true);
    now = next;
  }
  return went;
}

test('you can go back through the last three picks and forward again', () => {
  const trail = trailOf('a', 'b', 'c', 'd', 'e');
  assert.equal(trail.peek(1, 'e', any), null);
  assert.deepEqual(walk(trail, -1, 'e'), ['d', 'c', 'b']);
  assert.equal(trail.go(-1, 'b', any), false);
  assert.deepEqual(walk(trail, 1, 'b'), ['c', 'd', 'e']);
  assert.equal(R.createTrail().peek(-1, undefined, any), null, 'nothing before the first pick');
  assert.equal(trailOf('a').peek(-1, 'a', any), null);
});

test('a new pick after going back takes the place of the ones ahead', () => {
  const trail = trailOf('a', 'b', 'c');
  walk(trail, -1, 'c');
  trail.go(1, 'a', any);
  trail.add('x');
  assert.equal(trail.peek(1, 'x', any), null);
  assert.deepEqual(walk(trail, -1, 'x'), ['b', 'a']);
  trail.cut();
  assert.equal(trail.peek(1, 'a', any), null);
});

test('going back and forward passes over picks that are deleted or hidden', () => {
  const trail = trailOf('a', 'b', 'c', 'd');
  const without = (...gone) => (id) => !gone.includes(id);
  assert.deepEqual(walk(trail, -1, 'd', without('c')), ['b', 'a']);
  assert.deepEqual(walk(trail, 1, 'a', without('b', 'c')), ['d']);
  assert.equal(trail.peek(-1, 'd', without('a', 'b', 'c')), null);
  // The pick on screen was hidden, so nothing shows: the one before it is next, or itself once it's back.
  assert.equal(trail.peek(-1, undefined, without('d')), 'c');
  assert.equal(trail.peek(-1, undefined, any), 'd');
  // Two picks of the same record with the one between them gone: there's no going back to what's showing.
  assert.equal(trailOf('a', 'b', 'a').peek(-1, 'a', without('b')), null);
});

test('letting go picks past a quarter of the width, or on a flick, whichever way it went', () => {
  for (const way of [-1, 1]) {
    assert.equal(R.swipe(way * 100, 0, 390), way);
    assert.equal(R.swipe(way * 90, 0, 390), 0);
    assert.equal(R.swipe(way * 40, way * 0.8, 390), way, 'a flick');
    assert.equal(R.swipe(way * 12, way * 2, 390), 0, 'too short for one');
    assert.equal(R.swipe(way * 200, way * -0.8, 390), 0, 'thrown back');
  }
  assert.equal(R.swipe(0, 0, 390), 0);
  assert.equal(R.swipe(210, 0, 1280), 1, 'not a third of a metre on a PC');
});

test('a roll leaves at the finger\'s speed, never passes its end and stops gently', () => {
  for (const [from, to, speed] of [[-120, -647, -1.5], [60, 647, 0.5], [-600, -647, -6], [120, 0, -0.3], [90, 0, 0], [-100, -647, 0.2]]) {
    const { ms, at } = R.finish(from, to, speed);
    assert.ok(ms >= 260 && ms <= 620, `${ms} ms`);
    assert.equal(at(0), from);
    assert.ok(Math.abs(at(1) - to) < 1e-6);
    const way = Math.sign(to - from);
    let last = from;
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const x = at(Math.min(t, 1));
      assert.ok((x - last) * way >= -1e-6 && (to - x) * way >= -1e-6, `${x} on the way from ${from} to ${to}`);
      last = x;
    }
    const start = (at(0.001) - from) / (0.001 * ms);
    if (speed * way > 0 && Math.abs(speed) * ms < 3 * Math.abs(to - from)) assert.ok(Math.abs(start - speed) < Math.abs(speed) * 0.1, `starts at ${start}, not ${speed}`);
    assert.ok(Math.abs(at(1) - at(0.99)) < Math.abs(to - from) * 0.001, 'slow at the end');
  }
});

test('the button\'s roll starts and ends still', () => {
  assert.equal(R.glide(0), 0);
  assert.equal(R.glide(1), 1);
  assert.ok(R.glide(0.02) < 0.005 && R.glide(0.97) > 0.99);
  for (let t = 0; t < 1; t += 0.02) assert.ok(R.glide(t + 0.02) >= R.glide(t));
});

test('both records turn as far as they roll, and each is at rest at its end', () => {
  const [far, radius] = [647, 452];
  for (const way of [-1, 1]) {
    const start = R.look(way * 0.001, far, radius);
    assert.ok(Math.abs(start.next.x + way * far) < 0.01, 'the next one waits on the other side');
    assert.ok(start.old.words > 0.99 && start.next.words === 0);
    const middle = R.look(way * 300, far, radius);
    assert.equal(middle.old.x - middle.next.x, way * far);
    assert.ok(Math.abs((middle.old.turn * Math.PI * radius) / 180 - way * 300) < 0.01);
    const end = R.look(way * far, far, radius);
    assert.ok(Math.abs(end.next.x) + Math.abs(end.next.turn) + Math.abs(end.next.cover) < 1e-9);
    assert.deepEqual([end.next.words, end.next.patch, end.old.words], [1, 1, 0]);
  }
});

test('with nothing to pick the record gives a little and no more', () => {
  assert.ok(R.give(40, 390) > 5 && R.give(1000, 390) < 48);
  assert.equal(R.give(-60, 390), -R.give(60, 390));
});

test('the words read on every vinyl color and pattern, over the second color and the grooves', () => {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  let least = 99;
  for (const color of [...Object.values(V.COLORS).filter(Boolean), '#808080', '#d03050', '#777777', '#ff0000', '#00ff00', '#0000ff']) {
    for (const pattern of V.PATTERNS) {
      const { vinyl } = V.discLook({ vinyl: { color, pattern } });
      const { ink, patch, cover } = R.wordColors(rgb(color), pattern !== 'solid');
      // What shows through the patch: the disc, its second color, and lighter or darker grooves.
      const under = pattern === 'solid' ? [rgb(color), rgb(color).map((v) => v + (255 - v) * 0.1), rgb(color).map((v) => v * 0.88)] : [rgb(color), rgb(vinyl.color2), [255, 255, 255], [0, 0, 0]];
      for (const behind of under) {
        const seen = behind.map((v, c) => patch[c] * cover + v * (1 - cover));
        least = Math.min(least, R.contrast(ink, seen));
        assert.ok(R.contrast(ink, seen) >= 4.5, `${pattern} ${color} over ${behind.map(Math.round)}: ${R.contrast(ink, seen).toFixed(2)}`);
      }
    }
  }
  assert.ok(least < 8, 'the check sees the hard cases');
});
