/*
 * What the Random page decides and works out, apart from the page itself:
 * - createPicker() chooses the next record ahead of time, so it can show while you drag.
 * - createTrail() keeps the last few picks, to go back to.
 * - swipe() says whether letting go picks it, and finish() and glide() how it rolls there.
 * - look() says where everything is part of the way through.
 * - wordColors() keeps the title readable on any color of vinyl.
 * Loaded as a plain script in the browser (window.Alexandria.random), and with require() in Node tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.Alexandria = root.Alexandria || {}).random = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Choosing ----------

  const REMEMBER = 5; // the last picks to avoid

  /*
   * Chooses the next record before it's asked for. next(pool, filters) gives the same one until the
   * filters change, or the record is edited or no longer in the pool, and then chooses again. Only
   * take(), when it's really picked or gone back to, counts it among the last picks.
   */
  function createPicker(pickRandom) {
    let recent = [];
    let planned = null;

    // Null when there is nothing to pick, or only the record picked last.
    function next(pool, filters = '') {
      const same = planned && planned.filters === filters && pool.find((record) => record.id === planned.id);
      if (same && same.updatedAt === planned.updatedAt) return same;
      planned = null;
      const last = recent[recent.length - 1];
      if (!pool.length || (pool.length === 1 && pool[0].id === last)) return null;
      // The last few picks from this pool, as long as that leaves another to choose.
      const avoid = recent.filter((id) => pool.some((record) => record.id === id)).slice(-Math.min(REMEMBER, pool.length - 1));
      const record = pickRandom(pool, pool.length > 1 ? avoid : []);
      planned = { id: record.id, updatedAt: record.updatedAt, filters };
      return record;
    }

    function take(id) {
      recent = [...recent.filter((other) => other !== id), id].slice(-REMEMBER);
      if (planned && planned.id === id) planned = null;
    }

    return { next, take };
  }

  // ---------- Going back ----------

  const BACK = 3; // how many picks you can go back

  /*
   * The picks in the order they came, and which of them is showing. `step` is -1 for the pick before and
   * 1 for the one after, once you've gone back. Picks that stands(id) says no to are passed over, and so
   * is `now`, the pick on screen. When nothing is on screen, because the last pick was hidden or deleted
   * and is back, that one counts as the pick before.
   */
  function createTrail() {
    let ids = [];
    let at = -1;

    function find(step, now, stands) {
      for (let i = step < 0 ? at : at + 1; i >= 0 && i < ids.length; i += step) {
        if (ids[i] !== now && stands(ids[i])) return i;
      }
      return -1;
    }

    // The id of the pick there, or null.
    function peek(step, now, stands) {
      const i = find(step, now, stands);
      return i < 0 ? null : ids[i];
    }

    // Goes to the pick peek() gives. False when there is none.
    function go(step, now, stands) {
      const i = find(step, now, stands);
      if (i < 0) return false;
      at = i;
      return true;
    }

    // Forgets the picks after this one.
    function cut() {
      ids = ids.slice(0, at + 1);
    }

    // A new pick, after the one showing.
    function add(id) {
      cut();
      ids = [...ids, id].slice(-(BACK + 1));
      at = ids.length - 1;
    }

    return { peek, go, cut, add };
  }

  // ---------- Moving ----------

  const FLICK = 0.45; // pixels a millisecond
  const FLICK_LEAST = 24;

  // Which way letting go picks the next record: -1 left, 1 right, 0 not at all. x is how far the record
  // was dragged, speed how fast it was still going, in pixels a millisecond, and width the area's.
  function swipe(x, speed, width) {
    const way = Math.sign(x);
    if (!way || speed * way < -FLICK) return 0; // thrown back
    const far = Math.abs(x) >= Math.min(width / 4, 200);
    const flick = Math.abs(x) >= FLICK_LEAST && speed * way >= FLICK;
    return far || flick ? way : 0;
  }

  // From one place to another, leaving at the finger's speed and slowing to a stop: { ms, at }, with
  // at(t) the place at t from 0 to 1.
  function finish(from, to, speed) {
    const gap = to - from;
    if (!gap) return { ms: 0, at: () => to };
    const toward = Math.max(0, speed * Math.sign(gap));
    const ms = Math.max(260, Math.min(620, toward ? (1.8 * Math.abs(gap)) / toward : 620));
    // More than this would carry it past the end.
    const start = Math.min(3 * Math.abs(gap), toward * ms) * Math.sign(gap);
    return { ms, at: (t) => from + gap * t * t * (3 - 2 * t) + start * t * (1 - t) * (1 - t) };
  }

  // The button's roll starts gently and settles slowly: cubic-bezier(0.5, 0, 0.25, 1).
  function glide(t) {
    if (t <= 0 || t >= 1) return Math.max(0, Math.min(1, t));
    let [low, high] = [0, 1];
    for (let i = 0; i < 24; i++) {
      const u = (low + high) / 2;
      if (3 * (1 - u) * (1 - u) * u * 0.5 + 3 * (1 - u) * u * u * 0.25 + u * u * u < t) low = u;
      else high = u;
    }
    return low * low * (3 - 2 * low);
  }

  // With nothing on that side to go to, the record gives a little and holds.
  const give = (x, width) => Math.sign(x) * width * 0.12 * (1 - Math.exp(-Math.abs(x) / (width * 0.4)));

  const part = (v, from, to) => Math.max(0, Math.min(1, (v - from) / (to - from)));

  /*
   * Where both records are when the old one has moved x pixels, with the new one `far` pixels behind it.
   * They turn as far as their edge has rolled. The covers in the box move in step, and the words fade
   * where they are. The patch behind the new words comes before them, so a CD's printing never shows there.
   */
  function look(x, far, radius) {
    const way = Math.sign(x) || -1;
    const done = Math.min(1, Math.abs(x) / far);
    const turn = (px) => ((px / radius) * 180) / Math.PI;
    return {
      old: { x, turn: turn(x), cover: way * done, words: 1 - part(done, 0, 0.12), patch: 1 - part(done, 0, 0.12) },
      next: { x: x - way * far, turn: turn(x - way * far), cover: way * (done - 1), words: part(done, 0.9, 1), patch: part(done, 0.7, 0.9) },
    };
  }

  // ---------- Words on the record ----------

  const DARK = [11, 14, 22];
  const WHITE = [255, 255, 255];
  const channel = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  function contrast(a, b) {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  }

  /*
   * The words' color on a disc of this color, and the soft patch of the disc's own color behind them:
   * { ink, patch, cover }, with cover the patch's opacity. busy is a disc with a second color, a pattern
   * or print, which the patch hides nearly all of. The patch goes darker or lighter where white or dark
   * words need it. `least` is the contrast it goes for.
   */
  function wordColors(color, busy, least = 6) {
    const ink = contrast(color, WHITE) >= contrast(color, DARK) ? WHITE : DARK;
    const away = ink === WHITE ? [0, 0, 0] : WHITE;
    let patch = color;
    for (let i = 1; i <= 20 && contrast(patch, ink) < least; i++) patch = color.map((v, c) => Math.round(v + (away[c] - v) * i * 0.05));
    return { ink, patch, cover: busy ? 0.95 : 0.8 };
  }

  return { createPicker, createTrail, swipe, finish, glide, give, look, wordColors, contrast };
});
