/*
 * Alexandria UI. Plain DOM, no framework, no build step.
 * Records live in localStorage through Alexandria.store. Lookups go to MusicBrainz through Alexandria.mb.
 */
(function () {
  'use strict';

  const S = Alexandria.store;
  const V = Alexandria.vinyl;
  const CD = Alexandria.cd;
  const Tape = Alexandria.cassette;
  const R = Alexandria.random;
  const mb = Alexandria.mb;
  const U = Alexandria.update;
  const news = Alexandria.changelog;
  const scanner = Alexandria.scanner;
  const store = S.createStore(browserStorage());

  // ---------- Helpers ----------

  function browserStorage() {
    try {
      const probe = '__alexandria_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return window.localStorage;
    } catch (e) {
      return null;
    }
  }

  const $ = (selector) => document.querySelector(selector);

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value == null || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
      else if (key === 'checked') el.checked = Boolean(value);
      else el.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat()) {
      if (child != null && child !== false) el.append(child instanceof Node ? child : String(child));
    }
    return el;
  }

  const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

  // What the app calls things on each medium: `noun` is the medium within a sentence, `one` a copy on it
  // ("add it as a CD"), `item` one of them, `shelf` all of them, and `release` one version of an album.
  // addFormat is where the format chosen under "Add as" is saved.
  const WORDS = {
    vinyl: { name: 'Vinyl', noun: 'vinyl', one: 'vinyl', item: 'record', shelf: 'Vinyl', release: 'pressing', addFormat: 'addFormat' },
    cd: { name: 'CD', noun: 'CD', one: 'a CD', item: 'CD', shelf: 'CDs', release: 'edition', addFormat: 'addFormatCd' },
    cassette: { name: 'Cassette', noun: 'cassette', one: 'a cassette', item: 'cassette', shelf: 'Cassettes', release: 'edition', addFormat: 'addFormatCassette' },
  };
  const andList = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
  const ofMedium = (items, medium) => items.filter((item) => S.mediumOf(item) === medium);
  // The media some records are on.
  const mediaOf = (items) => S.MEDIA.filter((medium) => items.some((item) => S.mediumOf(item) === medium));
  // "14 records, 13 CDs and 2 cassettes", or just what there is.
  const countEach = (items) => andList(mediaOf(items).map((medium) => plural(ofMedium(items, medium).length, WORDS[medium].item))) || plural(0, 'record');

  /*
   * The format chips say which records every screen shows. Add and Discography work on one medium at a
   * time, so there they leave out All and start from the medium picked last, and the choice stays as it
   * was until you tap one. The Collection has a shelf for each format instead (see shelfShown).
   */
  const CHOICES = ['all', ...S.MEDIA];
  const ONE_MEDIUM_VIEWS = ['add', 'discography'];
  const saved = (pref, options, fallback) => {
    const value = store.getPref(pref, fallback);
    return options.includes(value) ? value : fallback;
  };
  let lastMedium = saved('lastMedium', S.MEDIA, 'vinyl');
  let chosen = saved('medium', CHOICES, CHOICES.includes('all') ? 'all' : lastMedium);
  // The medium Add and Discography work on. Opened from an album, the screen starts on that album's
  // medium, which its history entry keeps, so Back finds it again.
  const oneMedium = () => {
    const opened = ONE_MEDIUM_VIEWS.includes(currentView()) && (history.state || {}).medium;
    return opened || (chosen === 'all' ? lastMedium : chosen);
  };
  const shown = (items) => (chosen === 'all' ? items : ofMedium(items, chosen));

  // What an empty screen is about: the format picked, and otherwise vinyl.
  const emptyMedium = () => (chosen === 'all' ? 'vinyl' : chosen);

  // The word for some records: "record", "CD", "cassette", or "album" when there's more than one kind.
  function wordFor(items) {
    const media = mediaOf(items);
    return media.length > 1 ? 'album' : WORDS[media[0] || emptyMedium()].item;
  }
  // "14 records", "13 CDs", or "27 albums" when several kinds are counted.
  const countOf = (items) => plural(items.length, wordFor(items));

  // Whether the collection or the wishlist has anything but vinyl, so All has kinds to tell apart.
  // Worked out once each time they change, not for every record.
  let hasKinds = false;
  const checkForKinds = () => {
    hasKinds = [...store.all(), ...store.wishlist()].some((record) => S.mediumOf(record) !== 'vinyl');
  };
  // On All, what a record is on, in words. Null when there's nothing to tell apart, and for a format
  // the app doesn't know.
  const mediumName = (record) => (chosen === 'all' && hasKinds && S.FORMATS[S.mediumOf(record)].includes(record.format) ? WORDS[S.mediumOf(record)].name : null);
  // A record's format, as "Vinyl · LP" on All. "Double CD" says it already.
  const formatText = (record) => {
    const name = mediumName(record);
    return meta(name && !record.format.toLowerCase().includes(name.toLowerCase()) && name, record.format);
  };

  const compare = (a, b) => a.localeCompare(b);
  const byYear = (a, b) => (a.year ?? 9999) - (b.year ?? 9999);
  const typeLabel = (item) => [item.primaryType, ...(item.secondaryTypes || [])].filter(Boolean).join(' + ');
  const meta = (...parts) => parts.filter(Boolean).join(' · ');

  function hue(text) {
    let value = 0;
    for (const ch of text) value = (value * 31 + ch.codePointAt(0)) % 360;
    return value;
  }

  function labelColor(item) {
    return `hsl(${hue(`${item.artist || ''}${item.title || ''}`)} 55% 52%)`;
  }

  // The main color of a cover, for tinting the screen behind it. A small copy is drawn to a canvas
  // and sampled, which needs the image server to allow cross-origin reads. When it doesn't, or there's
  // no cover, this falls back to the record's placeholder color. A color read from a cover is kept
  // with the record, so the next time it shows at once, without downloading anything.
  const albumColors = new Map();

  function albumColor(item) {
    const fallback = labelColor(item);
    const url = coverUrl(item, 250);
    if (!url) return Promise.resolve(fallback);
    if (item.coverColor) return Promise.resolve(item.coverColor);
    if (!albumColors.has(url)) {
      albumColors.set(url, new Promise((resolve) => {
        const img = new Image();
        if (!item.ownCover) img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            resolve(mainColor(img));
          } catch (e) {
            resolve(null); // the browser refused to read the pixels
          }
        };
        img.onerror = () => resolve(null);
        img.src = url;
      }));
    }
    // Each record showing this cover keeps its color, as one that switched back to it does.
    return albumColors.get(url).then((color) => {
      if (color) store.setCoverColor(item.id, color, S.shownCover(item));
      return color || fallback;
    });
  }

  // The address of the cover a record or search result shows, at px pixels: the image you added, which
  // comes in one size, else its pressing's own front cover (V.shownFront), else its album's, or null
  // when it has none of them.
  function coverUrl(item, px) {
    if (item.ownCover) return item.ownCover;
    const front = V.shownFront(item);
    if (front) return mb.releaseImageUrl(item.releaseId, front, px);
    return item.releaseGroupId ? mb.coverUrl(item.releaseGroupId, px) : null;
  }

  // Groups the pixels into color buckets and returns the average of the heaviest one. Colorful pixels
  // weigh more than greys, and near-black or near-white ones barely count, so a black sleeve with a
  // red logo comes out red.
  function mainColor(img) {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lightness = (max + min) / 510;
      const vividness = (max - min) / 255; // pale tints like cream score low, unlike HSL saturation
      const weight = (0.1 + vividness) * (lightness < 0.08 || lightness > 0.94 ? 0.1 : 1);
      const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
      const bucket = buckets.get(key) || { r: 0, g: 0, b: 0, weight: 0 };
      bucket.r += r * weight;
      bucket.g += g * weight;
      bucket.b += b * weight;
      bucket.weight += weight;
      buckets.set(key, bucket);
    }
    let best = null;
    for (const bucket of buckets.values()) if (!best || bucket.weight > best.weight) best = bucket;
    if (!best || !best.weight) return null;
    const channel = (sum) => Math.round(sum / best.weight);
    return `rgb(${channel(best.r)} ${channel(best.g)} ${channel(best.b)})`;
  }

  // Tints an element's background with the record's main color (see .has-album in the CSS).
  // Skips the update if a different record has been shown in the meantime.
  function tintWithAlbum(el, record, extra) {
    el.dataset.albumFor = record.id;
    albumColor(record).then((color) => {
      if (el.dataset.albumFor !== record.id) return;
      el.style.setProperty('--album', color);
      el.classList.add('has-album');
      if (extra) extra(color);
    });
  }

  // Cover Art Archive sizes in pixels, about 3x the size shown so covers stay sharp on phone screens.
  const COVER_SIZES = { sm: 500, md: 500, grid: 500, lg: 1200, pick: 1200 };
  // Covers that have loaded once show straight away when a list is drawn again, instead of fading in.
  const loadedCovers = new Set();

  // Cover art from the Cover Art Archive, over a placeholder for when there is none: a vinyl label
  // for thumbnails, a plain sleeve with the title for the random pick, a record's page and the collection.
  // onLoad gets each image as it loads. With it, covers load before they're on screen.
  function cover(item, size, onLoad) {
    const box = h('div', { class: `cover cover-${size}`, 'aria-hidden': 'true' });
    const placeholder = size !== 'sm' && size !== 'md'
      ? h('div', { class: 'cover-ph' }, h('span', { class: 'sleeve-title' }, item.title), h('span', { class: 'sleeve-artist' }, item.artist))
      : h('div', { class: 'cover-ph' });
    placeholder.style.setProperty('--label', labelColor(item));
    box.append(placeholder);
    if (coverUrl(item, 500)) {
      const url = (px) => coverUrl(item, px);
      const add = (px, fallback) => {
        const img = h('img', { alt: '', loading: onLoad ? 'eager' : 'lazy', decoding: 'async', src: url(px) });
        const show = () => {
          img.classList.add('shown');
          box.classList.add('loaded');
        };
        if (loadedCovers.has(img.src)) show();
        img.addEventListener('load', () => {
          loadedCovers.add(img.src);
          show();
          if (onLoad) onLoad(img);
        });
        // Without this size, try the fallback, then leave the placeholder showing.
        img.addEventListener('error', () => {
          img.remove();
          if (fallback) add(fallback);
        });
        box.append(img);
      };
      const px = COVER_SIZES[size];
      // The random pick and a record's page lay the sharp cover over the 500px one, which shows first: at once when
      // the collection has already loaded it, or sooner because it is smaller. While the cover's
      // color is still being read, though, a third download slowed the sharp cover by about half a
      // second on 4G, so then it asks for 1200px alone (docs/investigations/random-cover-speed.md).
      if (item.ownCover) {
        add(px);
      } else if (px > 500 && (loadedCovers.has(url(500)) || item.coverColor)) {
        add(500);
        add(px);
      } else {
        add(px, px > 500 ? 500 : null);
      }
    }
    return box;
  }

  // 45s and 10" records are left out unless the person turns them on, on the Add page or in the discography.
  const smallRecords = () => store.getPref('smallRecords', false);
  const offeredFormats = (medium) => S.FORMATS[medium].filter((format) => smallRecords() || !S.SMALL_FORMATS.includes(format));

  // Fills a format menu with the formats of some media, grouped when there's more than one, and keeps
  // its current choice.
  function fillFormatSelect(select, media) {
    const previous = select.value;
    select.replaceChildren(...media.flatMap((medium) => {
      const formats = offeredFormats(medium).map((format) => h('option', { value: format }, format));
      return media.length > 1 ? h('optgroup', { label: WORDS[medium].name }, formats) : formats;
    }));
    if ([...select.options].some((option) => option.value === previous)) select.value = previous;
  }

  // The format new records on a medium get, from "Add as" on the Add page.
  const addFormat = (medium) => saved(WORDS[medium].addFormat, offeredFormats(medium), S.FORMATS[medium][0]);

  function fillFormatSelects() {
    fillFormatSelect($('#add-format'), [oneMedium()]);
    $('#add-format').value = addFormat(oneMedium());
    fillFormatSelect($('#import-format'), S.MEDIA);
    fillFormatSelect($('#manual-form').elements.format, [oneMedium()]);
    fillFormatSelect($('#edit-form').elements.format, S.MEDIA);
  }

  function ensureOption(select, value) {
    if (value && ![...select.options].some((option) => option.value === value)) select.append(h('option', { value }, value));
  }

  function setStatus(selector, text, kind) {
    const el = $(selector);
    el.textContent = text || '';
    el.dataset.kind = kind || '';
    el.hidden = !text;
  }

  function ago(timestamp) {
    const minutes = Math.round((Date.now() - timestamp) / 60000);
    if (minutes < 2) return 'just now';
    if (minutes < 60) return `${minutes} minutes ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return plural(hours, 'hour') + ' ago';
    return plural(Math.round(hours / 24), 'day') + ' ago';
  }

  let toastTimer;
  function toast(message, action) {
    const el = $('#toast');
    el.replaceChildren(h('span', {}, message));
    if (action) {
      el.append(h('button', {
        type: 'button',
        class: 'toast-action',
        onclick: () => {
          hideToast();
          try {
            action.run();
          } catch (e) {
            toast(e.message); // e.g. undoing a delete after adding that album again
          }
        },
      }, action.label));
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, action ? 6000 : 3000);
  }

  function hideToast() {
    $('#toast').classList.remove('show');
  }

  // Returns the new record, or null after telling the person why it couldn't be added.
  // Adding a record takes it off the wishlist; Undo puts it back there.
  function addWithUndo(input) {
    const wish = store.findWish(input);
    let record;
    try {
      record = store.add(input);
    } catch (e) {
      toast(e.message);
      return null;
    }
    // One on another medium than Add is on, like a CD's barcode scanned while adding vinyl, says where it went.
    const medium = S.mediumOf(record);
    toast(`Added ${record.title}${medium === oneMedium() ? '' : ` to your ${WORDS[medium].item}s`}`, {
      label: 'Undo',
      run: () => {
        store.remove(record.id);
        if (wish) store.addToWishlist(wish);
      },
    });
    return record;
  }

  // Under a release MusicBrainz doesn't list on a medium: "Vinyl not confirmed" with a Confirm button,
  // or "Vinyl confirmed by you" with Undo once you have. Nothing when you own it on that medium.
  function confirmNote(key, title, medium, label = `${WORDS[medium].name} not confirmed`) {
    if (!key) return null;
    const button = (text, on) => h('button', { type: 'button', class: 'link small', onclick: () => setConfirmed(key, title, medium, on) }, text);
    if (store.confirmedByYou(key)) return h('span', { class: 'vinyl-note' }, h('span', {}, `${WORDS[medium].name} confirmed by you`), button('Undo', false));
    if (store.isConfirmed(key)) return null;
    return h('span', { class: 'vinyl-note' }, h('span', {}, label), button('Confirm', true));
  }

  function setConfirmed(key, title, medium, on) {
    const change = (yes) => (yes ? store.confirm(key) : store.unconfirm(key));
    change(on);
    toast(on ? `Confirmed ${title} on ${WORDS[medium].noun}` : `Removed your confirmation for ${title} on ${WORDS[medium].noun}`, { label: 'Undo', run: () => change(!on) });
  }

  function wishWithUndo(input) {
    let wish;
    try {
      wish = store.addToWishlist(input);
    } catch (e) {
      toast(e.message);
      return null;
    }
    const medium = S.mediumOf(wish);
    toast(`Added ${wish.title} to your wishlist${medium === oneMedium() ? '' : ` on ${WORDS[medium].noun}`}`, { label: 'Undo', run: () => store.removeFromWishlist(wish.id) });
    return wish;
  }

  function unwishWithUndo(wish) {
    store.removeFromWishlist(wish.id);
    toast(`Removed ${wish.title} from your wishlist`, { label: 'Undo', run: () => store.addToWishlist(wish) });
  }

  // ---------- Navigation ----------

  const VIEWS = ['collection', 'add', 'random', 'discography', 'stats', 'record', 'colors', 'news', 'shared'];

  // #wishlist is the Collection tab showing the wishlist instead of your records. #record/<id> is a
  // record's own page, and #shared/<id> is a share link.
  function currentRoute() {
    const route = location.hash.slice(1);
    if (route.startsWith('record/')) return 'record';
    if (route.startsWith('shared/')) return 'shared';
    return route === 'wishlist' || VIEWS.includes(route) ? route : 'collection';
  }

  function currentView() {
    return currentRoute() === 'wishlist' ? 'collection' : currentRoute();
  }

  /*
   * Back returns to the same scroll spot. Each history entry gets an id in its state the first time
   * it shows, and the scroll position is kept by that id as you scroll. A record page's entry also
   * keeps where it was opened from, for its back button and the highlighted tab.
   */
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const scrollSpots = new Map();
  let entryCount = 0;
  let currentEntry = null;
  let openedFrom = null; // the route a record was opened from, until its page shows

  function markEntry() {
    const state = history.state || {};
    if (!state.entry) {
      const next = { ...state, entry: `${Date.now()}-${++entryCount}` };
      if (openedFrom && currentRoute() === 'record') next.from = openedFrom;
      try {
        history.replaceState(next, '');
      } catch (e) {
        // too many calls in a row; this entry just won't keep its spot
      }
    }
    openedFrom = null;
    currentEntry = (history.state || {}).entry || null;
  }

  window.addEventListener('scroll', () => {
    if (currentEntry) scrollSpots.set(currentEntry, window.scrollY);
  }, { passive: true });

  function showView() {
    markEntry();
    const view = currentView();
    const tab = view === 'record' ? recordTab() : ['colors', 'news'].includes(view) ? 'collection' : view;
    for (const name of VIEWS) $(`#view-${name}`).hidden = name !== view;
    for (const link of document.querySelectorAll('.tabs a')) {
      if (link.getAttribute('href') === `#${tab}`) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (view !== 'record') leaveRecordPage();
    for (const open of document.querySelectorAll('.sheet[open]')) open.close();
    renderSwitch();
    if (ONE_MEDIUM_VIEWS.includes(view)) drawOneMedium();
    if (view === 'collection') renderCollection();
    if (view === 'random') renderRandom();
    if (view === 'discography') renderDiscoArtists();
    if (view === 'stats') renderStats();
    if (view === 'record') renderRecordPage(true);
    if (view === 'colors') openColorFinder();
    if (view === 'news') openNews();
    if (view === 'shared') openShared();
    window.scrollTo(0, scrollSpots.get(currentEntry) || 0);
  }

  // ---------- The format chips ----------

  // What the chips come after on each screen that has them.
  const SWITCH_SPOTS = {
    wishlist: '#collection-tools', add: '#add-heading', random: '#random-heading', discography: '#disco-heading', stats: '#stats-heading', shared: '#shared-tools',
  };

  // The chips with how many albums each one shows. A format nobody has is left out, except on Add and
  // Discography, where you may be after your first. A share link has its own choice, by what it shows.
  function renderSwitch() {
    const route = currentRoute();
    const single = ONE_MEDIUM_VIEWS.includes(route);
    const theirs = route === 'shared' && shared ? shared : null;
    const box = $('#media-switch');
    const on = single ? oneMedium() : theirs ? theirs.medium : chosen;
    const lists = theirs ? Object.values(theirs.lists).flat() : [...store.all(), ...store.wishlist()];
    const kinds = single ? S.MEDIA : S.MEDIA.filter((medium) => medium === on || ofMedium(lists, medium).length);
    box.hidden = !SWITCH_SPOTS[route] || (route === 'shared' && !theirs) || kinds.length < 2;
    if (box.hidden) return;
    const spot = $(SWITCH_SPOTS[route]);
    if (box.previousElementSibling !== spot) spot.after(box);
    const items = theirs ? theirs.lists[theirs.list] || [] : route === 'wishlist' ? store.wishlist() : store.all();
    for (const button of box.children) {
      const { medium } = button.dataset;
      button.hidden = medium === 'all' ? single : !kinds.includes(medium);
      button.setAttribute('aria-pressed', String(medium === on));
      const count = medium === 'all' ? items.length : ofMedium(items, medium).length;
      button.replaceChildren(medium === 'all' ? 'All' : WORDS[medium].name, ...(single ? [] : [' ', h('small', {}, count)]));
    }
  }

  function choose(next) {
    if (currentRoute() === 'shared') {
      shared.medium = next;
      renderShared();
      return;
    }
    if ((history.state || {}).medium) history.replaceState({ ...history.state, medium: null }, '');
    chosen = next;
    store.setPref('medium', next);
    if (next !== 'all') {
      lastMedium = next;
      store.setPref('lastMedium', next);
    }
    drawOneMedium();
    renderAll();
    loadAllGroups();
  }

  // Add and Discography, for the medium they work on now.
  function drawOneMedium() {
    fillFormatSelects();
    renderAdd();
    if (currentView() === 'add') searchAgain();
    renderDiscography();
  }

  // Opens Discography from an album, on that album's medium. The choice for the other screens stays as it is.
  function openDiscography(medium) {
    location.hash = 'discography';
    history.replaceState({ ...history.state, medium }, '');
    renderSwitch();
    drawOneMedium();
  }

  // ---------- The menu, and Sort and view ----------

  // On a phone these come up from the bottom, and on a computer they hang from their button.
  function openSheet(sheet, button) {
    const { bottom, right } = $(button).getBoundingClientRect();
    $(sheet).style.setProperty('--sheet-top', `${bottom + 8}px`);
    $(sheet).style.setProperty('--sheet-right', `${document.documentElement.clientWidth - right}px`);
    $(sheet).showModal();
  }

  // A tap outside closes it. The space around a dialog counts as the dialog, so this goes by place.
  function onSheetClick(event) {
    const sheet = event.currentTarget;
    if (event.target !== sheet) return;
    const box = sheet.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) sheet.close();
  }

  function renderSortSheet() {
    for (const button of document.querySelectorAll('#sort-choices button')) button.setAttribute('aria-pressed', String(button.dataset.sort === sort));
    for (const button of document.querySelectorAll('#view-switch button')) button.setAttribute('aria-pressed', String(button.dataset.view === collectionView()));
    // The wishlist is always a list, and the shelves always covers.
    $('#view-field').hidden = currentRoute() === 'wishlist' || !shelfShown();
  }

  // ---------- Collection and wishlist ----------

  const SORTS = {
    artist: (a, b) => compare(S.normArtist(a.artist), S.normArtist(b.artist)) || byYear(a, b) || compare(S.normTitle(a.title), S.normTitle(b.title)),
    added: (a, b) => compare(b.addedAt, a.addedAt),
    year: (a, b) => byYear(a, b) || SORTS.artist(a, b),
    title: (a, b) => compare(S.normTitle(a.title), S.normTitle(b.title)),
    genre: (a, b) => byGenre(a, b) || SORTS.artist(a, b),
  };

  // Genres in alphabetical order, ignoring case and accents, with records of no known genre last.
  function byGenre(a, b) {
    const [x, y] = [S.primaryGenre(a), S.primaryGenre(b)];
    if (!x || !y) return Number(!x) - Number(!y);
    return compare(S.fold(x), S.fold(y));
  }

  let sort = saved('sort', Object.keys(SORTS), 'artist');

  function sortBy(next) {
    sort = next;
    store.setPref('sort', next);
    renderCollection();
  }

  // Opens the record's page, or the edit dialog in a list of records that need fixing.
  function recordRow(record, showArtist, open = openRecord) {
    return h('li', {},
      h('button', { type: 'button', class: 'record', onclick: () => open(record.id) },
        cover(record, 'sm'),
        h('span', { class: 'record-text' },
          h('span', { class: 'record-title' }, record.title),
          h('span', { class: 'record-meta' }, meta(showArtist && record.artist, record.year, formatText(record))))));
  }

  // A CD's cover in a closed case.
  const closedCase = (record) => h('div', { class: 'cd-closed', 'aria-hidden': 'true' }, cover(record, 'grid'));

  // Puts a CD's cover on the case that opens, on its page.
  function paintCase(cd, record) {
    CD.setArt(cd, cover(record, 'lg'));
    cd.dataset.cover = coverUrl(record, 500) || '';
  }

  /*
   * A CD's disc shows a photo of the real one from the Cover Art Archive, or plain silver without one.
   * Your edition's photo comes first. Editions of an album nearly always share their disc's design, so
   * without one it's another CD edition's: the one the page's tracklist is from, then the ones most
   * like it. Which photo it is, or that there is none, is kept with the page's details on this device,
   * under "disc:". It isn't on the record, where versions of the app that don't know it would drop it
   * and sync the record back and forth. Nothing is looked up for the cover grid.
   */
  const DISC_TRIES = 5;

  const discKey = (record) => (detailsKey(record) ? `disc:${detailsKey(record)}` : null);

  // Which photo to use, { release, image, crop }, or null for none. One that isn't known yet is looked
  // for after a wait, unless wanted() says no by then.
  async function discPhoto(record, wanted, wait) {
    const key = discKey(record);
    if (!key) return null;
    let found = store.getDetails(key);
    if (!found) {
      await pause(wait);
      found = wanted() ? await findDiscPhoto(record, wanted) : null;
      if (found) store.saveDetails(key, found);
    }
    return found ? found.photo : null;
  }

  async function showDisc(cd, record) {
    const key = discKey(record);
    if (cd.dataset.disc === String(key)) return;
    cd.dataset.disc = key;
    CD.setDisc(cd, null);
    if (!key) return;
    const asked = () => cd.dataset.disc === key;
    // Reading a photo takes a moment, so it waits for the case to finish opening. A case that has gone
    // by then asks for nothing, and it's looked for again when the case is back on screen.
    const wanted = () => asked() && cd.getClientRects().length > 0;
    const photo = await discPhoto(record, wanted, CD.LENGTH * 1000);
    if (photo && asked()) CD.setDisc(cd, { url: mb.releaseImageUrl(photo.release, photo.image, 500), crop: photo.crop });
    else if (!store.getDetails(key) && asked() && !wanted()) delete cd.dataset.disc;
  }

  // { photo: { release, image, crop } }, with photo null when no edition has a photo to use. Null when
  // that isn't known, because the archive didn't answer or the case left the screen.
  async function findDiscPhoto(record, wanted) {
    let tries = 0;
    let failed = false;
    async function tryRelease(release) {
      const { discs } = await releaseArt(release);
      for (const image of discs) {
        if (tries >= DISC_TRIES || !wanted()) return null;
        tries += 1;
        const pixels = pixelsOf(await loadImage(mb.releaseImageUrl(release, image, 500)));
        const crop = pixels && CD.findDisc(pixels);
        if (crop) return { release, image, crop };
      }
      return null;
    }
    const tried = new Set();
    async function firstOf(releases) {
      for (const release of releases) {
        if (tries >= DISC_TRIES || tried.size >= DISC_TRIES || !wanted()) return null;
        if (tried.has(release)) continue;
        tried.add(release);
        try {
          const photo = await tryRelease(release);
          if (photo) return photo;
        } catch (e) {
          failed = true;
        }
      }
      return null;
    }
    try {
      let photo = record.releaseId ? await firstOf([record.releaseId]) : null;
      if (!photo && record.releaseGroupId && wanted()) {
        const { editions, releaseId } = await cdEditions(record.releaseGroupId);
        photo = await firstOf(mb.editionsWithPhotos(editions, record.releaseId || releaseId));
      }
      return photo || (wanted() && !failed) ? { photo } : null;
    } catch (e) {
      return null;
    }
  }

  // An album's CD editions, asked for once while the app is open: a CD's page wants them for its
  // tracklist and for its disc.
  const cdEditionLists = new Map();
  function cdEditions(releaseGroupId) {
    if (!cdEditionLists.has(releaseGroupId)) {
      const list = mb.pickAlbumRelease(releaseGroupId, { medium: 'cd' });
      cdEditionLists.set(releaseGroupId, list);
      list.catch(() => cdEditionLists.delete(releaseGroupId));
    }
    return cdEditionLists.get(releaseGroupId);
  }

  // A record's sleeve with its disc peeking out, in its vinyl's color, in a box the size of a CD's
  // case. The disc is drawn in the CSS, which has its own black for plain black vinyl.
  function peekingSleeve(record) {
    const { color, color2, pattern } = V.discLook(record).vinyl;
    const box = h('div', { class: `peek${mediumName(record) ? '' : ' no-disc'}`, 'aria-hidden': 'true' }, cover(record, 'grid'));
    if (V.TWO_COLOR.includes(pattern)) {
      const stops = pattern === 'split' ? `${color} 50%, ${color2} 50%` : `${color} 25%, ${color2} 55%, ${color} 85%`;
      box.style.setProperty('--peek-vinyl', `linear-gradient(${stops})`);
    } else if (pattern === 'clear') {
      box.style.setProperty('--peek-vinyl', `${color}70`);
    } else if (color !== V.COLORS.black) {
      box.style.setProperty('--peek-vinyl', color);
    }
    return box;
  }

  // A cassette's cover on the card of its case. The case takes the cover's color, which is read once the
  // cover is on screen.
  function tapeCase(record) {
    const front = cover(record, 'grid');
    const box = Tape.drawCase(record, front);
    box.style.setProperty('--label', labelColor(record));
    if (record.coverColor) tintWithAlbum(box, record);
    else front.addEventListener('load', () => tintWithAlbum(box, record), { capture: true, once: true });
    return h('div', { class: 'tape-box', 'aria-hidden': 'true' }, box);
  }

  // A record in the cover view: its cover, with the title and artist underneath. `peek` shows the disc too.
  function recordTile(record, peek) {
    return h('li', {},
      h('button', { type: 'button', class: 'tile', onclick: () => openRecord(record.id) },
        tileArt(record, peek),
        h('span', { class: 'tile-title' }, record.title),
        h('span', { class: 'tile-artist' }, record.artist)));
  }

  function tileArt(record, peek) {
    const medium = S.mediumOf(record);
    if (medium === 'cd') return closedCase(record);
    if (medium === 'cassette') return tapeCase(record);
    return peek ? peekingSleeve(record) : cover(record, 'grid');
  }

  // A format's icon, with its name for screen readers unless the words beside it say it.
  const FORMAT_ICONS = {
    vinyl: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.2"/><path d="M12 12h.01"/>',
    cd: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M6.5 4v16"/><circle cx="14" cy="12" r="4"/><path d="M14 12h.01"/>',
    cassette: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><circle cx="15.5" cy="11" r="2"/><path d="m7 19 1.5-3h7L17 19"/>',
  };
  function formatIcon(record, named = true) {
    const medium = S.mediumOf(record);
    const box = h('span', { class: 'format-icon' }, icon(FORMAT_ICONS[medium], 24));
    if (named) box.append(h('span', { class: 'visually-hidden' }, `${WORDS[medium].name}, `));
    return box;
  }

  function wishRow(wish) {
    return h('li', { class: 'wish' },
      h('button', { type: 'button', class: 'record', onclick: () => openRecord(wish.id) },
        cover(wish, 'sm'),
        h('span', { class: 'record-text' },
          h('span', { class: 'record-title' }, wish.title),
          h('span', { class: 'record-meta' }, hasKinds ? formatIcon(wish) : null, meta(wish.artist, wish.year)))),
      h('button', { type: 'button', class: 'small', onclick: () => gotWish(wish) }, 'Got it'));
  }

  // A wish from Discography is a plain LP, CD or cassette, and takes the format chosen under "Add as". One
  // from a barcode, or in any other format, keeps its own.
  function gotFormat(wish) {
    const medium = S.mediumOf(wish);
    return wish.releaseId || wish.format !== S.FORMATS[medium][0] ? wish.format : addFormat(medium);
  }

  function gotWish(wish) {
    const record = addWithUndo({ ...wish, id: null, addedAt: null, format: gotFormat(wish) });
    if (record) fillPressing(record);
  }

  // The collection shows as covers (grid) or as a list. The wishlist is always a list, since its
  // records have buttons.
  const collectionView = () => store.getPref('collectionView', 'grid');

  function setCollectionView(view) {
    store.setPref('collectionView', view);
    renderCollection();
  }

  // The format whose covers fill the Collection page, or null for a shelf of each. With only one format
  // in the collection there's nothing to put side by side, so All shows that one.
  function shelfShown() {
    if (chosen !== 'all') return chosen;
    const kinds = mediaOf(store.all());
    return kinds.length > 1 ? null : kinds[0] || 'vinyl';
  }

  // Where a record goes under the current sort: the first letter of the artist ("The" doesn't count)
  // or of the title, the decade for year order, the genre for genre order, and nowhere for recently
  // added. Letters have no headings, only their place in the A to Z.
  const letterOf = (text) => {
    const first = S.fold(text).charAt(0).toUpperCase();
    return /^[A-Z]$/.test(first) ? first : '#';
  };

  const byLetter = () => sort === 'artist' || sort === 'title';

  function sectionOf(record) {
    if (sort === 'artist') return letterOf(S.normArtist(record.artist));
    if (sort === 'title') return letterOf(S.normTitle(record.title));
    if (sort === 'year') return record.year ? `${Math.floor(record.year / 10) * 10}s` : 'Year unknown';
    if (sort === 'genre') return S.primaryGenre(record) || 'Genre unknown';
    return '';
  }

  // What an empty list says. The shelf is empty only when there's nothing on any medium.
  function renderEmpty() {
    const word = WORDS[emptyMedium()].item;
    $('#collection-empty-title').textContent = store.all().length || !['all', 'vinyl'].includes(chosen) ? `No ${word}s yet` : 'Your shelf is empty';
    $('#collection-empty-text').textContent = `Search by artist, album or barcode and add a ${word} in one tap.`;
    $('#collection-empty-add').textContent = `Add your first ${word}`;
    $('#wishlist-empty-title').textContent = store.wishlist().length ? `No ${word}s on your wishlist yet` : 'Nothing on your wishlist yet';
    $('#wishlist-empty-text').textContent = `Search on Add or open an artist's discography, and tap Wishlist on the ${word}s you're hunting for.`;
  }

  function renderCollection() {
    const wishlistMode = currentRoute() === 'wishlist';
    const records = shown(store.all());
    const wishes = shown(store.wishlist());
    const all = wishlistMode ? wishes : records;
    $('#nav-count').textContent = records.length;
    $('#count-collection').textContent = records.length;
    $('#count-wishlist').textContent = wishes.length;
    renderEmpty();
    $('#collection-heading').textContent = wishlistMode ? 'Your wishlist' : 'Your collection';
    for (const link of document.querySelectorAll('.segmented a')) {
      if (link.getAttribute('href') === (wishlistMode ? '#wishlist' : '#collection')) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    renderSortSheet();
    // The way back to the shelves, when there are others.
    $('#shelf-back').hidden = wishlistMode || chosen === 'all' || records.length === store.all().length;
    if (chosen !== 'all') {
      $('#shelf-name').textContent = WORDS[chosen].shelf;
      $('#shelf-size').textContent = records.length;
    }
    renderLookup();
    $('#collection-empty').hidden = wishlistMode || all.length > 0;
    $('#wishlist-empty').hidden = !wishlistMode || all.length > 0;
    $('#collection-tools').hidden = all.length === 0;
    $('#browse').hidden = all.length === 0;
    if (!all.length) return;

    const word = wordFor(all);
    $('#filter-text').placeholder = `Search ${word}s`;
    $('#filter-text').setAttribute('aria-label', `Search your ${word}s`);

    const typed = $('#filter-text').value.trim();
    const query = S.fold(typed);
    // A whole format's name finds the records in it, like "45" or "box set".
    const list = all
      .filter((r) => !query || S.fold(r.format) === query || S.fold(`${r.artist} ${r.title} ${r.notes} ${r.year || ''} ${S.primaryGenre(r) || ''}`).includes(query))
      .sort(SORTS[sort]);

    const target = $('#collection-list');
    if (!list.length) {
      target.className = '';
      target.replaceChildren(h('div', { class: 'no-match' },
        h('p', { class: 'muted' }, `No ${word}s match "${typed}".`),
        h('button', { type: 'button', class: 'primary', id: 'find-to-add', onclick: () => findToAdd(typed) }, `Add ${word}`)));
      renderRail([]);
      return;
    }
    if (!wishlistMode && !shelfShown()) {
      renderShelves(target, list);
      renderRail([]);
      return;
    }

    const view = wishlistMode ? 'list' : collectionView();
    target.className = view === 'grid' ? 'grid-view' : 'list-view';
    const sections = new Map();
    // Genres you typed as "jazz" and "Jazz" share a heading, spelled as the first record has it.
    const headings = new Map();
    for (const record of list) {
      const section = byLetter() ? '' : sectionOf(record);
      if (!headings.has(S.fold(section))) headings.set(S.fold(section), section);
      const key = headings.get(S.fold(section));
      if (!sections.has(key)) sections.set(key, []);
      sections.get(key).push(record);
    }
    const row = wishlistMode ? wishRow : view === 'grid' ? (r) => recordTile(r) : (r) => recordRow(r, true);
    const listClass = wishlistMode ? 'results card' : view === 'grid' ? 'tiles' : 'records compact card';
    target.replaceChildren(...[...sections].map(([key, group]) => h('section', { class: 'shelf-section', 'data-section': key },
      key ? h('h2', { class: 'section-title' }, key) : null,
      h('ul', { class: listClass }, group.map(row)))));

    // The letters down the side are for long lists in alphabetical order. The first record under each
    // letter is where it jumps to.
    const letters = [];
    if (!wishlistMode && byLetter() && list.length > 20) {
      const items = target.querySelectorAll('.shelf-section li');
      list.forEach((record, i) => {
        const letter = sectionOf(record);
        if (letters.includes(letter)) return;
        letters.push(letter);
        items[i].dataset.letter = letter;
      });
    }
    renderRail(letters);
  }

  /*
   * A shelf for each format, side to side. The page draws again after every change, like a genre found
   * in the background, so the shelves are only made again when something on them looks different, and
   * they stay scrolled where they were.
   */
  let shelvesDrawn = '';

  function renderShelves(target, list) {
    const drawn = JSON.stringify(list.map((r) => [r.id, r.title, r.artist, r.format, coverUrl(r, 500), r.coverColor, V.discLook(r).vinyl]));
    if (target.className === 'shelves' && drawn === shelvesDrawn) return;
    const spots = target.className === 'shelves' ? [...target.children].map((el) => [el.dataset.medium, el.lastElementChild.scrollLeft]) : [];
    shelvesDrawn = drawn;
    target.className = 'shelves';
    target.replaceChildren(...mediaOf(list).map((medium) => {
      const records = ofMedium(list, medium);
      const { shelf: name } = WORDS[medium];
      return h('section', { class: 'shelf', 'data-medium': medium, 'aria-label': name },
        h('header', {},
          h('h2', {}, name),
          h('span', {}, records.length),
          h('button', { type: 'button', 'aria-label': `See all ${name}`, onclick: () => openMedium(medium) }, 'See all')),
        h('ul', {}, records.map((record) => recordTile(record, true))));
    }));
    for (const [medium, left] of spots) {
      const shelf = target.querySelector(`[data-medium="${medium}"] ul`);
      if (shelf) shelf.scrollLeft = left;
    }
  }

  // See all, and back to the shelves. The button that was tapped goes, so the keyboard moves on to the
  // one that undoes it.
  function openMedium(medium) {
    choose(medium);
    window.scrollTo(0, 0);
    $('#all-shelves').focus({ preventScroll: true });
  }

  function backToShelves() {
    const from = chosen;
    choose('all');
    const button = $(`.shelf[data-medium="${from}"] header button`);
    if (button) button.focus();
  }

  // ---------- A to Z ----------

  const RAIL_LETTERS = '#ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

  function renderRail(letters) {
    const rail = $('#az-rail');
    const show = letters.length > 1;
    rail.hidden = !show;
    $('#browse').classList.toggle('with-rail', show);
    if (!show) return;
    rail.replaceChildren(...RAIL_LETTERS.map((letter) => h('span', { class: letters.includes(letter) ? '' : 'off', 'data-letter': letter }, letter)));
  }

  // Scrolls to a letter's first record, or the nearest one after it when nothing starts with that letter.
  function jumpToLetter(letter) {
    const firsts = [...document.querySelectorAll('#collection-list li[data-letter]')];
    const at = RAIL_LETTERS.indexOf(letter);
    const target = firsts.find((el) => RAIL_LETTERS.indexOf(el.dataset.letter) >= at) || firsts[firsts.length - 1];
    if (!target) return;
    const top = target.getBoundingClientRect().top + window.scrollY - $('.app-header').offsetHeight - 8;
    window.scrollTo(0, top);
    for (const el of $('#az-rail').children) el.classList.toggle('on', el.dataset.letter === letter);
  }

  // Tap a letter, or slide a finger along the letters, like a phone's contacts.
  function onRailPointer(event) {
    if (event.type === 'pointermove' && !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    if (event.type === 'pointerdown') event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    const letter = [...event.currentTarget.children].find((el) => {
      const box = el.getBoundingClientRect();
      return event.clientY >= box.top && event.clientY < box.bottom;
    });
    if (letter && letter.dataset.letter !== event.currentTarget.dataset.current) {
      event.currentTarget.dataset.current = letter.dataset.letter;
      jumpToLetter(letter.dataset.letter);
    }
  }

  function endRailPointer(event) {
    delete event.currentTarget.dataset.current;
    for (const el of event.currentTarget.children) el.classList.remove('on');
  }

  // The Add page's words, for what you're adding.
  function renderAdd() {
    const { item } = WORDS[oneMedium()];
    $('#add-heading').textContent = `Add a ${item}`;
    $('#add-find').textContent = `Find a ${item}`;
    $('#manual-submit').textContent = `Add ${item}`;
    $('#small-records-field').hidden = oneMedium() !== 'vinyl';
    namePressingFields('#manual-pressing', oneMedium());
  }

  // A search result or discography line for an album you have shows the cover your record shows.
  const withOwnCover = (item, record) => (record ? { ...item, releaseId: record.releaseId, pressing: record.pressing, albumCover: record.albumCover, ownCover: record.ownCover } : item);

  // ---------- Your own cover and pressing details ----------

  // Sizes and JPEG qualities to try for a cover you add, best first, until one is small enough to keep.
  const OWN_COVER_TRIES = [[600, 0.8], [600, 0.7], [500, 0.75], [500, 0.65], [500, 0.55], [400, 0.6], [400, 0.45], [300, 0.4]];

  // An image file as a small square JPEG, cut from its middle like every cover is shown.
  async function readOwnCover(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error("This browser can't open that file as a picture. Try a JPEG or PNG."));
        img.src = url;
      });
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      for (const [most, quality] of OWN_COVER_TRIES) {
        const size = Math.min(most, side);
        canvas.width = size;
        canvas.height = size;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#fff'; // behind a see-through picture
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
        const jpeg = canvas.toDataURL('image/jpeg', quality);
        if (jpeg.length <= S.OWN_COVER_LENGTH) return jpeg;
      }
      throw new Error("That picture couldn't be made small enough to keep. Try another one.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /*
   * The buttons that add, change and remove a cover of your own, in the add form ('manual') and the
   * edit dialog ('edit'). `change` gets the new image, or null. `forId` gives the record being edited.
   * Returns { show(ownCover), reset() }; reset drops a picture that is still being read.
   */
  function ownCoverButtons(prefix, addLabel, change, forId = () => null) {
    const [add, remove, input] = ['add', 'remove', 'file'].map((name) => $(`#${prefix}-cover-${name}`));
    const status = `#${prefix}-cover-status`;
    let reading = 0;
    add.addEventListener('click', () => input.click());
    remove.addEventListener('click', () => {
      reading++;
      setStatus(status, '');
      change(null);
      add.focus();
    });
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      const mine = ++reading;
      setStatus(status, 'Reading the picture…', 'busy');
      try {
        const ownCover = await readOwnCover(file);
        if (mine !== reading) return;
        if (!store.hasRoomForCover(ownCover, forId())) throw new Error('Your own covers have used up their space. Remove one from another record to add this one.');
        setStatus(status, '');
        change(ownCover);
      } catch (e) {
        if (mine === reading) setStatus(status, e.message, 'error');
      }
    });
    return {
      show(ownCover) {
        add.textContent = ownCover ? 'Change cover' : addLabel;
        remove.hidden = !ownCover;
      },
      reset() {
        reading++;
        setStatus(status, '');
      },
    };
  }

  // The pressing details you can type: the field in record.ownPressing, its name on each medium, and
  // what the box shows while it's empty.
  const PRESSING_FIELDS = [
    ['note', { vinyl: 'Vinyl color', cd: 'Edition', cassette: 'Edition' }, { vinyl: 'Blue marbled', cd: '2011 remaster', cassette: 'Clear shell' }],
    ['year', { vinyl: 'Year pressed', cd: 'Year released', cassette: 'Year released' }, { vinyl: '2016', cd: '2011', cassette: '1986' }],
    ['country', 'Country', 'US'],
    ['label', 'Label', 'Columbia'],
    ['catalog', 'Catalog no.', 'CL 1355'],
    ['barcode', 'Barcode', ''],
  ];
  const onMedium = (words, medium) => (typeof words === 'string' ? words : words[medium]);
  const pressingField = (box, field) => $(`${box} [data-field="${field}"]`);

  function makePressingFields(box) {
    $(`${box} .form-grid`).append(...PRESSING_FIELDS.map(([field]) => h('label', { class: 'field' }, h('span', {}),
      h('input', {
        'data-field': field, autocomplete: 'off', maxlength: field === 'year' ? 4 : 80, inputmode: ['year', 'barcode'].includes(field) ? 'numeric' : null, pattern: field === 'year' ? '\\d{4}' : null,
      }))));
    // A box the browser won't save has to show, so it can say why.
    $(box).addEventListener('invalid', () => { $(box).open = true; }, true);
  }

  function namePressingFields(box, medium) {
    $(`${box} summary`).textContent = medium === 'vinyl' ? 'Pressing details' : 'Edition details';
    for (const [field, name, example] of PRESSING_FIELDS) {
      const input = pressingField(box, field);
      input.previousElementSibling.textContent = onMedium(name, medium);
      input.placeholder = onMedium(example, medium);
    }
  }

  const readPressingFields = (box) => S.cleanOwnPressing(Object.fromEntries(PRESSING_FIELDS.map(([field]) => [field, pressingField(box, field).value])));

  // Every genre in the collection, plus `more`, as suggestions for a genre box.
  function suggestGenres(list, more = []) {
    const known = new Set(more);
    for (const record of store.all()) {
      const genre = S.primaryGenre(record);
      if (genre) known.add(genre);
    }
    $(list).replaceChildren(...[...known].sort((a, b) => compare(S.fold(a), S.fold(b))).map((genre) => h('option', { value: genre })));
  }

  // ---------- Edit dialog ----------

  let editingId = null;
  // The cover and pressing details of your own as the dialog shows them, saved with Save.
  let ownDraft = { ownCover: null, ownPressing: null };
  const editCover = ownCoverButtons('edit', 'Use my own cover', (ownCover) => {
    ownDraft.ownCover = ownCover;
    renderVinylEditor();
  }, () => editingId);

  function openEditor(id) {
    const record = store.get(id);
    if (!record) return;
    editingId = id;
    const fields = $('#edit-form').elements;
    fields.artist.value = record.artist;
    fields.title.value = record.title;
    fields.year.value = record.year || '';
    ensureOption(fields.format, record.format);
    fields.format.value = record.format;
    fields.notes.value = record.notes;
    fillGenreField(record);
    $('#edit-heading').textContent = `Edit ${WORDS[S.mediumOf(record)].item}`;
    delete $('#edit-cover').dataset.cover;
    ownDraft = { ownCover: record.ownCover || null, ownPressing: record.ownPressing || null };
    editCover.reset();
    for (const [field] of PRESSING_FIELDS) pressingField('#edit-own-pressing', field).value = (record.ownPressing || {})[field] || '';
    $('#edit-own-pressing').open = Boolean(record.ownPressing);
    const dialog = $('#edit-dialog');
    dialog.classList.remove('has-album');
    $('#edit-disc').style.setProperty('--label', labelColor(record));
    tintWithAlbum(dialog, record, (color) => $('#edit-disc').style.setProperty('--label', color));
    openVinylEditor(record);
    dialog.returnValue = '';
    dialog.showModal();
  }

  function onEditorClosed() {
    stopPressingLoad();
    editCover.reset();
    if ($('#edit-dialog').returnValue !== 'save' || !editingId) return;
    const fields = $('#edit-form').elements;
    const before = store.get(editingId);
    try {
      const patch = {
        artist: fields.artist.value,
        title: fields.title.value,
        year: fields.year.value,
        format: fields.format.value,
        notes: fields.notes.value,
        genre: fields.genre.value,
        vinyl: vinylDraft.vinyl,
        ...ownDraft,
      };
      if (before && vinylDraft.releaseId !== before.releaseId) Object.assign(patch, { releaseId: vinylDraft.releaseId, pressing: vinylDraft.pressing });
      if (before && vinylDraft.albumCover !== before.albumCover) patch.albumCover = vinylDraft.albumCover;
      const saved = store.update(editingId, patch);
      fillPressing(saved);
      // An imported record that wasn't found gets looked up again once its artist or title is fixed.
      if (before && lookupSession.unmatched.includes(saved.id) && (saved.artist !== before.artist || saved.title !== before.title)) {
        lookupSession.unmatched = lookupSession.unmatched.filter((id) => id !== saved.id);
        saveLookupSession();
        store.update(saved.id, { pendingLookup: true });
        toast('Saved. Looking it up again.');
        return;
      }
      toast('Saved');
    } catch (e) {
      toast(e.message);
    }
  }

  // ---------- Vinyl, in the edit dialog ----------

  const SWATCHES = [
    ['Black', '#111111'], ['White', '#f2f2f2'], ['Red', '#c8102e'], ['Orange', '#f28a1e'], ['Yellow', '#f5d000'],
    ['Green', '#2e8b3a'], ['Blue', '#1f5fbf'], ['Purple', '#6a3d9a'], ['Pink', '#f08bb4'], ['Gold', '#c9a227'],
  ];
  const PATTERN_NAMES = { solid: 'Solid', splatter: 'Splatter', marbled: 'Marbled', split: 'Split', 'color-in-color': 'Color in color', clear: 'Clear' };

  // The pressing, vinyl color and cover choice as the dialog shows them, saved with Save:
  // { releaseId, pressing, vinyl, albumCover }.
  let vinylDraft = { releaseId: null, pressing: null, vinyl: null, albumCover: false };
  // The album's pressings in the picker: { items, done, controller }.
  let pressingLoad = null;

  // The medium of the format chosen in the dialog, saved or not.
  const draftMedium = () => S.mediumOf({ format: $('#edit-form').elements.format.value });

  function openVinylEditor(record) {
    vinylDraft = { releaseId: record.releaseId, pressing: record.pressing, vinyl: record.vinyl, albumCover: record.albumCover };
    stopPressingLoad();
    pressingLoad = null;
    showPressingPicker(false);
    $('#pressing-filter').value = '';
    $('#edit-pressing-btn').hidden = !record.releaseGroupId;
    renderVinylEditor();
  }

  // Switching the format to another medium starts over with no pressing chosen, and back again
  // brings the saved one back.
  function onEditFormat() {
    const record = store.get(editingId);
    if (!record || draftMedium() === $('#edit-dialog').dataset.medium) return;
    openVinylEditor(draftMedium() === S.mediumOf(record) ? record : { ...record, releaseId: null, pressing: null });
  }

  const draftRecord = () => ({ ...store.get(editingId), ...vinylDraft, ...ownDraft, format: $('#edit-form').elements.format.value });

  function pressingSummary(record) {
    const { release } = WORDS[S.mediumOf(record)];
    const pressing = V.pressingOf(record);
    if (pressing) return meta(pressing.about || `Your ${release}`, pressing.note);
    if (record.releaseId) return `Your ${release}, from its barcode`;
    if (record.ownPressing) return `Your ${release}, as you described it`;
    if (!record.releaseGroupId) return `Describe your ${release} under ${release === 'edition' ? 'Edition' : 'Pressing'} details.`;
    return S.mediumOf(record) === 'vinyl' ? 'Pressing not chosen. The vinyl shows black unless you pick a color.' : 'Edition not chosen.';
  }

  function renderVinylEditor() {
    const record = draftRecord();
    const look = V.discLook(record);
    const medium = S.mediumOf(record);
    const onVinyl = medium === 'vinyl';
    $('#edit-dialog').dataset.medium = medium;
    $('#vinyl-heading').textContent = onVinyl ? 'Vinyl' : 'Edition';
    $('#edit-pressing-btn').textContent = `Which ${WORDS[medium].release} do I have?`;
    $('#pressing-filter').setAttribute('aria-label', `Filter ${WORDS[medium].release}s`);
    namePressingFields('#edit-own-pressing', medium);
    $('#edit-disc').hidden = !onVinyl;
    $('#vinyl-choice').hidden = !onVinyl;
    V.renderDisc($('#edit-disc'), look, record.id);
    $('#edit-pressing-summary').textContent = pressingSummary(record);
    renderCoverChoice(record);
    const pressed = (on) => String(Boolean(on));
    const two = V.TWO_COLOR.includes(look.vinyl.pattern);
    const chosen = vinylDraft.vinyl || {};
    colorRow('#vinyl-swatches', '#vinyl-hex', 'color', chosen.color, look.vinyl.color, two ? 'Color 1' : 'Color');
    colorRow('#vinyl-swatches-2', '#vinyl-hex-2', 'color2', chosen.color2, look.vinyl.color2, 'Color 2');
    $('#vinyl-swatches').prepend(h('button', { type: 'button', class: 'swatch auto', 'aria-pressed': pressed(!vinylDraft.vinyl), title: 'Go by the pressing', onclick: () => setDraftVinyl(null) }, 'Auto'));
    $('#vinyl-color-label').textContent = two ? 'Color 1' : 'Color';
    $('#vinyl-color2-label').hidden = !two;
    $('#vinyl-color2-row').hidden = !two;
    $('#vinyl-patterns').replaceChildren(...V.PATTERNS.map((pattern) => h('button', {
      type: 'button', class: 'toggle', 'aria-pressed': pressed(look.vinyl.pattern === pattern), onclick: () => setDraftVinyl({ pattern }),
    }, PATTERN_NAMES[pattern])));
  }

  // The cover at the top of the dialog follows the draft. When your pressing has its own front cover,
  // you can show it or the album's cover, unless you added a cover of your own.
  function renderCoverChoice(record) {
    const box = $('#edit-cover');
    const shown = coverUrl(record, 500) || '';
    if (box.dataset.cover !== shown) {
      box.dataset.cover = shown;
      box.replaceChildren(cover(record, 'md'));
    }
    const pressing = V.pressingOf(record);
    const choice = $('#edit-cover-choice');
    choice.hidden = !(pressing && pressing.front) || Boolean(record.ownCover);
    editCover.show(record.ownCover);
    const option = (albumCover, label) => h('button', {
      type: 'button', class: 'toggle', 'aria-pressed': String(Boolean(record.albumCover) === albumCover), onclick: () => setDraftCover(albumCover),
    }, label);
    choice.replaceChildren(option(false, `Use this ${WORDS[S.mediumOf(record)].release}'s cover`), option(true, 'Use the album cover'));
  }

  function setDraftCover(albumCover) {
    vinylDraft.albumCover = albumCover;
    renderVinylEditor();
  }

  // One color's swatches, its color picker and hex field. chosen is the color you picked, if any, and
  // shown the color the disc shows now.
  function colorRow(swatches, hexField, which, chosen, shown, name) {
    const custom = chosen && !SWATCHES.some(([, hex]) => hex === chosen);
    $(swatches).replaceChildren(
      ...SWATCHES.map(([label, hex]) => {
        const button = h('button', { type: 'button', class: 'swatch', 'aria-label': label, title: label, 'aria-pressed': String(chosen === hex), onclick: () => setDraftVinyl({ [which]: hex }) });
        button.style.setProperty('--swatch', hex);
        return button;
      }),
      h('label', { class: `swatch custom${custom ? ' on' : ''}`, title: 'Another color' },
        h('input', { type: 'color', 'aria-label': 'Another color', value: shown, onchange: (e) => setDraftVinyl({ [which]: e.target.value }) })));
    const input = $(hexField);
    input.setAttribute('aria-label', `${name} hex code`);
    input.closest('.hex-field').style.setProperty('--swatch', shown);
    // Not while you type in it.
    if (document.activeElement !== input) {
      input.value = shown;
      input.removeAttribute('aria-invalid');
    }
  }

  // A hex code typed in a color's field applies as soon as it is a whole color.
  function typeHex(e) {
    const color = V.parseHex(e.target.value);
    e.target.toggleAttribute('aria-invalid', !color && e.type === 'change');
    if (color) setDraftVinyl({ [e.target.dataset.which]: color });
  }

  // Your own color always wins over the pressing's. Picking only a color or a pattern keeps the rest
  // as the disc shows it now, and a second color the pressing names comes along. null goes back to
  // the pressing.
  function setDraftVinyl(change) {
    if (!change) {
      vinylDraft.vinyl = null;
    } else {
      const record = draftRecord();
      const now = V.discLook(record).vinyl;
      const pressing = V.pressingOf(record);
      const color2 = change.color2 || (vinylDraft.vinyl ? vinylDraft.vinyl.color2 : pressing && pressing.colors[1]);
      vinylDraft.vinyl = { color: change.color || now.color, ...(color2 ? { color2 } : {}), pattern: change.pattern || now.pattern };
    }
    renderVinylEditor();
  }

  function showPressingPicker(open) {
    $('#pressing-picker').hidden = !open;
    $('#edit-pressing-btn').setAttribute('aria-expanded', String(open));
  }

  function togglePressingPicker() {
    const open = $('#pressing-picker').hidden;
    showPressingPicker(open);
    const record = store.get(editingId);
    if (!open || !record || !record.releaseGroupId) return;
    if (!pressingLoad || (!pressingLoad.done && !pressingLoad.controller)) loadPressings(record.releaseGroupId);
    else renderPressingList();
  }

  function stopPressingLoad() {
    if (pressingLoad && pressingLoad.controller) {
      pressingLoad.controller.abort();
      pressingLoad.controller = null;
    }
  }

  async function loadPressings(groupId) {
    const controller = new AbortController();
    const load = { items: [], done: false, controller };
    pressingLoad = load;
    const medium = draftMedium();
    const { release } = WORDS[medium];
    setStatus('#pressing-status', `Loading ${release}s from MusicBrainz…`);
    renderPressingList();
    try {
      await mb.getPressings(groupId, (items, { loaded, total }) => {
        if (pressingLoad !== load) return;
        load.items = items;
        if (loaded < total) setStatus('#pressing-status', `Loading ${release}s… read ${loaded} of ${total} releases.`);
        renderPressingList();
      }, { signal: controller.signal, medium });
      if (pressingLoad !== load) return;
      load.done = true;
      setStatus('#pressing-status', load.items.length ? '' : `MusicBrainz lists no ${WORDS[medium].noun} ${release} of this album.`);
    } catch (e) {
      if (e.name !== 'AbortError' && pressingLoad === load) setStatus('#pressing-status', e.message, 'error');
    } finally {
      load.controller = null;
    }
  }

  const pressingOrder = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.country.localeCompare(b.country);

  function renderPressingList() {
    const list = $('#pressing-list');
    const words = S.fold($('#pressing-filter').value).split(/\s+/).filter(Boolean);
    const items = ((pressingLoad && pressingLoad.items) || [])
      .map((item) => ({ item, facts: pressingFacts(item, draftMedium()) }))
      .filter(({ item, facts }) => {
        const text = S.fold(`${item.date} ${item.country} ${item.labels} ${item.media} ${facts.note} ${item.disambiguation}`);
        return words.every((word) => text.includes(word));
      })
      .sort((a, b) => pressingOrder(a.item, b.item));
    photoWatcher.disconnect();
    list.replaceChildren(...items.map(({ item, facts }) => pressingRow(item, facts)));
  }

  function pressingRow(item, facts) {
    const chosen = item.id === vinylDraft.releaseId;
    const photo = h('div', { class: 'pressing-photo', 'aria-hidden': 'true' });
    const { vinyl, note } = V.pressingText(item, facts.note);
    const dot = facts.colors.length ? [swatchDot(facts.colors)] : [];
    const row = h('li', { class: `pressing-row${chosen ? ' chosen' : ''}` },
      item.front ? frontThumb(item.id) : null,
      photo,
      h('div', { class: 'pressing-text' },
        h('p', { class: 'pressing-when' }, meta(item.date || 'No date', item.country)),
        h('p', { class: 'muted small' }, meta(item.labels, item.media)),
        vinyl ? h('p', { class: 'pressing-note' }, ...dot, vinyl) : null,
        note ? h('p', { class: 'pressing-note' }, ...(vinyl ? [] : dot), note) : null),
      h('button', { type: 'button', class: chosen ? 'small primary' : 'small', 'aria-pressed': String(chosen), onclick: () => choosePressing(item) }, chosen ? 'Yours' : 'This one'));
    if (item.extraArt) {
      photo.dataset.release = item.id;
      if (knownPhotos.has(item.id)) showPressingPhoto(photo, item.id, knownPhotos.get(item.id));
      else photoWatcher.observe(photo);
    }
    return row;
  }

  // A pressing's own front cover, loaded once it scrolls into view.
  function frontThumb(releaseId) {
    const img = h('img', { src: mb.releaseFrontUrl(releaseId, 250), alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('load', () => img.classList.add('shown'));
    img.addEventListener('error', () => img.parentElement && img.parentElement.remove());
    return h('div', { class: 'pressing-photo pressing-front', 'aria-hidden': 'true' }, img);
  }

  // A dot of a pressing's color, or half and half of its two.
  function swatchDot([color, color2 = color]) {
    const dot = h('span', { class: 'swatch-dot', 'aria-hidden': 'true' });
    dot.style.setProperty('--swatch', `linear-gradient(135deg, ${color} 50%, ${color2} 50%)`);
    return dot;
  }

  function choosePressing(item) {
    const facts = pressingFacts(item, draftMedium());
    // Keep the label photo and front cover already looked up for this pressing.
    const kept = vinylDraft.pressing && vinylDraft.pressing.id === item.id ? vinylDraft.pressing : null;
    vinylDraft.releaseId = item.id;
    vinylDraft.pressing = { ...facts, label: kept && kept.label, ...(kept && 'front' in kept ? { front: kept.front } : {}) };
    showPressingPicker(false);
    renderVinylEditor();
    // The front cover and label photo show in the dialog as soon as they're found, and are saved with
    // the pressing.
    const keep = (change) => {
      if (vinylDraft.releaseId !== item.id || !vinylDraft.pressing) return;
      vinylDraft.pressing = { ...vinylDraft.pressing, ...change };
      renderVinylEditor();
    };
    if (!('front' in vinylDraft.pressing)) releaseArt(item.id).then(({ front }) => keep({ front }), () => {});
    if (!vinylDraft.pressing.label && draftMedium() === 'vinyl') readLabel(item.id, facts.colors[0]).then((label) => keep({ label }), () => {});
  }

  // Disc photos in the picker load only for rows scrolled into view, three at a time.
  const knownPhotos = new Map();
  const photoQueue = [];
  let photosLoading = 0;
  const photoWatcher = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        photoWatcher.unobserve(entry.target);
        queuePhoto(entry.target);
      }
    })
    : { observe: (el) => queuePhoto(el), unobserve() {}, disconnect() {} };

  function queuePhoto(el) {
    photoQueue.push(el);
    pumpPhotos();
  }

  function pumpPhotos() {
    while (photosLoading < 3 && photoQueue.length) {
      const el = photoQueue.shift();
      if (!el.isConnected) continue;
      const releaseId = el.dataset.release;
      photosLoading++;
      releaseArt(releaseId)
        .then(({ disc: image }) => {
          knownPhotos.set(releaseId, image);
          showPressingPhoto(el, releaseId, image);
        })
        .catch(() => {})
        .finally(() => {
          photosLoading--;
          pumpPhotos();
        });
    }
  }

  function showPressingPhoto(el, releaseId, image) {
    if (!image) return;
    const img = h('img', { src: V.labelPhotoUrl(releaseId, image), alt: '', decoding: 'async' });
    img.addEventListener('load', () => img.classList.add('shown'));
    el.replaceChildren(img);
  }

  // The genre field: empty means the genre looked up on MusicBrainz, which shows as its placeholder,
  // and the record's MusicBrainz genres show below it to pick from. Its suggestions are those and
  // every genre in the collection.
  function fillGenreField(record) {
    const input = $('#edit-genre');
    const looked = (record.genres || []).map(S.displayGenre);
    input.value = record.genre || '';
    input.placeholder = looked[0] || '';
    $('#edit-genre-help').textContent = looked.length
      ? 'Leave it empty to use the top genre on MusicBrainz, or pick another.'
      : record.genresCheckedAt ? 'MusicBrainz has no genres for this record. Type one to sort it by.' : 'Type a genre to sort this record by.';
    suggestGenres('#edit-genre-list', looked);
    const picks = looked.map((genre, i) => h('button', {
      type: 'button',
      class: 'small',
      'aria-pressed': String(S.fold(input.value.trim() || looked[0]) === S.fold(genre)),
      onclick: () => {
        input.value = i === 0 ? '' : genre;
        for (const [j, pick] of picks.entries()) pick.setAttribute('aria-pressed', String(j === i));
      },
    }, genre));
    $('#edit-genre-picks').replaceChildren(...picks);
  }

  // ---------- Add ----------

  // Search waits for a short pause in typing. MusicBrainz allows about one request a second,
  // so a search per keystroke would just queue up.
  const SEARCH_DELAY_MS = 450;
  let results = [];
  // The artist a search named, shown as a row above the albums: { id, name } or null.
  let resultArtist = null;
  let searchTimer = null;
  let searchController = null;
  let lastQuery = '';
  let searchedMedium = null; // what lastQuery looked for

  function searchText() {
    return $('#search-form').elements.q.value.trim();
  }

  // Short numbers are titles like "1989". Longer ones wait until they are a whole barcode.
  function readyToSearch(text) {
    const digits = text.replace(/[\s-]/g, '');
    if (/^\d+$/.test(digits)) return digits.length <= 4 || mb.looksLikeBarcode(text);
    return text.length >= 2;
  }

  function onSearchInput() {
    clearTimeout(searchTimer);
    const text = searchText();
    if (!text) {
      if (searchController) searchController.abort();
      searchController = null;
      lastQuery = '';
      results = [];
      resultArtist = null;
      renderResults();
      setStatus('#search-status', '');
      return;
    }
    if (readyToSearch(text)) searchTimer = setTimeout(() => runSearch(text), SEARCH_DELAY_MS);
  }

  async function runSearch(text) {
    clearTimeout(searchTimer);
    if (text === lastQuery) return;
    lastQuery = text;
    if (searchController) searchController.abort();
    const controller = new AbortController();
    searchController = controller;
    const medium = oneMedium();
    searchedMedium = medium;
    // The previous results stay up until the new ones arrive, so the list doesn't flicker while typing.
    setStatus('#search-status', mb.looksLikeBarcode(text) ? 'Looking up that barcode…' : 'Searching…', 'busy');
    try {
      const { results: found, artist, hiddenOther, hiddenSmall, discogs, discogsAnswered } = await mb.search(text, controller.signal, { small: smallRecords(), medium });
      if (controller !== searchController) return;
      // What a barcode is on, when it's not the medium you're adding: one tap adds it as that. Discogs
      // can name something MusicBrainz has nothing under, and then its name is the result.
      const named = discogs && `${discogs.title} by ${discogs.artist}`;
      const other = [found[0], discogs].map((item) => item && item.medium).find((on) => on && on !== medium);
      const asOther = other && `on ${WORDS[other].noun}. You can add it as ${WORDS[other].one}.`;
      results = other && !found.length ? [{ ...discogs, listed: true }] : found;
      resultArtist = artist;
      const barcode = mb.looksLikeBarcode(text);
      let note = '';
      if (!found.length && hiddenSmall) note = 'That barcode is for a 45 or a 10" record. Turn on "Include 45s and 10" records" to add it.';
      else if (!found.length && hiddenOther) note = "That barcode is for a format the app doesn't keep.";
      else if (other && discogs) note = `Discogs lists that barcode as ${named}, ${asOther} Data from Discogs.`;
      else if (other) note = `MusicBrainz lists that barcode ${asOther}`;
      else if (discogs && !discogs.medium) note = `Discogs lists that barcode as ${named}, but not on vinyl, CD or cassette. Check the numbers, or search by name. Data from Discogs.`;
      else if (discogs && found.length) note = `MusicBrainz doesn't list this ${WORDS[medium].release}. Discogs says it's ${named}, so here are matches for that. Data from Discogs.`;
      else if (discogs) note = `MusicBrainz doesn't list this ${WORDS[medium].release}. Discogs says it's ${named}, so it's filled in below to add by hand. Data from Discogs.`;
      else if (barcode && discogsAnswered) note = 'Neither MusicBrainz nor Discogs knows this barcode. Check the numbers under the bars, or type the artist and album instead.';
      else if (barcode && !found.length) note = "MusicBrainz doesn't know this barcode. Check the numbers under the bars, or type the artist and album instead.";
      else if (!found.length) note = `No ${medium === 'vinyl' ? 'vinyl records' : `${WORDS[medium].item}s`} found. Try fewer words, check the spelling, or add it by hand below.`;
      if (discogs && discogs.medium === medium && !found.length) prefillManual(discogs);
      setStatus('#search-status', note);
      renderResults();
    } catch (e) {
      if (e.name === 'AbortError' || controller !== searchController) return;
      lastQuery = ''; // let the same search be tried again
      setStatus('#search-status', e.message, 'error');
    }
  }

  // Someone who types only "radiohead" or "low" most likely wants that artist's records, which the
  // album list alone ranks poorly. One tap opens the artist's discography, which lists every album.
  function artistRow(artist) {
    return h('li', { class: 'artist-row' },
      h('button', {
        type: 'button',
        class: 'artist-link',
        onclick: () => {
          openDiscography(oneMedium());
          loadDiscography(artist);
        },
      },
      h('span', { class: 'artist-name' }, artist.name),
      h('span', { class: 'artist-kind' }, ' · Artist · '),
      h('span', { class: 'artist-action' }, 'See all albums')));
  }

  // A search result as a record to add.
  const resultInput = (result) => ({
    artist: result.artist,
    title: result.title,
    year: result.year,
    format: result.formatHint || addFormat(result.medium),
    artistId: result.artistId,
    releaseGroupId: result.releaseGroupId,
    releaseId: result.releaseId,
  });

  function resultRow(result) {
    const input = resultInput(result);
    const copy = store.findCopy(input);
    const wish = store.findWish(input);
    return h('li', { class: 'result' },
      cover(withOwnCover(result, copy), 'sm'),
      h('div', { class: 'result-text' },
        h('span', { class: 'record-title' }, result.title),
        h('span', { class: 'record-meta' }, meta(result.artist, result.year, typeLabel(result), result.media)),
        result.listed ? null : confirmNote(S.releaseKey(result.releaseGroupId, result.deluxe, result.medium), result.title, result.medium)),
      copy
        ? h('button', { type: 'button', disabled: true }, 'In collection')
        : h('div', { class: 'actions' },
          wish
            ? h('button', { type: 'button', class: 'small wished', onclick: () => unwishWithUndo(wish) }, 'Wishlisted')
            : h('button', { type: 'button', class: 'small', onclick: () => wishWithUndo(input) }, 'Wishlist'),
          h('button', { type: 'button', class: 'small primary', onclick: () => addFromResult(result) }, result.medium === oneMedium() ? 'Add' : `Add as ${WORDS[result.medium].noun}`)));
  }

  // Runs the search on the page again when it was for another medium. Its results go straight away,
  // since they'd be added as the wrong thing.
  function searchAgain() {
    const text = searchText();
    if (!text || !lastQuery || searchedMedium === oneMedium()) return;
    results = [];
    renderResults();
    lastQuery = '';
    if (readyToSearch(text)) runSearch(text);
  }

  function renderResults() {
    $('#search-results').replaceChildren(...(resultArtist ? [artistRow(resultArtist)] : []), ...results.map(resultRow));
  }

  function addFromResult(result) {
    const record = addWithUndo(resultInput(result));
    // A barcode names the exact pressing, so its colors can be looked up straight away.
    if (record) fillPressing(record);
  }

  // Opens Add with a search from the collection that found nothing.
  function findToAdd(text) {
    location.hash = 'add';
    $('#search-form').elements.q.value = text;
    if (text !== lastQuery) {
      results = [];
      resultArtist = null;
      renderResults();
    }
    runSearch(text);
  }

  function onSearchSubmit(event) {
    event.preventDefault();
    const text = searchText();
    if (!text) {
      setStatus('#search-status', 'Type part of an album or artist name, or a barcode.', 'error');
      return;
    }
    event.target.elements.q.blur(); // closes the phone keyboard so the results are visible
    runSearch(text);
  }

  const SCAN_HINT_MS = 8000;
  const SCAN_HINT = "Nothing read yet. Fill the frame with the barcode, hold it flat and still, and find good light. Or tap Cancel and type the numbers under it.";
  const SCAN_ERRORS = {
    NotAllowedError: 'The camera is blocked for this site. Allow it in your browser settings and tap Scan barcode again, or type the barcode.',
    NotFoundError: 'No camera found. Type the barcode instead.',
    NotReadableError: 'Another app is using the camera. Close it and tap Scan barcode again.',
    NetworkError: "Couldn't load the barcode reader. Check your connection and tap Scan barcode again, or type the barcode.",
  };
  const SCAN_FAILED = "Scanning didn't work in this browser. Type the barcode instead.";
  let scanController = null;
  let scanHintTimer = null;

  async function scan() {
    const controller = new AbortController();
    scanController = controller;
    setStatus('#scan-hint', '');
    $('#scan-dialog').showModal();
    try {
      const barcode = await scanner.read($('#scan-video'), controller.signal);
      stopScan();
      $('#search-form').elements.q.value = barcode;
      runSearch(barcode);
    } catch (e) {
      if (controller.signal.aborted) return;
      stopScan();
      setStatus('#search-status', SCAN_ERRORS[e.name] || SCAN_FAILED, 'error');
    }
  }

  // Aborts as the person taps Cancel, not on the dialog's close event, which comes a moment later.
  // A barcode read in between would otherwise be searched for.
  function stopScan() {
    clearTimeout(scanHintTimer);
    scanController.abort();
    $('#scan-dialog').close();
  }

  // Fills in and opens "Add it by hand" with what Discogs knows about a barcode MusicBrainz doesn't have.
  function prefillManual({ artist, title, year }) {
    const fields = $('#manual-form').elements;
    fields.artist.value = artist;
    fields.title.value = title;
    fields.year.value = year || '';
    $('#manual-add').open = true;
  }

  let manualOwnCover = null;
  const manualCover = ownCoverButtons('manual', 'Add a cover', setManualCover);
  function setManualCover(ownCover) {
    manualOwnCover = ownCover;
    $('#manual-cover').replaceChildren(cover({ artist: '', title: '', ownCover }, 'md'));
    manualCover.show(ownCover);
  }

  // `save` is addWithUndo or wishWithUndo.
  function saveManual(save) {
    const form = $('#manual-form');
    const fields = form.elements;
    const added = save({
      artist: fields.artist.value,
      title: fields.title.value,
      year: fields.year.value,
      format: fields.format.value,
      genre: fields.genre.value,
      notes: fields.notes.value,
      ownCover: manualOwnCover,
      ownPressing: readPressingFields('#manual-pressing'),
    });
    if (!added) return;
    // Keep the artist filled in, since people often add several records by one artist.
    const artist = fields.artist.value;
    form.reset();
    manualCover.reset();
    setManualCover(null);
    $('#manual-pressing').open = false;
    suggestGenres('#manual-genre-list');
    fields.artist.value = artist;
    fields.title.focus();
  }

  // ---------- Random ----------

  /*
   * The big record under the box, whose top half fills the rest of the screen. A pick is drawn as a
   * `sheet`: its disc and its words on the record area, and its cover in the box. The next record is
   * chosen ahead of time. It and the one before are drawn and wait out of view, so either can follow a
   * finger in at once. Going left shows the next one, and going right the one before.
   * js/random.js has the choosing and the movement. Only transforms and opacity move, and each disc is
   * one flat picture, so it stays smooth on a phone.
   */
  const picker = R.createPicker(S.pickRandom);
  const trail = R.createTrail(); // kept while the app is open
  const ROLL_MS = 950;
  const FADE_MS = 300; // the whole change, with reduced motion
  const TURN_MS = 10000; // one turn of the record
  const DISC_PIXELS = 1600; // the most a disc's picture measures, however big and sharp the screen
  const SCREEN_EDGE = 24; // where Android's own Back swipe starts
  const SLIDE = 130; // how far a cover moves in the box, a little more than a CD case's width
  const stillness = window.matchMedia('(prefers-reduced-motion: reduce)');

  let pickId = null;
  let sheet = null; // what's showing: the pick, or the blank page before one
  const beside = { next: null, back: null }; // the sheets that wait: the next record's, and the one before
  let leaving = null; // the old one, while it rolls away
  let rolling = []; // the animations under way
  let drag = null; // { id, startX, startY, x, shown, side, moving, trail }
  let waiting = null; // the timer that draws the ones beside it
  let outOfDate = false; // something changed while a record was moving

  const area = () => $('#pick-area');
  // The width without a scroll bar, for the record, which goes from side to side.
  const pageWidth = () => document.documentElement.style.setProperty('--page-w', `${document.documentElement.clientWidth}px`);
  const currentPick = () => (pickId && store.get(pickId)) || null;
  const filtersNow = () => [chosen, $('#random-artist').value].join('|');
  const allNow = () => shown(store.all());
  function poolNow() {
    const artistKey = $('#random-artist').value;
    return allNow().filter((r) => !artistKey || S.normArtist(r.artist) === artistKey);
  }

  // The button names what it picks, and a pick the chips now leave out goes.
  function renderRandom() {
    const records = allNow();
    let current = currentPick();
    if (current && !shown([current]).length) {
      pickId = null;
      current = null;
    }
    $('#spin-btn').textContent = current ? 'Pick another' : `Pick ${wordFor(records) === 'album' ? 'an' : 'a'} ${wordFor(records)}`;
    $('#random-details').disabled = !current;
    const select = $('#random-artist');
    const previous = select.value;
    const artists = S.collectionArtists(records);
    select.replaceChildren(h('option', { value: '' }, 'Any artist'), ...artists.map((a) => h('option', { value: a.key }, a.name)));
    select.value = artists.some((a) => a.key === previous) ? previous : '';
    sayPick(current);
    if (currentView() !== 'random') {
      endMove();
      clearTimeout(waiting);
      return;
    }
    pageWidth();
    if (drag || rolling.length) outOfDate = true;
    else refreshSheets();
  }

  // Draws the pick again when something about it changed, and gets the ones beside it ready.
  function refreshSheets() {
    outOfDate = false;
    const current = currentPick();
    if (!sheet || sheet.key !== sheetKey(current)) {
      const old = sheet;
      sheet = drawSheet(current, old);
      if (old) {
        if (old.record && current && old.record.id === current.id) sheet.spin.currentTime = old.spin.currentTime;
        removeSheet(old);
      }
      showSheet(sheet);
    } else {
      placeNeedle(mediumOfSheet(sheet)); // the page may be another width
    }
    getSidesReady();
  }

  const sideOf = (way) => (way < 0 ? 'next' : 'back');

  // The record on that side, or null. After going back, the next one is the pick you came from.
  function recordAt(side) {
    const id = trail.peek(side === 'next' ? 1 : -1, currentId(), inTrail);
    if (id) return store.get(id);
    return side === 'next' ? picker.next(poolNow(), filtersNow()) : null;
  }
  const currentId = () => (currentPick() || {}).id;
  // Deleted records are passed over, and so are the ones the chips leave out.
  const inTrail = (id) => Boolean(store.get(id)) && shown([store.get(id)]).length > 0;

  // Drawing a disc takes a moment, so it waits until nothing else is going on, and does one at a time.
  function getSidesReady() {
    clearTimeout(waiting);
    const missing = ['next', 'back'].filter((side) => {
      const record = recordAt(side);
      if (stands(side, record)) return false;
      dropSide(side);
      return record;
    });
    if (!missing.length) return;
    waiting = setTimeout(() => {
      if (drag || rolling.length || currentView() !== 'random') return;
      ensureSide(missing[0]);
      getSidesReady();
    }, 150);
  }

  function dropSide(side) {
    if (beside[side]) removeSheet(beside[side]);
    beside[side] = null;
  }

  // Whether the record drawn on that side is still the one that belongs there, and still looks like that.
  function stands(side, record = recordAt(side)) {
    const made = beside[side];
    return Boolean(made && record && record.id === made.record.id && sheetKey(record) === made.key);
  }

  // That side's sheet, drawn now if it isn't yet. Null when there's no record to show there.
  function ensureSide(side) {
    const record = recordAt(side);
    if (stands(side, record)) return beside[side];
    dropSide(side);
    if (!record) return null;
    const made = drawSheet(record);
    putAway(made, side);
    area().append(made.disc, made.words);
    $('#pick-cover').append(made.cover);
    return made;
  }

  // ---------- Random: drawing a pick ----------

  // What the blank page before the first pick shows: the only kind there is to pick, or a record.
  const blankMedium = () => {
    const kinds = mediaOf(allNow());
    return kinds.length === 1 ? kinds[0] : emptyMedium();
  };

  // Everything that changes how a pick is drawn, so it's drawn again only when it has to be.
  function sheetKey(record) {
    const size = area().clientHeight;
    if (!record) return `${blankMedium()}|${size}`;
    return JSON.stringify([record.id, record.title, record.artist, record.year, record.notes, formatText(record), S.mediumOf(record), coverUrl(record, 500), V.discLook(record).vinyl, size]);
  }

  // `old` is the same pick's sheet from before, whose pictures are kept, so they don't blink.
  function drawSheet(record, old = null) {
    const medium = record ? S.mediumOf(record) : blankMedium();
    const canvas = h('canvas', { class: 'big-print' });
    const roll = h('div', { class: 'big-roll' }, canvas);
    const patch = h('div', { class: 'big-patch' });
    const disc = h('div', { class: 'big-disc', 'aria-hidden': 'true', 'data-medium': medium }, roll, h('div', { class: 'big-light' }), patch);
    const words = h('div', { class: 'big-words', 'data-medium': medium, 'aria-hidden': 'true' }, ...pickWords(record));
    const box = h('div', { class: 'pick-art', 'aria-hidden': 'true', 'data-medium': medium });
    const isTape = medium === 'cassette';
    const made = { key: sheetKey(record), record, disc, roll, patch, words, cover: box, tape: null, pictures: null, lid: null, inside: null, gone: false, spin: null };
    const width = isTape ? 1 : area().clientHeight * 2; // the disc's, on the page. A tape needs none.
    canvas.width = Math.max(1, Math.min(DISC_PIXELS, Math.round(width * (window.devicePixelRatio || 1))));
    canvas.height = canvas.width;
    made.spin = canvas.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: TURN_MS, iterations: Infinity });
    if (!record || stillness.matches) made.spin.cancel();

    // The cover in the box, the sharpest copy of it loaded so far, which the label shows, and a CD's photo.
    const of = record && [record.id, record.title, medium, coverUrl(record, 500)].join('|');
    const pictures = old && of && old.pictures.of === of ? old.pictures : { of, art: null, photo: null, paint: null };
    made.pictures = pictures;
    pictures.front = pictures.front || (record ? cover(record, 'pick', (img) => {
      if (pictures.art && pictures.art.naturalWidth >= img.naturalWidth) return;
      pictures.art = img;
      if (medium === 'vinyl') pictures.paint();
    }) : h('span', { class: 'sleeve-empty' }, '?'));
    const { front } = pictures;
    if (medium === 'cd') {
      const parts = CD.draw(record || {});
      made.lid = parts.querySelector('.cd-lid');
      CD.setArt(made.lid, front);
      made.inside = h('canvas', { class: 'pick-inside', width: 240, height: 240 });
      box.append(parts.querySelector('.cd-tray'), made.inside, made.lid);
      pictures.paint = () => {
        CD.paintDisc(canvas, pictures.photo);
        CD.paintDisc(made.inside, pictures.photo);
        inkWords(made, averageOf(canvas), true, 10); // silver, a little brighter than its print
      };
      if (record && !pictures.photo) {
        bigDiscPhoto(record, () => !made.gone).then((found) => {
          if (!found || made.gone) return;
          pictures.photo = found;
          pictures.paint();
        });
      }
    } else if (isTape) {
      // The tape has the words on its label. The player around it is the same one for every cassette.
      made.tape = Tape.drawTape(record || { title: "Can't decide?", artist: 'Let your shelf choose.' }, { still: !record });
      disc.append(made.tape);
      words.hidden = true;
      box.append(Tape.drawCase(record || {}, front));
      pictures.paint = () => {};
    } else {
      box.append(h('div', { class: 'pick-sleeve' }, front));
      const look = V.discLook(record || {});
      const { color, pattern } = look.vinyl;
      const black = color === V.COLORS.black && pattern === 'solid';
      disc.classList.toggle('black', black);
      disc.dataset.vinyl = [pattern, color, look.vinyl.color2].filter(Boolean).join(' ');
      inkWords(made, black ? [20, 23, 31] : [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)), pattern !== 'solid');
      pictures.paint = () => V.paintDisc(canvas, look, record ? record.id : '', {
        scale: canvas.width / width,
        cover: pictures.art,
        labelColor: disc.style.getPropertyValue('--label') || undefined,
      });
    }
    if (record) {
      for (const part of [disc, box]) part.style.setProperty('--label', labelColor(record));
      tintWithAlbum(disc, record, (color) => {
        for (const part of [disc, box]) part.style.setProperty('--label', color);
        if (medium === 'vinyl' && !pictures.art && !made.gone) pictures.paint();
      });
      fillPressing(record);
    }
    pictures.paint();
    return made;
  }

  function pickWords(record) {
    if (!record) return [h('p', { class: 'big-title' }, "Can't decide?"), h('p', { class: 'big-artist' }, 'Let your shelf choose.')];
    const size = record.title.length > 34 ? ' long' : record.title.length > 14 ? ' medium' : '';
    return [
      h('p', { class: 'big-now' }, 'Now playing'),
      h('p', { class: `big-title${size}` }, record.title),
      h('p', { class: 'big-artist' }, record.artist),
      h('p', { class: 'big-meta' }, meta(record.year, formatText(record))),
      ...(record.notes ? [h('p', { class: 'big-notes' }, record.notes)] : []),
    ];
  }

  // The words' color and the patch behind them, for a disc of this color.
  function inkWords({ words, patch }, color, busy, least) {
    const { ink, patch: under, cover: opacity } = R.wordColors(color, busy, least);
    words.style.color = `rgb(${ink.join(' ')})`;
    patch.style.setProperty('--patch', `rgb(${under.join(' ')} / ${opacity})`);
  }

  // A CD's main color between its rim and its middle, from a small copy.
  function averageOf(canvas) {
    const size = 24;
    const small = h('canvas', { width: size, height: size });
    const ctx = small.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    const sum = [0, 0, 0];
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const from = Math.hypot(((i / 4) % size) - 11.5, Math.floor(i / 4 / size) - 11.5);
      if (from < 5 || from > 11) continue;
      count += 1;
      for (let c = 0; c < 3; c++) sum[c] += data[i + c];
    }
    return sum.map((v) => Math.round(v / count));
  }

  // The photo of the real disc for the big one, { img, crop }, at 1200px or else the 500px one the crop
  // was read from. Null without one.
  async function bigDiscPhoto(record, wanted) {
    const photo = await discPhoto(record, wanted, 400);
    if (!photo || !wanted()) return null;
    const load = (px) => loadImage(mb.releaseImageUrl(photo.release, photo.image, px));
    const img = await load(1200).catch(() => load(500)).catch(() => null);
    return img && { img, crop: photo.crop };
  }

  // The player cassettes go in. It stays where it is from one cassette to the next, and comes and goes
  // with the tape when the other pick is a record or a CD.
  let player = null;
  const RAISED = 'translateY(-112%)'; // a tape above the player's slot
  const DROP_MS = 460;

  function showPlayer(...sheets) {
    const wanted = sheets.some((made) => made && made.tape);
    if (wanted && !player) {
      player = Tape.drawPlayer();
      area().prepend(player.back);
      area().append(player.front);
    }
    if (!player) return;
    for (const part of [player.back, player.front]) {
      part.hidden = !wanted;
      part.style.transform = '';
    }
  }

  /*
   * Where a disc, its tape and the player are at one step of a move, for the old pick or the next. A tape
   * leaves by going up out of the player as it goes aside, and the next one comes in above it and waits
   * there to drop. `stays` says the player isn't going anywhere.
   */
  function poseOf(made, part, step, stays) {
    const { x } = step[part];
    if (!made.tape) return { disc: shift(x) };
    if (part === 'next') return { disc: shift(x), tape: RAISED, player: stays ? null : shift(x) };
    if (!stays) return { disc: shift(x), tape: 'none', player: shift(x) };
    const out = Math.min(1, (Math.abs(x) / reach()) * 2.6);
    return { disc: shift(x * out), tape: `translateY(${(-112 * Math.sin((out * Math.PI) / 2)).toFixed(2)}%)`, player: null };
  }

  const playerStays = (old, next) => Boolean(old && old.tape && (!next || next.tape));

  // The tape falls into the player, gives a little, and the player with it. It takes DROP_MS after `delay`.
  function dropTape({ tape }, delay) {
    const timing = { delay, duration: DROP_MS, fill: 'both' };
    const parts = [player.back, player.front].map((part) => part.firstElementChild.animate([
      { transform: 'none' }, { transform: 'none', offset: 0.6 }, { transform: 'translateY(4px)', offset: 0.7 }, { transform: 'none' },
    ], timing));
    return [tape.animate([
      { transform: RAISED, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
      { transform: 'none', offset: 0.62, easing: 'ease-out' },
      { transform: 'translateY(-4%)', offset: 0.8, easing: 'ease-in' },
      { transform: 'none' },
    ], timing), ...parts];
  }

  /*
   * The needle beside a record. Its arm turns on a base at the top right, just off the record, or at the
   * screen's edge on a phone. .playing on the area lays it on the record and without that it's off to the
   * side, and it's only there for vinyl (see .needle in css/styles.css).
   */
  let needle = null;

  function placeNeedle(medium) {
    const { clientWidth: width, clientHeight: radius } = area();
    area().dataset.medium = medium;
    if (!needle) {
      needle = h('div', { class: 'needle', 'aria-hidden': 'true' },
        h('div', { class: 'needle-base' }),
        h('div', { class: 'needle-arm' }, h('div', { class: 'needle-weight' }), h('div', { class: 'needle-tube' }), h('div', { class: 'needle-head' })));
      area().append(needle);
    }
    // From the record's middle: where the base is, and where the needle comes down.
    const base = [Math.min(radius * 0.82, width / 2 - 34), radius - Math.max(28, radius * 0.09)];
    const across = Math.min(radius * 0.66, width / 2 - 48);
    const down = [across, Math.max(radius * 0.3, Math.sqrt((radius * 0.62) ** 2 - across ** 2) || 0)];
    const size = Math.max(0.6, Math.min(1.25, radius / 380));
    const [dx, dy] = [base[0] - down[0], base[1] - down[1]];
    needle.style.left = `${width / 2 + base[0]}px`;
    needle.style.top = `${radius - base[1]}px`;
    needle.style.setProperty('--arm', `${Math.hypot(dx, dy)}px`);
    const angle = (Math.atan2(dx, dy) * 180) / Math.PI;
    needle.style.setProperty('--angle', `${angle}deg`);
    // Off the record where there's room beside it. On a phone that would be off the screen.
    needle.style.setProperty('--rest', `${width / 2 > radius * 1.1 ? -18 : angle - 16}deg`);
    needle.style.setProperty('--size', size);
    // How wide the words on a record can be and stay clear of it.
    area().style.setProperty('--clear', `${2 * (across - 14 * size)}px`);
  }

  const mediumOfSheet = (made) => made.disc.dataset.medium;

  function showSheet(made) {
    showPlayer(made);
    placeNeedle(mediumOfSheet(made));
    area().classList.toggle('playing', Boolean(made.record));
    if (made.tape) made.tape.style.transform = '';
    made.disc.classList.remove('waiting');
    for (const part of [made.disc, made.cover, made.words]) part.dataset.pick = 'now';
    for (const part of [made.disc, made.roll, made.cover]) part.style.transform = '';
    for (const part of [made.words, made.patch, made.cover]) part.style.opacity = '';
    if (!made.disc.isConnected) {
      area().append(made.disc, made.words);
      $('#pick-cover').append(made.cover);
    }
  }

  function removeSheet(made) {
    made.gone = true;
    made.spin.cancel();
    for (const part of [made.disc, made.words, made.cover]) part.remove();
  }

  // The pick in words for screen readers, which hear it once when it changes. The ones on the record
  // are only for the eyes.
  function sayPick(record) {
    const said = $('#spin-meta');
    const lines = record ? [
      h('h2', { class: 'pick-title' }, record.title),
      h('p', { class: 'pick-artist' }, record.artist),
      h('p', { class: 'pick-meta' }, meta(record.year, formatText(record))),
      ...(record.notes ? [h('p', { class: 'pick-notes' }, record.notes)] : []),
    ] : [h('p', {}, "Can't decide? Let your shelf choose.")];
    const text = JSON.stringify(lines.map((line) => line.textContent));
    if (said.dataset.text === text) return;
    said.dataset.text = text;
    said.replaceChildren(...lines);
  }

  // ---------- Random: picking another ----------

  // The button always picks a new one, also after going back.
  function pickAnother() {
    trail.cut();
    rollTo(-1);
  }

  // The button and the arrow keys. way is -1 to roll left, to the next record, and 1 to roll right, to the
  // one before.
  function rollTo(way) {
    endMove();
    if (!ensureSide(sideOf(way))) {
      if (way < 0) sayNoOther();
      nudge(way);
      return;
    }
    rollOver(way, { from: 0, ms: ROLL_MS, far: Math.max(area().clientHeight * 2, reach()) + SCREEN_EDGE, ease: R.glide });
  }

  // Why there's nothing else to pick.
  function sayNoOther() {
    const all = allNow();
    if (!all.length) setStatus('#random-status', `Add some ${wordFor(all)}s first, then come back for a pick.`, 'error');
    else setStatus('#random-status', `That's the only ${wordFor(poolNow())} ${!$('#random-artist').value ? 'you have' : 'that matches'}.`);
  }

  // How far a record goes to be out of view, with the next one just coming in at the other side.
  const reach = () => (area().clientWidth + area().clientHeight * 2) / 2;

  /*
   * Makes the record on that side the pick, and rolls it in from where the finger left it, or from the side.
   * `at` gives the place at each share of the time, in pixels, or `ease` the share of the way.
   */
  function rollOver(way, { from, ms, far, at, ease }) {
    const next = beside[sideOf(way)];
    const { id } = next.record;
    if (!trail.go(-way, currentId(), inTrail)) trail.add(id);
    picker.take(id);
    pickId = id;
    leaving = { sheet, side: sideOf(-way) };
    sheet = next;
    beside[sideOf(way)] = null;
    dropSide(sideOf(-way)); // the old one goes there
    setStatus('#random-status', '');
    $('#spin-btn').textContent = 'Pick another';
    $('#random-details').disabled = false;
    sayPick(currentPick());
    const old = leaving.sheet;
    for (const part of [old.disc, old.cover, old.words]) part.dataset.pick = 'old';
    showSheet(next);
    showPlayer(old, next);
    area().classList.remove('playing');
    if (stillness.matches) {
      const fade = (parts, frames) => parts.map((part) => part.animate(frames, { duration: FADE_MS, fill: 'both' }));
      rolling = [
        ...fade([next.disc, next.cover, next.words], [{ opacity: 0 }, { opacity: 1 }]),
        ...fade([old.cover, old.words], [{ opacity: 1 }, { opacity: 0 }]),
      ];
      if (player && Boolean(old.tape) !== Boolean(next.tape)) rolling.push(...fade([player.back, player.front], [{ opacity: old.tape ? 1 : 0 }, { opacity: next.tape ? 1 : 0 }]));
    } else {
      next.spin.play();
      const place = at || ((t) => from + (way * far - from) * ease(t));
      play(old, next, stepsOf(ms, place, way, far), ms);
      openCase(next, ms);
      if (next.tape) rolling.unshift(...dropTape(next, ms * 0.76)); // first, since the move is over when it's in
    }
    whenOver(rolling[0]);
  }

  // Rolls back to where it was, from x pixels away.
  function rollBack(x, speed) {
    const far = reach();
    const { ms, at } = R.finish(x, 0, speed);
    const way = Math.sign(x);
    if (!ms || stillness.matches) return endMove();
    play(sheet, beside[sideOf(way)], stepsOf(ms, at, way, far), ms);
    whenOver(rolling[0]);
  }

  // A little way and back, when there's nothing on that side.
  function nudge(way) {
    if (stillness.matches || !sheet) return;
    const most = way * Math.min(36, area().clientWidth * 0.08);
    play(sheet, null, stepsOf(420, (t) => most * Math.sin(Math.PI * t), way, reach()), 420);
    whenOver(rolling[0]);
  }

  // What a move looks like, about 60 times a second. place(t) is how far along it is, in pixels. At 0 it
  // still leans the way it's going, which says on which side the next record is.
  function stepsOf(ms, place, way, far) {
    const count = Math.max(2, Math.round(ms / 16));
    return Array.from({ length: count }, (_, i) => R.look(place(i / (count - 1)) || way * 0.01, far, area().clientHeight));
  }

  // Moves the parts of both sheets through `steps`, which are R.look()s, evenly over ms.
  function play(old, next, steps, ms) {
    rolling = [];
    const run = (part, frames) => rolling.push(part.animate(frames, { duration: ms, fill: 'both' }));
    const stays = playerStays(old, next);
    showPlayer(old, next);
    area().classList.remove('playing');
    for (const [made, side] of [[old, 'old'], [next, 'next']]) {
      if (!made) continue;
      const poses = steps.map((step) => poseOf(made, side, step, stays));
      run(made.disc, poses.map(({ disc }) => ({ transform: disc })));
      if (made.tape) run(made.tape, poses.map(({ tape }) => ({ transform: tape })));
      if (made.tape && !stays) for (const part of [player.back, player.front]) run(part, poses.map((pose) => ({ transform: pose.player })));
      run(made.roll, steps.map((step) => ({ transform: turned(step[side].turn) })));
      run(made.cover, steps.map((step) => ({ transform: shift(step[side].cover * SLIDE), opacity: 1 })));
      run(made.words, steps.map((step) => ({ opacity: step[side].words })));
      run(made.patch, steps.map((step) => ({ opacity: step[side].patch })));
    }
  }
  const shift = (x) => `translateX(${x.toFixed(2)}px)`;
  const turned = (deg) => `rotate(${deg.toFixed(3)}deg)`;

  // A CD's small case opens as it arrives, its disc comes out and is gone, since it's the big one now, and
  // the case shuts. That goes on after the big disc has landed, slowly enough to see. The lid stops short of
  // the box's edge and of the buttons.
  const CASE_MS = 1900;

  function openCase({ lid, inside }, ms) {
    if (!lid) return;
    const timing = { delay: ms * 0.6, duration: CASE_MS, fill: 'both' };
    const shut = 'perspective(1100px) rotateY(0deg)';
    const open = 'perspective(1100px) rotateY(-78deg)';
    const opening = lid.animate([
      { transform: shut, easing: 'ease-in-out' },
      { transform: open, offset: 0.32 },
      { transform: open, offset: 0.7, easing: 'ease-in-out' },
      { transform: shut },
    ], timing);
    inside.animate([
      { opacity: 1, transform: 'none' },
      { opacity: 1, transform: 'none', offset: 0.32, easing: 'ease-in' },
      { opacity: 1, transform: 'translateY(38%) rotate(60deg)', offset: 0.54, easing: 'ease-out' },
      { opacity: 0, transform: 'translateY(72%) rotate(130deg)', offset: 0.7 },
      { opacity: 0, transform: 'translateY(72%) rotate(130deg)' },
    ], timing);
    opening.onfinish = () => opening.cancel();
  }

  function whenOver(animation) {
    if (animation) animation.onfinish = () => rolling[0] === animation && endMove();
  }

  // Puts everything where it ends up, at once when it was still moving.
  function endMove() {
    if (rolling.length) {
      rolling.forEach((animation) => animation.cancel());
      rolling = [];
    }
    if (leaving) {
      // The old one stays drawn, one swipe away.
      if (leaving.sheet.record) putAway(leaving.sheet, leaving.side);
      else removeSheet(leaving.sheet);
      leaving = null;
    }
    if (drag) {
      drag = null;
      area().classList.remove('dragging');
    }
    if (!sheet) return;
    showSheet(sheet);
    for (const side of ['next', 'back']) if (beside[side]) putAway(beside[side], side);
    if (currentView() !== 'random') return;
    if (outOfDate) refreshSheets();
    else getSidesReady();
  }

  // Out of view on that side, ready to come in.
  function putAway(made, side) {
    beside[side] = made;
    for (const part of [made.disc, made.cover, made.words]) part.dataset.pick = side;
    made.disc.classList.add('waiting');
    made.disc.style.transform = made.roll.style.transform = made.cover.style.transform = '';
    for (const part of [made.words, made.patch, made.cover]) part.style.opacity = 0;
    made.spin.pause();
    if (made.tape) made.tape.style.transform = '';
    // A CD goes back in its case.
    if (made.lid) for (const part of [made.lid, made.inside]) part.getAnimations().forEach((animation) => animation.cancel());
  }

  // ---------- Random: swiping ----------

  // Shows both records `x` pixels along, under the finger. Past the middle, the other side's comes in.
  function dragTo(x) {
    const side = x ? sideOf(x) : drag.side || 'next';
    if (side !== drag.side) {
      if (beside[drag.side]) putAway(beside[drag.side], drag.side);
      drag.side = side;
      const made = ensureSide(side);
      if (made) {
        made.disc.classList.remove('waiting');
        if (!stillness.matches) made.spin.play();
      }
    }
    const coming = beside[side];
    drag.shown = coming ? Math.max(-reach(), Math.min(reach(), x)) : R.give(x, area().clientWidth);
    if (stillness.matches) return;
    const step = R.look(drag.shown || (side === 'next' ? -0.01 : 0.01), reach(), area().clientHeight);
    const stays = playerStays(sheet, coming);
    showPlayer(sheet, coming);
    area().classList.remove('playing');
    for (const [made, part] of [[sheet, 'old'], [coming, 'next']]) {
      if (!made) continue;
      const pose = poseOf(made, part, step, stays);
      made.disc.style.transform = pose.disc;
      if (made.tape) made.tape.style.transform = pose.tape;
      if (pose.player) for (const piece of [player.back, player.front]) piece.style.transform = pose.player;
      made.roll.style.transform = turned(step[part].turn);
      made.cover.style.transform = shift(step[part].cover * SLIDE);
      made.cover.style.opacity = 1;
      made.words.style.opacity = step[part].words;
      made.patch.style.opacity = step[part].patch;
    }
  }

  function startDrag(event) {
    if (drag && event.pointerId !== drag.id) return letGo(false); // a second finger: a pinch, not a swipe
    if (!event.isPrimary || event.button !== 0) return;
    const width = document.documentElement.clientWidth;
    if (event.pointerType !== 'mouse' && (event.clientX < SCREEN_EDGE || event.clientX > width - SCREEN_EDGE)) return;
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: 0, shown: 0, side: null, moving: false, trail: [] };
  }

  const START = 8; // pixels before it counts as a swipe

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const [dx, dy] = [event.clientX - drag.startX, event.clientY - drag.startY];
    if (!drag.moving) {
      if (Math.hypot(dx, dy) < START) return;
      if (Math.abs(dx) <= Math.abs(dy)) { // up or down is for the page
        drag = null;
        return;
      }
      const started = drag;
      endMove(); // a quick second swipe: the last one lands now
      drag = started;
      drag.moving = true;
      drag.startX += Math.sign(dx) * START; // so it doesn't jump as it starts
      area().setPointerCapture(drag.id);
      area().classList.add('dragging');
    }
    drag.x = event.clientX - drag.startX;
    drag.trail.push([event.timeStamp, drag.x]);
    while (drag.trail.length > 2 && event.timeStamp - drag.trail[0][0] > 90) drag.trail.shift();
    if (!drag.frame) drag.frame = requestAnimationFrame(() => {
      if (!drag) return;
      drag.frame = 0;
      dragTo(drag.x);
    });
  }

  // How fast it was going just before it was let go, in pixels a millisecond. None after a pause.
  function speedOf({ trail }, now) {
    if (trail.length < 2 || now - trail[trail.length - 1][0] > 70) return 0;
    const [[from, x0], [to, x1]] = [trail[0], trail[trail.length - 1]];
    return to > from ? (x1 - x0) / (to - from) : 0;
  }

  function letGo(finished, now = 0) {
    if (!drag) return;
    const done = drag;
    if (!done.moving) {
      drag = null;
      return;
    }
    cancelAnimationFrame(done.frame);
    dragTo(done.x);
    const x = done.shown;
    const speed = finished ? speedOf(done, now) : 0;
    drag = null;
    area().classList.remove('dragging');
    const way = finished ? R.swipe(done.x, speed, area().clientWidth) : 0;
    // The record coming in may have been edited or deleted since the finger went down.
    if (!way || !stands(done.side)) {
      if (way < 0 && !beside.next) sayNoOther();
      rollBack(x, beside[done.side] ? speed : 0);
      return;
    }
    const { ms, at } = R.finish(x, way * reach(), speed);
    rollOver(way, { from: x, ms: Math.max(ms, 16), far: reach(), at });
  }

  // Left picks another and right goes back, as swiping does, unless a menu, a field or a window has the keyboard.
  function onRandomKey(event) {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!way || currentView() !== 'random' || event.defaultPrevented || event.repeat) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target.closest('select, input, textarea, [contenteditable]') || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    rollTo(way);
  }

  // ---------- Record page ----------

  // #record/<id> shows one record from the collection or the wishlist, with what MusicBrainz and the
  // Cover Art Archive know about it. Tapping a record in the collection opens it, as do the Details
  // buttons beside Pick another on Random and beside Remove on wishlist rows.
  const recordIdFromRoute = () => decodeURIComponent(location.hash.slice('#record/'.length));
  const findWishById = (id) => store.wishlist().find((wish) => wish.id === id) || null;
  const ROUTE_NAMES = { collection: 'Collection', wishlist: 'Wishlist', random: 'Random', discography: 'Discography', add: 'Add' };

  function openRecord(id) {
    openedFrom = currentRoute();
    location.hash = `record/${encodeURIComponent(id)}`;
  }

  // Where the page was opened from. A page opened from a saved link counts as opened from the list
  // the record is on.
  function recordFrom() {
    const from = (history.state || {}).from;
    if (ROUTE_NAMES[from]) return from;
    return findWishById(recordIdFromRoute()) && !store.get(recordIdFromRoute()) ? 'wishlist' : 'collection';
  }

  const recordTab = () => (recordFrom() === 'wishlist' ? 'collection' : recordFrom());

  // Back to where the page was opened from. Opened from a saved link, there's nothing in the app to go
  // back to, so it goes to the list instead, in place of the page.
  function leaveRecord() {
    if ((history.state || {}).from) history.back();
    else location.replace(`#${recordFrom()}`);
  }

  // What the page knows about the record on screen. art is the artwork's state: 'out' (the sleeve
  // with the disc out), 'cover' (the disc back in the sleeve) or 'disc' (the sleeve gone).
  // caseArt is a CD's or a cassette's artwork button, kept while the page draws again so the case
  // doesn't open twice.
  const detail = { id: null, key: undefined, art: 'out', caseArt: null, creditsOpen: false, state: null, controller: null };
  const ART_NEXT = { out: 'cover', cover: 'disc', disc: 'out' };
  const ART_WORDS = { vinyl: ['sleeve', 'record'], cd: ['case', 'disc'], cassette: ['case', 'tape'] };
  const artLabel = (record) => {
    const [case_, disc] = ART_WORDS[S.mediumOf(record)];
    return {
      out: `Artwork: the ${case_} with the ${disc} out. Press to put the ${disc} back in the ${case_}.`,
      cover: `Artwork: the ${case_}. Press to show the ${disc} on its own.`,
      disc: `Artwork: the ${disc}. Press to show the ${case_} and the ${disc} together.`,
    }[detail.art];
  };

  function leaveRecordPage() {
    stopDetails();
    detail.id = null;
    detail.key = undefined;
    dropCase();
    $('#record-glow').hidden = true;
  }

  function dropCase() {
    if (detail.caseArt) CD.stop(detail.caseArt);
    detail.caseArt = null;
  }

  function stopDetails() {
    if (detail.controller) detail.controller.abort();
    detail.controller = null;
  }

  // The cache key: the record's pressing, or its album when no pressing is chosen. An album's vinyl,
  // CDs and cassettes show different releases.
  function detailsKey(record) {
    if (record.releaseId) return `release:${record.releaseId}`;
    if (record.releaseGroupId) return `group:${S.releaseKey(record.releaseGroupId, false, S.mediumOf(record))}`;
    return null;
  }

  // A saved copy shows at once. Once it's a week old, a new copy loads behind it and takes its place.
  function startDetails(record, refresh) {
    stopDetails();
    const key = detailsKey(record);
    detail.key = key;
    if (!key) {
      detail.state = { status: 'none' };
      return;
    }
    const saved = store.getDetails(key);
    detail.state = saved ? { status: 'ready', data: saved } : { status: 'loading' };
    if (saved && !refresh && !saved.partial && !store.detailsStale(saved)) return;
    fetchDetails(record, key, Boolean(saved));
  }

  // The release lookup and the Cover Art Archive's list of photos, with a browse of the album's
  // releases first when no pressing is chosen. All of it goes through the MusicBrainz client's queue.
  async function fetchDetails(record, key, quiet) {
    const controller = new AbortController();
    detail.controller = controller;
    const { signal } = controller;
    try {
      let releaseId = record.releaseId;
      let pressings = null;
      if (!releaseId) {
        const picked = await (S.mediumOf(record) === 'cd' ? cdEditions(record.releaseGroupId) : mb.pickAlbumRelease(record.releaseGroupId, { signal, medium: S.mediumOf(record) }));
        if (signal.aborted) return;
        releaseId = picked.releaseId;
        pressings = picked.pressings;
      }
      const release = releaseId ? await mb.getReleaseDetails(releaseId, { signal }) : null;
      let photos = [];
      let partial = false;
      if (releaseId) {
        try {
          photos = await mb.getCoverArtList(releaseId, { signal });
        } catch (e) {
          if (e.name === 'AbortError') throw e;
          partial = true; // the photos are tried again the next time the page opens
        }
      }
      const data = store.saveDetails(key, { release, photos, pressings, partial });
      if (detail.controller !== controller) return;
      detail.controller = null;
      detail.state = { status: 'ready', data };
    } catch (e) {
      if (e.name === 'AbortError' || detail.controller !== controller) return;
      detail.controller = null;
      if (quiet) return; // the saved copy stays on screen
      detail.state = { status: 'error', error: e.message };
    }
    if (currentView() === 'record' && detail.key === key) renderRecordPage();
  }

  function retryDetails() {
    const record = store.get(detail.id) || findWishById(detail.id);
    if (!record) return;
    startDetails(record, true);
    renderRecordPage();
  }

  // ----- Pieces of the page -----

  const icon = (path, size = 20) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.innerHTML = path;
    return svg;
  };
  const ICONS = {
    back: '<path d="M12.5 4.5 7 10l5.5 5.5"/>',
    edit: '<path d="M4 16h3l8.5-8.5-3-3L4 13v3Z"/><path d="m11 6 3 3"/>',
    disc: '<circle cx="10" cy="10" r="7.5"/><circle cx="10" cy="10" r="2"/>',
  };

  let regionNames = null;
  const COUNTRIES = { XE: 'Europe', XW: 'Worldwide', XU: 'Unknown country', XG: 'East Germany', SU: 'Soviet Union', YU: 'Yugoslavia', CS: 'Czechoslovakia' };
  function countryName(code) {
    if (!code) return '';
    if (COUNTRIES[code]) return COUNTRIES[code];
    try {
      regionNames = regionNames || new Intl.DisplayNames(['en'], { type: 'region' });
      return regionNames.of(code) || code;
    } catch (e) {
      return code;
    }
  }

  // "1977-02-04" as "February 4, 1977" in the reader's own style, "1977-02" as "February 1977".
  function releaseDate(date) {
    const [year, month, day] = String(date || '').split('-').map(Number);
    if (!year) return '';
    if (!month) return String(year);
    const when = new Date(Date.UTC(year, month - 1, day || 1));
    return when.toLocaleDateString(undefined, { timeZone: 'UTC', year: 'numeric', month: 'long', ...(day ? { day: 'numeric' } : {}) });
  }

  function addedOn(time) {
    const date = new Date(time);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function card(className, title, action, ...body) {
    return h('section', { class: `card record-card ${className}`, 'aria-label': title },
      h('div', { class: 'record-card-head' }, h('h2', {}, title), action || null),
      ...body);
  }

  // Grey bars in place of rows that are on their way.
  const placeholderRows = (n, className = '') => h('div', { class: `placeholder-rows ${className}`, 'aria-hidden': 'true' },
    Array.from({ length: n }, (_, i) => h('span', { class: 'placeholder', style: `width: ${[72, 54, 64, 46, 60, 50][i % 6]}%` })));

  // The artwork: the sleeve with the disc out beside it. A tap puts the disc back in the sleeve, the
  // next one slides the sleeve away and leaves the disc, and the next brings both back.
  function recordArt(record) {
    const button = (className, ...children) => h('button', {
      type: 'button',
      class: `record-art${className}`,
      id: 'record-art',
      'data-art': detail.art,
      'data-medium': S.mediumOf(record),
      'aria-label': artLabel(record),
      onclick: (e) => {
        detail.art = ART_NEXT[detail.art];
        if (detail.caseArt) CD.settle(detail.caseArt);
        e.currentTarget.dataset.art = detail.art;
        e.currentTarget.setAttribute('aria-label', artLabel(record));
      },
    }, ...children);
    const medium = S.mediumOf(record);
    if (detail.caseArt && detail.caseArt.dataset.medium !== medium) dropCase();
    if (medium === 'cd') return caseArt(record, button);
    if (medium === 'cassette') return tapeArt(record, button);
    const disc = h('div', { class: 'art-disc vinyl-disc' }, h('div', { class: 'disc-spin' }, h('div', { class: 'disc-label' })));
    V.renderDisc(disc, V.discLook(record), record.id);
    return button('', disc, h('div', { class: 'art-sleeve' }, cover(record, 'lg')));
  }

  // A CD's case opens as its page does. The same one stays while the page fills in, and changes its
  // cover in place when the edition's own is found.
  function caseArt(record, button) {
    if (!detail.caseArt) {
      const cd = CD.draw(record);
      detail.caseArt = button(' cd-art', cd);
      paintCase(cd, record);
      requestAnimationFrame(() => detail.caseArt && detail.caseArt.contains(cd) && CD.open(cd));
    }
    const cd = detail.caseArt.firstElementChild;
    if (cd.dataset.cover !== (coverUrl(record, 500) || '')) paintCase(cd, record);
    showDisc(cd, record);
    return detail.caseArt;
  }

  // A cassette's case with its tape, which slides out as the page opens. It's drawn again only when
  // something on it changed, so the tape slides once and its reels keep turning while the page fills in.
  function tapeArt(record, button) {
    const drawn = JSON.stringify([record.title, record.artist, record.year, coverUrl(record, 500)]);
    if (detail.caseArt && detail.caseArt.dataset.drawn === drawn) return detail.caseArt;
    const tape = Tape.drawTape(record);
    const slides = !detail.caseArt;
    detail.caseArt = button(` tape-art${slides ? ' opening' : ''}`, tape, Tape.drawCase(record, cover(record, 'lg')));
    detail.caseArt.dataset.drawn = drawn;
    detail.caseArt.style.setProperty('--label', labelColor(record));
    tintWithAlbum(detail.caseArt, record);
    return detail.caseArt;
  }

  // A vinyl color someone picked, in words, like "Blue marbled".
  function pickedVinyl({ color, pattern }) {
    const swatch = SWATCHES.find(([, hex]) => hex === color);
    return `${swatch ? swatch[0] : color}${pattern === 'solid' ? '' : ` ${(PATTERN_NAMES[pattern] || '').toLowerCase()}`}`;
  }

  // The vinyl as you'd describe it: your own words for it, else the color you picked, else the
  // pressing's note, like "Blue marbled".
  function vinylText(record) {
    if (record.ownPressing && record.ownPressing.note) return record.ownPressing.note;
    const look = V.discLook(record);
    const pressing = V.pressingOf(record);
    if (look.vinyl.source === 'manual') return `${pickedVinyl(look.vinyl)}, your choice`;
    if (look.vinyl.source === 'pressing' && pressing && pressing.note) return pressing.note;
    return 'Black';
  }

  function factRow(name, value) {
    return value ? h('div', { class: 'fact' }, h('dt', {}, name), h('dd', {}, value)) : null;
  }

  // Whether MusicBrainz has no CD of an album you keep on CD, like one that only came out as a download,
  // or no cassette of one you keep on cassette.
  const noneListed = (record, state) => S.mediumOf(record) !== 'vinyl' && !record.releaseId && state.status === 'ready' && state.data.pressings === 0;

  // What the tracklist and photos are from when you haven't said which pressing you have.
  const sourceWord = (record, state) => (noneListed(record, state) ? 'release' : WORDS[S.mediumOf(record)].release);

  // The facts of a pressing, from what you typed about it and its MusicBrainz release. What you typed wins.
  function pressingRows(record, release) {
    const own = record.ownPressing || {};
    const from = release || {};
    return [
      factRow('Released', meta(own.year || releaseDate(from.date), countryName(own.country || from.country))),
      factRow('Label', own.label || from.label),
      factRow('Catalog no.', own.catalog || from.catalog),
      factRow('Barcode', own.barcode || from.barcode),
      factRow('Format', from.format),
      S.mediumOf(record) === 'vinyl' ? factRow('Vinyl', vinylText(record)) : factRow('Edition', own.note),
      factRow('Note', from.note),
    ];
  }

  // Your pressing, or a CD's or cassette's edition, as a list of facts to check against the sleeve.
  function pressingCard(record, state, isWish) {
    const { noun, item, release: word } = WORDS[S.mediumOf(record)];
    const title = `Your ${word}`;
    const canChoose = Boolean(record.releaseGroupId) && !noneListed(record, state);
    const own = record.ownPressing;
    const change = isWish ? null : canChoose
      ? h('button', { type: 'button', class: 'link small', id: 'record-change-pressing', onclick: () => choosePressingFor(record) }, record.releaseId ? 'Change' : 'Choose')
      : h('button', { type: 'button', class: 'link small', id: 'record-own-pressing', onclick: () => describePressing(record) }, own ? 'Edit' : 'Add details');
    if (!record.releaseId) {
      if (own) return card('record-pressing', title, change, h('dl', { class: 'facts' }, pressingRows(record, null)));
      const data = state.status === 'ready' ? state.data : null;
      const count = data && data.pressings;
      const why = !record.releaseGroupId
        ? `Added by hand, so there is no ${word} to look up. You can add its details yourself.`
        : noneListed(record, state) ? `MusicBrainz lists no ${item}s of this album.` : `Not chosen yet.${count ? ` MusicBrainz lists ${plural(count, `${noun} ${word}`)} of this album.` : ''}`;
      return card('record-pressing', title, change, h('p', { class: 'muted small pressing-why' }, why), h('dl', { class: 'facts' }, pressingRows(record, null)));
    }
    if (state.status === 'loading') return card('record-pressing', title, change, own ? null : placeholderRows(4, 'facts-placeholder'), h('dl', { class: 'facts' }, pressingRows(record, null)));
    const release = state.status === 'ready' && state.data.release;
    const about = release ? null : factRow(word.charAt(0).toUpperCase() + word.slice(1), (V.pressingOf(record) || {}).about);
    return card('record-pressing', title, change, h('dl', { class: 'facts' }, about, pressingRows(record, release)));
  }

  // Opens the edit dialog at the pressing details you type yourself.
  function describePressing(record) {
    openEditor(record.id);
    $('#edit-own-pressing').open = true;
    $('#edit-own-pressing').scrollIntoView({ block: 'center' });
  }

  // Opens the edit dialog with the list of pressings open.
  function choosePressingFor(record) {
    openEditor(record.id);
    if ($('#pressing-picker').hidden) togglePressingPicker();
    $('#edit-pressing-btn').scrollIntoView({ block: 'center' });
  }

  function trackRows(group) {
    return h('ol', { class: 'tracks' }, group.tracks.map((track) => h('li', { class: 'track' },
      h('span', { class: 'track-no' }, track.number),
      h('span', { class: 'track-title' }, track.title),
      h('span', { class: 'track-len' }, mb.duration(track.length)))));
  }

  function tracklistCard(record, state, groups) {
    if (state.status === 'loading') {
      return card('record-tracks', 'Tracklist', null,
        h('p', { class: 'muted small loading-note', role: 'status' }, 'Loading tracks and credits from MusicBrainz…'),
        h('div', { class: 'sides' }, h('div', { class: 'side' }, placeholderRows(6)), h('div', { class: 'side' }, placeholderRows(5))));
    }
    if (state.status === 'error') {
      return card('record-tracks', 'Tracklist', null,
        h('p', { class: 'small danger', role: 'alert' }, `Couldn't load the tracklist and credits. ${state.error}`),
        h('button', { type: 'button', id: 'record-retry', onclick: retryDetails }, 'Try again'));
    }
    const release = state.data.release;
    if (!release || !groups.length) return card('record-tracks', 'Tracklist', null, h('p', { class: 'muted small' }, 'MusicBrainz lists no tracks for this album yet.'));
    const from = !record.releaseId ? h('p', { class: 'muted small tracks-from' }, `From the ${meta(mb.yearOf(release.date), countryName(release.country))} ${sourceWord(record, state)}.`.replace(' · ', ' ')) : null;
    return card('record-tracks', 'Tracklist', null, from,
      h('div', { class: `sides${groups.length > 1 ? '' : ' one'}` }, groups.map((group) => h('section', { class: 'side', 'aria-label': group.label || 'Tracks' },
        group.label ? h('h3', { class: 'side-head' }, h('span', {}, group.label), h('span', { class: 'side-len' }, mb.duration(group.length))) : null,
        trackRows(group)))));
  }

  const SHORT_CREDITS = 3;

  function creditsCard(release) {
    const credits = (release && release.credits) || [];
    if (!credits.length) return null;
    const shown = detail.creditsOpen ? credits : credits.slice(0, SHORT_CREDITS);
    const more = credits.length > SHORT_CREDITS
      ? h('button', {
        type: 'button',
        class: 'link small show-all',
        'aria-expanded': String(detail.creditsOpen),
        onclick: () => {
          detail.creditsOpen = !detail.creditsOpen;
          renderRecordPage();
        },
      }, detail.creditsOpen ? 'Show fewer' : `Show all ${credits.length} credits`)
      : null;
    return card('record-credits', 'Credits', null,
      h('dl', { class: 'facts credits' }, shown.map((credit) => factRow(credit.role, credit.names.join(', ')))),
      more);
  }

  function notesCard(record, isWish) {
    const edit = isWish ? null : h('button', { type: 'button', class: 'link small', onclick: () => openEditor(record.id) }, 'Edit');
    return card('record-notes', 'Notes', edit,
      record.notes ? h('p', { class: 'notes-text' }, record.notes) : h('p', { class: 'muted' }, 'No notes yet.'),
      h('p', { class: 'muted small' }, `${isWish ? 'Added to your wishlist' : 'Added'} ${addedOn(record.addedAt)}`));
  }

  const PHOTO_NAMES = { Front: 'Front', Back: 'Back', Booklet: 'Booklet', Liner: 'Inner sleeve', Tray: 'Tray', Obi: 'Obi', Spine: 'Spine', Sticker: 'Sticker', Poster: 'Poster', 'Matrix/Runout': 'Run-out' };

  const DISC_PHOTO = { vinyl: 'Label', cd: 'Disc', cassette: 'Tape' };

  function photoCaption(photo, medium) {
    const name = (photo.types[0] === 'Medium' && DISC_PHOTO[medium]) || PHOTO_NAMES[photo.types[0]] || photo.types[0] || 'Photo';
    const comment = photo.comment.trim();
    return comment && comment.length <= 24 ? `${name}, ${comment.charAt(0).toLowerCase()}${comment.slice(1)}` : name;
  }

  // A low, compact row, easy to scroll past. Each photo opens large in a new tab.
  function photosCard(record, data) {
    const photos = (data && data.photos) || [];
    const release = data && data.release;
    if (!photos.length || !release) return null;
    const medium = S.mediumOf(record);
    return card('record-photos', { vinyl: 'Sleeve and labels', cd: 'Case and disc', cassette: 'Case and tape' }[medium], h('span', { class: 'muted small' }, plural(photos.length, 'photo')),
      h('ul', { class: 'photo-row' }, photos.map((photo) => h('li', {},
        h('a', { href: mb.releaseImageUrl(release.id, photo.id, 1200), target: '_blank', rel: 'noopener', 'aria-label': `${photoCaption(photo, medium)}, opens large` },
          h('img', { src: mb.releaseImageUrl(release.id, photo.id, 250), alt: '', loading: 'lazy', decoding: 'async' })),
        h('span', { class: 'photo-caption' }, photoCaption(photo, medium))))),
      record.releaseId ? null : h('p', { class: 'muted small' }, `Photos of the ${sourceWord(record, detail.state)} the tracklist is from.`));
  }

  // One line of links out: "More on Discogs, Wikipedia and MusicBrainz."
  function linksLine(release) {
    if (!release) return null;
    const links = [['Discogs', release.links.discogs], ['Wikipedia', release.links.wikipedia], ['MusicBrainz', release.links.musicbrainz]].filter(([, url]) => url);
    const parts = ['More on '];
    links.forEach(([name, url], i) => {
      if (i) parts.push(i === links.length - 1 ? ' and ' : ', ');
      parts.push(h('a', { href: url, target: '_blank', rel: 'noopener' }, name));
    });
    parts.push('.');
    return h('p', { class: 'record-links' }, ...parts);
  }

  function recordActions(record, isWish) {
    if (isWish) {
      return h('div', { class: 'record-end' },
        h('button', { type: 'button', class: 'link', id: 'record-to-collection', onclick: () => wishToCollection(record) }, 'Move to collection'),
        h('button', { type: 'button', class: 'link danger', id: 'record-remove', onclick: () => removeWishFromPage(record) }, 'Remove'));
    }
    return h('div', { class: 'record-end' },
      h('button', { type: 'button', class: 'link', id: 'record-to-wishlist', onclick: () => recordToWishlist(record) }, 'Move to wishlist'),
      h('button', { type: 'button', class: 'link danger', id: 'record-delete', onclick: () => deleteFromPage(record) }, 'Delete'));
  }

  // ----- Actions -----

  // Delete returns you to where you came from, with Undo.
  function deleteFromPage(record) {
    leaveRecord();
    store.remove(record.id);
    toast(`Deleted ${record.title}`, { label: 'Undo', run: () => store.add(record) });
  }

  function removeWishFromPage(wish) {
    leaveRecord();
    unwishWithUndo(wish);
  }

  // The page stays open: the record keeps its id on the wishlist, so it shows from there.
  function recordToWishlist(record) {
    store.remove(record.id);
    let wish;
    try {
      wish = store.addToWishlist(record);
    } catch (e) {
      store.add(record);
      toast(e.message);
      return;
    }
    toast(`Moved ${record.title} to your wishlist`, {
      label: 'Undo',
      run: () => {
        store.removeFromWishlist(wish.id);
        store.add(record);
      },
    });
  }

  function wishToCollection(wish) {
    addWithUndo({ ...wish, addedAt: null, format: gotFormat(wish) });
  }

  function openArtist(record) {
    const inCollection = S.collectionArtists(store.all()).some((a) => a.key === S.normArtist(record.artist));
    if (inCollection || !record.artistId) {
      goToDiscography(record);
      return;
    }
    openDiscography(S.mediumOf(record));
    loadDiscography({ id: record.artistId, name: record.artist });
  }

  // ----- The page -----

  function renderRecordPage(entering) {
    const id = recordIdFromRoute();
    const record = store.get(id) || findWishById(id);
    const page = $('#record-page');
    if (!record) {
      // Deleted while the page was open: it is on its way back already.
      if (detail.id === id) return;
      leaveRecordPage();
      page.replaceChildren(h('div', { class: 'card record-missing' },
        h('h1', { id: 'record-title' }, 'Record not found'),
        h('p', { class: 'muted' }, "This record isn't in your collection or on your wishlist anymore."),
        h('a', { class: 'button', href: '#collection' }, 'Go to your collection')));
      return;
    }
    const isWish = !store.get(id);
    if (entering || detail.id !== id) {
      detail.id = id;
      detail.art = 'out';
      dropCase();
      detail.creditsOpen = false;
      detail.key = undefined;
      if (!isWish) fillPressing(record);
    }
    if (detail.key !== detailsKey(record)) startDetails(record);
    const state = detail.state;
    const data = state.status === 'ready' ? state.data : null;
    const release = data && data.release;
    const groups = release ? mb.groupSides(release.media) : [];

    const glow = $('#record-glow');
    glow.hidden = false;
    $('#view-record').style.setProperty('--label', labelColor(record));
    tintWithAlbum(glow, record, (color) => $('#view-record').style.setProperty('--label', color));

    const sides = groups.filter((group) => group.side).length;
    const total = groups.length && groups.every((group) => group.length) ? groups.reduce((sum, group) => sum + group.length, 0) : null;
    const from = recordFrom();
    const focused = document.activeElement && page.contains(document.activeElement) ? document.activeElement.id : null;

    const hero = h('div', { class: 'record-hero' },
      recordArt(record),
      h('h1', { id: 'record-title', class: 'record-heading' }, record.title),
      h('button', { type: 'button', class: 'record-artist', onclick: () => openArtist(record) }, record.artist, icon('<path d="M7.5 4.5 13 10l-5.5 5.5"/>')),
      h('p', { class: 'record-facts' }, meta(record.year, record.format, sides > 1 && `${sides} sides`, total && mb.duration(total), isWish && 'On your wishlist')),
      release && release.genres.length
        ? h('ul', { class: 'genres', 'aria-label': 'Genres' }, release.genres.slice(0, 4).map((genre) => h('li', {}, genre.charAt(0).toUpperCase() + genre.slice(1))))
        : null,
      h('div', { class: 'record-buttons' },
        isWish ? null : h('button', { type: 'button', id: 'record-edit', onclick: () => openEditor(record.id) }, icon(ICONS.edit), 'Edit'),
        h('button', { type: 'button', id: 'record-discography', onclick: () => openArtist(record) }, icon(ICONS.disc), 'Discography')));

    const main = h('div', { class: 'record-main' },
      isWish && !record.ownPressing ? null : pressingCard(record, state, isWish),
      state.status === 'none'
        ? card('record-tracks', 'Tracklist', null, h('p', { class: 'muted small' }, "This record was added by hand, so it isn't linked to MusicBrainz and has no tracklist. Add the album from search to link it."))
        : tracklistCard(record, state, groups),
      creditsCard(release),
      notesCard(record, isWish),
      photosCard(record, data),
      linksLine(release),
      recordActions(record, isWish));

    page.replaceChildren(
      h('div', { class: 'record-top' },
        h('button', { type: 'button', class: 'back-button', id: 'record-back', 'aria-label': `Back to ${ROUTE_NAMES[from]}`, onclick: leaveRecord }, icon(ICONS.back), ROUTE_NAMES[from])),
      h('div', { class: 'record-layout' }, hero, main));
    page.setAttribute('aria-busy', String(state.status === 'loading'));
    if (focused && document.getElementById(focused)) document.getElementById(focused).focus();
  }

  // ---------- Pressings ----------

  // What a pressing's own text says about its vinyl, kept with the record. A CD's or a
  // cassette's text has no vinyl color in it, so it's kept as it is, like "2011 remaster".
  function pressingFacts(pressing, medium) {
    const about = meta(mb.yearOf(pressing.date), pressing.country, pressing.labels);
    const look = medium === 'vinyl' ? V.pressingVinyl(pressing) : { colors: [], pattern: null, note: pressing.disambiguation };
    return { id: pressing.id, ...look, about, label: null };
  }

  // Each release's disc photo and front cover ids, { disc, front }, so the picker, the label lookup
  // and the front cover lookup ask the archive once for each release.
  const releaseArts = new Map();
  function releaseArt(releaseId) {
    if (!releaseArts.has(releaseId)) {
      const found = mb.findReleaseArt(releaseId);
      releaseArts.set(releaseId, found);
      found.catch(() => releaseArts.delete(releaseId));
    }
    return releaseArts.get(releaseId);
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Couldn't load ${url}`));
      img.src = url;
    });
  }

  // The center label from the Cover Art Archive's photo of the disc: { image, crop, color }, each
  // null when there's no photo, or when the browser wouldn't let the page read it.
  async function readLabel(releaseId, vinylColor) {
    const image = (await releaseArt(releaseId)).disc;
    if (!image) return { image: null, crop: null, color: null };
    const pixels = pixelsOf(await loadImage(V.labelPhotoUrl(releaseId, image)));
    if (!pixels) return { image, crop: null, color: null };
    const found = V.analyzeLabelPhoto(pixels, { vinylColor });
    return { image, crop: found.crop, color: found.color };
  }

  // A loaded image's pixels, or null when the browser won't let the page read them.
  function pixelsOf(img) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    } catch (e) {
      return null;
    }
  }

  /*
   * Looks up a record's pressing in the background, when it's known and hasn't been looked up: its
   * vinyl color from MusicBrainz, then its own front cover and its label from the Cover Art Archive's
   * one list of the release's images. Only vinyl has a label to look for. Each part is kept with the
   * record once found. A pressing chosen before the app kept front covers gets its front the same way.
   * A failed lookup is tried again the next time the record shows.
   */
  const filling = new Set();
  async function fillPressing(record) {
    if (!record.releaseId || filling.has(record.id)) return;
    const medium = S.mediumOf(record);
    let pressing = V.pressingOf(record);
    if (pressing && (pressing.label || medium !== 'vinyl') && 'front' in pressing) return;
    filling.add(record.id);
    try {
      if (!pressing) {
        pressing = pressingFacts(await mb.getPressing(record.releaseId), medium);
        store.setPressing(record.id, pressing);
      }
      const { front } = await releaseArt(record.releaseId);
      pressing = { ...pressing, front };
      store.setPressing(record.id, pressing);
      if (medium !== 'vinyl') return;
      const label = pressing.label || await readLabel(record.releaseId, pressing.colors[0]);
      store.setPressing(record.id, { ...pressing, label });
    } catch (e) {
      // offline or busy: tried again later
    } finally {
      filling.delete(record.id);
    }
  }

  // ---------- Discography ----------

  // { artist: { id, name }, groups, total, truncated, releasesComplete, allGroups, fetchedAt, loading }.
  // loading is true until every release has been checked for its formats.
  let disco = null;
  let discoToken = 0;
  let discoLoad = null; // stops the requests under way for the artist on screen
  let currentMissing = [];

  // Picking another artist, or searching for one, stops the requests for the last one.
  function nextDiscoToken() {
    if (discoLoad) discoLoad.abort();
    discoLoad = null;
    return ++discoToken;
  }

  function renderDiscoArtists() {
    const select = $('#disco-artist');
    const previous = select.value;
    const artists = S.collectionArtists(store.all());
    select.replaceChildren(
      h('option', { value: '' }, artists.length ? 'Choose an artist' : 'No artists yet'),
      ...artists.map((a) => {
        const owned = ofMedium(a.records, oneMedium()).length;
        return h('option', { value: a.key }, owned ? `${a.name} (${owned})` : a.name);
      }));
    select.value = artists.some((a) => a.key === previous) ? previous : '';
    select.disabled = !artists.length;
  }

  function goToDiscography(record) {
    openDiscography(S.mediumOf(record));
    openCollectionArtist(record.artist);
  }

  function mostCommon(values) {
    const counts = new Map();
    values.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
    return [...counts].sort((a, b) => b[1] - a[1])[0][0];
  }

  // Uses the MusicBrainz id saved on the records, or looks the name up once and remembers it.
  async function openCollectionArtist(name) {
    const key = S.normArtist(name);
    renderDiscoArtists();
    const group = S.collectionArtists(store.all()).find((a) => a.key === key);
    $('#disco-artist').value = group ? key : '';

    const ids = group ? group.records.map((r) => r.artistId).filter(Boolean) : [];
    if (ids.length) {
      loadDiscography({ id: mostCommon(ids), name: group.name });
      return;
    }

    const token = nextDiscoToken();
    $('#artist-results').replaceChildren();
    $('#disco-panel').hidden = true;
    setStatus('#artist-status', `Looking up ${name} on MusicBrainz…`, 'busy');
    try {
      const found = await mb.searchArtists(name);
      if (token !== discoToken) return;
      const exact = found.filter((a) => S.normArtist(a.name) === key);
      if (exact.length === 1) {
        store.linkArtist(name, exact[0].id);
        loadDiscography(exact[0]);
        return;
      }
      if (!found.length) {
        setStatus('#artist-status', `Couldn't find ${name} on MusicBrainz. Check the spelling in your collection.`, 'error');
        return;
      }
      setStatus('#artist-status', exact.length > 1 ? `There's more than one ${name}. Which one do you mean?` : `Which artist do you mean by ${name}?`);
      renderArtistChoices(exact.length > 1 ? exact : found, name);
    } catch (e) {
      if (token === discoToken) setStatus('#artist-status', e.message, 'error');
    }
  }

  function renderArtistChoices(artists, linkName) {
    $('#artist-results').replaceChildren(...artists.map((artist) => h('li', {},
      h('button', {
        type: 'button',
        class: 'choice',
        onclick: () => {
          if (linkName) store.linkArtist(linkName, artist.id);
          loadDiscography(artist);
        },
      },
      h('span', { class: 'record-title' }, artist.name),
      h('span', { class: 'record-meta' }, meta(artist.disambiguation, artist.type, artist.country))))));
  }

  async function onArtistSearch(event) {
    event.preventDefault();
    const query = event.target.elements.q.value.trim();
    if (!query) return;
    const token = nextDiscoToken();
    $('#artist-results').replaceChildren();
    setStatus('#artist-status', 'Searching MusicBrainz…', 'busy');
    try {
      const found = await mb.searchArtists(query);
      if (token !== discoToken) return;
      setStatus('#artist-status', found.length ? 'Pick the right artist:' : 'No artists found. Check the spelling.');
      renderArtistChoices(found, null);
    } catch (e) {
      if (token === discoToken) setStatus('#artist-status', e.message, 'error');
    }
  }

  function discoStatus(doing, { loaded, total }) {
    setStatus('#artist-status', total > 100 ? `${doing}… ${loaded} of ${total}` : `${doing}…`, 'busy');
  }

  function showDiscography(data, artist, loading) {
    disco = { ...data, artist: { id: artist.id, name: artist.name }, loading };
    renderDiscography();
    $('#disco-panel').hidden = false;
    $('#disco-panel').setAttribute('aria-busy', String(loading || Boolean(discoLoad)));
  }

  // Requests for the artist on screen are under way. The panel says so, and picking another artist
  // or tapping Refresh stops them.
  function startDiscoLoad() {
    discoLoad = new AbortController();
    $('#disco-panel').setAttribute('aria-busy', 'true');
    return discoLoad.signal;
  }

  // What came in stays on screen. Refresh tries again.
  function discoLoadFailed(e) {
    discoLoad = null;
    setStatus('#artist-status', e.message, 'error');
    $('#disco-panel').setAttribute('aria-busy', 'false');
  }


  /*
   * A saved copy shows at once. Once it's a week old, or on Refresh, a new copy loads behind it and
   * takes its place when complete. Without one, the studio albums show after the first request and
   * the rest fills in as each page of releases arrives, with no "Vinyl not confirmed" until the end.
   */
  async function loadDiscography(artist, refresh) {
    const token = nextDiscoToken();
    $('#artist-results').replaceChildren();
    const saved = store.getDiscography(artist.id);
    if (saved) {
      setStatus('#artist-status', '');
      showDiscography(saved, artist, false);
      if (!refresh && !store.discographyStale(saved)) {
        loadAllGroups();
        return;
      }
    }
    const signal = startDiscoLoad();
    const update = (progress) => {
      if (token !== discoToken) return;
      if (saved) {
        discoStatus('Checking MusicBrainz for changes', progress);
        return;
      }
      showDiscography({ name: artist.name, ...progress.discography, fetchedAt: Date.now() }, artist, true);
      discoStatus(progress.step === 'groups' ? 'Loading the rest of the discography' : `Checking which releases came out on ${WORDS[oneMedium()].noun}`, progress);
    };
    if (saved) {
      setStatus('#artist-status', 'Checking MusicBrainz for changes…', 'busy');
    } else {
      $('#disco-panel').hidden = true;
      setStatus('#artist-status', `Loading the discography for ${artist.name}…`, 'busy');
    }
    let data;
    try {
      data = store.saveDiscography(artist.id, { name: artist.name, ...(await mb.getDiscography(artist.id, update, { signal })) });
    } catch (e) {
      if (token === discoToken && e.name !== 'AbortError') discoLoadFailed(e);
      return;
    }
    if (token !== discoToken) return;
    discoLoad = null;
    setStatus('#artist-status', '');
    showDiscography(data, artist, false);
    loadAllGroups();
  }

  // With Vinyl only, CD only or Cassette only off, the list also shows albums, EPs and singles that have no official release,
  // mostly bootlegs. They're fetched the first time they're needed and kept with the discography.
  async function loadAllGroups() {
    if (!disco || disco.loading || disco.allGroups || store.getPref('vinylOnly', true) || discoLoad) return;
    const token = discoToken;
    const { artist, loading, ...saved } = disco;
    const signal = startDiscoLoad();
    setStatus('#artist-status', 'Loading the rest of the discography…', 'busy');
    let whole;
    try {
      whole = await mb.addAllReleaseGroups(saved, artist.id, (progress) => token === discoToken && discoStatus('Loading the rest of the discography', progress), { signal });
    } catch (e) {
      if (token === discoToken && e.name !== 'AbortError') discoLoadFailed(e);
      return;
    }
    if (token !== discoToken) return;
    discoLoad = null;
    setStatus('#artist-status', '');
    showDiscography(store.saveDiscography(artist.id, whole), artist, false);
  }

  function enabledCategories() {
    return new Set(store.getPref('discoTypes', ['album']));
  }

  function toggleCategory(key, on) {
    const enabled = enabledCategories();
    if (on) enabled.add(key);
    else enabled.delete(key);
    store.setPref('discoTypes', [...enabled]);
    renderDiscography();
  }

  function renderDiscography() {
    if (!disco) return;
    const enabled = enabledCategories();
    const medium = oneMedium();
    const mediumOnly = store.getPref('vinylOnly', true);
    const { items, unmatched } = S.compareDiscography(disco.groups, store.all(), disco.artist, medium);

    // Records you own always count. With "Vinyl only" on, a missing one needs an LP or 12" pressing on
    // MusicBrainz, or a 45 or 10" one when those are turned on, and with "CD only" a CD, and so on. Studio albums
    // are the exception: they show even without one, marked "Vinyl not confirmed", because MusicBrainz
    // is often missing the vinyl pressings of albums that have them. Deluxe editions still need one
    // (many are digital only). A release you've confirmed, or own on the medium, counts as having one.
    // Until every release has been checked, no line says "Vinyl not confirmed".
    const small = smallRecords();
    const listed = (item) => item.listed || (small && item.small);
    const onMedium = (item) => listed(item) || store.isConfirmed(item.key);
    const studioAlbum = (item) => item.edition === 'standard' && S.categoryOf(item.group) === 'album';
    const eligible = items.filter((item) => !mediumOnly || item.records.length || onMedium(item) || studioAlbum(item));
    const countIn = (key) => eligible.filter((item) => S.categoryOf(item.group) === key).length;

    $('#disco-filters').replaceChildren(
      h('label', { class: 'toggle' },
        h('input', { type: 'checkbox', checked: mediumOnly, onchange: (e) => { store.setPref('vinylOnly', e.target.checked); renderDiscography(); loadAllGroups(); } }),
        `${WORDS[medium].name} only`),
      ...(medium === 'vinyl' ? [h('label', { class: 'toggle' },
        h('input', { type: 'checkbox', checked: small, onchange: (e) => setSmallRecords(e.target.checked) }),
        '45s and 10"')] : []),
      h('span', { class: 'toggle-divider', 'aria-hidden': 'true' }),
      ...S.CATEGORIES.filter((category) => countIn(category.key)).map((category) => h('label', { class: 'toggle' },
        h('input', { type: 'checkbox', checked: enabled.has(category.key), onchange: (e) => toggleCategory(category.key, e.target.checked) }),
        category.label,
        h('span', { class: 'toggle-count' }, countIn(category.key)))));

    // Oldest first, with a deluxe edition right after its original.
    const visible = eligible
      .filter((item) => enabled.has(S.categoryOf(item.group)))
      .sort((a, b) => compare(a.group.date || '9999', b.group.date || '9999')
        || compare(a.group.id, b.group.id)
        || (a.edition === 'deluxe') - (b.edition === 'deluxe'));
    const owned = visible.filter((item) => item.records.length);
    const missing = visible.filter((item) => !item.records.length);
    currentMissing = missing;

    let progress = `You have ${owned.length} of ${visible.length}`;
    if (!visible.length) {
      if (disco.loading) progress = 'Loading…';
      else if (!disco.groups.length) progress = 'MusicBrainz lists no releases for this artist yet.';
      else if (mediumOnly && !eligible.length) progress = `MusicBrainz lists no ${medium === 'vinyl' ? 'vinyl releases' : `${WORDS[medium].item}s`} for this artist. Turn off ${WORDS[medium].name} only to see everything.`;
      else progress = 'Nothing of these types. Turn on another type below.';
    }
    $('#disco-name').textContent = disco.artist.name;
    $('#disco-progress-text').textContent = progress;
    $('#disco-bar').style.width = visible.length ? `${(owned.length / visible.length) * 100}%` : '0';
    $('#disco-updated').textContent = meta(
      !disco.loading && `Updated ${ago(disco.fetchedAt)}`,
      disco.truncated && `Showing the first ${disco.groups.length} of ${disco.total} releases`,
      disco.releasesComplete === false && 'This artist has a huge number of releases, so a few may be missed');

    const itemCover = (item) => cover(withOwnCover({ releaseGroupId: item.group.id, artist: disco.artist.name, title: item.title }, item.records[0]), 'sm');

    $('#missing-heading').textContent = `Missing (${missing.length})`;
    $('#disco-copy').hidden = !missing.length;
    $('#disco-missing').replaceChildren(...missing.map((item) => {
      const input = itemInput(item);
      const wish = store.findWish(input);
      return h('li', { class: 'result' },
        itemCover(item),
        h('div', { class: 'result-text' },
          h('span', { class: 'record-title' }, item.title),
          h('span', { class: 'record-meta' }, meta(mb.yearOf(item.date), typeLabel(item.group))),
          listed(item) || disco.loading ? null : confirmNote(item.key, item.title, medium, item.small ? 'Only on 45 or 10"' : undefined)),
        h('div', { class: 'actions' },
          wish
            ? h('button', { type: 'button', class: 'small wished', onclick: () => unwishWithUndo(wish) }, 'Wishlisted')
            : h('button', { type: 'button', class: 'small', onclick: () => wishWithUndo(input) }, 'Wishlist'),
          h('button', { type: 'button', class: 'small', onclick: () => addWithUndo({ ...input, format: addFormat(medium) }) }, 'Got it')));
    }));
    const missingEmpty = $('#disco-missing-empty');
    missingEmpty.hidden = missing.length > 0 || !visible.length;
    missingEmpty.textContent = 'You have every one of these.';

    $('#owned-heading').textContent = `On your shelf (${owned.length})`;
    $('#disco-owned-card').hidden = !owned.length;
    $('#disco-owned').replaceChildren(...owned.map((item) => h('li', { class: 'result' },
      itemCover(item),
      h('div', { class: 'result-text' },
        h('span', { class: 'record-title' }, item.title),
        h('span', { class: 'record-meta' }, meta(mb.yearOf(item.date), typeLabel(item.group), `You have: ${item.records.map((r) => r.format).join(', ')}`))))));

    $('#disco-unmatched-card').hidden = !unmatched.length;
    $('#disco-unmatched').replaceChildren(...unmatched.map((r) => recordRow(r, false, openEditor)));
  }

  // A discography line as a record. The deluxe title ("... (Deluxe Edition)") is what files it
  // under the deluxe line.
  function itemInput(item) {
    return {
      artist: disco.artist.name,
      artistId: disco.artist.id,
      title: item.title,
      year: mb.yearOf(item.date),
      releaseGroupId: item.group.id,
      format: S.FORMATS[oneMedium()][0],
    };
  }

  async function copyText(text, done) {
    try {
      await navigator.clipboard.writeText(text);
      toast(done);
    } catch (e) {
      toast("Couldn't copy. Your browser blocked the clipboard.");
    }
  }

  function copyMissing() {
    const lines = currentMissing.map((item) => {
      const year = mb.yearOf(item.date);
      return `${disco.artist.name} - ${item.title}${year ? ` (${year})` : ''}`;
    });
    return copyText(lines.join('\n'), `Copied ${plural(lines.length, 'title')}`);
  }

  // ---------- Stats ----------

  /*
   * The collection drawn as a colored record: one wedge per genre, artist or decade, from the label
   * to the rim, with grooves pressed over them. With only CDs it's a silver disc instead, with the
   * wedges printed on it. The list beside it says the same in words, so no group is told apart by
   * color alone. Tapping a wedge or its row selects it; tapping it again clears.
   */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const CHART_SIZE = 320;
  const CHART_RIM = CHART_SIZE / 2 - 6;
  const CHART_LABEL = CHART_RIM * 0.36;
  const SLICE_GAP = 0.012; // radians of bare vinyl between two wedges
  const SLICE_OUT = 7; // how far a selected wedge moves out from the middle
  const CHART_TEXT = 94; // the widest the small line in the middle can be and stay inside the label
  const STATS_MISSING = { genre: 'no genre', decade: 'no year' };

  let statsSelected = null; // the key of the selected group, '' for the folded one, null for none
  let statsHovered = null;
  let statsMissingOpen = false;
  let statsGroups = [];
  let statsWord = 'record'; // what the chart counts
  const statsBy = () => {
    const by = store.getPref('statsBy', 'genre');
    return Alexandria.stats.VIEWS.includes(by) ? by : 'genre';
  };

  function svg(tag, attrs, ...children) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value == null || value === false) continue;
      if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
      else el.setAttribute(key, value === true ? '' : value);
    }
    el.append(...children.flat().filter((child) => child != null && child !== false));
    return el;
  }

  // A ring segment around the middle of the chart, from angle a0 to a1 (radians, clockwise from the top).
  function sector(r0, r1, a0, a1) {
    const c = CHART_SIZE / 2;
    const at = (r, a) => `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`;
    const big = a1 - a0 > Math.PI ? 1 : 0;
    return `M${at(r1, a0)}A${r1} ${r1} 0 ${big} 1 ${at(r1, a1)}L${at(r0, a1)}A${r0} ${r0} 0 ${big} 0 ${at(r0, a0)}Z`;
  }

  // Each group's color, as a CSS variable: the top six in order, and grey for the rest.
  const sliceColor = (group, index) => (group.other ? 'var(--chart-other)' : `var(--chart-${index + 1})`);

  const percentWords = (group) => (Alexandria.stats.percentText(group) === '<1%' ? 'less than 1 percent' : `${group.percent} percent`);
  const groupLabel = (group) => `${group.name}, ${plural(group.count, statsWord)}, ${percentWords(group)}`;
  // What the label in the middle calls a group: short enough to fit.
  function centerName(group, by) {
    const name = group.other && by === 'artist' ? 'Everyone else' : group.name;
    return name.length > 14 ? `${name.slice(0, 13).trim()}…` : name;
  }

  function statsChart(result, cd) {
    const c = CHART_SIZE / 2;
    // A CD's print leaves its silver showing at the rim and around the middle.
    const [inner, outer] = cd ? [CHART_LABEL + 5, CHART_RIM - 7] : [CHART_LABEL, CHART_RIM];
    let angle = 0;
    const wedges = result.groups.map((group, index) => {
      const span = group.share * 2 * Math.PI;
      const [a0, a1] = [angle + SLICE_GAP, angle + span - SLICE_GAP];
      const middle = angle + span / 2;
      angle += span;
      const out = `translate(${(SLICE_OUT * Math.sin(middle)).toFixed(2)}px, ${(-SLICE_OUT * Math.cos(middle)).toFixed(2)}px)`;
      return svg('path', {
        class: 'slice',
        d: sector(inner, outer, a0, Math.max(a0 + 0.002, a1)),
        style: `--slice: ${sliceColor(group, index)}; --out: ${out}`,
        'data-key': group.key,
        tabindex: '0',
        role: 'button',
        'aria-label': groupLabel(group),
        onclick: () => selectGroup(group.key),
        onkeydown: (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          selectGroup(group.key);
        },
        onpointerenter: (e) => hoverGroup(e, group.key),
        onpointerleave: (e) => hoverGroup(e, null),
      });
    });
    const label = svg('g', { class: 'chart-label', 'aria-hidden': 'true' },
      svg('circle', { cx: c, cy: c, r: CHART_LABEL - 2 }),
      svg('text', { class: 'chart-big', x: c, y: c - 2, 'text-anchor': 'middle' }),
      svg('text', { class: 'chart-small', x: c, y: c + CHART_SIZE * 0.06, 'text-anchor': 'middle' }),
      cd ? null : svg('circle', { class: 'chart-hole', cx: c, cy: c + CHART_SIZE * 0.095, r: 2.2 }));
    const box = { viewBox: `0 0 ${CHART_SIZE} ${CHART_SIZE}`, role: 'group', 'aria-label': `Your ${statsWord}s by ${result.view}` };
    if (cd) {
      return h('div', { class: 'stats-cd' },
        svg('svg', { class: 'stats-chart', ...box }, svg('g', { class: 'slices' }, wedges), label),
        h('div', { class: 'stats-cd-light', 'aria-hidden': 'true' }));
    }
    const grooves = [];
    for (let r = CHART_LABEL + 6; r < CHART_RIM - 3; r += 4.2) grooves.push(svg('circle', { cx: c, cy: c, r: r.toFixed(1) }));
    return svg('svg', { class: 'stats-chart', ...box },
      svg('defs', {}, svg('linearGradient', { id: 'stats-sheen', x1: '0', y1: '0', x2: '1', y2: '1' },
        svg('stop', { offset: '0', 'stop-color': '#fff', 'stop-opacity': '0' }),
        svg('stop', { offset: '.5', 'stop-color': '#fff', 'stop-opacity': '.03' }),
        svg('stop', { offset: '1', 'stop-color': '#fff', 'stop-opacity': '0' }))),
      svg('circle', { class: 'chart-vinyl', cx: c, cy: c, r: CHART_RIM }),
      svg('g', { class: 'slices' }, wedges),
      svg('g', { class: 'chart-grooves', 'aria-hidden': 'true' }, grooves),
      svg('g', { class: 'chart-sheen', 'aria-hidden': 'true' },
        svg('path', { d: sector(CHART_LABEL, CHART_RIM, -1.1, -0.35) }),
        svg('path', { d: sector(CHART_LABEL, CHART_RIM, 2.05, 2.8) })),
      label);
  }

  function statsRow(group, index) {
    const percent = Alexandria.stats.percentText(group);
    return h('li', { style: `--slice: ${sliceColor(group, index)}` },
      h('button', {
        type: 'button',
        class: 'stats-row',
        'data-key': group.key,
        'aria-label': groupLabel(group),
        onclick: () => selectGroup(group.key),
        onpointerenter: (e) => hoverGroup(e, group.key),
        onpointerleave: (e) => hoverGroup(e, null),
      },
      h('span', { class: 'stats-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'stats-name' }, group.name, ' ', h('span', { class: 'muted' }, `· ${group.count}`)),
      h('span', { class: 'stats-percent' }, percent),
      h('span', { class: 'stats-bar', 'aria-hidden': 'true' }, h('i', { style: `width: ${Math.max(group.share * 100, 0.5)}%` }))));
  }

  // The records a view leaves out for having no genre or no year, under a quiet line that opens them.
  function statsMissing(result) {
    const missing = result.missing;
    if (!missing.length || !STATS_MISSING[result.view]) return null;
    const what = STATS_MISSING[result.view];
    const line = `${countOf(missing)} ${missing.length === 1 ? 'has' : 'have'} ${what} yet`;
    const list = [...missing].sort(SORTS.artist);
    return h('div', { class: 'stats-missing' },
      h('button', {
        type: 'button',
        class: 'link small',
        id: 'stats-missing-btn',
        'aria-expanded': String(statsMissingOpen),
        'aria-controls': 'stats-missing-list',
        onclick: () => {
          statsMissingOpen = !statsMissingOpen;
          renderStats();
          $('#stats-missing-btn').focus();
        },
      }, line),
      h('ul', { class: 'records compact', id: 'stats-missing-list', hidden: !statsMissingOpen }, list.map((r) => recordRow(r, true, openEditor))));
  }

  function renderStats() {
    const records = shown(store.all());
    const by = statsBy();
    statsWord = wordFor(records);
    for (const button of document.querySelectorAll('#stats-switch button')) button.setAttribute('aria-pressed', String(button.dataset.by === by));
    $('#stats-switch').hidden = !records.length;
    const body = $('#stats-body');
    // Keep the keyboard on the same wedge or row when the collection changes underneath it.
    const focused = document.activeElement && body.contains(document.activeElement) && document.activeElement.dataset.key != null
      ? { key: document.activeElement.dataset.key, row: document.activeElement.classList.contains('stats-row') } : null;
    if (!records.length) {
      statsGroups = [];
      body.replaceChildren(h('div', { class: 'empty' },
        h('h2', {}, 'Nothing to count yet'),
        h('p', { class: 'muted' }, `Add ${statsWord}s to your collection and they show up here.`),
        h('a', { class: 'button primary', href: '#add' }, `Add a ${statsWord}`)));
      return;
    }
    const result = Alexandria.stats.group(records, by);
    statsGroups = result.groups;
    if (!result.groups.some((g) => g.key === statsSelected)) statsSelected = null;
    if (!result.groups.some((g) => g.key === statsHovered)) statsHovered = null;
    const totals = Alexandria.stats.totals(records);
    const fact = (n, word) => h('div', { class: 'stats-fact' }, h('b', {}, n), h('span', {}, word));
    const chart = result.counted
      ? h('div', { class: 'stats-chart-wrap' }, statsChart(result, chosen === 'cd'))
      : h('p', { class: 'muted center stats-none' }, `None of your ${statsWord}s has a ${by === 'genre' ? 'genre' : 'year'} yet.`);
    body.replaceChildren(h('div', { class: 'stats-layout' },
      h('div', { class: 'card stats-chart-card' },
        chart,
        mediaOf(records).length > 1 ? h('p', { class: 'stats-split' }, countEach(records)) : null,
        result.counted ? h('p', { class: 'stats-tip muted small', id: 'stats-tip', 'aria-live': 'polite' }) : null),
      h('div', { class: 'stats-side' },
        h('div', { class: 'card stats-list-card' },
          result.counted ? h('ul', { class: 'stats-list', 'aria-label': `Your ${statsWord}s by ${by}` }, result.groups.map((g, i) => statsRow(g, i))) : null,
          statsMissing(result)),
        h('div', { class: 'stats-facts' },
          fact(totals.records, totals.records === 1 ? statsWord : `${statsWord}s`),
          fact(totals.artists, totals.artists === 1 ? 'artist' : 'artists'),
          fact(totals.genres, totals.genres === 1 ? 'genre' : 'genres')))));
    paintStats();
    if (focused) {
      const again = [...body.querySelectorAll(focused.row ? '.stats-row' : '.slice')].find((el) => el.dataset.key === focused.key);
      if (again) again.focus();
    }
  }

  // Shows the selected group, or the one under the mouse: its wedge out, the others dimmed, its row
  // highlighted, and its share in the middle of the record.
  function paintStats() {
    const shown = statsHovered ?? statsSelected;
    const group = statsGroups.find((g) => g.key === shown);
    const body = $('#stats-body');
    for (const el of body.querySelectorAll('.slice, .stats-row')) {
      const on = group && el.dataset.key === group.key;
      el.classList.toggle('on', Boolean(on));
      el.classList.toggle('dim', Boolean(group && !on));
      el.setAttribute('aria-pressed', String(el.dataset.key === statsSelected));
    }
    const big = body.querySelector('.chart-big');
    if (!big) return;
    const counted = statsGroups.reduce((sum, g) => sum + g.count, 0);
    big.textContent = group ? Alexandria.stats.percentText(group) : counted;
    const small = body.querySelector('.chart-small');
    small.textContent = group ? `${centerName(group, statsBy())} · ${group.count}` : counted === 1 ? statsWord : `${statsWord}s`;
    small.style.fontSize = '';
    const width = small.getComputedTextLength();
    if (width > CHART_TEXT) small.style.fontSize = `${(parseFloat(getComputedStyle(small).fontSize) * CHART_TEXT / width).toFixed(2)}px`;
    const selected = statsGroups.find((g) => g.key === statsSelected);
    $('#stats-tip').textContent = selected ? `${selected.name} is selected. Tap it again to clear` : `Tap a slice or a row to see it on the ${chosen === 'cd' ? 'disc' : 'record'}`;
  }

  function selectGroup(key) {
    statsSelected = statsSelected === key ? null : key;
    statsHovered = null;
    paintStats();
  }

  // Pointing at a wedge or row with a mouse shows it the way selecting it would, until the mouse leaves.
  function hoverGroup(event, key) {
    if (event.pointerType !== 'mouse') return;
    statsHovered = key;
    paintStats();
  }

  function setStatsBy(by) {
    if (by === statsBy()) return;
    store.setPref('statsBy', by);
    statsSelected = null;
    statsHovered = null;
    statsMissingOpen = false;
    renderStats();
  }

  // ---------- Backup ----------

  function exportBackup() {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const link = h('a', { href: URL.createObjectURL(blob), download: `alexandria-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  // ---------- Sync between devices ----------

  // Browser tests give the page a fake sync service in Alexandria.syncService. Otherwise sync runs on Firebase
  // once js/sync-config.js is filled in, and its line in the menu stays hidden until then. Sync runs on
  // its own when the page opens, comes back into view or comes back online, and after changes.
  const sync = Alexandria.sync.startSync(store, { config: Alexandria.syncConfig, service: Alexandria.syncService, auto: Alexandria.sync.browserEnvironment(window) });

  const SYNC_PROBLEMS = {
    notAllowed: () => "Firebase didn't allow that. If you run this site, check that its access rules are published with your account id.",
    quotaReached: () => "This site has used up today's free Firebase reads. Sync works again tomorrow.",
    tooBig: () => 'Your collection is too big to sync. The limit is about 14,000 records.',
    offline: () => "Couldn't reach the sync service. Check your connection and try again.",
    domainNotAuthorized: () => "Firebase doesn't allow sign-in from this site's address yet. Add it to the authorized domains in the Firebase console.",
    googleSignInOff: () => "Google sign-in isn't turned on in the Firebase console yet.",
    popupBlocked: () => 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.',
    shareTooBig: () => 'These lists are too big for one link. Try sharing only one of them.',
    failed: (message) => `Sync didn't work. ${message}`.trim(),
  };

  const SYNC_BUSY = {
    starting: 'starting',
    signingIn: 'signing in',
    checking: 'checking access',
    syncing: 'syncing',
    requesting: 'asking for access',
    withdrawing: 'taking back the request',
    deciding: 'saving',
    switching: 'saving',
  };

  function syncedWhen(time) {
    if (!time) return 'not synced on this device yet';
    const minutes = Math.floor((Date.now() - Date.parse(time)) / 60000);
    if (minutes < 1) return 'synced just now';
    if (minutes < 60) return `synced ${plural(minutes, 'minute')} ago`;
    if (minutes < 24 * 60) return `synced ${plural(Math.floor(minutes / 60), 'hour')} ago`;
    return `synced on ${new Date(time).toLocaleDateString()}`;
  }

  const sentence = (words) => `${words[0].toUpperCase()}${words.slice(1)}.`;
  const waitingPeople = (people) => people.filter((person) => person.status === 'pending');

  // What the menu's button and its Sync line show without opening it: the tone of its dot, the words of its name, and for
  // the owner the number of requests waiting.
  function syncGlance({ phase, access, people, problem, syncedAt, offline, waiting, paused }) {
    if (phase === 'unavailable') return { tone: 'problem', words: "couldn't start" };
    if (SYNC_BUSY[phase]) return { tone: 'busy', words: SYNC_BUSY[phase] };
    if (paused && (access === 'owner' || access === 'approved')) {
      const count = waitingPeople(people).length;
      const words = `${access === 'owner' ? 'paused for everyone' : 'paused by the owner'}${waiting ? ', changes will sync when it resumes' : ''}`;
      return { tone: 'paused', words: count ? `${words}, ${plural(count, 'request')} waiting` : words, count };
    }
    if (offline && phase !== 'signedOut' && access !== 'none' && access !== 'denied') {
      return { tone: 'off', words: waiting ? 'offline, changes will sync when back online' : 'offline' };
    }
    if (problem) return { tone: 'problem', words: 'something went wrong' };
    if (phase === 'signedOut') return { tone: 'off', words: 'signed out' };
    if (access === 'none') return { tone: 'off', words: 'no access yet' };
    if (access === 'pending') return { tone: 'waiting', words: 'waiting for approval' };
    if (access === 'denied') return { tone: 'off', words: 'no access' };
    const count = waitingPeople(people).length;
    const words = waiting ? 'changes waiting to sync' : syncedWhen(syncedAt);
    return { tone: waiting ? 'waiting' : 'ok', words: count ? `${words}, ${plural(count, 'request')} waiting` : words, count };
  }

  // The id of the person whose denial or removal waits for a second tap. Neither can be undone in the
  // app, since the rules don't let a denied person back in.
  let confirmingSync = null;

  function personRow(person) {
    const name = person.name || person.email;
    const who = h('div', { class: 'sync-person-who' }, h('strong', {}, name), person.name ? h('span', { class: 'muted small' }, person.email) : null);
    const busy = sync.state.phase !== 'idle';
    const decide = (status) => {
      confirmingSync = null;
      sync.decide(person.id, status);
    };
    const confirm = (id) => {
      confirmingSync = id;
      renderSync();
    };
    const removing = person.status === 'approved';
    let actions;
    if (confirmingSync === person.id) {
      actions = [
        h('span', { class: 'small' }, removing ? `Remove ${name}? They can't ask again.` : `Deny ${name}? They can't ask again.`),
        h('button', { type: 'button', class: 'small danger', 'data-confirm': person.id, disabled: busy, onclick: () => decide('denied') }, removing ? 'Remove access' : 'Deny'),
        h('button', { type: 'button', class: 'small link', onclick: () => confirm(null) }, 'Cancel'),
      ];
    } else if (person.status === 'pending') {
      actions = [
        h('button', { type: 'button', class: 'small primary', 'data-approve': person.id, disabled: busy, onclick: () => decide('approved') }, 'Approve'),
        h('button', { type: 'button', class: 'small', 'data-deny': person.id, disabled: busy, onclick: () => confirm(person.id) }, 'Deny'),
      ];
    } else {
      actions = [h('button', { type: 'button', class: 'small link danger', 'data-remove': person.id, disabled: busy, onclick: () => confirm(person.id) }, 'Remove access')];
    }
    return h('li', { class: 'sync-person', 'data-person': person.id }, who, h('div', { class: 'sync-person-actions' }, actions));
  }

  // The owner's list: requests waiting, then the people who sync now.
  function peopleSections(people) {
    const byTime = (a, b) => compare(a.requestedAt || '', b.requestedAt || '');
    const waiting = waitingPeople(people).sort(byTime);
    const approved = people.filter((person) => person.status === 'approved').sort((a, b) => compare(a.name || a.email, b.name || b.email));
    return h('div', { id: 'sync-people' },
      h('h3', {}, 'Requests'),
      waiting.length ? h('ul', { class: 'sync-people', id: 'sync-requests' }, waiting.map(personRow)) : h('p', { class: 'muted small' }, 'No requests waiting.'),
      h('h3', {}, 'People who sync'),
      approved.length ? h('ul', { class: 'sync-people', id: 'sync-approved' }, approved.map(personRow)) : h('p', { class: 'muted small' }, 'Nobody else syncs yet.'));
  }

  // The site owner needs their own id once, for the rules. Collapsed, since nobody else needs it.
  const setupHelp = (user) => h('details', { class: 'small sync-account' },
    h('summary', {}, 'Setting up this site?'),
    h('p', { class: 'muted' }, "If you run this site's Firebase project, put this account id in its access rules. Anyone else can skip this."),
    h('code', { id: 'sync-account-id' }, user.id), ' ',
    h('button', { type: 'button', class: 'link small', onclick: () => copyText(user.id, 'Copied the account id') }, 'Copy'));

  // What the dialog shows a signed-in account, by its access.
  const SYNC_VIEWS = {
    unknown: ({ phase, user }) => [phase === 'checking' ? h('p', { class: 'muted small' }, 'Checking your access…') : null, setupHelp(user)],
    none: ({ user }, busy) => [
      h('p', {}, "This site's owner decides who can sync. Ask, and you'll sync once they approve."),
      h('button', { type: 'button', class: 'primary', id: 'sync-request', disabled: busy, onclick: () => sync.requestAccess() }, 'Request access'),
      h('p', { class: 'muted small', id: 'sync-privacy' }, "Asking shares your name and email with the site's owner, and your collection is kept in their Firebase project."),
      setupHelp(user),
    ],
    pending: (state, busy) => [
      h('p', { id: 'sync-status' }, "You asked for access. You're waiting for the site's owner to approve it."),
      h('div', { class: 'sync-actions' },
        h('button', { type: 'button', id: 'sync-check', disabled: busy, onclick: () => sync.syncNow() }, 'Check again'),
        h('button', { type: 'button', class: 'link', id: 'sync-withdraw', disabled: busy, onclick: () => sync.withdrawAccess() }, 'Withdraw request')),
    ],
    denied: () => [h('p', { id: 'sync-status' }, "You don't have access to sync on this site. The records on this device stay here.")],
    approved: (state, busy) => syncControls(state, busy),
    owner: (state, busy) => [...syncControls(state, busy), pauseSwitch(state, busy), peopleSections(state.people)],
  };

  // While the owner has paused sync, the dialog says so in place of when it last synced.
  function pausedNotice({ access, pausedAt, pauseMessage }) {
    const since = pausedAt ? ` Paused on ${new Date(pausedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.` : '';
    return [
      h('p', { id: 'sync-status', class: 'sync-paused' }, access === 'owner'
        ? 'Sync is paused for everyone, you included. Your records are saved on this device and will sync when you resume it.'
        : 'Sync is paused by the owner. Your records are saved on this device and will sync when it resumes.'),
      pauseMessage ? h('p', { id: 'sync-pause-message' }, pauseMessage) : null,
      h('p', { class: 'muted small', id: 'sync-auto' }, `Nothing syncs until then, and the app picks it up on its own.${since}`),
    ];
  }

  // Only the owner sees this. The app knows the owner as the one account the rules let list every
  // access record, so no account id is needed here.
  function pauseSwitch({ paused }, busy) {
    return h('div', { class: 'sync-pause' },
      h('label', { class: 'sync-switch' },
        h('input', { type: 'checkbox', role: 'switch', id: 'sync-pause', checked: paused, disabled: busy, onchange: (event) => sync.setPaused(event.target.checked) }),
        h('span', {}, 'Pause sync for everyone')),
      h('p', { class: 'muted small' }, 'While paused, nobody syncs, you included. Records stay on each device and sync when you turn this off.'));
  }

  // `live` is on while the page listens for changes from other devices, so the line says only that.
  function syncControls(state, busy) {
    const { phase, syncedAt, live, paused } = state;
    if (paused) {
      return [...pausedNotice(state), h('div', { class: 'sync-actions' }, h('button', { type: 'button', id: 'sync-now', disabled: busy, onclick: () => sync.syncNow() }, 'Check again'))];
    }
    return [
      h('p', { id: 'sync-status' }, phase === 'syncing' ? 'Syncing…' : sentence(syncedWhen(syncedAt))),
      h('p', { class: 'muted small', id: 'sync-auto' }, live
        ? 'This device syncs on its own while the app is open. Changes from your other devices show up here within seconds.'
        : 'This device syncs on its own while the app is open.'),
      h('div', { class: 'sync-actions' }, h('button', { type: 'button', class: 'primary', id: 'sync-now', disabled: busy, onclick: () => sync.syncNow() }, 'Sync now')),
    ];
  }

  function syncBody(state) {
    const { phase, user, access, problem } = state;
    const busy = Boolean(SYNC_BUSY[phase]);
    const parts = [];
    if (phase === 'starting') {
      parts.push(h('p', { class: 'muted small' }, 'Sync is starting…'));
    } else if (phase === 'unavailable') {
      parts.push(h('p', { class: 'muted small' }, "Sync couldn't start. Check your connection and reload the page."));
    } else if (!user) {
      parts.push(
        h('p', {}, 'Sign in with Google on each device to keep one collection on all of them.'),
        h('button', { type: 'button', class: 'primary', id: 'sync-sign-in', disabled: busy, onclick: () => sync.signIn() }, phase === 'signingIn' ? 'Signing in…' : 'Sign in with Google'));
    } else {
      parts.push(h('p', { class: 'muted small sync-who' }, `Signed in as ${user.email || 'your Google account'}.`), ...SYNC_VIEWS[access || 'unknown'](state, busy));
    }
    if (problem) parts.push(h('p', { class: 'small danger', id: 'sync-problem', role: 'alert' }, SYNC_PROBLEMS[problem.kind](problem.message)));
    // replaceChildren writes a null out as text, so leave out the views' empty slots the way h() does.
    return parts.filter((part) => part != null);
  }

  // The menu's button and its Sync line and, when it's open, the dialog. Focus stays on the control it was on, since
  // every change draws the dialog's body again.
  function renderSync() {
    const state = sync.state;
    const button = $('#sync-button');
    const dialog = $('#sync-dialog');
    const menu = $('#menu-button');
    button.hidden = state.phase === 'off';
    $('#menu-dialog hr').hidden = button.hidden;
    if (button.hidden) {
      if (dialog.open) dialog.close();
      return;
    }
    const glance = syncGlance(state);
    menu.dataset.tone = glance.tone;
    menu.setAttribute('aria-label', `Menu. Sync: ${glance.words}`);
    menu.title = sentence(`Sync: ${glance.words}`);
    button.dataset.tone = glance.tone;
    button.setAttribute('aria-label', `Sync: ${glance.words}`);
    $('#sync-glance').textContent = glance.count ? `${plural(glance.count, 'request')} waiting` : sentence(glance.words).slice(0, -1);
    $('#sync-count').hidden = !glance.count;
    $('#sync-count').textContent = glance.count || '';
    const focused = dialog.contains(document.activeElement) && document.activeElement.id;
    $('#sync-body').replaceChildren(...syncBody(state));
    $('#sync-footer').replaceChildren(state.user ? h('button', { type: 'button', class: 'link', id: 'sync-sign-out', disabled: Boolean(SYNC_BUSY[state.phase]), onclick: () => sync.signOut() }, 'Sign out') : '');
    if (focused && document.getElementById(focused)) document.getElementById(focused).focus();
  }

  function openSync() {
    confirmingSync = null;
    renderSync();
    $('#sync-dialog').showModal();
  }

  // ---------- Sharing ----------

  const sharing = Alexandria.share.startSharing(store, sync);
  const SHARE_LISTS = Alexandria.share.LISTS;
  const shareSwitch = (list) => $(`#share-${list}`);
  const shareUrl = (id) => `${location.origin}${location.pathname}#shared/${id}`;

  // Which of the two steps that stop the link working waits for a second tap: 'renew', 'stop' or null.
  let confirmingShare = null;

  // Why the link can't be made yet, as the dialog's text and the button that helps, or null when it can.
  function shareBlocked() {
    const { phase, user, access } = sync.state;
    if (phase === 'starting') return { text: 'Starting…' };
    if (phase === 'unavailable') return { text: "Sharing couldn't start. Check your connection and reload the page." };
    if (!user) return { text: 'Sign in to make a private link to your wishlist or collection.', label: 'Sign in with Google', run: () => sync.signIn() };
    if (access === null) return phase === 'idle' ? { text: "Couldn't check your access.", label: 'Try again', run: () => sync.syncNow() } : { text: 'Checking your access…' };
    if (access !== 'owner' && access !== 'approved') {
      return { text: "To share, you need this site's owner to let you sync first.", label: 'Open sync', run: () => {
        $('#share-dialog').close();
        openSync();
      } };
    }
    if (sharing.state.status === 'off') {
      return { text: access === 'owner'
        ? 'Sharing needs new access rules in Firebase. "Turn on sharing" in docs/firebase-setup.md has the steps. Then try again.'
        : "Sharing isn't turned on for this site yet.",
      label: 'Try again', run: () => sharing.check() };
    }
    if (sharing.state.status === 'unknown') return sharing.state.problem ? { text: "Couldn't check for your link.", label: 'Try again', run: () => sharing.check() } : { text: 'Looking for your link…' };
    return null;
  }

  function shareActions(share, busy) {
    const button = (text, className, id, onclick) => h('button', { type: 'button', class: className, id, disabled: busy, onclick }, text);
    const confirm = (step) => {
      confirmingShare = step;
      renderShare();
    };
    if (confirmingShare) {
      const renewing = confirmingShare === 'renew';
      const go = () => {
        const step = confirmingShare;
        confirmingShare = null;
        sharing[step]();
      };
      return [
        h('span', { class: 'small' }, renewing ? 'The link you have sent stops working. Make a new one?' : 'The link stops working for everyone. Stop sharing?'),
        button(renewing ? 'Make a new link' : 'Stop sharing', 'small danger', 'share-confirm', go),
        button('Cancel', 'small link', 'share-cancel', () => confirm(null)),
      ];
    }
    return [
      h('a', { class: 'button small', id: 'share-open', href: `#shared/${share.id}`, onclick: () => $('#share-dialog').close() }, 'See what they see'),
      button('New link', 'small link', 'share-renew', () => confirm('renew')),
      button('Stop sharing', 'small link danger', 'share-stop', () => confirm('stop')),
    ];
  }

  // The dialog's fields stay in the page and only change here, so a sync while you type loses nothing.
  function renderShare() {
    $('#share-btn').hidden = sync.state.phase === 'off';
    const dialog = $('#share-dialog');
    if (!dialog.open) return;
    const blocked = shareBlocked();
    const { share, busy, problem } = sharing.state;
    const shownProblem = blocked && !sync.state.user ? sync.state.problem : problem;
    $('#share-problem').hidden = !shownProblem;
    $('#share-problem').textContent = shownProblem ? SYNC_PROBLEMS[shownProblem.kind](shownProblem.message) : '';
    $('#share-controls').hidden = Boolean(blocked);
    $('#share-connect').hidden = !(blocked && blocked.label);
    if (blocked) {
      $('#share-text').textContent = blocked.text;
      $('#share-connect').textContent = blocked.label || '';
      $('#share-connect').onclick = blocked.run || null;
      return;
    }
    $('#share-text').textContent = !share ? 'Make a private link to send to family and friends.'
      : sync.state.paused ? "Your link is on. Sync is paused, so it won't show new changes until sync resumes."
        : 'Your link is on. It shows changes after each sync.';
    $('#share-link-row').hidden = !share;
    $('#share-make').hidden = Boolean(share);
    $('#share-make').disabled = busy || !SHARE_LISTS.some((list) => shareSwitch(list).checked);
    $('#share-actions').hidden = !share;
    for (const list of SHARE_LISTS) {
      const input = shareSwitch(list);
      if (share && !busy) input.checked = share[list];
      // The last list on is turned off with Stop sharing.
      input.disabled = busy || Boolean(share && share[list] && !SHARE_LISTS.some((other) => other !== list && share[other]));
    }
    if (!share) return;
    $('#share-link').value = shareUrl(share.id);
    $('#share-send').textContent = navigator.share ? 'Send link' : 'Copy link';
    if (document.activeElement !== $('#share-name') && !busy) $('#share-name').value = share.name;
    const focused = $('#share-actions').contains(document.activeElement);
    $('#share-actions').replaceChildren(...shareActions(share, busy));
    if (focused) $('#share-actions').querySelector('button, a').focus();
  }

  function openShare() {
    confirmingShare = null;
    $('#share-dialog').showModal();
    renderShare();
    sharing.check();
  }

  async function sendShareLink() {
    const { share } = sharing.state;
    const url = shareUrl(share.id);
    if (!navigator.share) {
      copyText(url, 'Copied your link');
      return;
    }
    try {
      await navigator.share({ title: sharedTitle(share.name, SHARE_LISTS.filter((list) => share[list])), url });
    } catch (e) {
      if (e.name !== 'AbortError') copyText(url, 'Copied your link'); // closing the share menu isn't a problem
    }
  }

  // Enter in the name box submits too. With a link already made, leaving the box saves the name.
  function onShareSubmit(event) {
    if (event.submitter === $('#share-close')) return;
    event.preventDefault();
    if (sharing.state.share || $('#share-make').disabled) return;
    sharing.start({ name: $('#share-name').value, wishlist: shareSwitch('wishlist').checked, collection: shareSwitch('collection').checked });
  }

  function onShareChange(patch) {
    if (sharing.state.share) sharing.change(patch);
    else renderShare();
  }

  // ---- The page a link opens ----

  // The link on screen: { id, status, name, updatedAt, lists, list, medium }, where status is loading,
  // ready, gone, off or failed, lists has the records of each list it shows, list is the one picked, and
  // medium the format picked.
  let shared = null;

  const SHARED_STATUS = {
    loading: 'Loading…',
    gone: "This link doesn't work. It may have been turned off or replaced, so ask for a new one.",
    off: 'Sharing is turned off on this site.',
    failed: "Couldn't load this list. Check your connection and try again.",
  };

  // "Ana's wishlist", or "Shared wishlist" when no name was given.
  const sharedTitle = (name, lists) => `${name ? `${name}'s` : 'Shared'} ${lists.length > 1 ? 'records' : lists[0] || 'list'}`;

  async function openShared() {
    const id = location.hash.slice('#shared/'.length);
    if (shared && shared.id === id && shared.status === 'ready') {
      renderShared();
      return;
    }
    const mine = { id, status: 'loading', name: '', updatedAt: null, lists: {}, list: null, medium: 'all' };
    shared = mine;
    $('#shared-filter').value = '';
    renderShared();
    try {
      const service = Alexandria.share.LINK_ID.test(id) ? await sync.ready : undefined;
      const share = service ? await service.readShared(id) : null;
      if (share) {
        for (const list of SHARE_LISTS) {
          const records = Alexandria.share.readList(share[list]);
          if (records) mine.lists[list] = records.sort(SORTS.artist);
        }
        Object.assign(mine, { name: String(share.name || ''), updatedAt: share.updatedAt, list: SHARE_LISTS.find((list) => mine.lists[list]) || null });
      }
      mine.status = share ? 'ready' : service === null ? 'off' : 'gone';
    } catch (error) {
      mine.status = error && error.code === 'permission-denied' ? 'gone' : 'failed';
    }
    if (shared === mine) renderShared();
  }

  // The color or pressing to look for, in words, when one was typed or picked. A color with no name of its own
  // would only show as a code like #1d4ed8, which means nothing to someone in a record store.
  function sharedVinyl(record) {
    if (record.ownPressing && record.ownPressing.note) return record.ownPressing.note;
    if (S.mediumOf(record) !== 'vinyl') return null;
    const { vinyl } = V.discLook(record);
    const pressing = V.pressingOf(record);
    if (vinyl.source === 'manual') return SWATCHES.some(([, hex]) => hex === vinyl.color) ? pickedVinyl(vinyl) : 'colored vinyl';
    return pressing && pressing.note ? pressing.note : null;
  }

  const discogsUrl = (record) => `https://www.discogs.com/search/?type=all&q=${encodeURIComponent(`${record.artist} ${record.title}`)}`;

  function sharedRow(record, wanted) {
    return h('li', { class: 'wish' },
      h('div', { class: 'record' },
        cover(record, 'sm'),
        h('span', { class: 'record-text' },
          h('span', { class: 'record-title' }, record.title),
          h('span', { class: 'record-meta' }, formatIcon(record, false), meta(record.artist, record.year, record.format, sharedVinyl(record))))),
      wanted ? h('a', { class: 'button small', href: discogsUrl(record), target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Find ${record.title} on Discogs` }, 'Find it') : null);
  }

  function renderShared() {
    const { status, name, lists, list, updatedAt, medium } = shared;
    const picked = (items) => (medium === 'all' ? items : ofMedium(items, medium));
    renderSwitch();
    const ready = status === 'ready';
    const has = SHARE_LISTS.filter((each) => lists[each]);
    $('#shared-heading').textContent = ready ? sharedTitle(name, has) : 'Shared list';
    setStatus('#shared-status', SHARED_STATUS[status]);
    $('#shared-retry').hidden = status !== 'failed';
    $('#shared-lists').hidden = !ready || !list;
    if (!ready || !list) return;
    $('#shared-switch').hidden = has.length < 2;
    for (const button of $('#shared-switch').children) {
      button.setAttribute('aria-pressed', String(button.dataset.list === list));
      button.querySelector('.count').textContent = picked(lists[button.dataset.list] || []).length;
    }
    const all = picked(lists[list]);
    const query = S.fold($('#shared-filter').value.trim());
    const matching = all.filter((record) => S.fold(`${record.artist} ${record.title} ${record.year || ''}`).includes(query));
    $('#shared-tools').hidden = !all.length;
    $('#shared-summary').textContent = meta(
      !all.length ? 'Nothing here yet' : matching.length === all.length ? countOf(all) : `Showing ${matching.length} of ${countOf(all)}`,
      updatedAt && `updated ${ago(Date.parse(updatedAt))}`);
    $('#shared-list').replaceChildren(...matching.map((record) => sharedRow(record, list === 'wishlist')));
  }

  // ---------- Importing ----------

  // What the import dialog would add: a backup as Alexandria.store.readImport reads it, or a list or spreadsheet
  // with the albums already in the collection taken out. Null when there's nothing to add.
  let importing = null;

  // The file being imported, shown by name in place of the paste box: { name, content } with what
  // Alexandria.store.fileContent read, or { name, problem } when it can't be read. Null while you paste.
  let chosenFile = null;

  function chooseImportSource(file) {
    chosenFile = file;
    $('#import-paste').hidden = Boolean(file);
    $('#import-chosen').hidden = !file;
    $('#import-file-name').textContent = file ? file.name : '';
    previewImport();
  }

  function openImport() {
    $('#import-form').reset();
    $('#import-format').value = addFormat(oneMedium());
    chooseImportSource(null);
    const dialog = $('#import-dialog');
    dialog.returnValue = '';
    dialog.showModal();
  }

  const columnNames = (names) => `${andList(names)} ${names.length === 1 ? 'column' : 'columns'}`;
  const importProblem = (...children) => h('div', { class: 'import-problem' }, ...children);

  function showImport(next, summary) {
    importing = next;
    $('#import-format-field').hidden = Boolean(next) && next.kind === 'backup'; // a backup's records keep their own formats
    $('#import-summary').replaceChildren(...summary);
    $('#import-submit').disabled = !next;
    $('#import-submit').textContent = !next ? 'Add records' : next.kind === 'backup' ? 'Import backup' : `Add ${countEach(next.items)}`;
  }

  // Says what the import will do, as text is typed, pasted or loaded from a file.
  function previewImport() {
    if (chosenFile && chosenFile.problem) {
      showImport(null, [importProblem(h('p', {}, chosenFile.problem))]);
      return;
    }
    // Records whose format the import doesn't name get this one.
    const format = $('#import-format').value;
    let read;
    try {
      read = S.readImport(chosenFile ? chosenFile.content : $('#import-form').elements.text.value, S.mediumOf({ format }));
    } catch (e) {
      showImport(null, [importProblem(h('p', {}, e.message))]);
      return;
    }
    if (read.kind === 'backup') {
      const wishes = read.wishlist.length ? ` and ${read.wishlist.length} on your wishlist` : '';
      showImport(read.records.length || read.wishlist.length ? read : null, [
        h('p', { class: 'import-count' }, `An Alexandria backup with ${countEach(read.records)}${wishes}.`),
        h('p', { class: 'muted small' }, 'Albums you already have are skipped.'),
      ]);
      return;
    }

    const unit = read.kind === 'table' ? 'row' : 'line';
    const named = read.items.map((item) => ({ ...item, format: item.format || format }));
    const items = store.notInCollection(named);
    const owned = named.filter((item) => !items.includes(item));
    const notes = [];
    if (read.kind === 'table') {
      const from = read.app ? ` of this ${read.app} export` : '';
      notes.push(`Read the ${columnNames(read.columns)}${from}${read.ignored.length ? ` and left out the ${columnNames(read.ignored)}` : ''}.`);
    }
    if (owned.length) notes.push(`${countEach(owned)} already in your collection ${owned.length === 1 ? 'is' : 'are'} skipped.`);
    if (read.merged) notes.push(`${plural(read.merged, unit)} named an album already on the list, so ${read.merged === 1 ? 'it was' : 'they were'} combined into one with a note like "2 copies".`);
    const summary = [];
    if (items.length) summary.push(h('p', { class: 'import-count' }, `${countEach(items)} to add.`));
    if (notes.length) summary.push(h('p', { class: 'muted small' }, notes.join(' ')));
    const rowList = (className, message, rows) => h('div', { class: className },
      h('p', {}, message),
      h('ul', {}, rows.slice(0, 5).map((row) => h('li', {}, row))),
      rows.length > 5 ? h('p', { class: 'small' }, `and ${rows.length - 5} more`) : null);
    const leftOut = (n) => `so ${n === 1 ? "it's" : "they're"} left out.`;
    if (read.unreadable.length) {
      const n = read.unreadable.length;
      const needs = read.kind === 'table' ? 'Each row needs an artist and a title.' : 'Each line needs an artist, a dash with a space on each side, then the title.';
      summary.push(rowList('import-problem', `${plural(n, unit)} couldn't be read, ${leftOut(n)} ${needs}`, read.unreadable));
    }
    showImport(items.length ? { ...read, items } : null, summary);
  }

  async function loadImportFile(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    let source;
    try {
      const bytes = await file.arrayBuffer().catch(() => {
        throw new Error("Couldn't read that file.");
      });
      source = { name: file.name, content: await S.fileContent(new Uint8Array(bytes)) };
    } catch (e) {
      source = { name: file.name, problem: e.message };
    }
    chooseImportSource(source);
  }

  function pasteInstead() {
    chooseImportSource(null);
    $('#import-form').elements.text.focus();
  }

  function onImportDialogClosed() {
    if ($('#import-dialog').returnValue !== 'import' || !importing) return;
    if (importing.kind === 'backup') importBackup(importing);
    else importRecords(importing.items);
  }

  function importBackup(backup) {
    const before = new Set(store.all().map((record) => record.id));
    const { skipped, wishes } = store.importBackup(backup);
    let message = `Imported ${countEach(store.all().filter((record) => !before.has(record.id)))}`;
    if (wishes) message += ` and ${wishes} for your wishlist`;
    if (skipped) message += `. Skipped ${skipped} already here or incomplete.`;
    toast(message);
  }

  // Adds the records straight away, then looks each one up on MusicBrainz in the background.
  function importRecords(items) {
    const inputs = items.map((item) => ({ ...item, pendingLookup: true }));
    const wishesBefore = store.wishlist();
    const { added } = store.addMany(inputs);
    if (!added.length) {
      toast('Those are already in your collection.');
      return;
    }
    const kept = new Set(store.wishlist().map((wish) => wish.id));
    const wishes = wishesBefore.filter((wish) => !kept.has(wish.id)); // ticked off by this import, put back by Undo
    // The lookups may have started already, from the change to the collection, and listed some.
    for (const record of added) if (!lookupSession.ids.includes(record.id)) lookupSession.ids.push(record.id);
    saveLookupSession();
    if (currentRoute() !== 'collection') location.hash = '#collection';
    toast(`Added ${countEach(added)}`, {
      label: 'Undo',
      run: () => {
        store.removeMany(added.map((record) => record.id));
        for (const wish of wishes) {
          try {
            store.addToWishlist(wish);
          } catch (ignored) {} // already back, or added again since
        }
      },
    });
    runLookups();
  }

  // ---------- Looking up imported records ----------

  // The records from the latest import, and which of them MusicBrainz had nothing certain for.
  // Saved, so the list of records to fix is still there after the app is closed.
  let lookupSession = store.getPref('lookup', null) || { ids: [], unmatched: [] };
  const lookup = { running: false, error: null };
  let lookupListOpen = false;

  function saveLookupSession() {
    store.setPref('lookup', lookupSession);
  }

  function dismissLookup() {
    lookupSession = { ids: [], unmatched: [] };
    saveLookupSession();
    renderLookup();
  }

  // Works through the records waiting for a lookup, one at a time, since MusicBrainz allows about one
  // request a second. Stops if MusicBrainz can't be reached; the rest wait for "Try again", or for the
  // next time the app opens.
  async function runLookups() {
    if (lookup.running) return;
    lookup.running = true;
    lookup.error = null;
    renderLookup();
    try {
      let record;
      while ((record = store.all().find((r) => r.pendingLookup))) {
        if (!lookupSession.ids.includes(record.id)) {
          lookupSession.ids.push(record.id);
          saveLookupSession();
        }
        const candidates = await mb.searchAlbumCandidates(record.artist, record.title);
        finishLookup(record, candidates);
      }
    } catch (e) {
      lookup.error = e.message;
    } finally {
      lookup.running = false;
      renderLookup();
    }
  }

  function finishLookup(record, candidates) {
    const current = store.get(record.id);
    // Deleted, or edited while it was being looked up: the new artist and title get their own lookup.
    if (!current || !current.pendingLookup || current.artist !== record.artist || current.title !== record.title) return;
    const match = S.bestAlbumMatch(current, candidates);
    const patch = match && matchPatch(current, match);
    // A match that's another record already on the shelf is left for you to sort out.
    if (patch && !store.all().some((r) => r.id !== current.id && S.sameAlbum(r, { ...current, ...patch }))) {
      store.update(current.id, patch);
      return;
    }
    if (!lookupSession.unmatched.includes(current.id)) lookupSession.unmatched.push(current.id);
    saveLookupSession();
    store.update(current.id, { pendingLookup: false });
  }

  // What a match changes on an imported record: the MusicBrainz link that brings its cover, the year,
  // and MusicBrainz's spelling of the title, and of the artist when the typed one is only a typo away.
  // A deluxe edition keeps its typed title, so it stays on its own line in the discography.
  function matchPatch(record, match) {
    return {
      pendingLookup: false,
      releaseGroupId: match.releaseGroupId,
      artistId: match.artistId || null,
      year: record.year || match.year || null,
      title: S.isDeluxe(record.title) && !S.isDeluxe(match.title) ? record.title : match.title,
      artist: match.renameArtist ? match.artist : record.artist,
    };
  }

  // The panel above the collection: progress while records are looked up, then the ones not found.
  function renderLookup() {
    const panel = $('#lookup');
    const records = new Map(store.all().map((record) => [record.id, record]));
    const ids = lookupSession.ids.filter((id) => records.has(id));
    if (!ids.length && lookupSession.ids.length) dismissLookup(); // all removed, by Undo or by hand
    if (!ids.length || currentRoute() !== 'collection') {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const pending = ids.filter((id) => records.get(id).pendingLookup);
    const done = ids.length - pending.length;

    if (pending.length) {
      const paused = !lookup.running && lookup.error;
      const bar = h('div', { class: 'progress-bar' });
      bar.style.width = `${Math.round((done / ids.length) * 100)}%`;
      panel.replaceChildren(
        h('p', { class: 'lookup-head' }, paused ? 'Lookups paused' : `Looking up covers and years: ${done} of ${ids.length}`),
        h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Records looked up', 'aria-valuemin': '0', 'aria-valuemax': String(ids.length), 'aria-valuenow': String(done) }, bar),
        paused
          ? h('div', { class: 'lookup-row' },
            h('p', { class: 'muted small' }, `${lookup.error} ${countOf(pending.map((id) => records.get(id)))} still to look up.`),
            h('button', { type: 'button', onclick: runLookups }, 'Try again'))
          : h('p', { class: 'muted small' }, 'About a second per record. You can keep using the app meanwhile.'));
      return;
    }

    const unmatched = lookupSession.unmatched.map((id) => records.get(id)).filter((record) => record && !record.releaseGroupId);
    const matched = ids.length - unmatched.length;
    const word = wordFor(ids.map((id) => records.get(id)));
    const dismiss = h('button', { type: 'button', class: 'link small', onclick: dismissLookup }, 'Dismiss');
    if (!unmatched.length) {
      panel.replaceChildren(h('div', { class: 'lookup-row' },
        h('p', { class: 'lookup-head' }, ids.length === 1 ? `Found your imported ${word} on MusicBrainz.` : `Found all ${ids.length} imported ${word}s on MusicBrainz.`),
        dismiss));
      return;
    }
    const they = unmatched.length === 1 ? 'it has' : 'they have';
    const list = h('details', { class: 'lookup-list', ontoggle: (e) => { lookupListOpen = e.target.open; } },
      h('summary', {}, `Show ${unmatched.length === 1 ? 'it' : `the ${unmatched.length}`}`),
      h('ul', { class: 'records' }, unmatched.sort(SORTS.artist).map((record) => recordRow(record, true, openEditor))));
    list.open = lookupListOpen;
    panel.replaceChildren(
      h('div', { class: 'lookup-row' },
        h('p', { class: 'lookup-head' }, `Found ${matched} of ${ids.length} imported ${word}s on MusicBrainz.`),
        dismiss),
      h('p', { class: 'muted small' }, `${countOf(unmatched)} ${unmatched.length === 1 ? "wasn't" : "weren't"} matched for certain, so ${they} no cover or year. Tap ${unmatched.length === 1 ? 'it' : 'one'} to fix its artist or title and it's looked up again.`),
      list);
  }

  // ---------- Filling in genres ----------

  /*
   * Records linked to MusicBrainz get their genres looked up in the background, one record at a time:
   * new ones a moment after they're added, and older ones from before genres were saved. It starts a
   * few seconds after the app opens, and waits whenever anything else is asking MusicBrainz, so
   * searches, discographies and import lookups go first. Records by an artist already looked up share
   * that lookup. When MusicBrainz can't be reached it stops, and tries again a few minutes later.
   */
  const GENRES_START_MS = 4000;
  const GENRES_AFTER_CHANGE_MS = 1500;
  const GENRES_RETRY_MS = 5 * 60 * 1000;
  const genreFill = { running: false, timer: null, artists: new Map(), shownAt: 0 };
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function scheduleGenres(delay) {
    if (genreFill.running || genreFill.timer || !store.all().some((record) => S.needsGenres(record))) return;
    genreFill.timer = setTimeout(() => {
      genreFill.timer = null;
      fillGenres();
    }, delay);
  }

  async function fillGenres() {
    if (genreFill.running) return;
    genreFill.running = true;
    let retry = 0;
    try {
      let next;
      while ((next = store.all().find((record) => S.needsGenres(record)))) {
        while (mb.busy() || lookup.running) await pause(1000);
        const record = store.get(next.id);
        if (!record || !S.needsGenres(record)) continue;
        const found = await mb.lookupGenres(record, { artists: genreFill.artists, enough: S.albumGenresDecide });
        const genres = S.pickGenres(found.album, found.artist);
        if (store.setGenres(record.id, { releaseGroupId: record.releaseGroupId, artistId: record.artistId, genres })) showNewGenres();
      }
    } catch (e) {
      retry = GENRES_RETRY_MS;
    } finally {
      genreFill.running = false;
      showNewGenres(true);
    }
    if (retry) scheduleGenres(retry);
  }

  // Genres don't change the collection unless it's sorted or searched by them, and then it's redrawn
  // at most every few seconds while they fill in.
  function showNewGenres(now) {
    if (currentRoute() !== 'collection' || (sort !== 'genre' && !$('#filter-text').value.trim())) return;
    if (!now && Date.now() - genreFill.shownAt < 3000) return;
    genreFill.shownAt = Date.now();
    renderCollection();
  }

  // Turns 45s and 10" records on or off everywhere: format menus, search and the discography.
  function setSmallRecords(on) {
    store.setPref('smallRecords', on);
    $('#small-records').checked = on;
    fillFormatSelects();
    renderDiscography();
    const text = searchText();
    if (text && readyToSearch(text)) {
      lastQuery = ''; // search again so the results match
      runSearch(text);
    }
  }

  // ---------- Colored pressing finder ----------

  /*
   * Most records are black, so the finder looks for the few that might not be. One album at a time, it
   * reads the vinyl pressings of each record you haven't given a pressing or a color, and keeps the
   * colored looks it found on the record (store.setColorCheck), so no album is read twice. It runs only
   * while #colors is open: after other MusicBrainz requests, and not while the device is offline.
   * Leaving stops it after the request it's on, and coming back picks up where it left off. #colors
   * lists the albums that have colored pressings, each with a choice per look.
   */
  const COLORS_AFTER_CHANGE_MS = 2000;
  const COLORS_RETRY_MS = 5 * 60 * 1000;
  const colorFinder = { running: false, timer: null, error: null, offline: false };
  // Choices made since #colors opened, by record id: { text, undo }. Their rows stay, with Undo.
  const colorDone = new Map();
  // Records skipped until the app opens again.
  const colorSkipped = new Set();
  const finderOpen = () => currentView() === 'colors';
  const isOffline = () => navigator.onLine === false;
  const backOnline = () => new Promise((resolve) => window.addEventListener('online', resolve, { once: true }));

  function scheduleColorCheck(delay) {
    if (!finderOpen() || colorFinder.running || colorFinder.timer || !store.all().some(S.needsColorCheck)) return;
    colorFinder.timer = setTimeout(() => {
      colorFinder.timer = null;
      checkColors();
    }, delay);
  }

  async function checkColors() {
    if (colorFinder.running || !finderOpen()) return;
    clearTimeout(colorFinder.timer);
    colorFinder.timer = null;
    colorFinder.running = true;
    colorFinder.error = null;
    renderColorFinder();
    let retry = 0;
    try {
      let next;
      while (finderOpen() && (next = store.all().find(S.needsColorCheck))) {
        if (isOffline()) {
          colorFinder.offline = true;
          renderColorFinder();
          await backOnline();
          colorFinder.offline = false;
          renderColorFinder();
        }
        while (mb.busy() || lookup.running) await pause(1000);
        const record = store.get(next.id);
        if (!finderOpen() || !record || !S.needsColorCheck(record)) continue;
        let pressings;
        try {
          // An album with more than one page of releases stops between pages, and is read again later.
          pressings = await mb.getPressings(record.releaseGroupId, (found, { loaded, total }) => {
            if (loaded < total && !finderOpen()) throw new Error('The finder was closed.');
          });
        } catch (e) {
          if (isOffline() || !finderOpen()) continue;
          // An album merged away or deleted on MusicBrainz has no pressings to check.
          if (e.status !== 404) throw e;
          pressings = [];
        }
        store.setColorCheck(record.id, { releaseGroupId: record.releaseGroupId, looks: V.pressingLooks(pressings) });
        renderColorFinder();
      }
    } catch (e) {
      colorFinder.error = e.message;
      retry = COLORS_RETRY_MS;
    } finally {
      colorFinder.running = false;
      renderColorFinder();
    }
    if (retry) scheduleColorCheck(retry);
  }

  function openColorFinder() {
    colorDone.clear();
    renderColorFinder();
    checkColors();
  }

  // A release's country as a short code, like "US". Europe and worldwide releases have no single one.
  const shortCountry = (code) => ({ XE: 'Europe', XW: '' }[code] ?? code ?? '');

  // "Red · 2020 US"
  const lookLabel = (look) => meta(look.note, [look.year, shortCountry(look.country)].filter(Boolean).join(' '));

  // The colors of a look's dot, as its disc would show them.
  function lookColors(look) {
    const { vinyl } = V.discLook({ releaseId: look.releaseId, pressing: { id: look.releaseId, colors: look.colors, pattern: look.pattern } });
    return [vinyl.color, vinyl.pattern === 'solid' || vinyl.pattern === 'clear' ? vinyl.color : vinyl.color2];
  }

  // A choice on #colors, kept with Undo, which puts back the record's pressing and color as they were.
  function decideColor(record, text, patch) {
    const before = { releaseId: record.releaseId, pressing: record.pressing, vinyl: record.vinyl };
    colorDone.set(record.id, {
      text,
      undo: () => {
        colorDone.delete(record.id);
        colorSkipped.delete(record.id);
        if (patch) store.update(record.id, before);
        else renderColorFinder();
      },
    });
    if (!patch) {
      colorSkipped.add(record.id);
      renderColorFinder();
      return;
    }
    fillPressing(store.update(record.id, patch));
  }

  // Your pressing is the look's release, so the disc takes its colors, then its label once it's read.
  function chooseLook(record, look) {
    const { releaseId, colors, pattern, note, about } = look;
    decideColor(record, `Set to ${lookLabel(look)}.`, { releaseId, pressing: { id: releaseId, colors, pattern, note, about, label: null } });
  }

  function colorFindRow(record) {
    const done = colorDone.get(record.id);
    const head = [
      cover(record, 'sm'),
      h('div', { class: 'result-text' },
        h('span', { class: 'record-title' }, record.title),
        h('span', { class: 'record-meta' }, meta(record.artist, record.year))),
    ];
    if (done) {
      return h('li', { class: 'color-find', 'data-id': record.id }, ...head,
        h('p', { class: 'color-done' }, done.text, h('button', { type: 'button', class: 'link small', onclick: done.undo }, 'Undo')));
    }
    const choice = (colors, label, onclick, front) => h('button', { type: 'button', class: 'small color-choice', onclick },
      front ? lookFront(front) : null, swatchDot(colors), label);
    return h('li', { class: 'color-find', 'data-id': record.id }, ...head,
      h('div', { class: 'color-choices', role: 'group', 'aria-label': `Which is your ${record.title}?` },
        ...record.colorCheck.looks.map((look) => choice(lookColors(look), lookLabel(look), () => chooseLook(record, look), look.front && look.releaseId)),
        choice(['#111111'], 'Black', () => decideColor(record, 'Marked as black.', { vinyl: { color: '#111111', pattern: 'solid' } }))),
      h('p', { class: 'row-links' },
        h('button', { type: 'button', class: 'link small inline-link', onclick: () => differentPressing(record) }, "Mine's different"),
        h('button', { type: 'button', class: 'link small inline-link', onclick: () => decideColor(record, 'Skipped for now.', null) }, 'Skip')));
  }

  // A look's pressing's own front cover, small, so an alternate cover shows while you choose.
  function lookFront(releaseId) {
    const img = h('img', { class: 'look-front', src: mb.releaseFrontUrl(releaseId, 250), alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.remove());
    return img;
  }

  // Opens the record's edit dialog with the pressing picker open.
  function differentPressing(record) {
    openEditor(record.id);
    togglePressingPicker();
  }

  function colorProgress(checked, total) {
    const waiting = total - checked;
    const bar = h('div', { class: 'progress-bar' });
    bar.style.width = `${total ? Math.round((checked / total) * 100) : 100}%`;
    const progress = h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Albums checked', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(checked) }, bar);
    if (!waiting) return [h('p', { class: 'lookup-head' }, `Checked all ${plural(total, 'album')}.`)];
    if (colorFinder.error) {
      return [
        h('p', { class: 'lookup-head' }, `Checking paused. Checked ${checked} of ${total}.`), progress,
        h('div', { class: 'lookup-row' }, h('p', { class: 'muted small' }, colorFinder.error), h('button', { type: 'button', onclick: checkColors }, 'Try again')),
      ];
    }
    const note = colorFinder.offline
      ? 'Paused while offline. It carries on when the connection is back.'
      : 'About a second per album, while this page is open. If you leave, it picks up where it left off when you come back.';
    return [h('p', { class: 'lookup-head' }, `Checked ${checked} of ${total}`), progress, h('p', { class: 'muted small' }, note)];
  }

  function renderColorFinder() {
    if (!finderOpen()) return;
    const records = store.all();
    const waiting = records.filter(S.needsColorCheck).length;
    const checked = records.filter((record) => record.colorCheck && !S.needsColorCheck(record)).length;
    const finds = new Set(S.colorFinds(records).filter((record) => !colorSkipped.has(record.id)).map((record) => record.id));
    const shown = records.filter((record) => (finds.has(record.id) || colorDone.has(record.id)) && record.colorCheck)
      .sort((a, b) => b.colorCheck.at.localeCompare(a.colorCheck.at) || a.id.localeCompare(b.id));
    let empty = '';
    if (!checked && !waiting) empty = 'Every record linked to MusicBrainz already has its pressing or color.';
    else if (!shown.length) empty = waiting ? 'Nothing in color so far.' : 'MusicBrainz notes no colored pressings for the rest of your albums.';
    $('#colors-page').replaceChildren(
      h('div', { class: 'record-top' }, h('a', { class: 'button back-button', href: '#collection' }, icon(ICONS.back), 'Collection')),
      h('h1', { class: 'view-title', id: 'colors-heading' }, 'Colored pressings'),
      h('p', { class: 'muted colors-intro' }, 'Most records are black. This checks the pressings of each album on MusicBrainz and lists the ones that also came out in color, so you can say which you have.'),
      checked + waiting ? h('div', { class: 'lookup', id: 'colors-progress' }, ...colorProgress(checked, checked + waiting)) : '',
      shown.length ? h('ul', { class: 'color-finds', id: 'color-finds' }, ...shown.map(colorFindRow)) : h('p', { class: 'muted', id: 'colors-empty' }, empty));
  }

  // ---------- Scan my shelf ----------

  /*
   * The camera stays on while you scan sleeves one after another. Each barcode is looked up as the Add
   * page does (musicbrainz.js search: MusicBrainz, then Discogs), one at a time, and matched to the
   * collection with store.scanMatches. A match on the exact release sets the record's pressing; a match
   * on Discogs alone sets the vinyl color Discogs names. The list shows each scan of this session as
   * { barcode, title, text, actions }, newest first. Seeing the same barcode again within a few
   * seconds, as a sleeve stays in front of the camera, doesn't count as another scan.
   */
  const SAME_BARCODE_MS = 5000;
  const SHELF_ERRORS = {
    NotAllowedError: 'The camera is blocked for this site. Allow it in your browser settings and tap Scan my shelf again.',
    NotFoundError: 'No camera found.',
    NotReadableError: 'Another app is using the camera. Close it and tap Scan my shelf again.',
    NetworkError: "Couldn't load the barcode reader. Check your connection and tap Scan my shelf again.",
  };
  const shelf = { controller: null, entries: [], queue: Promise.resolve(), seen: new Map() };

  function openShelf() {
    const controller = new AbortController();
    Object.assign(shelf, { controller, entries: [], queue: Promise.resolve(), seen: new Map() });
    setStatus('#shelf-status', '');
    renderShelf();
    $('#shelf-dialog').showModal();
    scanner.watch($('#shelf-video'), controller.signal, (barcode) => {
      onShelfBarcode(barcode, controller.signal);
    }).catch((e) => {
      if (!controller.signal.aborted) setStatus('#shelf-status', SHELF_ERRORS[e.name] || SCAN_FAILED, 'error');
    });
  }

  function closeShelf() {
    if (shelf.controller) shelf.controller.abort();
    if ($('#shelf-dialog').open) $('#shelf-dialog').close();
  }

  function onShelfBarcode(barcode, signal) {
    const now = Date.now();
    const last = shelf.seen.get(barcode);
    shelf.seen.set(barcode, now);
    if (last && now - last < SAME_BARCODE_MS) return;
    const entry = { barcode, title: barcode, text: 'Looking it up…', actions: [] };
    shelf.entries.unshift(entry);
    renderShelf();
    shelf.queue = shelf.queue.then(() => lookUpShelfBarcode(entry, signal));
  }

  function setEntry(entry, title, text, actions = []) {
    Object.assign(entry, { title, text, actions });
    renderShelf();
  }

  // Runs one step of a scan's lookup. A failure shows on its line, with Try again.
  async function shelfStep(entry, signal, step) {
    if (signal.aborted) return;
    try {
      await step();
    } catch (e) {
      if (e.name === 'AbortError') return;
      setEntry(entry, entry.title, e.message, [{ label: 'Try again', run: () => shelfStep(entry, signal, step) }]);
    }
  }

  const lookUpShelfBarcode = (entry, signal) => shelfStep(entry, signal, async () => {
    const found = await mb.search(entry.barcode, signal, { small: true });
    if (![null, 'vinyl'].includes(scannedMedium(found))) return shelfFoundOther(entry, found);
    const matches = S.scanMatches(ofMedium(store.all(), 'vinyl'), found, mb.internals.sameRecord);
    if (matches.length === 1) return applyShelfMatch(entry, found, matches[0], signal);
    if (matches.length > 1) {
      return setEntry(entry, entry.barcode, 'More than one of your records fits. Which is it?', matches.map((match) => ({
        label: meta(match.record.title, match.record.artist, match.record.year),
        run: () => shelfStep(entry, signal, () => applyShelfMatch(entry, found, match, signal)),
      })));
    }
    shelfNotFound(entry, found);
  });

  // The medium of what a barcode turned out to be, or null when it's on none the app keeps.
  const scannedMedium = ({ results: [result], discogs }) => (result || discogs || { medium: null }).medium;

  // A CD or a cassette has no vinyl to set, so a scan of one offers to add it.
  function shelfFoundOther(entry, found) {
    const medium = scannedMedium(found);
    const { noun, one } = WORDS[medium];
    const what = found.results[0] || found.discogs;
    const from = found.discogs ? ' Data from Discogs.' : '';
    const owned = store.findCopy({ ...what, format: S.FORMATS[medium][0] });
    setEntry(entry, what.title, owned ? `${what.artist}. ${one.charAt(0).toUpperCase()}${one.slice(1)}, already in your collection.${from}` : `${what.artist}. This is ${one}, not a vinyl record.${from}`,
      owned ? [] : [{ label: `Add as ${noun}`, run: () => addScanned(entry, found) }]);
  }

  // The vinyl color Discogs' format names, like "Red" in ["Vinyl", "LP", "Red"], as a choice of your own, or null.
  function discogsVinyl(discogs) {
    const parsed = discogs && V.parseVinylText((discogs.formats || []).join(', '), { title: discogs.title });
    if (!parsed || !parsed.colors.length) return null;
    return {
      vinyl: { color: parsed.colors[0], ...(parsed.colors[1] ? { color2: parsed.colors[1] } : {}), pattern: parsed.pattern || 'solid' },
      words: [...parsed.words, ...parsed.features.filter((name) => name !== 'colored' && !parsed.words.includes(name))].join(' '),
    };
  }

  // "1977 US pressing, black vinyl", from a release as getPressing describes it and its facts.
  function pressingWords(release, facts, record) {
    const where = [mb.yearOf(release.date), shortCountry(release.country)].filter(Boolean).join(' ');
    const pressing = where ? `${where} pressing` : 'Pressing set';
    let color = 'black vinyl';
    if (facts.note) color = /vinyl$/i.test(facts.note) ? facts.note.toLowerCase() : `${facts.note.toLowerCase()} vinyl`;
    else if (record.vinyl) color = 'your own color kept';
    return `${pressing}, ${color}`;
  }

  // Puts back what a scan changed on a record.
  function shelfUndo(entry, record, title) {
    const before = { releaseGroupId: record.releaseGroupId, artistId: record.artistId, coverColor: record.coverColor, releaseId: record.releaseId, pressing: record.pressing, vinyl: record.vinyl };
    return {
      label: 'Undo',
      run: () => {
        if (store.get(record.id)) store.update(record.id, before);
        setEntry(entry, title, 'Undone.');
      },
    };
  }

  async function applyShelfMatch(entry, found, { record, result }, signal) {
    setEntry(entry, record.title, 'Looking it up…');
    if (result && result.releaseId) {
      const release = await mb.getPressing(result.releaseId, { signal });
      const facts = pressingFacts(release, 'vinyl');
      const current = store.get(record.id);
      if (!current) return setEntry(entry, record.title, 'That record is no longer in your collection.');
      const patch = { releaseId: result.releaseId, pressing: facts };
      if (!current.releaseGroupId) Object.assign(patch, { releaseGroupId: result.releaseGroupId, artistId: current.artistId || result.artistId || null });
      // The pressing's own color takes over from one you picked; with none noted, yours stays.
      if (facts.colors.length || facts.pattern) patch.vinyl = null;
      const undo = shelfUndo(entry, current, record.title);
      const saved = store.update(record.id, patch);
      fillPressing(saved);
      return setEntry(entry, record.title, pressingWords(release, facts, saved), [undo]);
    }
    const color = discogsVinyl(found.discogs);
    if (!color) return setEntry(entry, record.title, 'Discogs names no vinyl color for this pressing, so nothing changed. Data from Discogs.');
    const undo = shelfUndo(entry, store.get(record.id) || record, record.title);
    store.update(record.id, { vinyl: color.vinyl });
    setEntry(entry, record.title, `${color.words.charAt(0).toUpperCase()}${color.words.slice(1)} vinyl. Data from Discogs.`, [undo]);
  }

  function shelfNotFound(entry, found) {
    const discogs = found.discogs;
    const result = found.results[0];
    if (scannedMedium(found)) {
      const what = result || discogs;
      const from = result && result.releaseId ? '' : ' Data from Discogs.';
      return setEntry(entry, what.title, `${what.artist}. Not in your collection.${from}`, [{ label: 'Add to collection', run: () => addScanned(entry, found) }]);
    }
    if (found.hiddenOther) return setEntry(entry, entry.barcode, "MusicBrainz lists this barcode, but not on vinyl, CD or cassette.");
    if (discogs) return setEntry(entry, discogs.title, `${discogs.artist}. Discogs lists this barcode, but not on vinyl, CD or cassette. Data from Discogs.`);
    if (found.discogsAnswered) return setEntry(entry, entry.barcode, 'Neither MusicBrainz nor Discogs knows this barcode.');
    setEntry(entry, entry.barcode, "MusicBrainz doesn't know this barcode.");
  }

  function addScanned(entry, found) {
    const color = scannedMedium(found) === 'vinyl' ? discogsVinyl(found.discogs) : null;
    const input = resultInput(found.results[0] || found.discogs);
    let record;
    try {
      record = store.add({ ...input, vinyl: color && color.vinyl });
    } catch (e) {
      return setEntry(entry, input.title, e.message);
    }
    fillPressing(record);
    setEntry(entry, record.title, `Added to your collection${color ? `, ${color.words} vinyl` : ''}.`, [{
      label: 'Undo',
      run: () => {
        store.remove(record.id);
        setEntry(entry, record.title, 'Undone.');
      },
    }]);
  }

  function renderShelf() {
    const entries = shelf.entries;
    $('#shelf-count').textContent = entries.length ? `Scanned ${plural(entries.length, 'sleeve')}` : 'Nothing scanned yet.';
    $('#shelf-list').replaceChildren(...entries.map((entry) => h('li', { class: 'shelf-entry' },
      h('span', { class: 'record-title' }, entry.title),
      h('span', { class: 'record-meta' }, entry.text),
      entry.actions.length ? h('span', { class: 'row-links' }, ...entry.actions.map((action) => h('button', {
        type: 'button',
        class: 'link small inline-link',
        onclick: () => {
          entry.actions = [];
          action.run();
        },
      }, action.label))) : '')));
  }

  // ---------- What's new ----------

  // The version whose changes were seen last on this device. Someone new to the app has nothing to catch up on.
  function seenVersion() {
    const seen = store.getPref('seenVersion', null);
    if (seen) return seen;
    if (store.all().length || store.wishlist().length) return news.BEFORE_NEWS;
    markNewsSeen();
    return news.LATEST;
  }
  const markNewsSeen = () => store.setPref('seenVersion', news.LATEST);

  // Asks once, as the app opens after an update with more than small fixes. Someone looking at a shared
  // list came for that.
  function askAboutNews() {
    const unseen = news.since(seenVersion()).filter(news.isBig);
    if (!unseen.length || currentView() === 'shared') return;
    $('#news-names').textContent = news.summary(unseen);
    $('#news-dialog').showModal();
  }

  // Closing it any other way than Yes, like with Escape, is a no.
  function onNewsAnswer() {
    if ($('#news-dialog').returnValue === 'yes') location.hash = 'news';
    else markNewsSeen();
  }

  function openNews() {
    const unseen = news.since(seenVersion());
    markNewsSeen();
    $('#news-list').replaceChildren(...news.RELEASES.map((release) => h('article', { class: 'card news-release' },
      h('header', {},
        h('h2', {}, `Version ${release.version}`),
        unseen.includes(release) ? h('span', { class: 'news-unseen' }, 'New to you') : null,
        h('time', { class: 'muted small', datetime: release.date }, newsDate(release.date))),
      h('ul', {}, ...release.changes.map((change) => h('li', {},
        h('span', { class: `news-kind ${change.kind}` }, news.KINDS[change.kind]),
        h('div', {}, h('h3', {}, change.name), change.text ? h('p', {}, change.text) : null)))))));
  }

  const newsDate = (date) => new Date(date).toLocaleDateString(undefined, { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });

  // ---------- New versions ----------

  const QUIET_MS = 10000; // no reload this soon after a tap, a key or a scroll
  let touchedAt = 0;
  for (const event of ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove']) {
    window.addEventListener(event, () => { touchedAt = Date.now(); }, { capture: true, passive: true });
  }

  // Text typed on the screen that's showing, or in a record half filled in by hand on Add.
  function typing() {
    const typed = (field) => !['checkbox', 'radio', 'file'].includes(field.type) && field.value !== field.defaultValue;
    const manual = [...$('#manual-form').elements].filter((field) => field.name !== 'artist' && field.matches('input'));
    const fields = [...document.querySelectorAll('.view:not([hidden]) :is(input, textarea)'), ...manual];
    return Boolean(manualOwnCover) || fields.some(typed);
  }

  // Whether what's on screen would be gone after a reload: a pick, a discography, skipped colors.
  function showsUnsaved() {
    const view = currentView() === 'record' ? recordFrom() : currentView();
    return (view === 'random' && Boolean(pickId)) || (view === 'discography' && Boolean(disco)) || currentView() === 'colors';
  }

  const canReload = () => Date.now() - touchedAt > QUIET_MS
    && !document.querySelector('dialog[open]')
    && !$('#toast').classList.contains('show') // its Undo would go
    && ['off', 'unavailable', 'signedOut', 'idle'].includes(sync.state.phase)
    && !typing() && !showsUnsaved();

  // The reload comes back to the same spot on the page, and remembers which version it was for.
  const SPOT = 'alexandria.reload.spot';
  const RELOADED_FOR = 'alexandria.reload.version';
  const session = (use) => {
    try {
      return use(window.sessionStorage);
    } catch (e) {
      return null;
    }
  };
  function reloadApp() {
    session((kept) => kept.setItem(SPOT, String(window.scrollY)));
    location.reload();
  }
  function returnToSpot() {
    const spot = session((kept) => kept.getItem(SPOT));
    session((kept) => kept.removeItem(SPOT));
    if (spot) window.scrollTo(0, Number(spot));
  }

  const appFiles = U.appFiles(document, location);
  const updater = U.createUpdater({
    read: (cache) => U.readFiles(appFiles, cache),
    ready: canReload,
    reload: reloadApp,
    // Says so once, when there's something on screen to finish first.
    onWait() {
      if (document.querySelector('dialog[open]') || $('#toast').classList.contains('show') || !(typing() || showsUnsaved())) return false;
      toast('A new version is ready', { label: 'Reload', run: reloadApp });
      return true;
    },
    memory: {
      get: () => session((kept) => kept.getItem(RELOADED_FOR)),
      set: (version) => session((kept) => kept.setItem(RELOADED_FOR, version)),
    },
    timers: { now: () => Date.now(), setTimeout: (fn, ms) => window.setTimeout(fn, ms) },
  });

  // ---------- Wire up ----------

  $('#media-switch').append(...CHOICES.map((name) => h('button', {
    type: 'button', 'data-medium': name, onclick: () => choose(name),
  })));
  checkForKinds();
  fillFormatSelects();
  makePressingFields('#manual-pressing');
  makePressingFields('#edit-own-pressing');
  renderAdd();
  setManualCover(null);
  $('#small-records').checked = smallRecords();
  $('#small-records').addEventListener('change', (e) => setSmallRecords(e.target.checked));

  $('#storage-warning').hidden = store.persistent;

  $('#filter-text').addEventListener('input', renderCollection);
  $('#all-shelves').addEventListener('click', backToShelves);
  $('#sort-button').addEventListener('click', () => openSheet('#sort-dialog', '#sort-button'));
  for (const button of document.querySelectorAll('#sort-choices button')) button.addEventListener('click', () => sortBy(button.dataset.sort));
  for (const button of document.querySelectorAll('#view-switch button')) button.addEventListener('click', () => setCollectionView(button.dataset.view));
  $('#menu-button').addEventListener('click', () => openSheet('#menu-dialog', '#menu-button'));
  // Anything picked in the menu closes it first, so a window it opens gives the keyboard back to the
  // menu's button.
  $('#menu-dialog').addEventListener('click', (e) => e.target.closest('button, a') && $('#menu-dialog').close(), { capture: true });
  for (const sheet of document.querySelectorAll('.sheet')) sheet.addEventListener('click', onSheetClick);
  const rail = $('#az-rail');
  rail.addEventListener('pointerdown', onRailPointer);
  rail.addEventListener('pointermove', onRailPointer);
  rail.addEventListener('pointerup', endRailPointer);
  rail.addEventListener('pointercancel', endRailPointer);
  // The A to Z letters and Random's record stay below the header, whose height depends on the screen width.
  const headerHeight = () => {
    document.documentElement.style.setProperty('--header-h', `${$('.app-header').offsetHeight}px`);
    pageWidth();
  };
  headerHeight();
  window.addEventListener('resize', headerHeight);
  for (const button of document.querySelectorAll('.import-open')) button.addEventListener('click', openImport);
  $('#import-form').elements.text.addEventListener('input', previewImport);
  $('#import-format').addEventListener('change', previewImport);
  $('#import-file-btn').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', loadImportFile);
  $('#import-paste-btn').addEventListener('click', pasteInstead);
  $('#import-cancel').addEventListener('click', () => $('#import-dialog').close('cancel'));
  $('#import-dialog').addEventListener('close', onImportDialogClosed);
  $('#export-btn').addEventListener('click', exportBackup);

  $('#edit-dialog').addEventListener('close', onEditorClosed);
  $('#edit-cancel').addEventListener('click', () => $('#edit-dialog').close('cancel'));
  $('#edit-pressing-btn').addEventListener('click', togglePressingPicker);
  $('#pressing-filter').addEventListener('input', renderPressingList);
  $('#edit-form').elements.format.addEventListener('change', onEditFormat);
  // The disc in the dialog takes the vinyl color as you type it.
  $('#edit-own-pressing').addEventListener('input', () => {
    ownDraft.ownPressing = readPressingFields('#edit-own-pressing');
    renderVinylEditor();
  });
  for (const field of [$('#vinyl-hex'), $('#vinyl-hex-2')]) {
    field.addEventListener('input', typeHex);
    field.addEventListener('change', typeHex);
  }

  $('#search-form').addEventListener('submit', onSearchSubmit);
  $('#search-form').elements.q.addEventListener('input', onSearchInput);
  $('#scan-btn').hidden = !scanner.supported();
  $('#scan-btn').addEventListener('click', scan);
  $('#scan-cancel').addEventListener('click', stopScan);
  $('#scan-dialog').addEventListener('cancel', stopScan); // Escape, or the back gesture on Android
  $('#scan-video').addEventListener('playing', () => {
    clearTimeout(scanHintTimer);
    scanHintTimer = setTimeout(() => setStatus('#scan-hint', SCAN_HINT), SCAN_HINT_MS);
  });
  $('#shelf-btn').hidden = !scanner.supported();
  $('#shelf-btn').addEventListener('click', openShelf);
  $('#shelf-done').addEventListener('click', closeShelf);
  $('#shelf-dialog').addEventListener('cancel', closeShelf);
  $('#manual-form').addEventListener('submit', (event) => {
    event.preventDefault();
    saveManual(addWithUndo);
  });
  $('#manual-add').addEventListener('toggle', () => suggestGenres('#manual-genre-list'));
  $('#manual-wish').addEventListener('click', () => {
    if ($('#manual-form').reportValidity()) saveManual(wishWithUndo);
  });
  $('#add-format').addEventListener('change', (e) => store.setPref(WORDS[oneMedium()].addFormat, e.target.value));

  $('#spin-btn').addEventListener('click', () => pickAnother());
  $('#random-details').addEventListener('click', () => currentPick() && openRecord(pickId));
  $('#random-artist').addEventListener('change', () => {
    setStatus('#random-status', '');
    trail.cut(); // from here on, the next record is one by that artist
    endMove();
  });
  area().addEventListener('pointerdown', startDrag);
  area().addEventListener('pointermove', moveDrag);
  area().addEventListener('pointerup', (e) => drag && e.pointerId === drag.id && letGo(true, e.timeStamp));
  // The browser took the finger over, or lost it.
  for (const gone of ['pointercancel', 'lostpointercapture']) area().addEventListener(gone, (e) => drag && e.pointerId === drag.id && letGo(false));
  document.addEventListener('keydown', onRandomKey);
  // The record is as big as the space left for it, so a turned phone or a resized window draws it again.
  let areaTimer = null;
  new ResizeObserver(() => {
    clearTimeout(areaTimer);
    areaTimer = setTimeout(() => currentView() === 'random' && renderRandom(), 120);
  }).observe(area());

  $('#disco-artist').addEventListener('change', (e) => {
    const artist = S.collectionArtists(store.all()).find((a) => a.key === e.target.value);
    if (artist) openCollectionArtist(artist.name);
  });
  $('#artist-search-form').addEventListener('submit', onArtistSearch);
  $('#disco-refresh').addEventListener('click', () => disco && loadDiscography(disco.artist, true));
  $('#disco-copy').addEventListener('click', copyMissing);

  // Draws what's on screen again, after the collection or the format picked changes.
  function renderAll() {
    checkForKinds();
    renderSwitch();
    fillFormatSelects();
    renderCollection();
    renderResults();
    renderDiscography();
    renderRandom();
    if (currentView() === 'discography') renderDiscoArtists();
    if (currentView() === 'record') renderRecordPage();
    if (currentView() === 'stats') renderStats();
    if (currentView() === 'shared' && shared) renderShared();
  }

  store.onChange(() => {
    renderAll();
    // Records waiting for a lookup, from a backup or an edit, start one. Not after an error, though:
    // that waits for "Try again".
    if (!lookup.running && !lookup.error && store.all().some((record) => record.pendingLookup)) runLookups();
    scheduleGenres(GENRES_AFTER_CHANGE_MS);
    renderColorFinder();
    scheduleColorCheck(COLORS_AFTER_CHANGE_MS);
    if (store.hasNewer()) updater.check(); // another device runs a newer version already
  });

  for (const button of document.querySelectorAll('#stats-switch button')) {
    button.addEventListener('click', () => setStatsBy(button.dataset.by));
  }

  $('#sync-button').addEventListener('click', openSync);
  sync.onChange(renderSync);

  $('#news-version').textContent = news.LATEST;
  $('#news-dialog').addEventListener('close', onNewsAnswer);

  $('#share-btn').addEventListener('click', openShare);
  $('#share-send').addEventListener('click', sendShareLink);
  $('#share-form').addEventListener('submit', onShareSubmit);
  $('#share-name').addEventListener('change', (e) => onShareChange({ name: e.target.value }));
  for (const list of SHARE_LISTS) shareSwitch(list).addEventListener('change', (e) => onShareChange({ [list]: e.target.checked }));
  $('#shared-filter').addEventListener('input', renderShared);
  $('#shared-retry').addEventListener('click', openShared);
  for (const button of $('#shared-switch').children) {
    button.addEventListener('click', () => {
      shared.list = button.dataset.list;
      renderShared();
    });
  }
  sync.onChange(renderShare);
  sharing.onChange(renderShare);
  renderShare();
  window.addEventListener('storage', () => store.reload());
  window.addEventListener('hashchange', showView);
  renderSync();
  renderCollection();
  showView();
  if (store.all().some((record) => record.pendingLookup)) runLookups();
  scheduleGenres(GENRES_START_MS);
  returnToSpot();
  askAboutNews();
  // Without storage or a session to remember in, a reload could lose records or repeat, so the page stays as it is.
  if (store.persistent && session(() => true)) {
    updater.start();
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && updater.check());
    window.addEventListener('online', () => updater.check());
  }
})();
