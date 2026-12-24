/*
 * A CD's look: a clear jewel case that opens, lets its disc out and closes behind it.
 * The case is 142 by 125 mm with a 120 mm disc, as the drawings in icons/cd have it.
 * - draw() makes one, resting with the disc out beside the closed case.
 * - open() plays the opening, and then the disc keeps turning.
 * - paintDisc() draws the disc alone on a canvas, for the big one on Random.
 * Loaded as a plain script in the browser (window.Alexandria.cd), and with require() in Node tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.Alexandria = root.Alexandria || {}).cd = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The opening, in seconds, and one turn of the disc after it.
  const LENGTH = 1.7;
  const TURN = 3;

  // Widths as shares of the stage's width. The .cd rules in css/styles.css use the same ones.
  const BOX = 0.66;
  const DISC = 0.845 * BOX;
  const HOME = (779 / 1420) * BOX - DISC / 2; // the disc's left edge on the hub
  const SMALL = 0.76; // the case's size while the lid is open, to leave room for it
  const WIDE = (128 * Math.PI) / 180; // how far the lid opens
  const DEPTH = 4; // how far away the case is looked at from
  // Where the case stands while the lid is open: far enough right that the lid's free edge, seen in
  // perspective, stays on the stage.
  const ASIDE = BOX * SMALL * (Math.sin(WIDE) / (2 * DEPTH) - Math.cos(WIDE)) + 0.008;

  const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const between = (t, from, to) => ease((t - from) / (to - from));
  const percent = (x) => `${(x * 100).toFixed(3)}%`;

  /*
   * Where everything is `s` seconds in: the lid opens, the disc lifts off the hub, slides out and
   * starts to turn, and the case closes behind it. Each move starts before the last one ends. While
   * the lid is open the case is smaller and stands to the right, and it gets there and back in step
   * with the lid, so it never starts or stops on its own. Everything is a share of the part's own
   * width, so it holds at any size.
   */
  function pose(s) {
    const open = between(s, 0.05, 0.7) - between(s, 0.95, 1.65);
    const lift = between(s, 0.5, 0.72);
    const up = lift - between(s, 1.15, 1.6);
    const scale = 1 - (1 - SMALL) * open;
    // From the middle of the stage to the side, then to the left edge. The lid is wide open in between.
    const x = (s < 0.8 ? (1 - BOX) / 2 : 0) * (1 - open) + ASIDE * open;
    const left = HOME + ((1 - x) / scale - DISC - HOME) * between(s, 0.58, 1.25);
    const turning = Math.max(0, s - 0.6);
    return {
      box: { transform: `translateX(${percent(x / BOX)}) scale(${scale.toFixed(4)})` },
      lid: { transform: `rotateY(${((-open * WIDE * 180) / Math.PI).toFixed(2)}deg)` },
      disc: { transform: `translate3d(${percent(left / DISC)}, 0, ${(2 + 1.5 * up).toFixed(2)}px) scale(${(1 + 0.04 * up).toFixed(4)})` },
      hub: { opacity: lift > 0.05 ? 0 : 1 },
      turn: { transform: `rotate(${(20 + (turning < 1 ? 60 * turning * turning : 60 + 120 * (turning - 1))).toFixed(2)}deg)` },
    };
  }

  /*
   * Finds the disc in a photo of one, as [x, y, r]: its middle and radius as shares of the photo's
   * width. Null when that isn't clear, since a disc cut out wrong looks worse than a plain one.
   * pixels is { data, width, height }, as canvas getImageData returns it.
   *
   * Along a disc's rim the color changes nearly all the way round, which print and background don't do.
   * So this takes the circle with the steadiest change across it, then checks for the ring around the
   * hole. Photos often cut the rim off at the frame, so a part of the circle outside it doesn't count.
   */
  const RAYS = Array.from({ length: 120 }, (_, i) => [Math.cos((i * Math.PI) / 60), Math.sin((i * Math.PI) / 60)]);

  function findDisc({ data, width, height }) {
    const short = Math.min(width, height);
    if (short < 100 || Math.max(width, height) / short > 1.2) return null;
    // The color at a point, averaged over a few pixels so print and noise count less.
    const color = (x, y) => {
      const [px, py] = [Math.round(x), Math.round(y)];
      if (px < 1 || py < 1 || px >= width - 1 || py >= height - 1) return null;
      const sum = [0, 0, 0];
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const i = ((py + dy) * width + px + dx) * 4;
        for (let c = 0; c < 3; c++) sum[c] += data[i + c] / 5;
      }
      return sum;
    };
    const gap = Math.max(2, short * 0.009);
    // How much the color changes across a circle: the share of the rays that see it change, how strong
    // the change is, and the share of the circle that is inside the photo.
    const rim = (x, y, r, least, step = 1) => {
      let seen = 0;
      let changed = 0;
      let strength = 0;
      for (let i = 0; i < RAYS.length; i += step) {
        const [dx, dy] = RAYS[i];
        const outside = color(x + dx * (r + gap), y + dy * (r + gap));
        const inside = outside && color(x + dx * (r - gap), y + dy * (r - gap));
        if (!inside) continue;
        const change = Math.hypot(...outside.map((v, c) => v - inside[c]));
        seen += 1;
        if (change > least) changed += 1;
        strength += Math.min(change, 60) / 60;
      }
      return { share: seen ? changed / seen : 0, strength: seen ? strength / seen : 0, visible: (seen * step) / RAYS.length };
    };
    const VISIBLE = 0.3;
    const score = (found) => (found.visible < VISIBLE ? 0 : found.share + found.strength);

    let best = { value: 0, x: 0, y: 0, r: 0 };
    const look = (x0, y0, r0, reach, spread, by, step) => {
      for (let r = r0 - spread; r <= r0 + spread; r += by) {
        for (let y = y0 - reach; y <= y0 + reach; y += by) {
          for (let x = x0 - reach; x <= x0 + reach; x += by) {
            const value = score(rim(x, y, r, 18, step));
            if (value > best.value) best = { value, x, y, r };
          }
        }
      }
    };
    look(width / 2, height / 2, short * 0.45, short * 0.05, short * 0.07, short * 0.01, 4);
    if (!best.value) return null;
    look(best.x, best.y, best.r, short * 0.012, short * 0.012, short * 0.004, 2);
    // A clear edge can run around the print, inside the rim. The outermost circle is the disc.
    for (let r = best.r + short * 0.012; r < best.r * 1.09; r += short * 0.004) {
      const found = rim(best.x, best.y, r, 18);
      if (found.visible >= VISIBLE && found.share > 0.85) best = { ...best, r };
    }
    const { x, y, r } = best;
    if (rim(x, y, r, 18).share < 0.8) return null;
    let hub = 0;
    for (let share = 0.1; share < 0.42; share += 0.01) hub = Math.max(hub, rim(x, y, r * share, 12).share);
    if (hub < 0.7) return null;
    return [x / width, y / width, r / width].map((v) => Math.round(v * 1000) / 1000);
  }

  const PARTS = ['box', 'lid', 'disc', 'hub', 'turn'];
  let poses = null; // 60 a second, worked out the first time a case opens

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
      el('cd-tray', el('cd-inlay'), el('cd-hub')),
      el('cd-disc', el('cd-shadow'), el('cd-turn', el('cd-print')), el('cd-light')),
      el('cd-hub over'),
      el('cd-lid', el('cd-face', el('cd-booklet')), el('cd-face inside', el('cd-booklet', el('cd-words', name, artist)))))));
  }

  // The case's front is `cover`, an element that fills it.
  const setArt = (cd, cover) => cd.querySelector('.cd-booklet').replaceChildren(cover);

  // The disc shows a photo of the real one, { url, crop } with crop from findDisc, which fades in once
  // it loads. With null, and until then, it is plain silver.
  function setDisc(cd, photo) {
    const print = cd.querySelector('.cd-print');
    print.replaceChildren();
    cd.classList.remove('has-photo');
    if (!photo) return;
    const [x, y, r] = photo.crop;
    // The photo is scaled so its disc fills the print, less a sliver of the rim, where the background
    // can show, and moved so its middle is the print's.
    const scale = 100 / (2 * r * 0.985);
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.crossOrigin = 'anonymous'; // the copy whose pixels were read, so it isn't downloaded again
    img.style.width = `${scale}%`;
    img.style.left = `${50 - x * scale}%`;
    img.style.top = `${50 - y * scale}%`;
    img.onload = () => {
      img.classList.add('shown');
      cd.classList.add('has-photo');
    };
    img.onerror = () => img.remove();
    img.src = photo.url;
    print.append(img);
  }

  // With reduced motion the case stays as it rests.
  function open(cd) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    poses = poses || Array.from({ length: Math.round(LENGTH * 60) + 1 }, (_, i) => pose(i / 60));
    const nodes = { box: '.cd-box', lid: '.cd-lid', disc: '.cd-disc', hub: '.cd-hub.over', turn: '.cd-turn' };
    for (const part of PARTS) cd.querySelector(nodes[part]).animate(poses.map((at) => at[part]), { duration: LENGTH * 1000, fill: 'backwards' });
    // The endless turn is on the print inside. Two animations of one element's transform would both run
    // on the page's main thread, and the disc would stutter whenever the page is busy.
    cd.querySelector('.cd-turn .cd-print').animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: TURN * 1000, delay: LENGTH * 1000, iterations: Infinity });
  }

  // Jumps to the end of the opening, with the disc turning.
  function settle(cd) {
    for (const animation of cd.getAnimations({ subtree: true })) {
      if (animation instanceof CSSTransition) continue;
      if (animation.effect.getTiming().iterations !== Infinity) animation.finish();
      else animation.currentTime = Math.max(animation.currentTime, LENGTH * 1000);
    }
  }

  /*
   * The disc drawn flat on a square canvas: silver, the photo of the real one over it if there is one,
   * the clear plastic around the hole, and the hole. photo is { img, crop } with crop from findDisc.
   */
  const SILVER = [['#a4adbd', 0], ['#f4f7fb', 0.09], ['#99a2b4', 0.2], ['#dce1ea', 0.3], ['#aeb7c7', 0.41], ['#fbfcfe', 0.52], ['#98a1b3', 0.64], ['#dfe4ec', 0.75], ['#a9b2c2', 0.87], ['#a4adbd', 1]];

  function paintDisc(canvas, photo) {
    const size = canvas.width;
    const r = size / 2;
    const ctx = canvas.getContext('2d');
    const ring = (from, to) => {
      ctx.beginPath();
      ctx.arc(r, r, r * to, 0, 2 * Math.PI);
      ctx.moveTo(r + r * from, r);
      ctx.arc(r, r, r * from, 0, 2 * Math.PI, true);
    };
    ctx.clearRect(0, 0, size, size);
    const silver = ctx.createConicGradient(-0.87, r, r);
    for (const [color, at] of SILVER) silver.addColorStop(at, color);
    ctx.fillStyle = silver;
    ring(0.3, 0.995);
    ctx.fill();
    if (photo) {
      const [x, y, share] = photo.crop;
      const width = size / (2 * share * 0.985); // less a sliver of the rim, as in setDisc
      ctx.save();
      ring(0.3, 0.99);
      ctx.clip();
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(photo.img, r - x * width, r - y * width, width, width * (photo.img.naturalHeight / photo.img.naturalWidth));
      ctx.restore();
    }
    ctx.fillStyle = 'rgb(205 213 226 / 0.62)';
    ring(0.13, 0.3);
    ctx.fill();
    ctx.lineWidth = Math.max(1, size / 500);
    for (const [at, color] of [[0.992, 'rgb(255 255 255 / 0.55)'], [0.3, 'rgb(40 48 66 / 0.45)'], [0.29, 'rgb(255 255 255 / 0.6)'], [0.2, 'rgb(40 48 66 / 0.25)'], [0.13, 'rgb(40 48 66 / 0.5)']]) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(r, r, r * at, 0, 2 * Math.PI);
      ctx.stroke();
    }
  }

  // Stops everything, before a case is thrown away.
  function stop(cd) {
    for (const animation of cd.getAnimations({ subtree: true })) animation.cancel();
  }

  return { LENGTH, pose, findDisc, draw, setArt, setDisc, open, settle, stop, paintDisc };
});
