/* Mockup of the new Random page. Uses the app's js/vinyl.js to draw records and js/cd.js for the case. */
(function () {
  const { vinyl: V, cd: CD } = window.Alexandria;
  const q = new URLSearchParams(location.search);
  const $ = (s) => document.querySelector(s);
  const now = $('#now');
  const el = (cls, ...kids) => { const n = document.createElement('div'); n.className = cls; n.append(...kids); return n; };
  const text = (tag, cls, words) => { const n = document.createElement(tag); n.className = cls; n.textContent = words; return n; };
  const CAA = 'https://coverartarchive.org/';
  const coverUrl = (r, px) => (V.shownFront(r) ? `${CAA}release/${r.releaseId}/${V.shownFront(r)}-${px}.jpg` : `${CAA}release-group/${r.releaseGroupId}/front-${px}`);
  const load = (url) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = url; });
  const version = q.get('v') || 'a';
  document.body.dataset.v = version;
  const CASE = 1420 / 1250;
  const GAP = 20; // between the box and the record
  const SHORTEST = 170; // of the record's half; on a shorter screen the page scrolls

  // The record fills the height between the box and the tab bar, or the bottom of the screen on a PC.
  function layout(cd) {
    $('#slot').style.setProperty('--slot-w', `${104 * (cd ? CASE : 1)}px`);
    const tabs = $('.tabs');
    const bottom = getComputedStyle(tabs).position === 'fixed' ? tabs.getBoundingClientRect().top : innerHeight;
    const top = $('.picker').getBoundingClientRect().bottom + scrollY + GAP;
    const W = document.documentElement.clientWidth;
    const half = Math.max(bottom - top, SHORTEST);
    if (bottom - top < SHORTEST) { now.style.position = 'absolute'; $('.view').style.paddingBottom = `${half + GAP}px`; }
    Object.assign(now.style, { top: `${top}px`, height: `${half}px` });
    now.classList.toggle('short', half < 240);
    const slot = $('#slot').getBoundingClientRect();
    return { W, top, half, D: half * 2, x: slot.left, y: slot.top + scrollY, s: slot.height };
  }

  const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const between = (t, a, b) => ease((t - a) / (b - a));
  const mix = (a, b, k) => a + (b - a) * k;

  /* Where everything is t seconds in. The cover starts big over the lower half. A case opens, its disc
     lifts out and grows down into the half circle, and the case closes behind it and goes up to its
     place in the box, with js/cd.js's timing. A record leaves its sleeve the same way. Transforms only. */
  function pose(t, at, cd) {
    const h0 = Math.min(at.W * 0.58, at.half * 0.62, 300);
    const ratio = cd ? CASE : 1;
    const big = { x: (at.W - h0 * ratio) / 2, y: at.top + (at.half - h0) * 0.4, s: h0 };
    const open = cd ? between(t, 0.05, 0.7) - between(t, 0.95, 1.65) : 0;
    const go = cd ? between(t, 0.95, 1.65) : between(t, 0.4, 1.15);
    const small = h0 * 0.76;
    const wide = { x: at.W / 2 - small * CASE * 0.15, y: big.y + h0 * 0.12, s: small };
    const from = !cd ? big : t < 0.8 ? { x: mix(big.x, wide.x, open), y: mix(big.y, wide.y, open), s: mix(big.s, wide.s, open) } : wide;
    const box = { x: mix(from.x, at.x, go), y: mix(from.y, at.y, go), s: mix(from.s, at.s, go) };
    const out = cd ? between(t, 0.55, 1.35) : between(t, 0.1, 1);
    const cy = at.top + at.half;
    const hub = { cx: from.x + from.s * (cd ? CASE * 0.54859 : 0.5), cy: from.y + from.s / 2, D: from.s * (cd ? 0.96 : 0.94) };
    const move = `translate(${box.x - at.x}px, ${box.y - at.y}px) scale(${box.s / at.s})`;
    return {
      front: move, tray: move,
      disc: `translate(${mix(hub.cx, at.W / 2, out) - at.W / 2}px, ${mix(hub.cy, cy, out) - cy}px) scale(${mix(hub.D, at.D, out) / at.D})`,
      lid: `perspective(${at.s * 5}px) rotateY(${-open * 128}deg)`,
      words: between(t, cd ? 1.25 : 0.85, cd ? 1.7 : 1.2),
    };
  }

  // A CD drawn once to a canvas: silver, the photo of the real one, the clear ring and the hole.
  function bakeCd(photo, img, size) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const r = size / 2;
    const circle = (at, back) => { g.moveTo(r + r * at, r); g.arc(r, r, r * at, 0, 2 * Math.PI, back); };
    const ring = (from, to, fill) => { g.fillStyle = fill; g.beginPath(); circle(to); circle(from, true); g.fill(); };
    const silver = g.createConicGradient(0.7 - Math.PI / 2, r, r);
    [['#a4adbd', 0], ['#f4f7fb', 0.09], ['#99a2b4', 0.2], ['#dce1ea', 0.3], ['#aeb7c7', 0.41], ['#fbfcfe', 0.52], ['#98a1b3', 0.64], ['#dfe4ec', 0.75], ['#a9b2c2', 0.87], ['#a4adbd', 1]].forEach(([x, p]) => silver.addColorStop(p, x));
    ring(0.3, 0.995, silver);
    if (img) {
      const [x, y, k] = photo.crop;
      const w = size / (2 * k * 0.985);
      g.save();
      g.beginPath(); circle(0.99); circle(0.3, true); g.clip();
      g.drawImage(img, r - x * w, r - y * w, w, w * (img.naturalHeight / img.naturalWidth));
      g.restore();
    }
    ring(0.13, 0.3, 'rgb(205 213 226 / 0.62)');
    g.lineWidth = Math.max(1, size / 500);
    for (const [at, color] of [[0.992, 'rgb(255 255 255 / .55)'], [0.3, 'rgb(40 48 66 / .45)'], [0.29, 'rgb(255 255 255 / .6)'], [0.2, 'rgb(40 48 66 / .25)'], [0.13, 'rgb(40 48 66 / .5)']]) { g.strokeStyle = color; g.beginPath(); circle(at); g.stroke(); }
    return c;
  }

  // As js/app.js mainColor() reads it.
  function mainColor(img) {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 32, 32);
    const { data } = g.getImageData(0, 0, 32, 32);
    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      const [r, gr, b] = data.slice(i, i + 3);
      const [max, min] = [Math.max(r, gr, b), Math.min(r, gr, b)];
      const l = (max + min) / 510;
      const w = (0.1 + (max - min) / 255) * (l < 0.08 || l > 0.94 ? 0.1 : 1);
      const key = ((r >> 5) << 6) | ((gr >> 5) << 3) | (b >> 5);
      const k = buckets.get(key) || [0, 0, 0, 0];
      buckets.set(key, [k[0] + r * w, k[1] + gr * w, k[2] + b * w, k[3] + w]);
    }
    const best = [...buckets.values()].sort((a, b) => b[3] - a[3])[0];
    return `rgb(${best.slice(0, 3).map((v) => Math.round(v / best[3])).join(' ')})`;
  }

  const coverBox = (img) => { const box = el('cover loaded'); if (img) { img.className = 'shown'; img.alt = ''; box.append(img); } return box; };
  const rgb = (color) => { const g = el('').ownerDocument.createElement('canvas').getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  // How light a color is to the eye, 0 to 1, as WCAG counts contrast.
  const light = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  function average(canvas) {
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const g = c.getContext('2d'); g.drawImage(canvas, 0, 0, 24, 24);
    const { data } = g.getImageData(0, 0, 24, 24);
    const sum = [0, 0, 0]; let n = 0;
    for (let i = 0; i < data.length; i += 4) { const r = Math.hypot((i / 4) % 24 - 11.5, Math.floor(i / 96) - 11.5); if (r > 5 && r < 11) { n += 1; for (let k = 0; k < 3; k++) sum[k] += data[i + k]; } }
    return sum.map((v) => v / n);
  }

  function words(record, cd) {
    if (!record) return [text('h2', 'now-title mid', "Can't decide?"), text('p', 'now-by', 'Let your shelf choose.')];
    const long = record.title.length > 34 ? ' long' : record.title.length > 14 ? ' mid' : '';
    const by = text('p', 'now-by', record.artist);
    by.append(text('span', '', `${record.year} · ${cd ? 'CD' : `Vinyl · ${record.format}`}`));
    return [text('p', 'now-label', 'NOW PLAYING'), text('h2', `now-title${long}`, record.title), by];
  }

  async function show(record) {
    const cd = Boolean(record && /CD/.test(record.format));
    now.dataset.medium = cd ? 'cd' : 'vinyl';
    $('.picker').classList.toggle('first', !record);
    $('#spin-btn').textContent = record ? 'Pick another' : 'Pick an album';
    // The words show once: on the record in A, in the box in B.
    $(version === 'a' ? '.now-words' : '.box-words').replaceChildren(...words(record, cd));
    const [front, tray, disc, turn] = ['.now-front', '.now-tray', '.now-disc', '.now-turn'].map($);
    const at = layout(cd);
    for (const n of [front, tray]) Object.assign(n.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.s * (cd ? CASE : 1)}px`, height: `${at.s}px` });
    Object.assign(disc.style, { left: `${(at.W - at.D) / 2}px`, top: 0, width: `${at.D}px`, height: `${at.D}px` });
    // Between the rim and the label.
    Object.assign($('.now-words').style, { top: `${at.half * 0.07}px`, height: `${at.half * 0.6}px` });

    $('.now-patch').style.setProperty('--patch-x', `${Math.min(at.W * 0.75, 460)}px`);
    $('.now-patch').style.setProperty('--patch-y', `${at.half * 0.31}px`);
    $('.now-patch').style.visibility = record ? '' : 'hidden';

    const art = record && await load(coverUrl(record, 1200)).catch(() => load(coverUrl(record, 500)));
    if (record) { now.style.setProperty('--album', mainColor(art)); document.body.style.setProperty('--label', mainColor(art)); }
    tray.hidden = !cd;
    let color;
    let busy = false; // two colors, or clear, so the patch covers more
    if (cd) {
      const inside = CD.draw(record);
      tray.replaceChildren(inside.querySelector('.cd-tray'));
      front.replaceChildren(inside.querySelector('.cd-lid'));
      front.querySelector('.cd-booklet').replaceChildren(coverBox(art));
      const photo = DISC_PHOTOS[record.id];
      const img = photo && await load(`${CAA}release/${photo.release}/${photo.image}-1200.jpg`).catch(() => null);
      const canvas = bakeCd(photo, img, Math.min(1600, Math.round(at.D * devicePixelRatio)));
      turn.className = 'now-turn';
      turn.replaceChildren(canvas);
      color = average(canvas);
    } else {
      front.replaceChildren(el('sleeve', record ? coverBox(art) : text('span', 'sleeve-empty', '?')));
      turn.className = 'now-turn vinyl-disc';
      turn.replaceChildren();
      const look = V.discLook(record || {});
      if (version === 'a') look.label.photo = null; // the label shows the album's cover instead
      else if (look.label.photo) look.label.photo.url = look.label.photo.url.replace('-250', '-500'); // sharp at this size
      V.renderDisc(turn, look, record ? record.id : '');
      if (version === 'a' && record) { const label = art.cloneNode(); label.className = 'cover-art'; turn.querySelector('.disc-label').append(label); }
      const label = turn.querySelector('.disc-label img');
      if (label) await label.decode().catch(() => {});
      busy = look.vinyl.pattern !== 'solid';
      color = look.vinyl.source === 'default' ? [20, 23, 31] : rgb(look.vinyl.color);
    }
    // Words are white or near-black, whichever reads better, on a patch of the disc's own color.
    const dark = light(color) > 0.2;
    now.style.setProperty('--on', dark ? '#0b0e16' : '#fff');
    now.style.setProperty('--patch', `rgb(${color.map((v) => Math.round(cd && dark ? mix(v, 255, 0.35) : v)).join(' ')} / ${cd ? 0.86 : busy ? 0.95 : 0.72})`);

    // A still record before the first pick.
    const still = !record || q.has('still') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    now.classList.toggle('still', still);
    if (!record) return;
    const length = cd ? CD.LENGTH : 1.2;
    const parts = { front, tray, disc, lid: front.querySelector('.cd-lid') };
    if (q.has('t')) {
      const p = pose(Number(q.get('t')), at, cd);
      document.body.classList.toggle('opening', Number(q.get('t')) < length);
      tray.classList.toggle('over', Number(q.get('t')) >= 0.95);
      for (const [name, n] of Object.entries(parts)) if (n) n.style.transform = p[name];
      $('.now-words').style.opacity = $('.now-patch').style.opacity = p.words;
    } else if (!still) {
      const steps = Array.from({ length: Math.round(length * 60) + 1 }, (_, i) => pose(i / 60, at, cd));
      document.body.classList.add('opening');
      // Once the disc is out, the whole case passes in front of it.
      tray.classList.remove('over');
      setTimeout(() => tray.classList.add('over'), 950);
      for (const [name, n] of Object.entries(parts)) if (n) n.animate(steps.map((p) => ({ transform: p[name] })), { duration: length * 1000 }).onfinish = () => document.body.classList.remove('opening');
      for (const n of ['.now-words', '.now-patch']) $(n).animate(steps.map((p) => ({ opacity: p.words })), { duration: length * 1000 });
    }
  }

  // ?change=1, 2 or 3 is version A with the newer changes between picks, in change.js.
  window.Mock = { V, CD, CASE, CAA, q, el, text, load, coverUrl, coverBox, bakeCd, mainColor, average, rgb, light, words, layout, mix };
  if (q.has('change')) return;

  let at = RECORDS.findIndex((r) => r.id === q.get('pick'));
  if (q.has('vinyl') && RECORDS[at]) RECORDS[at].vinyl = { color: `#${q.get('vinyl')}`, pattern: q.get('pattern') || 'solid' };
  const draw = () => show(RECORDS[at]).then(() => { document.body.dataset.ready = '1'; });
  $('#spin-btn').addEventListener('click', () => { at = (at + 1) % RECORDS.length; draw(); });
  Promise.all([document.fonts.load('600 20px Unbounded'), document.fonts.load('400 16px Inter')]).then(() => document.fonts.ready).then(draw);
})();
