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
  // 'split' is two halves, and 'color-in-color' one color inside a ring of another.
  const PATTERNS = ['solid', 'splatter', 'marbled', 'split', 'color-in-color', 'clear'];
  // The patterns drawn with a second color.
  const TWO_COLOR = ['splatter', 'marbled', 'split', 'color-in-color'];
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
    ['color in color', /colou?r[\s-]in[\s-]colou?r/i, 'color-in-color'],
    ['marbled', /marble|swirl|\bsmoke[dy]?\b|galaxy|vortex/i, 'marbled'],
    ['split', /\bsplit\b|\bhalf\b[\s-]*(?:and|&|\/|n)?[\s-]*\bhalf\b|\bhalf\b[^,;]*\bhalf\b|\b[ab][\s-]?side\s*[/&]\s*[ab][\s-]?side\b/i, 'split'],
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
  const ANNOTATION_COLOR = new RegExp(`((?:\\b(?:${WORDS.join('|')}|splatter|marbled?|split|half|translucent|transparent|opaque)\\b[\\s/&,+-]*(?:and|with|in)?[\\s/&,+-]*){1,4})(?:colou?red\\s+)?(?:vinyl|wax|\\bLP\\b|disc|pressing)`, 'gi');

  // "yellow in red": one color inside a ring of the other.
  const COLOR_IN_COLOR = new RegExp(`\\b(?:${WORDS.join('|')})[\\s-]+in[\\s-]+(?:a[\\s-]+)?(?:${WORDS.join('|')})\\b`, 'i');
  // "green splatter on red": the color named last is the base.
  const ON_BASE = /\b(?:splatter|spatter|marbled?|swirl\w*)\s+on\b/i;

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
    let features = TEXT_PATTERNS.filter(([name, re]) => re.test(s) || (name === 'color in color' && COLOR_IN_COLOR.test(s)));
    const lower = ` ${s.toLowerCase().replace(/[^a-z0-9/&+-]+/g, ' ')} `;
    let rest = lower;
    const words = [];
    for (const word of WORDS) {
      if (new RegExp(`[ /&+-]${word}[ /&+-]`).test(rest)) {
        words.push(word);
        rest = rest.split(word).join(' ');
      }
    }
    words.sort((a, b) => lower.indexOf(a) - lower.indexOf(b));
    // Split and color in color need two colors, so a "split LP" by two bands isn't a split disc.
    if (words.length < 2) features = features.filter(([name]) => name !== 'split' && name !== 'color in color');
    if (!features.length && !words.length) return null;
    const pattern = (features.find(([, , drawn]) => drawn) || [])[2] || null;
    // The base color comes first: the outer ring of "yellow in red", and the color under "splatter on".
    if (pattern === 'color-in-color' || (ON_BASE.test(s) && words.length > 1)) words.reverse();
    return {
      words,
      // A clear half or ring shows as the plain clear tint.
      colors: words.map((word) => COLORS[word] || (TWO_COLOR.includes(pattern) && pattern !== 'splatter' ? CLEAR : null)).filter(Boolean),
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
    const colors = parsed.colors.slice(0, 2);
    const [base, other] = parsed.words;
    if (parsed.pattern === 'split' && other) return { colors, pattern: 'split', note: capitalize(`${base}/${other} split`) };
    if (parsed.pattern === 'color-in-color' && other) return { colors, pattern: 'color-in-color', note: capitalize(`${other} in ${base}`) };
    const extra = parsed.features.filter((name) => name !== 'colored' || !parsed.words.length);
    const words = [...parsed.words, ...extra.filter((name) => !parsed.words.includes(name))];
    const note = capitalize(words.map((word) => (word === 'colored' ? 'colored vinyl' : word)).join(' '));
    return { colors, pattern: parsed.pattern, note };
  }

  /*
   * What a pressing's row in the picker says about it, as { vinyl, note }. vinyl is pressingVinyl's note.
   * note is MusicBrainz's own note, or '' when the row says the same already. A note that names the
   * color and more, like "shop exclusive red vinyl", stands in for vinyl, so the color shows once.
   */
  const VINYL_WORDS = ['vinyl', 'lp', 'record', 'disc', 'pressing', 'colored', 'coloured'];
  const wordsOf = (text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  function pressingText(pressing, vinyl) {
    const { title, date, country, labels, media, disambiguation: note } = pressing;
    const said = new Set([...VINYL_WORDS, ...wordsOf([date, country, labels, media, vinyl].join(' '))]);
    if (wordsOf(note).every((word) => said.has(word))) return { vinyl, note: '' };
    return { vinyl: pressingVinyl({ title, disambiguation: note }).note ? '' : vinyl, note };
  }

  /*
   * An album's vinyl pressings, as musicbrainz.js getPressings lists them, grouped by how the disc
   * looks: the colors and pattern their notes name. Pressings noted as plain black, or with no color
   * noted, are left out, so an album of black pressings has no looks. One pressing stands for each
   * look: one whose cover art includes more than the sleeve (extraArt), since that may be a photo of
   * the disc and its label, then the earliest. The LOOKS_KEPT looks with the most pressings are kept,
   * in date order: [{ releaseId, colors, pattern, note, about, year, country, front }]. front says the
   * pressing has its own front cover in the Cover Art Archive.
   */
  const LOOKS_KEPT = 8;
  function pressingLooks(pressings) {
    const groups = new Map();
    for (const pressing of pressings || []) {
      const look = pressingVinyl(pressing);
      const plainBlack = look.colors.length === 1 && look.colors[0] === BLACK && !look.pattern;
      if ((!look.colors.length && !look.pattern) || plainBlack) continue;
      const key = `${look.colors.join('+')}|${look.pattern || 'solid'}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ pressing, look });
    }
    const date = (pressing) => pressing.date || '9999';
    const better = (a, b) => Number(Boolean(b.pressing.extraArt)) - Number(Boolean(a.pressing.extraArt))
      || date(a.pressing).localeCompare(date(b.pressing)) || a.pressing.id.localeCompare(b.pressing.id);
    return [...groups.values()]
      .map((members) => ({ count: members.length, ...members.sort(better)[0] }))
      .sort((a, b) => b.count - a.count || date(a.pressing).localeCompare(date(b.pressing)))
      .slice(0, LOOKS_KEPT)
      .sort((a, b) => date(a.pressing).localeCompare(date(b.pressing)) || a.look.note.localeCompare(b.look.note))
      .map(({ pressing, look }) => {
        const year = (/^\d{4}/.exec(pressing.date || '') || [''])[0];
        return {
          releaseId: pressing.id,
          ...look,
          about: [year, pressing.country, pressing.labels].filter(Boolean).join(' · '),
          year,
          country: pressing.country || '',
          front: Boolean(pressing.front),
        };
      });
  }

  // Looks as saved with a record or sent by another device, cleaned like a pressing.
  function cleanLooks(list) {
    return (Array.isArray(list) ? list : []).slice(0, LOOKS_KEPT).flatMap((item) => {
      const pressing = item && cleanPressing({ ...item, id: item.releaseId });
      if (!pressing || (!pressing.colors.length && !pressing.pattern)) return [];
      return [{
        releaseId: pressing.id,
        colors: pressing.colors,
        pattern: pressing.pattern,
        note: pressing.note,
        about: pressing.about,
        year: /^\d{4}$/.test(item.year) ? item.year : '',
        country: typeof item.country === 'string' ? item.country.slice(0, 4) : '',
        front: item.front === true,
      }];
    });
  }

  // ---------- Colors ----------

  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const hexOf = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
  const mix = (hex, other, amount) => hexOf(rgbOf(hex).map((v, i) => v + (rgbOf(other)[i] - v) * amount));
  const lightness = (rgb) => (Math.max(...rgb) + Math.min(...rgb)) / 510;
  const isLight = (hex) => lightness(rgbOf(hex)) > 0.55;
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // A color typed as #rgb or #rrggbb, with or without the #, as #rrggbb. null when it isn't one.
  function parseHex(text) {
    const m = String(text || '').trim().toLowerCase().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/);
    if (!m) return null;
    return `#${m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]}`;
  }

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
   * How a record's disc looks: { vinyl: { color, color2, pattern, source }, label: { color, photo, source } }.
   * - The vinyl is the record's own choice when it has one (source 'manual'), else the color you typed
   *   in its pressing details ('typed'), else the color its pressing's text names ('pressing'), else
   *   black ('default'). color2 is the second color of a
   *   two-color pattern: the one chosen or named, else one that goes with color.
   * - The label is the pressing's photo ('photo'), when LABEL_MODE is 'photo' and the label was found in
   *   it, else the color read from that photo ('pressing'), else the album cover's color ('cover').
   *   photo is { url, crop } or null.
   * coverColor is the album cover's main color, which the app reads and passes in.
   */
  function discLook(record, { coverColor = null, labelMode = LABEL_MODE } = {}) {
    const pressing = pressingOf(record);
    let vinyl = { color: BLACK, color2: null, pattern: 'solid', source: 'default' };
    if (record.vinyl) {
      vinyl = { color: record.vinyl.color, color2: record.vinyl.color2 || null, pattern: record.vinyl.pattern, source: 'manual' };
    } else {
      const named = (look, source) => {
        if (!look || !(look.colors.length || look.pattern)) return null;
        const pattern = look.pattern || 'solid';
        const color = look.colors[0] || (pattern === 'clear' ? CLEAR : BLACK);
        return { color, color2: look.colors[1] || null, pattern, source };
      };
      const typed = record.ownPressing && record.ownPressing.note;
      vinyl = named(typed && parseVinylText(typed), 'typed') || named(pressing, 'pressing') || vinyl;
    }
    if (!vinyl.color2) vinyl.color2 = autoColor2(vinyl.color, vinyl.pattern);

    const label = pressing && pressing.label;
    if (label && label.image && label.crop && labelMode === 'photo') {
      return { vinyl, label: { color: label.color || coverColor, photo: { url: labelPhotoUrl(record.releaseId, label.image), crop: label.crop }, source: 'photo' } };
    }
    if (label && label.color) return { vinyl, label: { color: label.color, photo: null, source: 'pressing' } };
    return { vinyl, label: { color: coverColor, photo: null, source: 'cover' } };
  }

  // The second color of a two-color pattern with only one color given.
  function autoColor2(color, pattern) {
    const light = isLight(color);
    if (pattern === 'splatter') return light ? '#1a1a1a' : '#f4f1ea';
    if (pattern === 'marbled') return light ? mix(color, '#000000', 0.35) : mix(color, '#ffffff', 0.55);
    if (pattern === 'split') return light ? BLACK : '#f2f2f2';
    if (pattern === 'color-in-color') return light ? mix(color, '#000000', 0.45) : mix(color, '#ffffff', 0.6);
    return color;
  }

  // The pressing looked up for the record's own pressing, or null when there is none yet.
  function pressingOf(record) {
    const pressing = record && record.pressing;
    return pressing && record.releaseId && pressing.id === record.releaseId ? pressing : null;
  }

  // The Cover Art Archive image id of the front cover a record shows instead of its album's: its
  // pressing's own front, unless you chose the album's cover. null shows the album's cover.
  function shownFront(record) {
    const pressing = pressingOf(record);
    return pressing && pressing.front && !record.albumCover ? pressing.front : null;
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

  // Smooth 3D gradient noise from -1 to 1, shuffled by random. Three dimensions let the marble wrap
  // around the center with no seam.
  function gradientNoise(random) {
    const perm = new Uint8Array(512);
    const order = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let i = 0; i < 512; i++) perm[i] = order[i & 255];
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const lerp = (a, b, t) => a + (b - a) * t;
    const grad = (hash, x, y, z) => {
      const h = hash & 15;
      const u = h < 8 ? x : y;
      const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
      return (h & 1 ? -u : u) + (h & 2 ? -v : v);
    };
    const noise = (x, y, z) => {
      const fx = Math.floor(x);
      const fy = Math.floor(y);
      const fz = Math.floor(z);
      const X = fx & 255;
      const Y = fy & 255;
      const Z = fz & 255;
      x -= fx;
      y -= fy;
      z -= fz;
      const u = fade(x);
      const v = fade(y);
      const w = fade(z);
      const A = perm[X] + Y;
      const B = perm[X + 1] + Y;
      const AA = perm[A] + Z;
      const AB = perm[A + 1] + Z;
      const BA = perm[B] + Z;
      const BB = perm[B + 1] + Z;
      return lerp(
        lerp(lerp(grad(perm[AA], x, y, z), grad(perm[BA], x - 1, y, z), u), lerp(grad(perm[AB], x, y - 1, z), grad(perm[BB], x - 1, y - 1, z), u), v),
        lerp(lerp(grad(perm[AA + 1], x, y, z - 1), grad(perm[BA + 1], x - 1, y, z - 1), u), lerp(grad(perm[AB + 1], x, y - 1, z - 1), grad(perm[BB + 1], x - 1, y - 1, z - 1), u), v),
        w);
    };
    // Several octaves of it, each finer and fainter.
    return (x, y, z, octaves) => {
      let sum = 0;
      let amp = 0.5;
      let f = 1;
      for (let i = 0; i < octaves; i++) {
        sum += amp * noise(x * f, y * f, z * f);
        amp *= 0.5;
        f *= 2.03;
      }
      return sum;
    };
  }

  const smoothstep = (from, to, x) => {
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };

  /*
   * How much of color2 shows at each point of a marbled disc, from 0 to 1. Real marbled vinyl is a
   * puck of two colors pressed flat, so it is mostly the first color with the second blended in
   * soft, uneven patches, and short streaks pushed outward that lean back a little against the
   * turn. A few thin veins are sharper. Some parts of the disc are busier than others.
   */
  function marbleField(random) {
    const fbm = gradientNoise(random);
    const turn = random() * Math.PI * 2;
    const lean = 0.35 + random() * 0.25;
    // Some pressings carry more of the second color than others.
    const amount = random() * 0.08 - 0.03;
    // The angle the streaks follow: outward they lean back a little against the turn.
    const streakAngle = (x, y, lr, warp) => Math.atan2(y, x) + turn + lean * lr + 0.45 * warp;
    // The broad, soft parts change slowly, so they are worked out on a coarse grid and blended.
    const N = 96;
    const coarse = new Float32Array((N + 1) * (N + 1) * 3);
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const x = (i / N) * 2 - 1;
        const y = (j / N) * 2 - 1;
        const k = (j * (N + 1) + i) * 3;
        const warp = fbm(x * 1.3, y * 1.3, 1.7, 2);
        const lr = Math.log(Math.max(0.3, Math.hypot(x, y)));
        const a = streakAngle(x, y, lr, warp);
        coarse[k] = warp;
        coarse[k + 1] = 0.75 * fbm(x * 2 + 5, y * 2, 4.1, 3) + 0.45 * fbm(Math.cos(a) * 5, Math.sin(a) * 5, lr * 4 + 0.3 * warp + 20, 3);
        coarse[k + 2] = fbm(x * 1.1, y * 1.1 + 9, 6.3, 2);
      }
    }
    const smooth = (x, y, c) => {
      const fx = ((x + 1) / 2) * N;
      const fy = ((y + 1) / 2) * N;
      const i = Math.min(N - 1, Math.max(0, Math.floor(fx)));
      const j = Math.min(N - 1, Math.max(0, Math.floor(fy)));
      const u = Math.min(1, Math.max(0, fx - i));
      const v = Math.min(1, Math.max(0, fy - j));
      const k = (j * (N + 1) + i) * 3 + c;
      const row = (N + 1) * 3;
      const top = coarse[k] + (coarse[k + 3] - coarse[k]) * u;
      const bottom = coarse[k + row] + (coarse[k + row + 3] - coarse[k + row]) * u;
      return top + (bottom - top) * v;
    };
    return (x, y, r, px) => {
      const warp = smooth(x, y, 0);
      const cloud = smooth(x, y, 1);
      const busy = smoothstep(-0.25, 0.3, smooth(x, y, 2));
      // Around the disc the noise is fine, along the radius it is stretched, so streaks run outward.
      const lr = Math.log(r);
      const a = streakAngle(x, y, lr, warp);
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      const along = lr * 3.4 + 0.3 * warp;
      const s = fbm(cx * 16, cy * 16, along, 4);
      const v = fbm(cx * 12 + 3, cy * 12, along * 1.2 + 11, 2);
      const broad = smoothstep(-0.02, 0.32, cloud + 0.08 * s + amount);
      const patch = broad * (0.75 + 0.25 * smoothstep(-0.3, 0.3, s));
      const streak = (0.7 * smoothstep(0.05, 0.45, s) + 0.3 * smoothstep(0.2, 0.26, s)) * (0.05 + 0.4 * busy + 0.25 * broad);
      const edge = 0.004 + px * 3;
      const vein = (1 - smoothstep(edge, edge * 2.5, Math.abs(v))) * busy * smoothstep(-0.12, 0.04, cloud) * (1 - 0.6 * broad);
      const m = 1 - (1 - patch) * (1 - streak) * (1 - 0.7 * vein);
      // Darker streaks of the first color between the patches.
      return { m, shade: 1 - 0.14 * smoothstep(0.1, 0.45, -s) * (1 - broad) * busy - 0.03 * warp };
    };
  }

  // One color poured inside another: color2 out to a wavy edge past the label, color around it.
  function colorInColorField(random) {
    const fbm = gradientNoise(random);
    const reach = 0.64 + random() * 0.08;
    return (x, y, r, px) => {
      const a = Math.atan2(y, x);
      const edgeAt = reach + 0.07 * fbm(Math.cos(a) * 1.6, Math.sin(a) * 1.6, 2.5, 4) + 0.012 * fbm(x * 9, y * 9, 7.1, 2);
      const soft = 0.012 + px;
      return { m: 1 - smoothstep(edgeAt - soft, edgeAt + soft, r), shade: 1 + 0.03 * fbm(x * 5, y * 5, 13.7, 2) };
    };
  }

  const FIELDS = { marbled: marbleField, 'color-in-color': colorInColorField };

  /*
   * The pixels of a marbled or color-in-color disc, size by size, as RGBA for canvas putImageData.
   * The same pattern, colors and seed always give the same pixels.
   */
  function paintPattern(pattern, color, color2, seed, size) {
    const field = FIELDS[pattern](seeded(`${seed}|${pattern}`));
    const a = rgbOf(color);
    const b = rgbOf(color2);
    const out = new Uint8ClampedArray(size * size * 4);
    const px = 2 / size;
    const middle = [...(pattern === 'color-in-color' ? b : a), 255];
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const x = (i + 0.5) * px - 1;
        const y = (j + 0.5) * px - 1;
        const r = Math.hypot(x, y);
        const k = (j * size + i) * 4;
        out[k + 3] = 255;
        // The corners are cut off, and the label covers the middle.
        if (r > 1.01) continue;
        if (r < 0.4) {
          out.set(middle, k);
          continue;
        }
        const { m, shade } = field(x, y, r, px);
        for (let c = 0; c < 3; c++) out[k + c] = (a[c] + (b[c] - a[c]) * m) * shade;
      }
    }
    return out;
  }

  // Painted patterns, by colors and seed: { canvas, url }, with url made when it's first needed.
  // Painting takes a moment, so each is painted once.
  const painted = new Map();
  const PAINT_SIZE = 640;

  function paintedPattern(pattern, color, color2, seed) {
    const key = `${pattern}|${color}|${color2}|${seed}`;
    if (!painted.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = PAINT_SIZE;
      canvas.height = PAINT_SIZE;
      const ctx = canvas.getContext('2d');
      ctx.putImageData(new ImageData(paintPattern(pattern, color, color2, seed, PAINT_SIZE), PAINT_SIZE, PAINT_SIZE), 0, 0);
      painted.set(key, { canvas, url: null });
    }
    return painted.get(key);
  }

  function paintedLayer(pattern, color, color2, seed) {
    if (typeof document === 'undefined') return 'none';
    const layer = paintedPattern(pattern, color, color2, seed);
    layer.url = layer.url || `url("${layer.canvas.toDataURL('image/jpeg', 0.9)}")`;
    return layer.url;
  }

  // Two halves, with a soft line between them the way the colors meet in the press.
  const splitAngle = (random) => Math.round(random() * 360);
  function splitLayer(color, color2, random) {
    return `linear-gradient(${splitAngle(random)}deg, ${color} 48.5%, ${color2} 51.5%)`;
  }

  const svgUrl = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

  // Speckles of the second color, a few of them big, spread over the grooves. Places and sizes are
  // shares of a disc 100 across.
  function splatterDots(random) {
    const dots = [];
    for (let i = 0; i < 70; i++) {
      const angle = random() * Math.PI * 2;
      const at = 22 + Math.sqrt(random()) * 27;
      const size = random() < 0.1 ? 1.1 + random() * 1.1 : 0.3 + random() * 0.7;
      const x = (50 + Math.cos(angle) * at).toFixed(1);
      const y = (50 + Math.sin(angle) * at).toFixed(1);
      dots.push({ x, y, rx: size.toFixed(2), ry: (size * (0.6 + random() * 0.5)).toFixed(2), angle: Math.round(random() * 180) });
    }
    return dots;
  }

  function splatterLayer(color2, random) {
    const dots = splatterDots(random).map(({ x, y, rx, ry, angle }) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${angle} ${x} ${y})"/>`);
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="${color2}">${dots.join('')}</g></svg>`);
  }

  // Grooves are a little lighter than dark vinyl, and a little darker than light vinyl. Over two colors
  // they are a faint grey that shows on both. Not for plain black vinyl, which has its own.
  function grooveColor({ color, pattern }) {
    if (TWO_COLOR.includes(pattern) && pattern !== 'splatter') return '#8080802e';
    const light = isLight(color);
    return `${mix(color, light ? '#000000' : '#ffffff', light ? 0.12 : 0.1)}${pattern === 'clear' ? '50' : '80'}`;
  }

  /*
   * The disc's look as CSS: custom properties for .vinyl-disc (see the CSS) and the label's photo, if any.
   * seed keeps a record's splatter and swirls the same each time it shows.
   */
  function discStyle(look, seed = '') {
    const { color, color2, pattern } = look.vinyl;
    const random = seeded(`${seed}|${pattern}|${color}|${color2}`);
    const clear = pattern === 'clear';
    // Plain black vinyl keeps the theme's own black and grooves, and has an edge on dark covers.
    const black = color === BLACK && pattern === 'solid';
    const props = {
      '--vinyl-color': black ? 'var(--vinyl)' : clear ? `${color}8c` : color,
      '--vinyl-lines': black ? 'var(--vinyl-groove)' : grooveColor(look.vinyl),
      '--vinyl-edge': black ? 'var(--black-edge)' : 'none',
      '--vinyl-pattern': pattern === 'splatter' ? splatterLayer(color2, random)
        : pattern === 'split' ? splitLayer(color, color2, random)
          : FIELDS[pattern] ? paintedLayer(pattern, color, color2, seed) : 'none',
      '--disc-label': look.label.color || 'var(--label, var(--accent))',
    };
    return { props, pattern, photo: look.label.photo };
  }

  /*
   * Draws a record's disc into el, which has the vinyl-disc class. The vinyl and label are in a
   * .disc-spin child that can turn while the sheen on el stays still, and the label is its own
   * element so a photo can be cropped to a circle.
   */
  function renderDisc(el, look, seed) {
    const { props, pattern, photo } = discStyle(look, seed);
    for (const [name, value] of Object.entries(props)) el.style.setProperty(name, value);
    el.dataset.pattern = pattern;
    el.dataset.vinylSource = look.vinyl.source;
    el.dataset.labelSource = look.label.source;
    const make = (parent, className) => {
      const child = el.ownerDocument.createElement('div');
      child.className = className;
      return parent.appendChild(child);
    };
    const spin = el.querySelector('.disc-spin') || make(el, 'disc-spin');
    const label = spin.querySelector('.disc-label') || make(spin, 'disc-label');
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

  /*
   * The same disc drawn on a square canvas, for the big record on Random: one flat picture turns more
   * smoothly there than a page of layers. `scale` is canvas pixels to a CSS pixel, for the grooves. The
   * label shows `cover`, an image, or the label's color until there is one. Plain black is a shade
   * lighter than elsewhere, so a record this big stands out from the dark page.
   */
  const BIG_BLACK = '#14171f';
  const BIG_BLACK_GROOVE = '#2a2f3b';
  const LABEL_SHARE = 0.32;

  function paintDisc(canvas, look, seed, { scale = 1, cover = null, labelColor = '#6e92ff' } = {}) {
    const { color, color2, pattern } = look.vinyl;
    const random = seeded(`${seed}|${pattern}|${color}|${color2}`);
    const black = color === BLACK && pattern === 'solid';
    const size = canvas.width;
    const r = size / 2;
    const ctx = canvas.getContext('2d');
    const circle = (radius) => {
      ctx.beginPath();
      ctx.arc(r, r, radius, 0, 2 * Math.PI);
    };
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    circle(r - 0.5);
    ctx.clip();
    ctx.fillStyle = black ? BIG_BLACK : pattern === 'clear' ? `${color}8c` : color;
    ctx.fillRect(0, 0, size, size);
    if (pattern === 'split') {
      // As CSS draws it: across the whole square, 0 degrees up and turning clockwise.
      const angle = (splitAngle(random) * Math.PI) / 180;
      const reach = r * (Math.abs(Math.sin(angle)) + Math.abs(Math.cos(angle)));
      const [dx, dy] = [Math.sin(angle) * reach, -Math.cos(angle) * reach];
      const halves = ctx.createLinearGradient(r - dx, r - dy, r + dx, r + dy);
      halves.addColorStop(0.485, color);
      halves.addColorStop(0.515, color2);
      ctx.fillStyle = halves;
      ctx.fillRect(0, 0, size, size);
    } else if (pattern === 'splatter') {
      ctx.fillStyle = color2;
      for (const dot of splatterDots(random)) {
        ctx.beginPath();
        ctx.ellipse((dot.x * size) / 100, (dot.y * size) / 100, (dot.rx * size) / 100, (dot.ry * size) / 100, (dot.angle * Math.PI) / 180, 0, 2 * Math.PI);
        ctx.fill();
      }
    } else if (FIELDS[pattern]) {
      ctx.drawImage(paintedPattern(pattern, color, color2, seed).canvas, 0, 0, size, size);
    }
    ctx.strokeStyle = black ? BIG_BLACK_GROOVE : grooveColor(look.vinyl);
    ctx.lineWidth = scale;
    ctx.globalAlpha = 0.9;
    for (let at = r * 0.385; at < r * 0.955; at += 3 * scale) {
      circle(at);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    ctx.save();
    circle(r * LABEL_SHARE);
    ctx.clip();
    ctx.fillStyle = labelColor;
    ctx.fillRect(0, 0, size, size);
    if (cover) {
      // The middle square of the cover fills the label.
      const side = Math.min(cover.naturalWidth, cover.naturalHeight);
      const at = r * (1 - LABEL_SHARE);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(cover, (cover.naturalWidth - side) / 2, (cover.naturalHeight - side) / 2, side, side, at, at, size * LABEL_SHARE, size * LABEL_SHARE);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgb(255 255 255 / 0.18)';
    ctx.lineWidth = scale;
    circle(r * LABEL_SHARE);
    ctx.stroke();
    // The spindle hole.
    ctx.globalCompositeOperation = 'destination-out';
    circle(r * 0.0145);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- Checking saved values ----------

  // A record's own vinyl choice as saved or sent by another device: { color, color2?, pattern } or null.
  // color2 is there only when chosen. Choices saved before it existed have none.
  function cleanVinyl(input) {
    if (!input || typeof input !== 'object' || !HEX.test(input.color)) return null;
    const clean = { color: input.color, pattern: PATTERNS.includes(input.pattern) ? input.pattern : 'solid' };
    if (HEX.test(input.color2)) clean.color2 = input.color2;
    return clean;
  }

  const cleanColor = (value) => (HEX.test(value) ? value : null);
  const IMAGE_ID = /^\d{1,20}$/;

  /*
   * What was looked up about a record's pressing, as saved or sent by another device, or null.
   * { id, colors, pattern, note, about, label, front }. about is the pressing's year, country and label,
   * like "1959 · US · Columbia CL 1355". label is null until the photo was looked for, then
   * { image, crop, color }, each null when not found. image is a Cover Art Archive image id. front is
   * the id of the pressing's own front cover in the archive, null when it has none, and left out until
   * the archive was asked.
   */
  function cleanPressing(input) {
    if (!input || typeof input !== 'object' || typeof input.id !== 'string' || !input.id) return null;
    const label = input.label && typeof input.label === 'object' ? input.label : null;
    const crop = label && Array.isArray(label.crop) && label.crop.length === 3 && label.crop.every((v) => typeof v === 'number' && v >= 0 && v <= 2) && label.crop[2] > 0 ? label.crop : null;
    const image = label && IMAGE_ID.test(String(label.image || '')) ? String(label.image) : null;
    const front = IMAGE_ID.test(String(input.front)) ? String(input.front) : input.front === null ? null : undefined;
    return {
      id: input.id,
      colors: (Array.isArray(input.colors) ? input.colors : []).filter((c) => HEX.test(c)).slice(0, 2),
      pattern: PATTERNS.includes(input.pattern) ? input.pattern : null,
      note: typeof input.note === 'string' ? input.note.slice(0, 80) : '',
      about: typeof input.about === 'string' ? input.about.slice(0, 120) : '',
      label: label ? { image, crop: image ? crop : null, color: cleanColor(label.color) } : null,
      ...(front === undefined ? {} : { front }),
    };
  }

  return {
    LABEL_MODE,
    PATTERNS,
    TWO_COLOR,
    COLORS,
    parseHex,
    parseVinylText,
    pressingVinyl,
    pressingText,
    pressingLooks,
    cleanLooks,
    analyzeLabelPhoto,
    discLook,
    discStyle,
    paintPattern,
    renderDisc,
    paintDisc,
    pressingOf,
    shownFront,
    labelPhotoUrl,
    cleanVinyl,
    cleanPressing,
  };
});
