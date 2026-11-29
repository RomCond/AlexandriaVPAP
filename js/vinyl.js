/*
 * What a record's disc looks like: the vinyl's color and pattern, and its center label.
 * - Reads the vinyl color from a pressing's MusicBrainz text, like "blue marbled" or "white vinyl".
 * - Finds the center label in a Cover Art Archive photo of the disc, and its main color.
 * - discLook() decides the disc's look for a record, and renderDisc() draws it.
 * Loaded as a plain script in the browser (window.Alexandria.vinyl), before js/store.js, and with require() in Node tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.Alexandria = root.Alexandria || {}).vinyl = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // How a known pressing's center label shows when Cover Art Archive has a photo of the disc:
  // 'photo' shows the photo itself, cropped to the label, where the label could be found in it.
  // 'color' always paints the label in the main color read from the photo.
  const LABEL_MODE = 'photo';

  // The patterns a disc can have. Each record's own choice, or a pressing's, is one of these.
  const PATTERNS = ['solid', 'splatter', 'marbled', 'clear'];
  const HEX = /^#[0-9a-f]{6}$/;
  const BLACK = '#111111';
  // A clear record with no tint named.
  const CLEAR = '#dfe3e8';

  // ---------- Reading the color from text ----------

  const COLORS = {
    black: '#111111', white: '#f2f2f2', red: '#c8102e', crimson: '#a6192e', maroon: '#6d1a2a', burgundy: '#6d1a2a', oxblood: '#5a1620', cherry: '#b0123a',
    pink: '#f08bb4', rose: '#e8a0b4', magenta: '#c2185b', 'hot pink': '#ff3fa4', orange: '#f28a1e', tangerine: '#f28a1e', peach: '#f6b98a', coral: '#f47c6c',
    yellow: '#f5d000', gold: '#c9a227', mustard: '#d4a72c', lemon: '#f6e35a', canary: '#ffe135', cream: '#efe6c8', beige: '#d9c8a0', bone: '#e3dac9', milky: '#eeeae0',
    green: '#2e8b3a', 'sea glass': '#a9d1c2', mint: '#a8e0c0', olive: '#7a7b3a', lime: '#9acd32', emerald: '#1f8a5b', 'forest green': '#1e5631', jade: '#3a9d7a', teal: '#1a8a8a',
    blue: '#1f5fbf', 'light blue': '#8ec5ea', 'sky blue': '#87c8f0', 'baby blue': '#a6cfee', navy: '#1b2a4a', cobalt: '#1f4bb0', aqua: '#3fc6d0', turquoise: '#30c0c0', cyan: '#2ec4d6', 'royal blue': '#2a4fb5',
    purple: '#6a3d9a', violet: '#7f4fc9', lavender: '#b9a6e0', lilac: '#c8a2c8', grape: '#6f2da8', indigo: '#3f3d9b', plum: '#6e2c5c',
    brown: '#6b4226', tan: '#c9a57a', bronze: '#8c6a3a', copper: '#b06a3b', silver: '#b8bcc2', grey: '#8a8a8a', gray: '#8a8a8a', smoke: '#7a7a80', smokey: '#7a7a80',
    apricot: '#f4a259', mahogany: '#5e2a1e', blood: '#8a0b14', wine: '#6d1a2a', pearl: '#ece9e2', bubblegum: '#f7a1c4', lapis: '#26619c', sky: '#87c8f0', sea: '#2f7fa0',
    clear: null, transparent: null, crystal: null, 'coke bottle': '#bfe3cf',
  };
  // What the text says about the disc besides its colors, and the pattern each one draws as.
  const TEXT_PATTERNS = [
    ['picture disc', /picture[\s-]?dis[ck]/i, null],
    ['splatter', /splatter|spatter/i, 'splatter'],
    ['marbled', /marble|swirl|\bsmoke[dy]?\b|galaxy|vortex/i, 'marbled'],
    ['split', /\bsplit\b|half\s*(and|&|\/)\s*half/i, null],
    ['translucent', /translucent|transparent|see[\s-]?through/i, 'clear'],
    ['clear', /\bclear\b|crystal/i, 'clear'],
    ['glow in the dark', /glow[\s-]in[\s-]the[\s-]dark/i, null],
    ['colored', /colou?red\s+vinyl|colou?r\s+vinyl|colou?red\s+(?:LP|wax|edition|variant)/i, null],
  ];
  const WORDS = Object.keys(COLORS).sort((a, b) => b.length - a.length);
  // Color words that name something else.
  const NOT_COLOR = /back to black|gold disc|gold record|blue note|black sabbath|black album|purple rain|gold standard|silver jubilee|red hot|green day|black sticker|black friday/gi;
  // "gold label" or "white / silver labels": the center label's color, not the vinyl's.
  const LABEL_TEXT = new RegExp(`((?:\\b(?:${WORDS.join('|')})\\b[\\s/&,+-]*(?:and)?[\\s/&,+-]*){1,3})labels?\\b`, 'gi');
  // In a long annotation, only a color right before "vinyl", "wax", "LP", "disc" or "pressing" counts.
  const ANNOTATION_COLOR = new RegExp(`((?:\\b(?:${WORDS.join('|')}|splatter|marbled?|translucent|transparent|opaque)\\b[\\s/&,+-]*(?:and|with|in)?[\\s/&,+-]*){1,4})(?:colou?red\\s+)?(?:vinyl|wax|\\bLP\\b|disc|pressing)`, 'gi');

  const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /*
   * The vinyl's colors and pattern as text describes them: { words, colors, pattern, features } or null.
   * Short text, like a release's disambiguation, is read loosely. Pass { loose: false } for a long
   * annotation. The album's title is left out, so "Blue" by Joni Mitchell isn't blue vinyl.
   */
  function parseVinylText(text, { title = '', loose = true } = {}) {
    let s = String(text || '').replace(NOT_COLOR, ' ').replace(LABEL_TEXT, ' ');
    if (title) s = s.replace(new RegExp(`\\b${escapeRegExp(title)}\\b`, 'gi'), ' ');
    if (!loose) s = `${(s.match(ANNOTATION_COLOR) || []).join(' ; ')} ${(s.match(/picture[\s-]?dis[ck]|colou?red vinyl/gi) || []).join(' ')}`;
    if (!s.trim()) return null;
    const features = TEXT_PATTERNS.filter(([, re]) => re.test(s));
    const lower = ` ${s.toLowerCase().replace(/[^a-z0-9/&+-]+/g, ' ')} `;
    let rest = lower;
    const words = [];
    for (const word of WORDS) {
      if (new RegExp(`[ /&+-]${word}[ /&+-]`).test(rest)) {
        words.push(word);
        rest = rest.split(word).join(' ');
      }
    }
    if (!features.length && !words.length) return null;
    words.sort((a, b) => lower.indexOf(a) - lower.indexOf(b));
    const pattern = (features.find(([, , drawn]) => drawn) || [])[2] || null;
    return {
      words,
      colors: words.map((word) => COLORS[word]).filter(Boolean),
      pattern,
      features: features.map(([name]) => name),
    };
  }

  const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

  /*
   * A pressing's vinyl as its MusicBrainz release states it, from the disambiguation and annotation that
   * browsing with inc=annotation returns: { colors, pattern, note }. colors holds up to two, the main
   * color first. note is a few words for people, like "Blue marbled", or '' when the text says nothing.
   */
  function pressingVinyl(release) {
    const title = (release && release.title) || '';
    // A long disambiguation is read like an annotation.
    const disambiguation = (release && release.disambiguation) || '';
    const parsed = parseVinylText(disambiguation, { title, loose: disambiguation.length <= 60 })
      || parseVinylText(release && release.annotation, { title, loose: false });
    if (!parsed) return { colors: [], pattern: null, note: '' };
    const extra = parsed.features.filter((name) => name !== 'colored' || !parsed.words.length);
    const words = [...parsed.words, ...extra.filter((name) => !parsed.words.includes(name))];
    const note = capitalize(words.map((word) => (word === 'colored' ? 'colored vinyl' : word)).join(' '));
    return { colors: parsed.colors.slice(0, 2), pattern: parsed.pattern, note };
  }

  // ---------- Colors ----------

  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const hexOf = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
  const mix = (hex, other, amount) => hexOf(rgbOf(hex).map((v, i) => v + (rgbOf(other)[i] - v) * amount));
  const lightness = (rgb) => (Math.max(...rgb) + Math.min(...rgb)) / 510;
  const isLight = (hex) => lightness(rgbOf(hex)) > 0.55;
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // ---------- Finding the label in a photo of the disc ----------

  // The few main colors among some pixels, the biggest group first. Seeded from the first pixel, then
  // each next seed the pixel farthest from the seeds so far, so the same pixels give the same answer.
  function mainColors(pixels, k = 3) {
    if (pixels.length < k) return [];
    const seeds = [pixels[0]];
    while (seeds.length < k) {
      let best = pixels[0];
      let bestDistance = -1;
      for (const p of pixels) {
        const d = Math.min(...seeds.map((c) => distance(p, c)));
        if (d > bestDistance) {
          bestDistance = d;
          best = p;
        }
      }
      seeds.push(best);
    }
    let groups = [];
    for (let round = 0; round < 10; round++) {
      groups = seeds.map(() => []);
      for (const p of pixels) {
        let nearest = 0;
        for (let i = 1; i < seeds.length; i++) if (distance(p, seeds[i]) < distance(p, seeds[nearest])) nearest = i;
        groups[nearest].push(p);
      }
      groups.forEach((group, i) => {
        if (group.length) seeds[i] = [0, 1, 2].map((j) => group.reduce((sum, p) => sum + p[j], 0) / group.length);
      });
    }
    return groups.map((group, i) => ({ color: seeds[i], share: group.length / pixels.length })).sort((a, b) => b.share - a.share);
  }

  function median(pixels) {
    if (!pixels.length) return null;
    return [0, 1, 2].map((j) => pixels.map((p) => p[j]).sort((a, b) => a - b)[pixels.length >> 1]);
  }

  const RINGS = 50;

  /*
   * Finds the center label in a Cover Art Archive "Medium" photo, assuming the disc is centered.
   * pixels is { data, width, height }, as canvas getImageData returns it. vinylColor is the color the
   * pressing's text names, if any, which helps tell colored vinyl from a label filling the frame.
   * Returns { kind, crop, color }:
   * - kind 'closeup': the label fills the photo, as in most of them. crop is the circle in the middle.
   * - kind 'disc': the photo shows the whole disc, and the label's edge was found. crop is the label.
   * - kind 'unsure': neither is clear, so crop is null and only the color should be used.
   * crop is [x, y, r]: the label's center and radius as fractions of the photo's width.
   * color is the label's main color as #rrggbb.
   */
  function analyzeLabelPhoto({ data, width, height }, { vinylColor = null } = {}) {
    const cx = width / 2;
    const cy = height / 2;
    const radius = 0.49 * Math.min(width, height);
    const rings = Array.from({ length: RINGS }, () => []);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius;
        if (d >= 1) continue;
        const i = (y * width + x) * 4;
        rings[Math.floor(d * RINGS)].push([data[i], data[i + 1], data[i + 2]]);
      }
    }
    // The pixels between two distances from the center, as fractions of the radius.
    const between = (from, to) => rings.slice(Math.floor(from * RINGS), Math.ceil(to * RINGS)).flat();
    const colorBetween = (from, to) => {
      const groups = mainColors(between(from, to));
      return groups.length ? hexOf(groups[0].color) : null;
    };
    const result = (kind, labelRadius) => ({
      kind,
      crop: kind === 'unsure' ? null : [cx / width, cy / width, (labelRadius * radius) / width].map((v) => Math.round(v * 1000) / 1000),
      // Away from the spindle hole and the label's edge.
      color: colorBetween(0.3 * labelRadius, 0.85 * labelRadius),
    });

    if (Math.max(width, height) / Math.min(width, height) > 1.3) return result('unsure', 1 / 3);

    // Whole-disc photos have a band of plain vinyl around the label: black, the color the text names,
    // or at least one even color.
    const band = between(0.6, 0.9);
    const bandColor = median(band);
    const plain = band.filter((p) => distance(p, bandColor) < 45).length / band.length;
    const named = Boolean(vinylColor && HEX.test(vinylColor) && distance(bandColor, rgbOf(vinylColor)) < 90);
    const vinylBand = plain > 0.6 && (lightness(bandColor) < 0.2 || named || plain > 0.8);
    // Going inward, the label starts at the first ring unlike the vinyl.
    let edge = null;
    for (let step = 28; step >= 9 && vinylBand && edge === null; step--) {
      const ring = median(between((step - 1) / 50, step / 50));
      if (ring && distance(ring, bandColor) > 70) edge = step / 50;
    }
    // A close-up shows the label's edge near the photo's edge, with vinyl in the corners: black, or
    // the color the text names.
    const corners = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius < 1.06) continue;
        const i = (y * width + x) * 4;
        corners.push([data[i], data[i + 1], data[i + 2]]);
      }
    }
    const cornerColor = median(corners);
    const vinylCorners = corners.length > 0
      && (corners.filter((p) => lightness(p) < 0.25).length / corners.length > 0.6 || (vinylColor && HEX.test(vinylColor) && distance(cornerColor, rgbOf(vinylColor)) < 90))
      && distance(cornerColor, median(between(0.8, 0.96))) > 60;
    if (edge !== null && edge >= 0.2 && edge <= 0.52) return result('disc', edge * 0.97);
    if (vinylCorners && !vinylBand) return result('closeup', 1);
    return result('unsure', 1 / 3);
  }

  // ---------- The disc's look ----------

  /*
   * How a record's disc looks: { vinyl: { color, accent, pattern, source }, label: { color, photo, source } }.
   * - The vinyl is the record's own choice when it has one (source 'manual'), else the color its
   *   pressing's text names ('pressing'), else black ('default').
   * - The label is the pressing's photo ('photo'), when LABEL_MODE is 'photo' and the label was found in
   *   it, else the color read from that photo ('pressing'), else the album cover's color ('cover').
   *   photo is { url, crop } or null.
   * coverColor is the album cover's main color, which the app reads and passes in.
   */
  function discLook(record, { coverColor = null, labelMode = LABEL_MODE } = {}) {
    const pressing = pressingOf(record);
    let vinyl = { color: BLACK, accent: null, pattern: 'solid', source: 'default' };
    if (record.vinyl) {
      vinyl = { color: record.vinyl.color, accent: null, pattern: record.vinyl.pattern, source: 'manual' };
    } else if (pressing && (pressing.colors.length || pressing.pattern)) {
      const pattern = pressing.pattern || 'solid';
      const color = pressing.colors[0] || (pattern === 'clear' ? CLEAR : BLACK);
      vinyl = { color, accent: pressing.colors[1] || null, pattern, source: 'pressing' };
    }
    if (!vinyl.accent) vinyl.accent = autoAccent(vinyl.color, vinyl.pattern);

    const label = pressing && pressing.label;
    if (label && label.image && label.crop && labelMode === 'photo') {
      return { vinyl, label: { color: label.color || coverColor, photo: { url: labelPhotoUrl(record.releaseId, label.image), crop: label.crop }, source: 'photo' } };
    }
    if (label && label.color) return { vinyl, label: { color: label.color, photo: null, source: 'pressing' } };
    return { vinyl, label: { color: coverColor, photo: null, source: 'cover' } };
  }

  // The second color of a splatter or marbled disc with only one color given.
  function autoAccent(color, pattern) {
    if (pattern === 'splatter') return isLight(color) ? '#1a1a1a' : '#f4f1ea';
    if (pattern === 'marbled') return isLight(color) ? mix(color, '#000000', 0.35) : mix(color, '#ffffff', 0.55);
    return color;
  }

  // The pressing looked up for the record's own pressing, or null when there is none yet.
  function pressingOf(record) {
    const pressing = record && record.pressing;
    return pressing && record.releaseId && pressing.id === record.releaseId ? pressing : null;
  }

  // The 250px Cover Art Archive thumbnail of a release's image.
  function labelPhotoUrl(releaseId, imageId) {
    return `https://coverartarchive.org/release/${releaseId}/${imageId}-250.jpg`;
  }

  // A small random number source, so a record's splatter and swirls come out the same each time.
  function seeded(text) {
    let state = 2166136261;
    for (let i = 0; i < text.length; i++) state = Math.imul(state ^ text.charCodeAt(i), 16777619);
    return () => {
      state = Math.imul(state ^ (state >>> 15), 2246822507);
      state = Math.imul(state ^ (state >>> 13), 3266489909);
      return ((state ^= state >>> 16) >>> 0) / 4294967296;
    };
  }

  const svgUrl = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

  // Speckles of the accent color, a few of them big, spread over the grooves.
  function splatterLayer(accent, random) {
    const dots = [];
    for (let i = 0; i < 70; i++) {
      const angle = random() * Math.PI * 2;
      const at = 22 + Math.sqrt(random()) * 27;
      const size = random() < 0.1 ? 1.1 + random() * 1.1 : 0.3 + random() * 0.7;
      const x = (50 + Math.cos(angle) * at).toFixed(1);
      const y = (50 + Math.sin(angle) * at).toFixed(1);
      dots.push(`<ellipse cx="${x}" cy="${y}" rx="${size.toFixed(2)}" ry="${(size * (0.6 + random() * 0.5)).toFixed(2)}" transform="rotate(${Math.round(random() * 180)} ${x} ${y})"/>`);
    }
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="${accent}">${dots.join('')}</g></svg>`);
  }

  // Clouds of the accent color, swirled around the center like poured vinyl.
  function marbledLayer(accent, random) {
    const seed = Math.floor(random() * 1000);
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><filter id="m" x="0" y="0" width="100%" height="100%">`
      + `<feTurbulence type="fractalNoise" baseFrequency="0.011 0.03" numOctaves="3" seed="${seed}"/>`
      + `<feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 5.2"/>`
      + `<feComposite in="SourceGraphic" operator="in"/></filter>`
      + `<g transform="rotate(${Math.round(random() * 360)} 100 100)"><rect width="200" height="200" fill="${accent}" filter="url(#m)"/></g></svg>`);
  }

  /*
   * The disc's look as CSS: custom properties for .vinyl-disc (see the CSS) and the label's photo, if any.
   * seed keeps a record's splatter and swirls the same each time it shows.
   */
  function discStyle(look, seed = '') {
    const { color, accent, pattern } = look.vinyl;
    const random = seeded(`${seed}|${pattern}|${color}|${accent}`);
    const light = isLight(color);
    const clear = pattern === 'clear';
    // Plain black vinyl keeps the theme's own black and grooves.
    const black = color === BLACK && pattern === 'solid';
    const props = {
      '--vinyl-color': black ? 'var(--vinyl)' : clear ? `${color}8c` : color,
      // Grooves are a little lighter than dark vinyl, and a little darker than light vinyl.
      '--vinyl-lines': black ? 'var(--vinyl-groove)' : `${mix(color, light ? '#000000' : '#ffffff', light ? 0.12 : 0.1)}${clear ? '50' : '80'}`,
      '--vinyl-pattern': pattern === 'splatter' ? splatterLayer(accent, random) : pattern === 'marbled' ? marbledLayer(accent, random) : 'none',
      '--disc-label': look.label.color || 'var(--label, var(--accent))',
    };
    return { props, pattern, photo: look.label.photo };
  }

  /*
   * Draws a record's disc into el, which has the vinyl-disc class. The label is a child element, so a
   * photo can be cropped to a circle.
   */
  function renderDisc(el, look, seed) {
    const { props, pattern, photo } = discStyle(look, seed);
    for (const [name, value] of Object.entries(props)) el.style.setProperty(name, value);
    el.dataset.pattern = pattern;
    el.dataset.vinylSource = look.vinyl.source;
    el.dataset.labelSource = look.label.source;
    let label = el.querySelector('.disc-label');
    if (!label) {
      label = el.ownerDocument.createElement('div');
      label.className = 'disc-label';
      el.append(label);
    }
    const img = label.querySelector('img');
    if (!photo) {
      if (img) img.remove();
      return;
    }
    const [x, y, r] = photo.crop;
    // The photo is scaled so the label's circle fills this element, and moved so its center is here.
    const scale = 100 / (2 * r);
    const shown = img || label.appendChild(el.ownerDocument.createElement('img'));
    shown.alt = '';
    shown.decoding = 'async';
    shown.style.width = `${scale}%`;
    shown.style.left = `${50 - x * scale}%`;
    shown.style.top = `${50 - y * scale}%`;
    // Until the photo loads, or if it never does, the label's color shows.
    shown.classList.remove('shown');
    shown.onload = () => shown.classList.add('shown');
    shown.onerror = () => shown.remove();
    if (shown.getAttribute('src') !== photo.url) shown.src = photo.url;
    else if (shown.complete && shown.naturalWidth) shown.classList.add('shown');
  }

  // ---------- Checking saved values ----------

  // A record's own vinyl choice as saved or sent by another device: { color, pattern } or null.
  function cleanVinyl(input) {
    if (!input || typeof input !== 'object' || !HEX.test(input.color)) return null;
    return { color: input.color, pattern: PATTERNS.includes(input.pattern) ? input.pattern : 'solid' };
  }

  const cleanColor = (value) => (HEX.test(value) ? value : null);

  /*
   * What was looked up about a record's pressing, as saved or sent by another device, or null.
   * { id, colors, pattern, note, about, label }. about is the pressing's year, country and label, like
   * "1959 · US · Columbia CL 1355". label is null until the photo was looked for, then
   * { image, crop, color }, each null when not found. image is a Cover Art Archive image id.
   */
  function cleanPressing(input) {
    if (!input || typeof input !== 'object' || typeof input.id !== 'string' || !input.id) return null;
    const label = input.label && typeof input.label === 'object' ? input.label : null;
    const crop = label && Array.isArray(label.crop) && label.crop.length === 3 && label.crop.every((v) => typeof v === 'number' && v >= 0 && v <= 2) && label.crop[2] > 0 ? label.crop : null;
    const image = label && /^\d{1,20}$/.test(String(label.image || '')) ? String(label.image) : null;
    return {
      id: input.id,
      colors: (Array.isArray(input.colors) ? input.colors : []).filter((c) => HEX.test(c)).slice(0, 2),
      pattern: PATTERNS.includes(input.pattern) ? input.pattern : null,
      note: typeof input.note === 'string' ? input.note.slice(0, 80) : '',
      about: typeof input.about === 'string' ? input.about.slice(0, 120) : '',
      label: label ? { image, crop: image ? crop : null, color: cleanColor(label.color) } : null,
    };
  }

  return {
    LABEL_MODE,
    PATTERNS,
    COLORS,
    parseVinylText,
    pressingVinyl,
    analyzeLabelPhoto,
    discLook,
    discStyle,
    renderDisc,
    pressingOf,
    labelPhotoUrl,
    cleanVinyl,
    cleanPressing,
  };
});
