// v2 section builders. Each section has two or three options, keyed by letter.
// Loads after v1's data.js and shared.js (window.M).
(function () {
  const a = M.album;
  const I = M.icon;
  I.info = '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
  I.down = '<svg class="icon chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
  I.right = '<svg class="icon chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
  I.heart = '<svg class="icon" viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>';
  I.trash = '<svg class="icon" viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>';
  I.copy = '<svg class="icon" viewBox="0 0 24 24"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V6a1 1 0 0 1 1-1h9"/></svg>';

  // No Spin it: Edit and Discography only.
  M.actions = () => `<div class="actions"><button type="button">${I.edit}Edit</button><button type="button">${I.disco}Discography</button></div>`;

  const from = M.params.get('from') || 'Collection';
  const crumbs = () => `<div class="crumbs"><button class="back">${I.back}${from}</button><button class="icon-btn" aria-label="More">${I.more}</button></div>`;
  const front = a.images.front[0];
  const meds = (a.images.medium || []).slice(0, 2);
  const card = (title, body, extra = '') => `<section class="d-card"><h2>${title}${extra}</h2>${body}</section>`;
  const change = '<button class="link small">Change</button>';

  const S = {
    top: {
      label: 'Top of the page',
      A: { name: 'Sleeve with the disc out', note: 'Like the Random page. Shows the cover and your vinyl and label together.', html: () => `<div class="hero-inner" style="text-align:center">${M.duo(a)}<div style="height:14px"></div>${M.titleBlock(a)}${M.actions()}</div>` },
      B: { name: 'Cover only', note: 'The biggest cover. The disc moves down to the pressing card.', html: () => `<div class="top-cover" style="text-align:center"><img class="big-cover" src="${front}" alt="">${M.titleBlock(a)}${M.actions()}</div>` },
      C: { name: 'Disc only', note: 'Your copy first: vinyl color and label. The cover shrinks to a thumbnail.', html: () => `<div class="top-disc">${M.disc(a)}<div class="title-row"><img src="${front}" alt=""><div><h1 class="d-title">${M.esc(a.title)}</h1><a class="d-artist" href="#">${M.esc(a.artist)}${I.chev}</a></div></div><p class="d-meta">${a.year} · ${M.esc(a.format)} · ${Object.keys(a.sides).length} sides · ${M.totalOf(Object.values(a.sides).flat())}</p>${M.actions()}</div>` },
    },
    pressing: {
      label: 'Your pressing',
      A: { name: 'Card with a small disc', note: 'One line for the pressing, one for the details. Change opens the picker.', html: () => M.pressingCard(a).replace(' · 1 of', ' · 1 of') },
      B: { name: 'Facts list', note: 'Every field on its own line, easy to check against the sleeve.', html: () => card('Your pressing', `<dl class="facts"><div><dt>Released</dt><dd>${a.pressing.year} · ${M.countryName(a.pressing.country)}</dd></div><div><dt>Label</dt><dd>${M.esc(a.pressing.label)}</dd></div><div><dt>Catalog no.</dt><dd>${M.esc(a.pressing.cat)}</dd></div>${a.pressing.barcode ? `<div><dt>Barcode</dt><dd>${a.pressing.barcode}</dd></div>` : ''}<div><dt>Vinyl</dt><dd>Black</dd></div></dl>`, change) },
      C: { name: 'Label photo', note: 'The label photo from the Cover Art Archive, big enough to compare with yours.', html: () => card('Your pressing', `<div class="press-photo">${meds[0] ? `<img src="${meds[0]}" alt="">` : M.disc(a, { size: '112px' })}<div><div class="pressing-line">${M.pressingLine(a)}</div><div class="pressing-sub">Cat. no. ${M.esc(a.pressing.cat)}<br>Black vinyl</div></div></div><button class="full-btn">Not your copy? Pick another pressing</button>`) },
    },
    tracklist: {
      label: 'Tracklist',
      A: { name: 'Sides stacked', note: 'Every side, one after the other. Simple, but long for a double LP.', html: () => card('Tracklist', M.tracklist(a)) },
      B: { name: 'Side by side', note: 'Two sides per row. Good on a PC; on a phone the titles get tight.', html: () => card('Tracklist', Object.keys(a.sides).reduce((rows, s, i, all) => (i % 2 ? rows : rows + `<div class="cols-2"${i ? ' style="margin-top:14px"' : ''}>${M.sideHtml(s, a.sides[s])}${all[i + 1] ? M.sideHtml(all[i + 1], a.sides[all[i + 1]]) : ''}</div>`), '')) },
      C: { name: 'Collapsible sides', note: 'Side A open, the rest folded with their length. Short page, one tap per side.', html: () => card('Tracklist', Object.entries(a.sides).map(([s, t], i) => `<div class="fold"><div class="fold-head"><span>Side ${s} <span class="muted">· ${t.length} tracks · ${M.totalOf(t)}</span></span>${i === 0 ? I.down : I.right}</div>${i === 0 ? `<ol class="tracks">${t.map((x) => `<li class="track"><span class="track-n">${x.n}</span><span>${M.esc(x.t)}</span><span class="track-len">${x.len}</span></li>`).join('')}</ol>` : ''}</div>`).join('')) },
    },
    photos: {
      label: 'Sleeve and label photos',
      A: { name: 'Row', note: 'One row that scrolls sideways. Takes little room.', html: () => M.imagesCard(a) },
      B: { name: 'Grid', note: 'Two across, all visible at once. Taller.', html: () => card('Sleeve and labels', `<div class="photo-grid"><figure><img src="${front}" alt=""><figcaption>Front</figcaption></figure>${a.images.back ? `<figure><img src="${a.images.back[0]}" alt=""><figcaption>Back</figcaption></figure>` : ''}${meds.map((u, i) => `<figure><img class="round" src="${u}" alt=""><figcaption>Label, side ${'AB'[i]}</figcaption></figure>`).join('')}</div>`) },
      C: { name: 'Viewer', note: 'One big photo with thumbnails under it. Tap a thumbnail to switch.', html: () => card('Sleeve and labels', `<div class="viewer"><figure><img class="main" src="${a.images.back ? a.images.back[0] : front}" alt=""><figcaption>Back cover</figcaption></figure><div class="thumbs"><img src="${front}" alt="">${a.images.back ? `<img class="on" src="${a.images.back[0]}" alt="">` : ''}${meds.map((u) => `<img class="round" src="${u}" alt="">`).join('')}</div></div>`) },
    },
    credits: {
      label: 'Credits',
      A: { name: 'Full list', note: 'Every role MusicBrainz has for this release.', html: () => card('Credits', M.credits(a, 10)) },
      B: { name: 'Short, with more', note: 'Producer and studio first (or the next credit when no studio is listed). The rest behind one tap.', html: () => card('Credits', `${M.credits({ credits: [...a.credits.filter(([k]) => k === 'Producer' || k.startsWith('Recorded')), ...a.credits.filter(([k]) => !(k === 'Producer' || k.startsWith('Recorded')))].slice(0, 2) }, 2)}<button class="link small more-link">Show all ${a.credits.length} credits</button>`) },
      C: { name: 'One paragraph', note: 'Reads like liner notes. Compact, harder to scan.', html: () => card('Credits', `<p class="credit-line">${a.credits.map(([k, v]) => `<b>${k}</b> ${v.map(M.esc).join(', ')}`).join('. ')}.</p>`) },
    },
    notes: {
      label: 'Notes',
      A: { name: 'Card, edit in the dialog', note: 'Notes as text. Edit opens the same dialog as today.', html: () => M.notesCard(a) },
      B: { name: 'Type right here', note: 'A text box on the page that saves as you type. No dialog.', html: () => card('Notes', `<textarea class="note-box">${M.esc(a.notes)}</textarea><p class="saved">Saved · Added ${M.added(a)}</p>`) },
      C: { name: 'Part of "Your copy"', note: 'Pressing, notes and date added in one card about the record you own.', html: () => card('Your copy', `<dl class="facts"><div><dt>Pressing</dt><dd>${M.pressingLine(a)}<br><span class="muted small">${M.esc(a.pressing.cat)}</span></dd></div><div><dt>Notes</dt><dd>${M.esc(a.notes) || '<span class="muted">None</span>'}</dd></div><div><dt>Added</dt><dd>${M.added(a)}</dd></div></dl>`, '<button class="link small">Edit</button>') },
    },
    links: {
      label: 'Links',
      A: { name: 'Buttons', note: 'Three outlined buttons. Easy to tap.', html: () => M.linksCard(a) },
      B: { name: 'List', note: 'A row per site, saying what it opens.', html: () => card('Elsewhere', `<ul class="link-rows">${[['Discogs', 'Every pressing, prices and the marketplace'], ['Wikipedia', 'The story of the album'], ['MusicBrainz', 'This release, to fix or add details']].map(([n, d]) => `<li><a href="#"><span><b>${n}</b><span class="muted">${d}</span></span>${I.out}</a></li>`).join('')}</ul>`) },
      C: { name: 'One line', note: 'Plain text links under the credits. Smallest.', html: () => `<p class="text-links" style="padding:4px 2px">More on <a href="#">Discogs</a>, <a href="#">Wikipedia</a> and <a href="#">MusicBrainz</a>.</p>` },
    },
    bottom: {
      label: 'Bottom actions',
      A: { name: 'Quiet links', note: 'Move to wishlist and Delete as text at the very end. Also in the More menu.', html: () => M.quietActions() },
      B: { name: 'Buttons', note: 'Full buttons. Easier to find, louder.', html: () => `<div class="bottom-buttons"><button>${I.heart}Move to wishlist</button><button class="danger">${I.trash}Delete</button></div>` },
      C: { name: 'More menu only', note: 'Nothing at the bottom. The ⋯ button at the top opens this menu.', html: () => `<div class="crumbs" style="margin:0;justify-content:space-between"><button class="back">${I.back}Collection</button><button class="icon-btn" aria-label="More">${I.more}</button></div><div class="menu-sheet"><button>${I.edit}Edit</button><button>${I.heart}Move to wishlist</button><button>${I.copy}Copy title and artist</button><button class="danger">${I.trash}Delete</button></div>` },
    },
  };

  // The recommended option for each section, used for the full page.
  const REC = { top: 'A', pressing: 'A', tracklist: 'A', photos: 'A', credits: 'B', notes: 'A', links: 'A', bottom: 'A' };

  window.V2 = { S, REC, crumbs, from };
})();
