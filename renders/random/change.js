/* How version A goes from one pick to the next: ?change=1, 2 or 3. The cover stays in the box.
   Each change is a list of animations of transform and opacity, so it can be stopped at any moment. */
(function () {
  const M = window.Mock;
  const { V, CD, CASE, CAA, q, el, text, load } = M;
  if (!q.has('change')) return;
  const change = Number(q.get('change'));
  document.body.dataset.v = 'a';
  document.body.dataset.change = change;
  const $ = (s) => document.querySelector(s);
  const now = $('#now');
  const slot = $('#slot');
  const lidOpens = q.has('lid') ? q.get('lid') === '1' : true;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TURN = 10000; // one turn of a resting record
  const LENGTH = calm ? 300 : change === 2 ? 1000 : 950;
  now.replaceChildren();
  let at = M.layout(false);

  // Everything drawn for a pick: its disc, its cover in the box and its words. null is the page before one.
  async function build(record) {
    const cd = Boolean(record && /CD/.test(record.format));
    const art = record && await load(M.coverUrl(record, 1200)).catch(() => load(M.coverUrl(record, 500)));
    const turn = el('now-turn');
    const extra = el('now-extra', turn);
    const patch = el('now-patch');
    const disc = el('now-disc', extra, el('now-light'), patch);
    const cover = el(`cov${cd ? ' cd-cov' : ''}`);
    const words = el('now-words', ...M.words(record, cd));
    if (record) for (const n of [disc, cover]) { n.style.setProperty('--album', M.mainColor(art)); n.style.setProperty('--label', M.mainColor(art)); }
    Object.assign(disc.style, { left: `${(at.W - at.D) / 2}px`, width: `${at.D}px`, height: `${at.D}px` });
    Object.assign(words.style, { top: `${at.half * 0.07}px`, height: `${at.half * 0.6}px` });
    patch.style.setProperty('--patch-x', `${Math.min(at.W * 0.75, 460)}px`);
    patch.style.setProperty('--patch-y', `${at.half * 0.31}px`);
    let color;
    let busy = false;
    let lid = null;
    let mini = null;
    if (cd) {
      disc.dataset.medium = 'cd';
      const photo = DISC_PHOTOS[record.id];
      const img = photo && await load(`${CAA}release/${photo.release}/${photo.image}-1200.jpg`).catch(() => null);
      const canvas = M.bakeCd(photo, img, Math.min(1600, Math.round(at.D * devicePixelRatio)));
      turn.append(canvas);
      color = M.average(canvas);
      const parts = CD.draw(record);
      lid = parts.querySelector('.cd-lid');
      lid.querySelector('.cd-booklet').replaceChildren(M.coverBox(art));
      mini = el('cov-disc', M.bakeCd(photo, img, Math.round(100 * devicePixelRatio)));
      cover.append(parts.querySelector('.cd-tray'), mini, lid);
      mini.style.opacity = 0; // it's on the page, not in the case
    } else {
      turn.classList.add('vinyl-disc');
      const look = V.discLook(record || {});
      look.label.photo = null; // the label shows the album's cover instead
      V.renderDisc(turn, look, record ? record.id : '');
      if (record) { const label = art.cloneNode(); label.className = 'cover-art'; label.alt = ''; turn.querySelector('.disc-label').append(label); await label.decode().catch(() => {}); }
      busy = look.vinyl.pattern !== 'solid';
      color = look.vinyl.source === 'default' ? [20, 23, 31] : M.rgb(look.vinyl.color);
      cover.append(el('sleeve', record ? M.coverBox(art) : text('span', 'sleeve-empty', '?')));
    }
    const dark = M.light(color) > 0.2;
    words.style.setProperty('--on', dark ? '#0b0e16' : '#fff');
    // A CD's printing is the busiest thing to pass behind the words, so its patch hides nearly all of it.
    patch.style.setProperty('--patch', `rgb(${color.map((v) => Math.round(cd && dark ? M.mix(v, 255, 0.35) : v)).join(' ')} / ${cd || busy ? 0.95 : 0.72})`);
    if (!record) patch.style.visibility = 'hidden';
    return { record, cd, disc, extra, turn, patch, cover, words, lid, mini, spin: null };
  }

  /* Moves are [node, keyframes, from, to, easing], in shares of the change. */
  const OUT = 'cubic-bezier(0.55, 0, 0.9, 0.5)'; // starts slowly, leaves fast
  const IN = 'cubic-bezier(0.12, 0.6, 0.25, 1)'; // arrives fast, settles
  const BOTH = 'cubic-bezier(0.5, 0, 0.25, 1)';
  const fade = (from, to) => [{ opacity: from }, { opacity: to }];
  const slide = (from, to) => [{ transform: from }, { transform: to }];

  function moves(a, b) {
    const list = [];
    const add = (node, frames, from, to, easing = 'ease-in-out') => node && list.push([node, frames, from, to, easing]);
    if (calm) {
      for (const n of [b.disc, b.cover, b.words]) add(n, fade(0, 1), 0, 1);
      for (const n of [a.cover, a.words]) add(n, fade(1, 0), 0, 1);
      return list;
    }
    // The words fade where they are, with the patch under them.
    for (const n of [a.words, a.patch]) add(n, fade(1, 0), 0, 0.22);
    // The patch comes first, so a CD's printing is never behind the new words.
    add(b.patch, fade(0, 1), 0.55, 0.76);
    add(b.words, fade(0, 1), 0.7, 1);
    let ready = 0.6; // when the new cover has arrived and a case can open
    if (change === 1) {
      const down = `translateY(${at.half + 40}px)`;
      add(a.disc, slide('none', down), 0, 0.5, OUT);
      add(b.disc, slide(down, 'none'), 0.36, 1, IN);
      add(b.cover, fade(0, 1), 0.08, 0.38);
      // A sleeve is narrower than a case, so the old one goes too. The same shape is just covered.
      add(a.cover, fade(1, 0), a.cd === b.cd ? 0.36 : 0.14, 0.42);
      ready = 0.4;
    } else if (change === 2) {
      // Two extra turns, fastest in the middle, on both discs so they stay in step.
      const turns = Array.from({ length: 41 }, (_, i) => { const t = i / 40; return { transform: `rotate(${(720 * (t - Math.sin(2 * Math.PI * t) / (2 * Math.PI))).toFixed(2)}deg)` }; });
      for (const n of [a.extra, b.extra]) add(n, turns, 0, 1, 'linear');
      add(b.disc, fade(0, 1), 0.4, 0.6, 'linear');
      add(a.disc, fade(1, 0), 0.52, 0.64, 'linear'); // it would show through a CD's clear middle
      add(a.cover, slide('rotateY(0deg)', 'rotateY(90deg)'), 0.08, 0.34, 'ease-in');
      add(b.cover, slide('rotateY(-90deg)', 'rotateY(0deg)'), 0.34, 0.6, 'ease-out');
      ready = 0.54;
    } else {
      // Both go the same way at the same speed, and turn as far as their edge has rolled.
      const far = Math.max(at.D, (at.W + at.D) / 2) + 24;
      const rolled = (far / at.half) * (180 / Math.PI);
      add(a.disc, slide('none', `translateX(${-far}px)`), 0, 1, BOTH);
      add(b.disc, slide(`translateX(${far}px)`, 'none'), 0, 1, BOTH);
      add(a.extra, slide('rotate(0deg)', `rotate(${-rolled}deg)`), 0, 1, BOTH);
      add(b.extra, slide(`rotate(${rolled}deg)`, 'rotate(0deg)'), 0, 1, BOTH);
      add(a.cover, slide('none', 'translateX(-130px)'), 0, 1, BOTH);
      add(b.cover, slide('translateX(130px)', 'none'), 0, 1, BOTH);
      ready = 0.62;
    }
    if (b.lid && lidOpens) {
      const half = (ready + 1) / 2;
      const shut = 'perspective(1100px) rotateY(0deg)';
      const open = 'perspective(1100px) rotateY(-78deg)';
      add(b.lid, [{ transform: shut, easing: 'ease-out' }, { transform: open, easing: 'ease-in-out' }, { transform: shut }], ready, 1, 'linear');
      add(b.mini, fade(1, 0), half - 0.06, half + 0.06);
    }
    return list;
  }

  let current = null;
  let running = []; // the animations of the change under way
  let leaving = null;

  function rest(pick) {
    pick.cover.style.transformOrigin = '59px 50%'; // the middle of the slot, for sleeves and cases alike
    slot.append(pick.cover);
    now.append(pick.disc, pick.words);
    current = pick;
    const first = !pick.record;
    $('#spin-btn').textContent = first ? 'Pick an album' : 'Pick another';
    $('#random-details').disabled = first;
  }

  function settle() {
    for (const a of running) a.cancel();
    running = [];
    if (leaving) for (const n of [leaving.disc, leaving.cover, leaving.words]) n.remove();
    leaving = null;
  }

  // Starts the change to a pick that's already built.
  function go(next) {
    settle();
    const before = current;
    rest(next);
    leaving = before;
    if (!calm) {
      next.spin = next.turn.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: TURN, iterations: Infinity });
      if (change === 2 && before.spin) next.spin.currentTime = before.spin.currentTime; // in step
    }
    running = moves(before, next).map(([node, frames, from, to, easing]) => node.animate(frames, {
      delay: from * LENGTH, duration: (to - from) * LENGTH, easing, fill: 'both',
    }));
    // Something to wait for that lasts exactly as long as the change.
    const clock = next.words.animate([{}, {}], { duration: LENGTH });
    running.push(clock);
    clock.onfinish = () => { if (running.includes(clock)) settle(); };
  }

  const recordOf = (id) => RECORDS.find((r) => r.id === id) || null;
  const fonts = Promise.all([document.fonts.load('600 20px Unbounded'), document.fonts.load('400 16px Inter'), document.fonts.load('700 12px Inter')]);

  /* For the recorder: shows the page as it is `ms` after it opened, given when each record is picked.
     Every animation is paused and set to its own time, so frames don't depend on how fast they're drawn. */
  let picks = null;
  let step = -1;
  async function prepare(script) {
    picks = [];
    for (const [id, when] of script) picks.push({ pick: await build(recordOf(id)), when });
  }
  function seek(ms) {
    let want = 0;
    while (want + 1 < picks.length && picks[want + 1].when <= ms) want += 1;
    if (want !== step) {
      settle();
      now.replaceChildren();
      slot.replaceChildren();
      for (const { pick } of picks) { if (pick.spin) pick.spin.cancel(); pick.spin = null; }
      if (want === 0) rest(picks[0].pick);
      else {
        rest(picks[want - 1].pick);
        const old = picks[want - 1].pick;
        if (want > 1) old.spin = old.turn.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: TURN, iterations: Infinity });
        go(picks[want].pick);
        running[running.length - 1].onfinish = null;
      }
      step = want;
    }
    const since = ms - picks[want].when;
    // Change 2 keeps one turning record all along. In the others each record starts its own turn.
    const born = (i) => picks[change === 2 ? 1 : i].when;
    for (const a of running) { a.pause(); a.currentTime = since; }
    for (const i of [want, want - 1]) if (i > 0 && picks[i].pick.spin) { const s = picks[i].pick.spin; s.pause(); s.currentTime = ms - born(i); }
  }

  async function start() {
    await fonts;
    const pick = recordOf(q.get('pick'));
    if (q.has('script')) { window.Recorder = { prepare, seek }; document.body.dataset.ready = '1'; return; }
    if (q.has('t') && pick) {
      const before = q.has('from') && recordOf(q.get('from'));
      await prepare(before ? [['', 0], [before.id, 0], [pick.id, 2500]] : [['', 0], [pick.id, 2500]]);
      seek(2500 + Number(q.get('t')) * 1000);
    } else {
      // The next record is built before it's asked for, so a tap starts at once.
      const order = pick ? [pick, ...RECORDS.filter((r) => r !== pick)] : RECORDS;
      let i = pick ? 1 : 0;
      rest(await build(pick));
      if (pick && !calm && !q.has('still')) current.spin = current.turn.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: TURN, iterations: Infinity });
      let next = build(order[i % order.length]);
      $('#spin-btn').addEventListener('click', async () => {
        const coming = next;
        next = null;
        if (!coming) return;
        const built = await coming;
        go(built);
        i += 1;
        setTimeout(() => { next = build(order[i % order.length]); }, LENGTH);
      });
    }
    document.body.dataset.ready = '1';
  }
  start();
})();
