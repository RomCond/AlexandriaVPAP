/*
 * A CD's look: a clear jewel case that opens, lets its disc out and closes behind it.
 * The case is 142 by 125 mm with a 120 mm disc, as the drawings in icons/cd have it.
 * - draw() makes one, resting with the disc out beside the closed case.
 * - open() plays the opening, and then the disc keeps turning.
 * Loaded as a plain script in the browser (window.Alexandria.cd), and with require() in Node tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.Alexandria = root.Alexandria || {}).cd = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The opening, in seconds, and one turn of the disc after it.
  const LENGTH = 2.4;
  const TURN = 3;

  // Widths as shares of the stage's width. The .cd rules in css/styles.css use the same ones.
  const BOX = 0.66;
  const DISC = 0.845 * BOX;
  const HOME = (779 / 1420) * BOX - DISC / 2; // the disc's left edge on the hub
  const DEPTH = 4; // how far away the case is looked at from

  const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2);
  const between = (t, from, to) => ease((t - from) / (to - from));
  const percent = (x) => `${(x * 100).toFixed(3)}%`;

  /*
   * Where everything is `s` seconds in: the lid opens, the disc lifts off the hub, slides out and
   * starts to turn, and the case closes behind it. While the lid is open the case is smaller and moves
   * right, so the lid's free edge, seen in perspective, stays on the stage. Everything is a share of
   * the part's own width, so it holds at any size.
   */
  function pose(s) {
    const shut = between(s, 1.45, 2.3);
    const open = between(s, 0.2, 0.95) - shut;
    const lift = between(s, 0.85, 1.1);
    const up = lift - between(s, 1.7, 2.25);
    const scale = 1 - 0.24 * open;
    const angle = 128 * open;
    const radians = (angle * Math.PI) / 180;
    const width = BOX * scale;
    const reach = Math.max(0, (width * Math.sin(radians)) / (2 * DEPTH) - width * Math.cos(radians)) + 0.008 * open;
    const x = ((1 - width) / 2) * (1 - Math.max(open, between(s, 0.9, 1.4))) + reach;
    const left = HOME + ((1 - x) / scale - DISC - HOME) * between(s, 0.98, 1.75);
    const turning = Math.max(0, s - 0.95);
    return {
      box: { transform: `translateX(${percent(x / BOX)}) scale(${scale.toFixed(4)})` },
      lid: { transform: `rotateY(${(-angle).toFixed(2)}deg)` },
      disc: { transform: `translate3d(${percent(left / DISC)}, 0, ${(2 + 1.5 * up).toFixed(2)}px) scale(${(1 + 0.04 * up).toFixed(4)})` },
      hub: { opacity: lift > 0.05 ? 0 : 1 },
      turn: { transform: `rotate(${(20 + (turning < 1 ? 60 * turning * turning : 60 + 120 * (turning - 1))).toFixed(2)}deg)` },
    };
  }

  const PARTS = ['box', 'lid', 'disc', 'hub', 'turn'];
  let poses = null; // 30 a second, worked out the first time a case opens

  const el = (className, ...children) => {
    const node = document.createElement('div');
    node.className = className;
    node.append(...children);
    return node;
  };

  // A case for { title, artist }, whose words show inside the lid. setArt gives it its cover.
  function draw({ title = '', artist = '' }) {
    const name = document.createElement('b');
    name.textContent = title;
    return el('cd', el('cd-room', el('cd-box',
      el('cd-tray', el('cd-inlay cd-print'), el('cd-hub')),
      el('cd-disc', el('cd-shadow'), el('cd-turn', el('cd-print')), el('cd-light')),
      el('cd-hub over'),
      el('cd-lid', el('cd-face', el('cd-booklet')), el('cd-face inside', el('cd-booklet', el('cd-words', name, artist)))))));
  }

  // The case's front is `cover`, an element that fills it. The disc's print and the tray take the first
  // image that loads in it, so they cost no download of their own. Until one does, or without any,
  // the disc is plain silver.
  function setArt(cd, cover) {
    const prints = [...cd.querySelectorAll('.cd-print')];
    for (const print of prints) print.replaceChildren();
    cover.addEventListener('load', (event) => {
      if (!cover.isConnected || prints[0].firstChild) return;
      for (const print of prints) {
        const img = document.createElement('img');
        img.alt = '';
        img.onload = () => img.classList.add('shown');
        img.src = event.target.src;
        print.append(img);
      }
    }, true);
    cd.querySelector('.cd-booklet').replaceChildren(cover);
  }

  // With reduced motion the case stays as it rests.
  function open(cd) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    poses = poses || Array.from({ length: LENGTH * 30 + 1 }, (_, i) => pose(i / 30));
    const nodes = { box: '.cd-box', lid: '.cd-lid', disc: '.cd-disc', hub: '.cd-hub.over', turn: '.cd-turn' };
    for (const part of PARTS) cd.querySelector(nodes[part]).animate(poses.map((at) => at[part]), { duration: LENGTH * 1000, fill: 'backwards' });
    const from = pose(LENGTH).turn.transform;
    cd.querySelector('.cd-turn').animate([{ transform: from }, { transform: `${from} rotate(360deg)` }], { duration: TURN * 1000, delay: LENGTH * 1000, iterations: Infinity });
  }

  // Jumps to the end of the opening, with the disc turning.
  function settle(cd) {
    for (const animation of cd.getAnimations({ subtree: true })) {
      if (animation instanceof CSSTransition) continue;
      if (animation.effect.getTiming().iterations !== Infinity) animation.finish();
      else animation.currentTime = Math.max(animation.currentTime, LENGTH * 1000);
    }
  }

  // Stops everything, before a case is thrown away.
  function stop(cd) {
    for (const animation of cd.getAnimations({ subtree: true })) animation.cancel();
  }

  return { LENGTH, pose, draw, setArt, open, settle, stop };
});
