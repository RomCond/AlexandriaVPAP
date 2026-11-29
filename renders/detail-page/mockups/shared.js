// Builders shared by the detail page mockups. Static markup only: nothing here talks to the network
// except the cover images, which come from the Cover Art Archive.
(function () {
  const A = window.ALBUMS;
  const params = new URLSearchParams(location.search);
  const key = params.get('album') || 'rumours';
  const album = A[key];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const icon = {
    back: '<svg class="icon" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    chev: '<svg class="icon" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    edit: '<svg class="icon" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
    disco: '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg>',
    spin: '<svg class="icon" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
    more: '<svg class="icon" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
    close: '<svg class="icon" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    out: '<svg class="icon" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  };

  // The new logo: half a record as the roof, over four columns.
  const temple = `<svg class="temple" viewBox="0 0 64 64" aria-hidden="true">
    <defs><radialGradient id="t-vinyl" cx=".4" cy=".2" r=".9"><stop offset="0" stop-color="var(--logo-light)"/><stop offset=".6" stop-color="var(--logo-mid)"/><stop offset="1" stop-color="var(--logo-deep)"/></radialGradient></defs>
    <path d="M7 28A25 25 0 0 1 57 28Z" fill="url(#t-vinyl)"/>
    ${[22, 19.5, 17, 14.5, 12].map((r) => `<path d="M${32 - r} 28A${r} ${r} 0 0 1 ${32 + r} 28" fill="none" stroke="var(--logo-groove)" stroke-opacity=".28" stroke-width=".6"/>`).join('')}
    <path d="M23 28A9 9 0 0 1 41 28Z" fill="var(--logo-label)"/>
    <path d="M26.5 25.5A6 6 0 0 1 37.5 25.5" fill="none" stroke="var(--logo-print)" stroke-width="1.1" stroke-linecap="round"/>
    <circle cx="32" cy="28" r="1.4" fill="#0e1220"/>
    <rect x="6" y="29" width="52" height="3.4" rx="1" fill="var(--logo-deep)"/>
    ${[11, 23, 35, 47].map((x) => `<rect x="${x}" y="34.5" width="6" height="16" rx="1" fill="var(--logo-mid)"/>`).join('')}
    <rect x="6" y="52" width="52" height="3.4" rx="1" fill="var(--logo-deep)"/>
    <rect x="3" y="57" width="58" height="3.4" rx="1" fill="var(--logo-mid)"/>
  </svg>`;

  function header(active = 'collection') {
    const tab = (id, label, extra = '') => `<a href="#${id}"${id === active ? ' aria-current="page"' : ''}>${label}${extra}</a>`;
    return `<header class="app-header"><div class="wrap header-inner">
      <a class="brand" href="#collection">${temple}Alexandria</a>
      <nav class="tabs">${tab('collection', 'Collection', ' <span class="count">214</span>')}${tab('add', 'Add')}${tab('random', 'Random')}${tab('discography', 'Discography')}</nav>
    </div></header>`;
  }

  const totalOf = (tracks) => {
    const s = tracks.reduce((sum, t) => { const [m, sec] = t.len.split(':').map(Number); return sum + m * 60 + sec; }, 0);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  function disc(a = album, { size = '', label = 0, spinning = false } = {}) {
    const photo = (a.images.medium || [])[label];
    return `<div class="disc${spinning ? ' spinning' : ''}" style="--disc:${a.vinyl};${size ? `width:${size}` : ''}">
      <div class="disc-turn"><div class="disc-label">${photo ? `<img src="${photo}" alt="">` : ''}</div></div>
      <span class="disc-hole"></span></div>`;
  }

  function duo(a = album) {
    return `<div class="duo"><img class="sleeve" src="${a.images.front[0]}" alt="Cover of ${esc(a.title)}">${disc(a)}</div>`;
  }

  function titleBlock(a = album, { chips = true } = {}) {
    return `<h1 class="d-title">${esc(a.title)}</h1>
      <a class="d-artist" href="#discography">${esc(a.artist)}${icon.chev}</a>
      <p class="d-meta">${a.year} · ${esc(a.format)} · ${countSides(a)} sides · ${totalOf(Object.values(a.sides).flat())}</p>
      ${chips ? `<div class="chips">${a.genres.slice(0, 3).map((g) => `<span class="chip">${esc(g[0].toUpperCase() + g.slice(1))}</span>`).join('')}</div>` : ''}`;
  }

  const countSides = (a) => Object.keys(a.sides).length;

  function actions() {
    return `<div class="actions">
      <button type="button">${icon.edit}Edit</button>
      <button type="button">${icon.disco}Discography</button>
      <button type="button" class="primary">${icon.spin}Spin it</button>
    </div>`;
  }

  function pressingLine(a = album) {
    const p = a.pressing;
    return `${p.year} ${countryName(p.country)} · ${esc(p.label)}`;
  }

  const countryName = (c) => ({ US: 'US', GB: 'UK', DE: 'Germany', XE: 'Europe', XW: 'Worldwide', XG: 'East Germany', JP: 'Japan', NL: 'Netherlands', NZ: 'New Zealand', PT: 'Portugal', CA: 'Canada' }[c] || c || '');

  function pressingCard(a = album) {
    return `<section class="d-card"><h2>Your pressing <button class="link small">Change</button></h2>
      <div class="pressing">${disc(a, { size: '52px' })}
        <div><div class="pressing-line">${pressingLine(a)}</div>
        <div class="pressing-sub">Cat. no. ${esc(a.pressing.cat)} · Black vinyl${a.pressings.length > 1 ? ` · 1 of ${a.pressings.length} vinyl pressings` : ''}</div></div>
      </div></section>`;
  }

  function sideHtml(name, tracks) {
    return `<div class="side"><div class="side-head"><span>Side ${name}</span><span>${totalOf(tracks)}</span></div>
      <ol class="tracks">${tracks.map((t) => `<li class="track"><span class="track-n">${t.n}</span><span>${esc(t.t)}</span><span class="track-len">${t.len}</span></li>`).join('')}</ol></div>`;
  }

  function tracklist(a = album, { only } = {}) {
    return Object.entries(a.sides).filter(([n]) => !only || only.includes(n)).map(([n, t]) => sideHtml(n, t)).join('');
  }

  function tracklistCard(a = album) {
    return `<section class="d-card"><h2>Tracklist</h2>${tracklist(a)}</section>`;
  }

  function credits(a = album, max = 6) {
    return `<dl class="credits">${a.credits.slice(0, max).map(([k, v]) => `<div><dt>${k}</dt><dd>${v.map(esc).join(', ')}</dd></div>`).join('')}</dl>`;
  }

  function creditsCard(a = album) {
    return `<section class="d-card"><h2>Credits</h2>${credits(a)}</section>`;
  }

  function imagesStrip(a = album) {
    const figs = [];
    figs.push(`<figure><img src="${a.images.front[0]}" alt=""><figcaption>Front</figcaption></figure>`);
    if (a.images.back) figs.push(`<figure><img src="${a.images.back[0]}" alt=""><figcaption>Back</figcaption></figure>`);
    (a.images.medium || []).slice(0, 2).forEach((u, i) => figs.push(`<figure><img class="round" src="${u}" alt=""><figcaption>Label, side ${'AB'[i]}</figcaption></figure>`));
    return `<div class="strip">${figs.join('')}</div>`;
  }

  function imagesCard(a = album) {
    return `<section class="d-card"><h2>Sleeve and labels <span class="muted small" style="font-family:var(--font-body);font-weight:400">${Math.min((a.images.medium || []).length, 2) + 2} photos</span></h2>${imagesStrip(a)}</section>`;
  }

  function linksRow(a = album) {
    const l = a.links;
    return `<div class="links">
      <a class="button" href="${l.discogs}">Discogs ${icon.out}</a>
      <a class="button" href="${l.wikipedia}">Wikipedia ${icon.out}</a>
      <a class="button" href="https://musicbrainz.org/release/${a.releaseId}">MusicBrainz ${icon.out}</a>
    </div>`;
  }

  const added = (a) => new Date(a.addedAt + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  function notesCard(a = album) {
    return `<section class="d-card"><h2>Notes <button class="link small">Edit</button></h2>
      ${a.notes ? `<p class="notes">${esc(a.notes)}</p>` : '<p class="notes muted">No notes yet.</p>'}
      <p class="added">Added ${added(a)}</p></section>`;
  }

  function linksCard(a = album) {
    return `<section class="d-card"><h2>Elsewhere</h2>${linksRow(a)}</section>`;
  }

  function quietActions() {
    return `<div class="quiet-actions"><button class="link">Move to wishlist</button><button class="link danger">Delete</button></div>`;
  }

  // A few real-looking collection tiles, for concepts that show the collection behind.
  function tiles(selected) {
    const others = [
      ['Daft Punk', 'Random Access Memories', A.ram.images.front[0], 'ram'],
      ['Fleetwood Mac', 'Rumours', A.rumours.images.front[0], 'rumours'],
      ['Radiohead', 'In Rainbows', A.inr.images.front[0], 'inr'],
      ['Steely Dan', 'Aja', null, null, '#c8102e'],
      ['Talking Heads', 'Remain in Light', null, null, '#f28a1e'],
      ['The Cure', 'Disintegration', null, null, '#6a3d9a'],
      ['Portishead', 'Dummy', null, null, '#1a8a8a'],
      ['Prince', 'Purple Rain', null, null, '#7f4fc9'],
      ['Sade', 'Diamond Life', null, null, '#c9a227'],
    ];
    return `<ul class="tiles">${others.map(([ar, t, img, k, c]) => `<li><button class="tile" style="${k === selected ? 'outline:3px solid var(--accent);outline-offset:3px;border-radius:6px' : ''}">
      <span class="cover cover-grid">${img ? `<img class="shown" src="${img}" alt="">` : `<span class="cover-ph" style="--label:${c}"><span class="sleeve-title">${t}</span></span>`}</span>
      <span class="tile-title">${t}</span><span class="tile-artist">${ar}</span></button></li>`).join('')}</ul>`;
  }

  function collectionTop() {
    return `<nav class="segmented" style="margin-top:14px"><a href="#collection" aria-current="page">Collection <span class="count">214</span></a><a href="#wishlist">Wishlist <span class="count">9</span></a></nav>
      <div class="browse-tools"><input type="search" placeholder="Search records"><div class="view-switch"><button aria-pressed="true"><svg viewBox="0 0 20 20"><rect x="2" y="2" width="7" height="7" rx="1.5"/><rect x="11" y="2" width="7" height="7" rx="1.5"/><rect x="2" y="11" width="7" height="7" rx="1.5"/><rect x="11" y="11" width="7" height="7" rx="1.5"/></svg></button><button><svg viewBox="0 0 20 20"><rect x="2" y="3" width="4" height="4" rx="1"/><rect x="8" y="4" width="10" height="2" rx="1"/><rect x="2" y="8" width="4" height="4" rx="1"/><rect x="8" y="9" width="10" height="2" rx="1"/><rect x="2" y="13" width="4" height="4" rx="1"/><rect x="8" y="14" width="10" height="2" rx="1"/></svg></button></div><button>Filter</button></div>`;
  }

  window.M = { A, album, key, params, esc, icon, temple, header, disc, duo, titleBlock, actions, pressingCard, pressingLine, countryName, tracklist, tracklistCard, sideHtml, credits, creditsCard, imagesStrip, imagesCard, linksRow, linksCard, notesCard, quietActions, tiles, collectionTop, totalOf, added };
})();
