/*
 * Drives the real page in Chromium with Playwright.
 * MusicBrainz and the Cover Art Archive are answered with fixed sample data so the test
 * is repeatable and runs offline. Set SCREENSHOT_DIR to save screenshots along the way.
 * The page is served from a small local web server, not opened as a file: Chromium sometimes
 * hands a reloaded file:// page empty storage, which made tests that reload fail now and then.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (e) {
  chromium = null;
}

// The project folder, served read-only on a free local port for the length of the run.
const ROOT = path.join(__dirname, '..');
const TYPES = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webp': 'image/webp', '.wasm': 'application/wasm', '.txt': 'text/plain',
};
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.readFile(file, (err, body) => {
    if (err) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  });
});
let PAGE_URL;
test.before(() => new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
  PAGE_URL = `http://127.0.0.1:${server.address().port}/index.html`;
  resolve();
})));
test.after(() => new Promise((resolve) => server.close(resolve)));
const SHOTS = process.env.SCREENSHOT_DIR;

const credit = (name, id) => [{ name, artist: { id, name } }];
const rg = (id, title, date, primaryType = 'Album', secondaryTypes = []) => ({
  id, title, 'first-release-date': date, 'primary-type': primaryType, 'secondary-types': secondaryTypes,
});

const DISCOGRAPHIES = {
  'a-radiohead': [
    rg('rg-pablo', 'Pablo Honey', '1993-02-22'),
    rg('rg-bends', 'The Bends', '1995-03-13'),
    rg('rg-okc', 'OK Computer', '1997-05-21'),
    rg('rg-kida', 'Kid A', '2000-10-02'),
    rg('rg-amnesiac', 'Amnesiac', '2001-06-04'),
    rg('rg-creep', 'Creep', '1992-09-21', 'Single'),
    rg('rg-wrong', 'I Might Be Wrong: Live Recordings', '2001-11-12', 'Album', ['Live']),
    rg('rg-glasto', 'Live at Glastonbury 1997', '1997-06-28', 'Album', ['Live']),
  ],
  'a-portishead': [
    rg('rg-dummy', 'Dummy', '1994-08-22'),
    rg('rg-portishead', 'Portishead', '1997-09-29'),
    rg('rg-third', 'Third', '2008-04-28'),
  ],
  'a-takanaka': [
    rg('rg-seychelles', 'Seychelles', '1976-07-25'),
    rg('rg-goblins', '虹伝説 THE RAINBOW GOBLINS', '1981-04-25'),
  ],
};

// The artists' releases, as browsing them with inc=media+release-groups returns them. Pablo Honey
// only has a bootleg LP and a CD, and the live album only a flexi-disc, so neither counts as having
// a vinyl pressing. The Bends has a deluxe edition on vinyl; Kid A's is CD only, so it only shows
// with Vinyl only turned off. The Glastonbury recording only exists as a bootleg, so it isn't
// among these at all, and only loads once Vinyl only is turned off.
const pressing = (artistId, id, groupId, format, extra = {}) => {
  const group = DISCOGRAPHIES[artistId].find((g) => g.id === groupId);
  const formats = Array.isArray(format) ? format : [format];
  return { id, status: 'Official', title: group.title, date: group['first-release-date'], 'release-group': group, media: formats.map((f) => ({ format: f })), ...extra };
};
const RELEASES = {
  'a-radiohead': [
    pressing('a-radiohead', 'rel-pablo-boot', 'rg-pablo', '12" Vinyl', { status: 'Bootleg' }),
    pressing('a-radiohead', 'rel-pablo-cd', 'rg-pablo', 'CD'),
    pressing('a-radiohead', 'rel-bends', 'rg-bends', '12" Vinyl'),
    pressing('a-radiohead', 'rel-bends-dlx', 'rg-bends', ['12" Vinyl', '12" Vinyl'], { disambiguation: 'collector’s deluxe edition', date: '2009-03-24' }),
    pressing('a-radiohead', 'rel-okc', 'rg-okc', '12" Vinyl'),
    pressing('a-radiohead', 'rel-okc-2', 'rg-okc', '12" Vinyl'),
    pressing('a-radiohead', 'rel-kida', 'rg-kida', '10" Vinyl'),
    pressing('a-radiohead', 'rel-kida-dlx', 'rg-kida', 'CD', { title: 'Kid A (Expanded Edition)', date: '2016-05-06' }),
    pressing('a-radiohead', 'rel-amnesiac-10', 'rg-amnesiac', '10" Vinyl'),
    pressing('a-radiohead', 'rel-amnesiac', 'rg-amnesiac', '12" Vinyl'),
    pressing('a-radiohead', 'rel-amnesiac-promo', 'rg-amnesiac', '12" Vinyl', { status: 'Promotion' }),
    pressing('a-radiohead', 'rel-creep', 'rg-creep', '7" Vinyl'),
    pressing('a-radiohead', 'rel-wrong', 'rg-wrong', 'Flexi-disc'),
    pressing('a-radiohead', 'rel-glasto', 'rg-glasto', '12" Vinyl', { status: 'Bootleg' }),
  ],
  'a-portishead': ['rg-dummy', 'rg-portishead', 'rg-third'].map((id) => pressing('a-portishead', `rel-${id}`, id, '12" Vinyl')),
};

// Answers to the album lookups for an imported list, by the title searched for. "Weezer" is two
// different albums, so it can't be matched until the title says which.
const found = (id, title, date, artist, artistId, primaryType = 'Album') => ({ ...rg(id, title, date, primaryType), 'artist-credit': credit(artist, artistId) });
const ALBUM_LOOKUPS = {
  Dumy: [found('rg-dummy', 'Dummy', '1994-08-22', 'Portishead', 'a-portishead')],
  'Kid A': [found('rg-kida', 'Kid A', '2000-10-02', 'Radiohead', 'a-radiohead')],
  Creep: [found('rg-creep-album', 'Creep', '2009', 'Radiohead', 'a-radiohead'), found('rg-creep', 'Creep', '1992-09-21', 'Radiohead', 'a-radiohead', 'Single')],
  Weezer: [found('rg-blue', 'Weezer', '1994-05-10', 'Weezer', 'a-weezer'), found('rg-green', 'Weezer', '2001-05-15', 'Weezer', 'a-weezer')],
  'Weezer (Blue Album)': [found('rg-blue', 'Weezer (Blue Album)', '1994-05-10', 'Weezer', 'a-weezer')],
};

// An album's pressings, as browsing releases with inc=media+annotation+labels returns them, and the
// Cover Art Archive's disc photos of some of them.
const labelled = (id, date, country, label, number, formats, extra = {}) => ({
  id, title: 'OK Computer', status: 'Official', date, country, disambiguation: '', annotation: '',
  media: formats.map((format) => ({ format })), 'label-info': [{ 'catalog-number': number, label: { name: label } }],
  'cover-art-archive': { count: 2, front: true, back: true }, ...extra,
});
const PRESSINGS = {
  'rg-okc': [
    labelled('rel-okc-97', '1997-06-16', 'GB', 'Parlophone', 'NODATA 02', ['12" Vinyl', '12" Vinyl']),
    labelled('rel-okc-16', '2016-05-06', 'XE', 'XL Recordings', 'XLLP868', ['12" Vinyl', '12" Vinyl'], {
      disambiguation: 'white vinyl', 'cover-art-archive': { count: 4, front: true, back: true },
    }),
    labelled('rel-okc-cd', '1997-05-21', 'GB', 'Parlophone', 'CDNODATA 02', ['CD']),
  ],
};
// Bleachers came out on red vinyl, in two shops' editions, and on black. Only one red one has disc photos.
PRESSINGS['rg-bleachers'] = [
  labelled('rel-bl-black', '2024-03-08', 'US', 'Dirty Hit', 'DH01', ['12" Vinyl'], { title: 'Bleachers' }),
  labelled('rel-bl-red', '2024-03-08', 'US', 'Dirty Hit', 'DH02', ['12" Vinyl'], { title: 'Bleachers', disambiguation: 'red vinyl', 'cover-art-archive': { count: 2, front: true, back: true } }),
  labelled('rel-bl-red-shop', '2024-03-08', 'US', 'Dirty Hit', 'DH03', ['12" Vinyl'], { title: 'Bleachers', disambiguation: 'shop exclusive red vinyl', 'cover-art-archive': { count: 3, front: true, back: true } }),
  labelled('rel-bl-alt', '2024-03-08', 'XW', 'Dirty Hit', 'DH04', ['12" Vinyl'], { title: 'Bleachers', disambiguation: 'Dirty Hit alternative cover', 'cover-art-archive': { count: 1, front: true, back: false } }),
];
const LOOKUPS = { 'rel-kida': labelled('rel-kida', '2000-10-02', 'GB', 'Parlophone', 'KIDA 1', ['12" Vinyl', '12" Vinyl'], { title: 'Kid A' }) };
for (const list of Object.values(PRESSINGS)) for (const release of list) LOOKUPS[release.id] = release;
const DISC_PHOTOS = { 'rel-okc-16': '222' };
// Photos of CDs, drawn: a disc, which the page can cut out, and a square it can't. rg-discs' first
// edition has only covers, the second a photo of its back, and the third one of its disc.
const CD_PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#fff"/><circle cx="150" cy="150" r="145" fill="#205080"/><circle cx="150" cy="150" r="44" fill="#ddd"/></svg>';
const NOT_A_DISC = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#205080"/><rect x="40" y="30" width="120" height="90" fill="#fc0"/></svg>';
const CD_PHOTOS = { 'rel-disc-back': ['801', NOT_A_DISC], 'rel-disc-good': ['802', CD_PHOTO], 'rel-disc-own': ['803', CD_PHOTO] };
const photographed = { title: 'Discs', 'cover-art-archive': { count: 4, front: true, back: true } };
PRESSINGS['rg-discs'] = [
  labelled('rel-disc-plain', '1997-01-01', 'GB', 'Label', 'D1', ['CD'], { title: 'Discs' }),
  labelled('rel-disc-lp', '1997-01-01', 'GB', 'Label', 'D0', ['12" Vinyl'], photographed),
  labelled('rel-disc-back', '1998-01-01', 'GB', 'Label', 'D2', ['CD'], photographed),
  labelled('rel-disc-good', '2001-01-01', 'GB', 'Label', 'D3', ['CD'], photographed),
  labelled('rel-disc-own', '2016-01-01', 'GB', 'Label', 'D4', ['CD'], photographed),
];
// A game's soundtrack that only came out as a download.
const skylark = { id: 'rg-skylark', title: 'Skylark: Original Soundtrack', 'primary-type': 'Album', 'secondary-types': ['Soundtrack'], 'first-release-date': '2018-01-26' };
PRESSINGS['rg-skylark'] = [labelled('rel-skylark', '2018-01-26', 'XW', 'Label', 'S1', ['Digital Media'], { title: skylark.title })];
RELEASES['a-composer'] = [{ ...PRESSINGS['rg-skylark'][0], 'release-group': skylark }];
PRESSINGS['rg-undisc'] = [labelled('rel-disc-back', '1998-01-01', 'GB', 'Label', 'D2', ['CD'], photographed)];
// Tusk came out on vinyl and on cassette.
const tuskCassette = { ...labelled('rel-tusk-mc', '1979-10-12', 'US', 'Warner Bros.', '2W5 3350', ['Cassette'], { title: 'Tusk' }), barcode: '0075992335041' };
PRESSINGS['rg-tusk'] = [labelled('rel-tusk-lp', '1979-10-12', 'US', 'Warner Bros.', '2HS 3350', ['12" Vinyl', '12" Vinyl'], { title: 'Tusk' }), tuskCassette];
// Pressings with their own front cover in the Cover Art Archive, by release: the image id.
const FRONT_COVERS = { 'rel-bl-alt': '777' };

// Record pages: the full release lookups, the releases of an album with no pressing chosen, and the
// Cover Art Archive's photos of a release.
const CD = require('../js/cd.js');
const releaseLookups = require('./fixtures/release-lookups.js');
const DETAILS = { 'rel-rumours': releaseLookups.rumours('rel-rumours'), 'rel-ram': releaseLookups.randomAccessMemories('rel-ram') };
DETAILS['rel-skylark'] = {
  ...PRESSINGS['rg-skylark'][0], 'release-group': skylark,
  media: [{ format: 'Digital Media', tracks: [{ number: '1', title: 'Prologue', length: 85000 }, { number: '2', title: 'First Steps', length: 220000 }] }],
};
LOOKUPS['rel-rumours'] = DETAILS['rel-rumours'];
PRESSINGS['rg-ram'] = [
  labelled('rel-ram-cd', '2013-05-17', 'DE', 'Columbia', '88883716862', ['CD'], { title: 'Random Access Memories' }),
  labelled('rel-ram', '2013-05-17', 'DE', 'Columbia', '88883716861', ['12" Vinyl', '12" Vinyl'], { title: 'Random Access Memories' }),
  labelled('rel-ram-us', '2013-05-21', 'US', 'Columbia', '88883716861', ['12" Vinyl', '12" Vinyl'], { title: 'Random Access Memories' }),
];
const PHOTO_LISTS = {
  'rel-rumours': [{ id: 301, types: ['Front'], comment: '' }, { id: 302, types: ['Back'], comment: '' }, { id: 303, types: ['Medium'], comment: 'Side A' }],
};
// A close-up of a red label with lines of white print, black vinyl in the corners.
const LABEL_PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" fill="#0c0c0e"/>'
  + '<circle cx="60" cy="60" r="59" fill="#c82832"/>'
  + [12, 30, 48, 66, 84, 102].map((y) => `<rect x="20" y="${y}" width="80" height="6" fill="#f0f0f0"/>`).join('')
  + '<circle cx="60" cy="60" r="2.5" fill="#0c0c0e"/></svg>';

// Genre lookups, by release group or artist. Dummy has no genres of its own, so it takes Portishead's.
// Anything not here answers with no genres.
const GENRE_LOOKUPS = {
  '/ws/2/release-group/rg-okc': { genres: [{ name: 'art rock', count: 15 }, { name: 'alternative rock', count: 28 }, { name: 'rock', count: 13 }], 'artist-credit': credit('Radiohead', 'a-radiohead') },
  '/ws/2/release-group/rg-dummy': { genres: [], 'artist-credit': credit('Portishead', 'a-portishead') },
  '/ws/2/artist/a-portishead': { genres: [{ name: 'trip hop', count: 23 }, { name: 'electronic', count: 18 }] },
};
// The pick's cover in the box on Random, and the words on its record, not the next one waiting.
const PICKED = '#pick-cover [data-pick="now"]';
const WORDS = '.big-words[data-pick="now"]';
const isGenreLookup = (url) => /^\/ws\/2\/(release-group|artist)\/[^/]+$/.test(url.pathname);

// Discogs' answers by barcode, for barcodes MusicBrainz has no release for: a reply body, or a status.
const discogsHit = (title, format, year) => ({ results: [{ id: 1, title, format, year }] });
const DISCOGS = {
  '0602455238054': discogsHit('Hozier - Unreal Unearth', ['Vinyl', 'LP', 'Album'], '2023'),
  '5012345678900': discogsHit('Obscure Band (2) - Basement Tapes', ['Vinyl', 'LP'], '2019'),
  '0602455237989': discogsHit('Hozier - Unreal Unearth', ['CD', 'Album'], '2023'),
  '5000000000999': { pagination: { items: 0 }, results: [] },
  '5000000000429': 429,
  // Discogs gives the vinyl's color in the free text of its format.
  '0602455238061': { results: [{ id: 2, title: 'Hozier - Unreal Unearth', format: ['Vinyl', 'LP', 'Album', 'Limited Edition'], formats: [{ name: 'Vinyl', text: 'Red', descriptions: ['LP', 'Album', 'Limited Edition'] }], year: '2023' }] },
};

function fakeMusicBrainz(url) {
  if (isGenreLookup(url)) return GENRE_LOOKUPS[url.pathname] || { genres: [] };
  const params = url.searchParams;
  const query = params.get('query') || '';
  const lookup = /^\/ws\/2\/release\/(.+)$/.exec(url.pathname);
  if (lookup && (params.get('inc') || '').includes('recordings')) return DETAILS[lookup[1]] || { error: 'not in fixture' };
  if (lookup) return LOOKUPS[lookup[1]] || { error: 'not in fixture' };
  if (url.pathname === '/ws/2/release' && params.get('release-group')) {
    const releases = PRESSINGS[params.get('release-group')] || [];
    return { 'release-count': releases.length, 'release-offset': 0, releases };
  }
  if (url.pathname === '/ws/2/release-group' && params.get('artist')) {
    const groups = DISCOGRAPHIES[params.get('artist')] || [];
    return { 'release-group-count': groups.length, 'release-group-offset': 0, 'release-groups': groups };
  }
  if (url.pathname === '/ws/2/release-group' && query.includes('releasegroup:"')) {
    const title = /releasegroup:"([^"]+)"/.exec(query)[1];
    return { 'release-groups': ALBUM_LOOKUPS[title] || [] };
  }
  if (url.pathname === '/ws/2/release-group' && query.includes('NOT secondarytype:')) {
    const albums = (DISCOGRAPHIES[/arid:"([^"]+)"/.exec(query)[1]] || []).filter((g) => g['primary-type'] === 'Album' && !g['secondary-types'].length);
    return { count: albums.length, 'release-groups': albums };
  }
  if (url.pathname === '/ws/2/release' && params.get('artist')) {
    const statuses = (params.get('status') || '').split('|');
    const releases = (RELEASES[params.get('artist')] || []).filter((r) => !params.get('status') || statuses.includes(r.status.toLowerCase()));
    return { 'release-count': releases.length, 'release-offset': 0, releases };
  }
  if (url.pathname === '/ws/2/release' && query.includes('takanaka')) {
    // MusicBrainz files him as 高中正義, and the sleeve credits Masayoshi Takanaka.
    const group = { id: 'rg-goblins', title: '虹伝説 THE RAINBOW GOBLINS', 'primary-type': 'Album', 'secondary-types': [] };
    return {
      releases: [{
        id: 'rel-goblins', status: 'Official', score: 100, title: group.title, date: '1981-04-25', 'release-group': group,
        'artist-credit': [{ name: 'Masayoshi Takanaka', artist: { id: 'a-takanaka', name: '高中正義' } }], media: [{ format: '12" Vinyl' }],
      }],
    };
  }
  if (url.pathname === '/ws/2/release' && query.includes('hozier')) {
    // The name Discogs gives a barcode MusicBrainz lacks. MusicBrainz has the album, on CD only.
    const group = { id: 'rg-uu', title: 'Unreal Unearth', 'primary-type': 'Album', 'secondary-types': [] };
    return {
      releases: [{
        id: 'rel-uu-cd', status: 'Official', score: 100, title: group.title, date: '2023-08-18', 'release-group': group,
        'artist-credit': credit('Hozier', 'a-hozier'), media: [{ format: 'CD' }],
      }],
    };
  }
  if (url.pathname === '/ws/2/release' && query.includes('skylark')) {
    return { releases: [{ ...PRESSINGS['rg-skylark'][0], score: 100, 'release-group': skylark, 'artist-credit': credit('Some Composer', 'a-composer') }] };
  }
  if (url.pathname === '/ws/2/release' && (query.includes('tusk') || query === `barcode:${tuskCassette.barcode}`)) {
    const group = { id: 'rg-tusk', title: 'Tusk', 'primary-type': 'Album', 'secondary-types': [] };
    return { releases: [{ ...tuskCassette, score: 100, 'release-group': group, 'artist-credit': credit('Fleetwood Mac', 'a-fm') }] };
  }
  if (url.pathname === '/ws/2/release' && query.includes('basement')) return { releases: [] };
  if (url.pathname === '/ws/2/release' && !query.startsWith('barcode:')) {
    // Typed search: vinyl pressings, grouped into albums by the app. Two pressings of OK Computer
    // show as one result; the CD and the bootleg are left out.
    const pressing = (id, group, extra = {}) => ({
      id, status: 'Official', score: 100, title: group.title, date: group.date,
      'release-group': { id: group.id, title: group.title, 'primary-type': 'Album', 'secondary-types': group.secondary || [] },
      'artist-credit': credit('Radiohead', 'a-radiohead'), media: [{ format: '12" Vinyl' }], ...extra,
    });
    const okc = { id: 'rg-okc', title: 'OK Computer', date: '1997-06-16' };
    const oknotok = { id: 'rg-oknotok', title: 'OK Computer OKNOTOK 1997 2017', date: '2017-06-23', secondary: ['Compilation'] };
    return {
      releases: [
        pressing('rel-okc-1', okc),
        pressing('rel-okc-2', okc, { date: '2016-05-06' }),
        pressing('rel-oknotok', oknotok, { score: 90, media: [{ format: '12" Vinyl' }, { format: '12" Vinyl' }, { format: '12" Vinyl' }] }),
        pressing('rel-okc-cd', okc, { media: [{ format: 'CD' }] }),
        pressing('rel-boot', { id: 'rg-boot', title: 'OK Computer Live', date: '1998' }, { status: 'Bootleg' }),
      ],
    };
  }
  if (url.pathname === '/ws/2/release' && query === 'barcode:5000000000045') {
    return {
      releases: [{
        id: 'rel-creep-7', title: 'Creep', date: '1992-09-21', status: 'Official', 'artist-credit': credit('Radiohead', 'a-radiohead'),
        'release-group': { id: 'rg-creep', 'primary-type': 'Single' }, media: [{ format: '7" Vinyl' }],
      }],
    };
  }
  if (url.pathname === '/ws/2/release' && query === 'barcode:0724384260927') {
    return {
      releases: [{
        id: 'rel-pablo-cd', title: 'Pablo Honey', 'artist-credit': credit('Radiohead', 'a-radiohead'),
        'release-group': { id: 'rg-pablo', 'primary-type': 'Album' }, media: [{ format: 'CD' }],
      }],
    };
  }
  if (url.pathname === '/ws/2/release' && Object.hasOwn(DISCOGS, query.slice('barcode:'.length))) return { releases: [] };
  if (url.pathname === '/ws/2/release' && query.startsWith('barcode:')) {
    return {
      releases: [{
        id: 'rel-kida',
        title: 'Kid A',
        date: '2000-10-02',
        'artist-credit': credit('Radiohead', 'a-radiohead'),
        'release-group': { id: 'rg-kida', 'primary-type': 'Album' },
        media: [{ format: '12" Vinyl' }, { format: '12" Vinyl' }],
      }],
    };
  }
  if (url.pathname === '/ws/2/artist') {
    return {
      artists: [
        { id: 'a-portishead', name: 'Portishead', type: 'Group', country: 'GB', disambiguation: 'Bristol trip hop band', score: 100 },
        { id: 'a-tribute', name: 'Portishead Tribute Band', type: 'Group', score: 60 },
      ],
    };
  }
  return { error: 'not in fixture' };
}

const coverHue = (id) => [...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;

// The rgb() a sample cover's background color comes out as.
function coverRgb(id) {
  const h = coverHue(id) / 360;
  const s = 0.45;
  const l = 0.45;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t) => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [h + 1 / 3, h, h - 1 / 3].map((t) => Math.round(channel(t) * 255));
}

function fakeCover(id) {
  const hue = coverHue(id);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="hsl(${hue} 45% 45%)"/><text x="8" y="90" font-family="Georgia" font-size="12" fill="#fff">${id}</text></svg>`;
}

// `setup` runs on the browser context before the page opens, as fakeSyncService's install does.
// The page has seen the latest version, so it doesn't ask about what's new, unless `asksNews` is set.
async function openApp(browser, { setup, asksNews = false, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 900 }, ...options });
  // Nothing here reaches Firebase. A request to it is recorded and stopped.
  const firebaseCalls = [];
  await context.route(/^https:\/\/(www\.gstatic\.com\/firebasejs\/|[^/]+\.firebaseapp\.com\/|(firestore|identitytoolkit|securetoken)\.googleapis\.com\/)/, (route) => {
    firebaseCalls.push(route.request().url());
    route.abort();
  });
  // Genre lookups run in the background whenever records need them, so they're kept apart from the
  // calls the tests count.
  const mbCalls = [];
  // hold.details holds back the record page's release lookups until it resolves, and
  // hold.failDetails answers them with an error instead.
  const genreCalls = [];
  const hold = { browse: null, details: null, failDetails: false };
  await context.route('https://musicbrainz.org/**', async (route) => {
    const url = new URL(route.request().url());
    (isGenreLookup(url) ? genreCalls : mbCalls).push(url);
    if (hold.browse && url.pathname === '/ws/2/release' && url.searchParams.get('artist')) await hold.browse;
    if (url.pathname.startsWith('/ws/2/release/') && (url.searchParams.get('inc') || '').includes('recordings')) {
      if (hold.details) await hold.details;
      if (hold.failDetails) return route.fulfill({ status: 500, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
    }
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(fakeMusicBrainz(url)),
    });
  });
  const discogsCalls = [];
  await context.route('https://api.discogs.com/**', (route) => {
    const url = new URL(route.request().url());
    discogsCalls.push({ url, headers: route.request().headers() });
    const answer = DISCOGS[url.searchParams.get('barcode')] ?? { results: [] };
    route.fulfill({
      status: typeof answer === 'number' ? answer : 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(typeof answer === 'number' ? { message: 'You are making requests too quickly.' } : answer),
    });
  });
  // Some covers exist, the rest 404 so the vinyl placeholder shows.
  const coverCalls = [];
  await context.route('https://coverartarchive.org/**', (route) => {
    coverCalls.push(route.request().url());
    const release = /\/release\/([^/]+)(?:\/(\d+|front)-(?:250|500|1200)(?:\.jpg)?)?$/.exec(route.request().url());
    if (release && FRONT_COVERS[release[1]]) {
      const image = FRONT_COVERS[release[1]];
      const headers = { 'Access-Control-Allow-Origin': '*' };
      if (!release[2]) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ images: [{ id: Number(image), types: ['Front'], front: true }] }), headers });
      if (release[2] !== image && release[2] !== 'front') return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: fakeCover(release[1]), headers });
    }
    if (release && CD_PHOTOS[release[1]]) {
      if (hold.failArchive) return route.fulfill({ status: 502, body: '' });
      const [image, body] = CD_PHOTOS[release[1]];
      const headers = { 'Access-Control-Allow-Origin': '*' };
      if (release[2]) return route.fulfill({ status: release[2] === image ? 200 : 404, contentType: 'image/svg+xml', body, headers });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ images: [{ id: Number(image), types: ['Medium'] }] }), headers });
    }
    if (release && PHOTO_LISTS[release[1]]) {
      const headers = { 'Access-Control-Allow-Origin': '*' };
      const images = PHOTO_LISTS[release[1]];
      if (!release[2]) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ images }), headers });
      const image = images.find((img) => String(img.id) === release[2]);
      if (!image) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: image.types.includes('Medium') ? LABEL_PHOTO : fakeCover(`${release[1]}-${image.id}`), headers });
    }
    if (release) {
      const image = DISC_PHOTOS[release[1]];
      if (!image || (release[2] && release[2] !== image)) return route.fulfill({ status: 404, body: '' });
      const headers = { 'Access-Control-Allow-Origin': '*' };
      if (release[2]) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: LABEL_PHOTO, headers });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ images: [{ id: Number(image), types: ['Medium'] }] }), headers });
    }
    const id = route.request().url().split('/release-group/')[1].split('/')[0];
    if (['rg-okc', 'rg-kida', 'rg-dummy', 'rg-pablo', 'rg-rumours', 'rg-tusk', 'rg-ram', 'rg-bleachers', 'rg-discs', 'rg-undisc', 'rg-skylark'].includes(id)) {
      route.fulfill({ status: 200, contentType: 'image/svg+xml', body: fakeCover(id), headers: { 'Access-Control-Allow-Origin': '*' } });
    } else {
      route.fulfill({ status: 404, body: '' });
    }
  });
  // Fonts come from Google Fonts in real use; an empty stylesheet keeps the test offline.
  await context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  if (setup) await setup(context);
  if (!asksNews) {
    await context.addInitScript((seenVersion) => {
      try {
        const prefs = JSON.parse(localStorage.getItem('alexandria.prefs.v1') || '{}');
        localStorage.setItem('alexandria.prefs.v1', JSON.stringify({ seenVersion, ...prefs }));
      } catch (e) {
        // a frame with no storage of its own
      }
    }, require('../js/changelog.js').LATEST);
  }
  const cdnCalls = [];
  await context.route(/^https:\/\/(cdn|fastly)\.jsdelivr\.net\//, (route) => {
    cdnCalls.push(route.request().url());
    fulfillCdn(route, fromNodeModules(route.request().url()));
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().startsWith('Failed to load resource')) errors.push(msg.text());
  });
  await page.goto(PAGE_URL);
  return { context, page, errors, mbCalls, genreCalls, coverCalls, hold, firebaseCalls, cdnCalls, discogsCalls };
}

/*
 * A sync service that stands in for Firebase, given to the page as Alexandria.syncService. It plays one
 * Firebase project: each account keeps its own buckets, and access records decide who syncs, as
 * firestore.rules does, with fake.owner as the owner. `install(account)` sets up a browser context as
 * a device that signs in as that account. Every device installed from the same fake shares the
 * project. Set `fail` to a Firebase error code to make every call after sign-in fail with it.
 * `install(account, { signedIn: true })` opens the page already signed in.
 * `calls` lists every call any device made. A device listens to its version document by asking for
 * it with the serial number of the last one it got. The answer waits until there is a newer one, so
 * each write reaches every listening device of that account at once. Every signed-in device listens
 * to fake.settings, the owner's switch in settings/sync, the same way, and only fake.owner can write it.
 * fake.shares holds the share links by id, each with its owner. Anyone can read one, signed in or not.
 * Set `oldRules` to refuse sharing, as rules from before it do.
 */
const OWNER = { id: 'test-account-id', name: 'Site Owner', email: 'owner@example.com' };
const ANA = { id: 'ana-account-id', name: 'Ana Lima', email: 'ana@example.com' };
const BEN = { id: 'ben-account-id', name: 'Ben Ortiz', email: 'ben@example.com' };

function fakeSyncService() {
  const fake = { owner: OWNER, buckets: new Map(), versions: new Map(), access: new Map(), fail: null, calls: [], settings: null, shares: new Map() };
  const serials = new Map();
  const waiting = [];
  let settingsSerial = 0;
  const settingsWaiting = [];
  fake.setSettings = (value) => {
    fake.settings = value;
    settingsSerial += 1;
    for (const waiter of settingsWaiting.splice(0)) waiter({ settings: fake.settings, serial: settingsSerial });
  };
  const snapshot = (id) => ({ versions: fake.versions.get(id) || null, serial: serials.get(id) || 0 });
  function wrote(id) {
    serials.set(id, (serials.get(id) || 0) + 1);
    for (const waiter of waiting.splice(0)) {
      if (waiter.id === id) waiter.resolve(snapshot(id));
      else waiting.push(waiter);
    }
  }
  const bucketsOf = (id) => fake.buckets.get(id) || fake.buckets.set(id, new Map()).get(id);
  // Each bucket is { state, version }, and the version document counts each bucket's writes, as in Firebase.
  fake.texts = (id) => [...bucketsOf(id).values()].map((bucket) => bucket.state);
  const moves = { pending: ['approved', 'denied'], approved: ['denied'] };
  const denied = { error: 'permission-denied' };

  function answer(account, action, arg) {
    fake.calls.push(action);
    if (action === 'signIn') return { user: account };
    if (fake.fail) return { error: fake.fail };
    const isOwner = account.id === OWNER.id;
    const mine = fake.access.get(account.id);
    const syncs = isOwner || (mine && mine.status === 'approved');
    if (action === 'read') return syncs ? { versions: fake.versions.get(account.id) || null, buckets: Object.fromEntries(bucketsOf(account.id)) } : denied;
    if (action === 'write') {
      if (!syncs) return denied;
      const after = arg.versions || fake.versions.get(account.id);
      const rises = Object.entries(arg.buckets).every(([id, bucket]) => bucket.version > ((bucketsOf(account.id).get(id) || {}).version || 0) && after && after[id] === bucket.version);
      if (!rises) return denied;
      for (const [id, bucket] of Object.entries(arg.buckets)) bucketsOf(account.id).set(id, bucket);
      if (arg.versions) {
        fake.versions.set(account.id, arg.versions);
        wrote(account.id);
      }
      return {};
    }
    if (action === 'watch') {
      if (!syncs) return denied;
      if ((serials.get(account.id) || 0) !== arg) return snapshot(account.id);
      return new Promise((resolve) => waiting.push({ id: account.id, resolve }));
    }
    if (action === 'watchSettings') {
      if (settingsSerial !== arg) return { settings: fake.settings, serial: settingsSerial };
      return new Promise((resolve) => settingsWaiting.push(resolve));
    }
    if (action === 'writeSettings') {
      if (!isOwner || typeof arg.paused !== 'boolean') return denied;
      fake.setSettings({ paused: arg.paused, pausedAt: new Date().toISOString(), message: '' });
      return {};
    }
    if (action === 'readShared') return fake.oldRules ? denied : { share: fake.shares.get(arg) || null };
    if (action === 'readShares') return fake.oldRules ? denied : { shares: [...fake.shares.values()].filter((share) => share.owner === account.id) };
    if (action === 'writeShare') {
      if (!syncs || fake.oldRules) return denied;
      if (arg.fresh) for (const [id, share] of [...fake.shares]) if (share.owner === account.id) fake.shares.delete(id);
      fake.shares.set(arg.id, { ...arg.share, id: arg.id, owner: account.id, updatedAt: new Date().toISOString() });
      return {};
    }
    if (action === 'deleteShares') {
      for (const [id, share] of [...fake.shares]) if (share.owner === account.id) fake.shares.delete(id);
      return {};
    }
    if (action === 'list') return isOwner ? { people: [...fake.access.values()] } : denied;
    if (action === 'mine') return { access: mine || null };
    if (action === 'request') {
      if (mine) return denied;
      fake.access.set(account.id, { id: account.id, name: account.name, email: account.email, status: 'pending', requestedAt: new Date().toISOString(), decidedAt: null });
      return {};
    }
    if (action === 'withdraw') {
      if (!mine || mine.status !== 'pending') return denied;
      fake.access.delete(account.id);
      return {};
    }
    if (action === 'decide') {
      const record = fake.access.get(arg.id);
      if (!isOwner || !record || !(moves[record.status] || []).includes(arg.status)) return denied;
      fake.access.set(arg.id, { ...record, status: arg.status, decidedAt: new Date().toISOString() });
      return {};
    }
    throw new Error(`fake sync has no ${action}`);
  }

  // `signedIn` starts the page with the account signed in, as Firebase restores a session.
  fake.install = (account = OWNER, { signedIn = false } = {}) => async (context) => {
    await context.exposeFunction('fakeSync', (action, arg) => answer(account, action, arg));
    await context.addInitScript((restored) => {
      let user = restored;
      const watchers = [];
      const tell = () => watchers.forEach((watcher) => watcher(user));
      const call = async (action, arg) => {
        const reply = await window.fakeSync(action, arg);
        if (reply.error) throw Object.assign(new Error(`Fake sync: ${reply.error}`), { code: reply.error });
        return reply;
      };
      window.Alexandria = {
        syncService: {
          watchUser(callback) {
            watchers.push(callback);
            callback(user);
          },
          async signIn() {
            user = (await call('signIn')).user;
            tell();
            return user;
          },
          async signOut() {
            user = null;
            tell();
          },
          // Asks for each newer version document in turn until stopped. A device that has never had one
          // asks with -1, so the first answer comes at once, as Firebase's first snapshot does.
          watchVersions(onVersions, onError) {
            let on = true;
            (async () => {
              let serial = -1;
              while (on) {
                let reply;
                try {
                  reply = await call('watch', serial);
                } catch (error) {
                  if (on) onError(error);
                  return;
                }
                if (!on) return;
                serial = reply.serial;
                onVersions(reply.versions, { fromCache: false, hasPendingWrites: false });
              }
            })();
            return () => {
              on = false;
            };
          },
          watchSettings(onSettings, onError) {
            let on = true;
            (async () => {
              let serial = -1;
              while (on) {
                let reply;
                try {
                  reply = await call('watchSettings', serial);
                } catch (error) {
                  if (on) onError(error);
                  return;
                }
                if (!on) return;
                serial = reply.serial;
                onSettings(reply.settings);
              }
            })();
            return () => {
              on = false;
            };
          },
          writeSettings: (settings) => call('writeSettings', settings),
          async exchange(plan) {
            const { versions, buckets } = await call('read');
            const ids = plan.need(versions);
            const { buckets: writes, versions: next } = plan.change(versions, new Map(ids.map((id) => [id, buckets[id] || null])));
            await call('write', { buckets: Object.fromEntries(writes), versions: next });
          },
          listAccess: async () => (await call('list')).people,
          readAccess: async () => (await call('mine')).access,
          requestAccess: () => call('request'),
          withdrawAccess: () => call('withdraw'),
          decideAccess: (id, status) => call('decide', { id, status }),
          readShared: async (id) => (await call('readShared', id)).share,
          readShares: async () => (await call('readShares')).shares,
          makeShare: (id, share) => call('writeShare', { id, share, fresh: true }),
          async changeShare(id, change) {
            const { share } = await call('readShared', id);
            const next = share && change(share);
            if (next) await call('writeShare', { id, share: next });
            return next ? { ...next, id } : share;
          },
          deleteShares: () => call('deleteShares'),
        },
      };
    }, signedIn ? account : null);
  };
  return fake;
}

// Taps something in the menu at the top, by its selector.
async function fromMenu(page, item) {
  await page.click('#menu-button');
  await page.click(`#menu-dialog ${item}`);
}

async function openSync(page) {
  await fromMenu(page, '#sync-button');
  await page.locator('#sync-dialog[open]').waitFor();
}

// Sorts the collection, or changes how it shows, in the sheet beside the search.
async function arrange(page, choice) {
  await page.click('#sort-button');
  await page.click(`#sort-dialog ${choice}`);
  await page.keyboard.press('Escape');
}
const sortBy = (page, sort) => arrange(page, `[data-sort=${sort}]`);
const showAs = (page, view) => arrange(page, `[data-view=${view}]`);
const chosenIn = (page, group) => page.locator(`${group} [aria-pressed=true]`).textContent();

// Picks on Random until this one comes up. It never repeats a recent one, so that's soon.
async function pickUntil(page, title) {
  for (let i = 0; i < 12; i++) {
    await page.click('#spin-btn');
    if (await text(page, '.pick-title') === title) return;
  }
  assert.fail(`${title} never came up`);
}

const syncName = (page) => page.locator('#sync-button').getAttribute('aria-label');

async function addByHand(page, artist, title) {
  await openTab(page, 'add');
  const form = page.locator('#manual-form');
  if (!(await form.isVisible())) await page.click('#manual-add summary');
  await form.locator('[name=artist]').fill(artist);
  await form.locator('[name=title]').fill(title);
  await form.locator('button[type=submit]').click();
}

// jsDelivr serves npm packages as published, so the tests answer from the same packages in
// node_modules (devDependencies), and only when the installed version is the one asked for.
function fromNodeModules(url) {
  const match = /^\/npm\/([^@/]+)@([^/]+)\/(.+)$/.exec(new URL(url).pathname);
  if (!match) return null;
  const [, name, version, file] = match;
  const dir = path.join(__dirname, '..', 'node_modules', name);
  try {
    if (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version !== version) return null;
    return fs.readFileSync(path.join(dir, file));
  } catch (e) {
    return null;
  }
}

function fulfillCdn(route, body) {
  if (!body) return route.fulfill({ status: 404, body: '' });
  const contentType = route.request().url().endsWith('.wasm') ? 'application/wasm' : 'text/javascript';
  return route.fulfill({ status: 200, body, contentType, headers: { 'Access-Control-Allow-Origin': '*' } });
}

const FALLBACK_INSTALLED = fs.existsSync(path.join(__dirname, '..', 'node_modules', 'barcode-detector', 'package.json'));

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

const text = (page, selector) => page.locator(selector).innerText();

// Tabs only change the address; the app switches screens on the hashchange that follows,
// so wait for that before reading anything.
async function openTab(page, route) {
  await page.click(route === 'wishlist' ? '.segmented a[href="#wishlist"]' : `.tabs a[href="#${route}"]`);
  await page.waitForFunction((r) => {
    const view = r === 'wishlist' ? 'collection' : r;
    const heading = { collection: 'Your collection', wishlist: 'Your wishlist' }[r];
    return location.hash === `#${r}`
      && !document.querySelector(`#view-${view}`).hidden
      && (!heading || document.querySelector('#collection-heading').textContent === heading);
  }, route);
}

// The discography shows as soon as its studio albums are in, then again as each page of releases
// arrives. This waits for the last of it.
const discoReady = (page) => page.locator('#disco-panel[aria-busy="false"]').waitFor();

async function assertNoJunkText(page, where) {
  const shown = await page.locator('main').innerText();
  assert.doesNotMatch(shown, /\b(null|undefined|NaN)\b/, `stray placeholder text on ${where}`);
}

test('add, browse, edit, shuffle and find missing records', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls, coverCalls, hold } = await openApp(browser);

    // Empty shelf
    assert.ok(await page.locator('#collection-empty').isVisible());
    await shot(page, '01-empty');

    // Results show up while typing part of a name, after one request rather than one per key
    await openTab(page, 'add');
    const searchBox = page.locator('#search-form [name=q]');
    const callsBeforeTyping = mbCalls.length;
    await searchBox.pressSequentially('radiohead ok comp', { delay: 40 });
    await page.locator('#search-results .result').first().waitFor();
    const typedSearches = mbCalls.slice(callsBeforeTyping);
    assert.equal(typedSearches.length, 1, `typing sent ${typedSearches.length} searches`);
    assert.match(typedSearches[0].searchParams.get('query'), /artist:\(radiohead ok comp comp\*\)/);
    assert.equal(await page.locator('#search-results .result').count(), 2);
    assert.equal(await text(page, '#search-results .artist-row'), 'Radiohead · Artist · See all albums', 'the artist typed gets a row above the albums');
    await page.locator('#search-results .result').first().getByRole('button', { name: 'Add' }).click();
    await page.locator('#toast.show', { hasText: 'Added OK Computer' }).waitFor();
    assert.equal(await text(page, '#nav-count'), '1');
    // Only one copy: an album you have can't be added again
    const addedButton = page.locator('#search-results .result').first().getByRole('button');
    assert.equal(await addedButton.innerText(), 'In collection');
    assert.ok(await addedButton.isDisabled());
    await shot(page, '02-search');

    // The same box takes a barcode, and the lookup picks the format from the release
    await searchBox.fill('0 724352 775324');
    await searchBox.press('Enter');
    await page.locator('#search-results .result', { hasText: 'Kid A' }).waitFor();
    assert.match(await text(page, '#search-results .result'), /2 x 12" Vinyl/);
    await page.locator('#search-results .result').getByRole('button', { name: 'Add' }).click();
    assert.equal(mbCalls.at(-1).searchParams.get('query'), 'barcode:0724352775324');

    // A CD's barcode says so, and adds it as a CD in one tap
    await searchBox.fill('0724384260927');
    await searchBox.press('Enter');
    await page.locator('#search-status', { hasText: 'MusicBrainz lists that barcode on CD. You can add it as a CD.' }).waitFor();
    assert.deepEqual(await page.locator('#search-results .result button').allTextContents(), ['Wishlist', 'Add as CD']);
    assert.deepEqual(await page.locator('#add-format option').allTextContents(), ['LP', 'Double LP', 'EP', '12" single', 'Box set', 'Other']);

    // 45s and 10" records are off by default: a 45's barcode explains how to include them,
    // and turning them on searches again and adds 45 and 10" to the format menus
    await searchBox.fill('5000000000045');
    await searchBox.press('Enter');
    await page.locator('#search-status', { hasText: 'That barcode is for a 45 or a 10" record.' }).waitFor();
    await page.check('#small-records');
    await page.locator('#search-results .result', { hasText: 'Creep' }).waitFor();
    assert.match(await text(page, '#search-results .result'), /7" Vinyl/);
    assert.deepEqual(await page.locator('#add-format option').allTextContents(), ['LP', 'Double LP', 'EP', '45', '10"', '12" single', 'Box set', 'Other']);
    await page.uncheck('#small-records');
    await page.locator('#search-status', { hasText: 'That barcode is for a 45 or a 10" record.' }).waitFor();
    assert.equal(await page.locator('#search-results .result').count(), 0);
    assert.deepEqual(await page.locator('#add-format option').allTextContents(), ['LP', 'Double LP', 'EP', '12" single', 'Box set', 'Other']);

    // Manual entry keeps the artist filled in for the next one
    await page.click('#manual-add summary');
    const manual = page.locator('#manual-form');
    await manual.locator('[name=artist]').fill('Radiohead');
    await manual.locator('[name=title]').fill('The Bends (Remastered)');
    await manual.locator('[name=year]').fill('1995');
    await manual.locator('button[type=submit]').click();
    assert.equal(await manual.locator('[name=artist]').inputValue(), 'Radiohead');
    assert.equal(await manual.locator('[name=title]').inputValue(), '');
    await manual.locator('[name=title]').fill('Live at the Astoria');
    await manual.locator('button[type=submit]').click();
    await manual.locator('[name=artist]').fill('Portishead');
    await manual.locator('[name=title]').fill('Dummy');
    await manual.locator('button[type=submit]').click();
    assert.equal(await text(page, '#nav-count'), '5');

    // Typing in an album you already have is turned away, and the form keeps what you typed
    await manual.locator('[name=title]').fill('dummy');
    await manual.locator('button[type=submit]').click();
    await page.locator('#toast.show', { hasText: '"Dummy" is already in your collection.' }).waitFor();
    assert.equal(await text(page, '#nav-count'), '5');
    assert.equal(await manual.locator('[name=title]').inputValue(), 'dummy');

    // Collection: covers by default, in order of artist ("The" doesn't count)
    await openTab(page, 'collection');
    assert.equal(await text(page, '#count-collection'), '5');
    assert.equal(await page.locator('#collection-list .section-title').count(), 0, 'letters have no headings');
    assert.deepEqual(await page.locator('#collection-list .tile-title').allTextContents(), ['Dummy', 'The Bends (Remastered)', 'OK Computer', 'Kid A', 'Live at the Astoria']);
    assert.equal(await chosenIn(page, '#view-switch'), 'Covers');
    assert.equal(await chosenIn(page, '#sort-choices'), 'Artist');
    assert.ok(await page.locator('#az-rail').isHidden(), 'no A to Z for a short list');
    await shot(page, '03-collection');
    // Covers use the sharper 500px images
    assert.ok(coverCalls.some((url) => url.endsWith('/rg-okc/front-500')));
    assert.ok(!coverCalls.some((url) => url.endsWith('front-250')), 'no low-resolution covers');
    await page.fill('#filter-text', 'bends');
    assert.equal(await page.locator('#collection-list li').count(), 1);
    await page.fill('#filter-text', '');
    // A whole format's name finds the records in it
    await page.fill('#filter-text', 'double lp');
    assert.deepEqual(await page.locator('#collection-list .tile-title').allTextContents(), ['Kid A']);
    await page.fill('#filter-text', '');
    // Sorting by year heads the list with decades
    await sortBy(page, 'year');
    assert.deepEqual(await page.locator('#collection-list .section-title').allTextContents(), ['1990s', '2000s', 'Year unknown']);
    await sortBy(page, 'artist');
    // The list view, which the app remembers
    await showAs(page, 'list');
    assert.match(await text(page, '#collection-list'), /Kid A\nRadiohead · 2000 · Double LP/);
    await page.reload();
    assert.equal(await chosenIn(page, '#view-switch'), 'List');
    await shot(page, '03-collection-list');

    // Edit, delete, undo
    await editFromList(page, page.locator('#collection-list .record', { hasText: 'Dummy' }));
    assert.deepEqual(await page.locator('#edit-dialog .dialog-actions button').allTextContents(), ['Save', 'Cancel'], 'the rest is on the record\'s page');
    const focused = () => page.evaluate(() => document.activeElement.id || document.activeElement.tagName);
    assert.equal(await focused(), 'edit-heading', 'no text box is focused, so no cursor or phone keyboard pops up');
    await page.selectOption('#edit-form [name=format]', 'Box set');
    await page.fill('#edit-form [name=notes]', 'Found at a yard sale');
    await shot(page, '04-edit');
    await page.click('#edit-form button[value=save]');
    // The dialog's close event fires a moment after the click, so wait for the page to update.
    await page.locator('.record-facts', { hasText: 'Box set' }).waitFor();
    await backToList(page);
    await page.locator('#collection-list .record', { hasText: 'Dummy' }).filter({ hasText: 'Box set' }).click();
    await page.click('#record-delete');
    await onCollection(page);
    assert.equal(await text(page, '#nav-count'), '4');
    await page.locator('#toast .toast-action').click();
    assert.equal(await text(page, '#nav-count'), '5');

    // Random pick, with an artist filter
    await openTab(page, 'random');
    await page.selectOption('#random-artist', { label: 'Portishead' });
    await page.click('#spin-btn');
    assert.equal(await text(page, '.pick-title'), 'Dummy');
    // No cover was found for Dummy (it was typed in), so its glow takes its placeholder color
    const albumTint = () => page.locator('.big-disc[data-pick="now"]').evaluate((el) => el.classList.contains('has-album') && el.style.getPropertyValue('--album'));
    await page.waitForFunction(() => document.querySelector('.big-disc[data-pick="now"]').classList.contains('has-album'));
    assert.match(await albumTint(), /^hsl\(/);
    await page.selectOption('#random-artist', '');
    // Kid A has a cover. The list above already loaded its 500px cover,
    // so the pick shows that without asking for it again, and lays the 1200px cover over it.
    const kidA500 = () => coverCalls.filter((url) => url.endsWith('/rg-kida/front-500')).length;
    const kidA500Before = kidA500();
    assert.ok(kidA500Before > 0, 'the list loaded the 500px cover');
    await pickUntil(page, 'Kid A');
    assert.equal(await page.locator(`${PICKED} img.shown[src$="/rg-kida/front-500"]`).count(), 1, 'the 500px cover shows at once');
    await page.locator(`${PICKED} img.shown[src$="/rg-kida/front-1200"]`).waitFor();
    assert.equal(kidA500(), kidA500Before, 'the 500px cover came from memory');
    // Kid A has a cover, so the glow around the record is the cover's main color
    await page.waitForFunction(() => document.querySelector('.big-disc[data-pick="now"]').style.getPropertyValue('--album').startsWith('rgb('));
    const [r, g, b] = (await albumTint()).match(/\d+/g).map(Number);
    const expected = coverRgb('rg-kida');
    assert.ok([r, g, b].every((v, i) => Math.abs(v - expected[i]) <= 3), `album color ${[r, g, b]} should match the cover ${expected}`);
    await shot(page, '05b-random-album-color');
    const titles = new Set(['OK Computer', 'Kid A', 'The Bends (Remastered)', 'Live at the Astoria', 'Dummy']);
    const seen = [];
    for (let i = 0; i < 4; i++) {
      await page.click('#spin-btn');
      seen.push(await text(page, '.pick-title'));
    }
    assert.ok(seen.every((title) => titles.has(title)));
    assert.equal(new Set(seen).size, 4, `four picks in a row should not repeat: ${seen}`);
    await shot(page, '05-random');

    // Discography from a record in the collection: Radiohead already has a MusicBrainz id
    await openTab(page, 'collection');
    await page.locator('#collection-list .record', { hasText: 'OK Computer' }).click();
    // The studio albums show at once. Until every release has been checked for vinyl, none says
    // "Vinyl not confirmed". Holding back the release browse keeps the page in that state.
    let letBrowseThrough;
    hold.browse = new Promise((resolve) => { letBrowseThrough = resolve; });
    await page.click('#record-discography');
    await page.locator('#disco-panel[aria-busy="true"]').waitFor();
    assert.equal(await text(page, '#disco-name'), 'Radiohead');
    assert.equal(await text(page, '#disco-progress-text'), 'You have 3 of 5');
    assert.equal(await text(page, '#disco-missing'), 'Pablo Honey\n1993 · Album\nWishlist\nGot it\nAmnesiac\n2001 · Album\nWishlist\nGot it');
    assert.match(await text(page, '#artist-status'), /Checking which releases came out on vinyl/);
    hold.browse = null;
    letBrowseThrough();
    await discoReady(page);
    // Vinyl only is on by default. Pablo Honey has no official vinyl in MusicBrainz, but it's a studio
    // album, so it's listed anyway as "Vinyl not confirmed". The Bends has a deluxe edition on vinyl,
    // which gets its own line right after the original.
    assert.equal(await text(page, '#disco-progress-text'), 'You have 3 of 6');
    assert.equal(await text(page, '#missing-heading'), 'Missing (3)');
    // One line per album, with no count of individual pressings
    assert.equal(await text(page, '#disco-missing'),
      'Pablo Honey\n1993 · Album\nVinyl not confirmed\nConfirm\nWishlist\nGot it\n'
      + 'The Bends (Deluxe Edition)\n2009 · Album\nWishlist\nGot it\nAmnesiac\n2001 · Album\nWishlist\nGot it');
    assert.match(await text(page, '#disco-owned'), /^The Bends\n1995 · Album · You have: LP\nOK Computer/);
    assert.doesNotMatch(await text(page, '#disco-panel'), /Kid A \(Expanded/, 'a deluxe edition still needs confirmed vinyl');
    assert.equal(await page.locator('.toggle', { hasText: 'Live' }).count(), 0, 'a flexi-disc alone should not count as vinyl');
    assert.match(await text(page, '#disco-unmatched'), /Live at the Astoria/);
    await page.click('#disco-unmatched .record');
    assert.ok(await page.locator('#edit-dialog').isVisible(), 'a record to fix opens its edit screen');
    await page.click('#edit-cancel');
    await assertNoJunkText(page, 'discography');
    await shot(page, '06-discography');

    // Turning it off shows everything, including the CD-only expanded edition. It also loads the
    // albums with no official release, like the bootleg Glastonbury recording, so Live counts two.
    await page.locator('.toggle', { hasText: 'Vinyl only' }).click();
    await page.locator('.toggle', { hasText: 'Live' }).locator('.toggle-count', { hasText: '2' }).waitFor();
    await discoReady(page);
    assert.equal(mbCalls.at(-1).pathname, '/ws/2/release-group');
    assert.equal(mbCalls.at(-1).searchParams.get('artist'), 'a-radiohead');
    assert.equal(await text(page, '#disco-progress-text'), 'You have 3 of 7');
    assert.match(await text(page, '#disco-missing'), /Kid A \(Expanded Edition\)\n2016 · Album\nVinyl not confirmed\nConfirm/);
    await page.locator('.toggle', { hasText: 'Vinyl only' }).click();
    assert.equal(await text(page, '#disco-progress-text'), 'You have 3 of 6');

    // Wishlist from the discography: the button flips to "Wishlisted", and tapping that takes it off again
    const missingRow = (title) => page.locator('#disco-missing .result', { hasText: title });
    const wishCount = () => page.locator('#count-wishlist').textContent();
    await missingRow('Amnesiac').getByRole('button', { name: 'Wishlist', exact: true }).click();
    await missingRow('The Bends (Deluxe Edition)').getByRole('button', { name: 'Wishlist', exact: true }).click();
    assert.equal(await wishCount(), '2');
    await missingRow('Amnesiac').getByRole('button', { name: 'Wishlisted', exact: true }).click();
    assert.equal(await wishCount(), '1');
    await missingRow('Amnesiac').getByRole('button', { name: 'Wishlist', exact: true }).click();
    assert.equal(await wishCount(), '2');
    assert.equal(await text(page, '#disco-progress-text'), 'You have 3 of 6', 'wishlisted records still count as missing');

    // Getting a wishlisted record takes it off the wishlist
    await missingRow('Amnesiac').getByRole('button', { name: 'Got it' }).click();
    assert.equal(await text(page, '#disco-progress-text'), 'You have 4 of 6');
    assert.equal(await wishCount(), '1');

    // The wishlist lives in the Collection tab. Getting the deluxe edition from there ticks off
    // the deluxe line, not the original.
    await openTab(page, 'collection');
    await openTab(page, 'wishlist');
    assert.equal(await text(page, '#collection-heading'), 'Your wishlist');
    assert.deepEqual(await page.locator('#collection-list .record-title').allTextContents(), ['The Bends (Deluxe Edition)']);
    await page.locator('#collection-list .wish').getByRole('button', { name: 'Got it' }).click();
    await page.locator('#wishlist-empty').waitFor();
    assert.equal(await text(page, '#nav-count'), '7');
    await openTab(page, 'discography');
    assert.equal(await text(page, '#disco-progress-text'), 'You have 5 of 6');
    assert.match(await text(page, '#disco-owned'), /The Bends\n1995 · Album · You have: LP\nThe Bends \(Deluxe Edition\)\n2009 · Album · You have: LP/);
    assert.equal(await text(page, '#missing-heading'), 'Missing (1)', 'only Pablo Honey is left');

    // Creep only came out on 45, so with 45s and 10" records off it doesn't count as missing
    assert.equal(await page.locator('.toggle', { hasText: 'Singles' }).count(), 0, 'no singles count yet');
    await page.locator('.toggle', { hasText: 'Vinyl only' }).click();
    await page.locator('.toggle', { hasText: 'Singles' }).click();
    assert.match(await text(page, '#disco-missing'), /Creep\n1992 · Single\nOnly on 45 or 10"\nConfirm/);
    await page.locator('.toggle', { hasText: 'Vinyl only' }).click();
    assert.equal(await text(page, '#disco-progress-text'), 'You have 5 of 6');
    // Turning on 45s and 10" records here does the same as on the Add page
    await page.locator('.toggle', { hasText: '45s and 10"' }).click();
    assert.equal(await text(page, '#disco-progress-text'), 'You have 5 of 7');
    assert.ok(await page.locator('#small-records').isChecked(), 'the Add page checkbox follows');

    // Copy the missing list
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click('#disco-copy');
    await page.locator('#toast.show', { hasText: 'Copied 2 titles' }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'Radiohead - Creep (1992)\nRadiohead - Pablo Honey (1993)');

    // Remove from the wishlist on the record's page, a tap on its row away, then undo
    await missingRow('Creep').getByRole('button', { name: 'Wishlist', exact: true }).click();
    await openTab(page, 'collection');
    await openTab(page, 'wishlist');
    assert.deepEqual(await page.locator('#collection-list .wish button').allInnerTexts(), ['Creep\nRadiohead · 1992', 'Got it']);
    await page.locator('#collection-list .wish .record').click();
    await page.click('#record-remove');
    await page.waitForFunction(() => location.hash === '#wishlist');
    await page.locator('#wishlist-empty').waitFor();
    await page.locator('#toast .toast-action').click();
    assert.deepEqual(await page.locator('#collection-list .record-title').allTextContents(), ['Creep']);
    await assertNoJunkText(page, 'wishlist');
    await shot(page, '07-wishlist');
    await openTab(page, 'discography');

    // Confirming vinyl yourself: the CD-only expanded edition is hidden while Vinyl only is on,
    // until you confirm it's out on vinyl. Undo hides it again.
    await page.locator('.toggle', { hasText: 'Vinyl only' }).click();
    await missingRow('Kid A (Expanded Edition)').getByRole('button', { name: 'Confirm' }).click();
    assert.match(await text(page, '#disco-missing'), /Kid A \(Expanded Edition\)\n2016 · Album\nVinyl confirmed by you\nUndo/);
    await page.locator('.toggle', { hasText: 'Vinyl only' }).click();
    assert.equal(await text(page, '#disco-progress-text'), 'You have 5 of 8', 'it now counts as on vinyl');
    await shot(page, '06b-confirmed-vinyl');
    await missingRow('Kid A (Expanded Edition)').getByRole('button', { name: 'Undo' }).click();
    assert.equal(await text(page, '#disco-progress-text'), 'You have 5 of 7');

    // Portishead has no id yet, so the app looks the name up once and remembers it
    const callsBefore = mbCalls.length;
    await page.selectOption('#disco-artist', { label: 'Portishead (1)' });
    await page.locator('#disco-name', { hasText: 'Portishead' }).waitFor();
    await discoReady(page);
    assert.equal(await text(page, '#disco-progress-text'), 'You have 1 of 3');
    assert.deepEqual(mbCalls.slice(callsBefore).map((u) => u.pathname), ['/ws/2/artist', '/ws/2/release-group', '/ws/2/release']);
    const linked = await page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')).find((r) => r.title === 'Dummy').artistId);
    assert.equal(linked, 'a-portishead');

    // Cached: coming back to Radiohead makes no new requests
    const callsCached = mbCalls.length;
    await page.selectOption('#disco-artist', { label: 'Radiohead (6)' });
    await page.locator('#disco-name', { hasText: 'Radiohead' }).waitFor();
    assert.equal(mbCalls.length, callsCached);

    // Survives a reload, including the type filter
    await page.reload();
    assert.equal(await text(page, '#nav-count'), '7');
    await page.goto(`${PAGE_URL}#discography`);
    await page.selectOption('#disco-artist', { label: 'Radiohead (6)' });
    assert.equal(await text(page, '#disco-progress-text'), 'You have 5 of 7');

    // A saved copy more than a week old still shows at once, while a new one loads behind it
    await page.evaluate((key) => {
      const saved = JSON.parse(localStorage.getItem(key));
      saved['a-radiohead'].fetchedAt -= 10 * 24 * 60 * 60 * 1000;
      localStorage.setItem(key, JSON.stringify(saved));
    }, 'alexandria.discographies.v8');
    await page.selectOption('#disco-artist', { label: 'Portishead (1)' });
    await discoReady(page);
    let letRefreshThrough;
    hold.browse = new Promise((resolve) => { letRefreshThrough = resolve; });
    await page.selectOption('#disco-artist', { label: 'Radiohead (6)' });
    await page.locator('#disco-panel[aria-busy="true"]').waitFor();
    assert.equal(await text(page, '#disco-progress-text'), 'You have 5 of 7');
    assert.match(await text(page, '#disco-updated'), /Updated 10 days ago/);
    assert.match(await text(page, '#disco-missing'), /Pablo Honey\n1993 · Album\nVinyl not confirmed/, 'the saved copy keeps its labels');
    assert.match(await text(page, '#artist-status'), /Checking MusicBrainz for changes/);
    hold.browse = null;
    letRefreshThrough();
    await discoReady(page);
    assert.match(await text(page, '#disco-updated'), /Updated just now/);
    assert.equal(await text(page, '#disco-progress-text'), 'You have 5 of 7');

    // Backup, wipe, restore
    await openTab(page, 'collection');
    const [download] = await Promise.all([page.waitForEvent('download'), fromMenu(page, '#export-btn')]);
    const backupPath = await download.path();
    const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert.equal(backup.records.length, 7);
    assert.deepEqual(backup.wishlist.map((w) => w.title), ['Creep']);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    assert.ok(await page.locator('#collection-empty').isVisible());
    assert.equal(await page.locator('.import-open:visible').count(), 1, 'the empty shelf shows one Import button');
    await page.click('#collection-empty .import-open');
    await page.setInputFiles('#import-file', backupPath);
    await page.locator('#import-summary', { hasText: 'An Alexandria backup with 7 records and 1 on your wishlist.' }).waitFor();
    assert.equal(await text(page, '#import-file-name'), path.basename(backupPath), 'the backup shows by name, not as JSON');
    assert.ok(await page.locator('#import-form [name=text]').isHidden());
    assert.ok(await page.locator('#import-format-field').isHidden(), 'a backup keeps its own formats');
    assert.equal(await text(page, '#import-submit'), 'Import backup');
    await page.click('#import-submit');
    await page.locator('#toast.show', { hasText: 'Imported 7 records and 1 for your wishlist' }).waitFor();
    assert.equal(await text(page, '#nav-count'), '7');
    assert.equal(await wishCount(), '1');

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

// The discography asks for an artist by id, either as a browse parameter or inside a search query.
const asksForArtist = (url, id) => url.searchParams.get('artist') === id || (url.searchParams.get('query') || '').includes(`arid:"${id}"`);

test('a search for an artist opens their discography in one tap', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls } = await openApp(browser, { viewport: { width: 375, height: 760 } });
    await openTab(page, 'add');
    const searchBox = page.locator('#search-form [name=q]');
    const callsBefore = mbCalls.length;
    await searchBox.fill('radiohead');
    const row = page.locator('#search-results .artist-row');
    await row.waitFor();
    assert.equal(mbCalls.length - callsBefore, 1, 'the row comes from the search itself, with no request of its own');
    assert.equal(await row.innerText(), 'Radiohead · Artist · See all albums');
    assert.equal(await page.locator('#search-results li').first().getAttribute('class'), 'artist-row', 'the row is above the albums');
    assert.equal(await page.locator('#search-results .result').count(), 2);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scrolling on a phone');
    await shot(page, '10-artist-row');

    await row.getByRole('button', { name: /See all albums/ }).click();
    await page.locator('#disco-name', { hasText: 'Radiohead' }).waitFor();
    assert.equal(await page.evaluate(() => location.hash), '#discography');
    assert.ok(mbCalls.some((url) => asksForArtist(url, 'a-radiohead')), 'it loads the artist by their MusicBrainz id');
    assert.match(await text(page, '#disco-missing'), /OK Computer/);

    // An artist MusicBrainz files under another name shows as the sleeve credits them, and still
    // opens by their MusicBrainz id
    await openTab(page, 'add');
    await searchBox.fill('takanaka rainbow goblins');
    await page.locator('#search-results .artist-row', { hasText: 'Masayoshi Takanaka' }).waitFor();
    assert.equal(await row.innerText(), 'Masayoshi Takanaka · Artist · See all albums');
    await row.getByRole('button').click();
    await page.locator('#disco-name', { hasText: 'Masayoshi Takanaka' }).waitFor();
    assert.ok(mbCalls.some((url) => asksForArtist(url, 'a-takanaka')), 'it loads 高中正義 by id');
    assert.match(await text(page, '#disco-missing'), /Seychelles/);

    // A barcode names no artist, so the row goes away
    await openTab(page, 'add');
    await searchBox.fill('0 724352 775324');
    await searchBox.press('Enter');
    await page.locator('#search-results .result', { hasText: 'Kid A' }).waitFor();
    assert.equal(await page.locator('#search-results .artist-row').count(), 0);

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('the next pick\'s cover loads ahead, and the 500px one shows while the 1200px one loads', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, coverCalls } = await openApp(browser);
    // Kid A's 1200px cover is slow to arrive, and OK Computer has no 1200px cover at all.
    await context.route(/\/front-1200$/, async (route) => {
      if (route.request().url().includes('/rg-okc/')) return route.fulfill({ status: 404, body: '' });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return route.fallback();
    });
    await page.evaluate(() => {
      const record = (id, artist, title, format) => ({ id, artist, title, year: 2000, format, releaseGroupId: `rg-${id}`, notes: '', addedAt: new Date(2024, 0, 1).toISOString() });
      localStorage.setItem('alexandria.records.v1', JSON.stringify([record('kida', 'Radiohead', 'Kid A', 'Double LP'), record('okc', 'On a Friday', 'OK Computer', 'LP')]));
      localStorage.setItem('alexandria.prefs.v1', JSON.stringify({ medium: 'cd' })); // nothing to pick yet
    });
    await page.goto(`${PAGE_URL}#random`);
    await page.reload();
    const shown = () => page.locator(`${PICKED} img.shown`).evaluateAll((imgs) => imgs.map((img) => img.src.split('/').pop()));
    const calls = (size) => coverCalls.filter((url) => url.endsWith(`/rg-kida/front-${size}`)).length;
    assert.ok(!coverCalls.some((url) => url.includes('/rg-')), 'with nothing to pick, nothing loads');

    // Its color hasn't been read, so only the 1200px cover is asked for, before the pick. It doesn't
    // share the connection with two others.
    await pickMedium(page, 'Vinyl');
    await page.selectOption('#random-artist', { label: 'Radiohead' });
    await page.locator('#pick-cover .pick-art[data-pick="next"] img.shown[src$="/rg-kida/front-1200"]').waitFor({ state: 'attached' });
    assert.equal(calls(500), 0);
    assert.equal(await page.locator('.pick-title').count(), 0, 'nothing is picked yet');
    await page.click('#spin-btn');
    assert.deepEqual(await shown(), ['front-1200'], 'there at once');

    // The cover's main color is kept with the record. After a reload the record takes it at once,
    // without reading the cover again.
    const tint = () => page.locator('.big-disc[data-pick="now"]').evaluate((el) => el.style.getPropertyValue('--album'));
    await page.waitForFunction(() => document.querySelector('.big-disc[data-pick="now"]').style.getPropertyValue('--album').startsWith('rgb('));
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')).find((r) => r.id === 'kida').coverColor);
    assert.equal(saved, await tint());
    await page.reload();
    const colorReads = calls(250);
    await page.selectOption('#random-artist', { label: 'Radiohead' });
    await page.click('#spin-btn');
    assert.equal(await tint(), saved);
    assert.equal(calls(250), colorReads, 'no second read of the cover');

    // With no color to read, both sizes are asked for. The 500px one shows first, and the 1200px
    // one goes on top when it arrives.
    await page.locator(`${PICKED} img.shown`).first().waitFor();
    assert.deepEqual(await shown(), ['front-500'], 'the 500px cover shows while the 1200px one loads');
    await page.locator(`${PICKED} img.shown[src$="front-1200"]`).waitFor();
    assert.deepEqual(await shown(), ['front-500', 'front-1200'], 'the 1200px cover lies on top');

    // Without a 1200px cover, the 500px one takes its place
    await page.selectOption('#random-artist', { label: 'On a Friday' });
    await page.click('#spin-btn');
    assert.equal(await text(page, '.pick-title'), 'OK Computer');
    await page.waitForFunction((picked) => document.querySelectorAll(`${picked} img`).length === 1, PICKED);
    await page.locator(`${PICKED} img.shown`).waitFor();
    assert.deepEqual(await shown(), ['front-500']);

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('the pressing you pick colors the disc, and a color you choose wins', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls, coverCalls } = await openApp(browser);
    await page.evaluate(() => {
      const record = (id, artist, title, releaseGroupId) => ({ id, artist, title, year: 1997, format: 'LP', releaseGroupId, notes: '', addedAt: new Date(2024, 0, 1).toISOString() });
      localStorage.setItem('alexandria.records.v1', JSON.stringify([record('okc', 'Radiohead', 'OK Computer', 'rg-okc'), record('dummy', 'Portishead', 'Dummy', 'rg-dummy')]));
    });
    await page.reload();
    const saved = (id) => page.evaluate((i) => JSON.parse(localStorage.getItem('alexandria.records.v1')).find((r) => r.id === i), id);
    const disc = (selector) => page.locator(selector).evaluate((el) => ({
      vinyl: el.dataset.vinylSource, label: el.dataset.labelSource, pattern: el.dataset.pattern, color: el.style.getPropertyValue('--vinyl-color'),
      photo: (el.querySelector('.disc-label img.shown') || {}).src || null,
    }));
    const editOkc = async () => {
      await openTab(page, 'collection');
      await editFromList(page, page.locator('#collection-list .tile', { hasText: 'OK Computer' }));
    };
    // Save closes the dialog, and the record is saved when the dialog's close event follows.
    const save = async () => {
      const before = (await saved('okc')).updatedAt;
      await page.click('#edit-dialog button[value=save]');
      await page.waitForFunction((at) => JSON.parse(localStorage.getItem('alexandria.records.v1')).find((r) => r.id === 'okc').updatedAt !== at, before, { timeout: 10000 });
    };
    const spin = async (artist) => {
      await openTab(page, 'random');
      await page.selectOption('#random-artist', { label: artist });
      await page.click('#spin-btn');
    };

    // With no pressing chosen, the vinyl is black, with the cover's color for its label until the cover is there
    await spin('Portishead');
    const bigDisc = () => page.locator('.big-disc[data-pick="now"]').getAttribute('data-vinyl');
    assert.match(await bigDisc(), /^solid #1[0-9a-f]{5}/);
    await page.waitForFunction(() => document.querySelector('.big-disc[data-pick="now"]').style.getPropertyValue('--label').startsWith('rgb('));

    // The picker lists the album's vinyl pressings, oldest first, with their color and disc photo
    await openTab(page, 'collection');
    await editOkc();
    assert.match(await text(page, '#edit-pressing-summary'), /Pressing not chosen/);
    // The record's page, behind the dialog, lists the photos of the pressing its tracklist is from.
    await page.locator('#record-page[aria-busy="false"]').waitFor();
    const listed = () => coverCalls.filter((url) => url.endsWith('/release/rel-okc-97')).length;
    const listedByPage = listed();
    await page.click('#edit-pressing-btn');
    await page.locator('.pressing-row').nth(1).waitFor();
    const browse = mbCalls.find((u) => u.searchParams.get('release-group') === 'rg-okc');
    assert.equal(browse.searchParams.get('inc'), 'media+annotation+labels');
    assert.deepEqual(await page.locator('.pressing-when').allTextContents(), ['1997-06-16 · GB', '2016-05-06 · XE'], 'the CD is left out');
    assert.match(await text(page, '.pressing-row:nth-child(2)'), /XL Recordings XLLP868 · 2 x 12" Vinyl\s+White/);
    // Disc photos load only once their row scrolls into view, and the genre field pushes this one below the fold.
    await page.locator('.pressing-row:nth-child(2)').scrollIntoViewIfNeeded();
    await page.locator('.pressing-row:nth-child(2) .pressing-photo img.shown').waitFor();
    assert.equal(listed(), listedByPage, 'a pressing with only front and back covers is not asked for a disc photo');
    await page.fill('#pressing-filter', 'xl');
    assert.equal(await page.locator('.pressing-row').count(), 1);
    await shot(page, '20-pressing-picker');

    // Picking it shows its white vinyl and its label photo in the dialog, and Save keeps them
    await page.locator('.pressing-row').getByRole('button', { name: 'This one' }).click();
    assert.match(await text(page, '#edit-pressing-summary'), /2016 · XE · XL Recordings XLLP868 · White/);
    await page.locator('#edit-disc[data-label-source="photo"] .disc-label img.shown').waitFor();
    assert.equal((await disc('#edit-disc')).vinyl, 'pressing');
    await save();
    const picked = await saved('okc');
    assert.equal(picked.releaseId, 'rel-okc-16');
    assert.deepEqual(picked.pressing, {
      id: 'rel-okc-16', colors: ['#f2f2f2'], pattern: null, note: 'White', about: '2016 · XE · XL Recordings XLLP868', label: { image: '222', crop: [0.5, 0.5, 0.49], color: '#c82832' }, front: null,
    });

    // The Random disc is white
    await spin('Radiohead');
    assert.match(await bigDisc(), /^solid #f2f2f2/);
    await shot(page, '21-random-pressing');

    // A color you choose wins over the pressing's, until you go back to Auto
    await openTab(page, 'collection');
    await editOkc();
    assert.equal(await page.locator('#vinyl-swatches .auto').getAttribute('aria-pressed'), 'true');
    await page.click('#vinyl-swatches [aria-label="Red"]');
    await page.click('#vinyl-patterns button:has-text("Splatter")');
    await shot(page, '22-vinyl-color');
    await save();
    assert.deepEqual((await saved('okc')).vinyl, { color: '#c8102e', pattern: 'splatter' });
    assert.equal((await saved('okc')).releaseId, 'rel-okc-16', 'the pressing stays');
    await spin('Radiohead');
    assert.equal(await bigDisc(), 'splatter #c8102e #f4f1ea');

    // Two colors typed as hex codes: red vinyl with green splatter
    await openTab(page, 'collection');
    await editOkc();
    assert.equal(await page.locator('#vinyl-color2-row').isVisible(), true, 'splatter has a second color');
    await page.locator('#vinyl-hex').fill('#zz1');
    await page.locator('#vinyl-hex').dispatchEvent('change');
    assert.equal(await page.locator('#vinyl-hex').getAttribute('aria-invalid'), '', 'not a color');
    await page.locator('#vinyl-hex').fill('#C00');
    assert.equal(await page.locator('#vinyl-hex').getAttribute('aria-invalid'), null);
    await page.locator('#vinyl-hex-2').fill('2e8b3a');
    await page.locator('#vinyl-hex-2').blur();
    assert.equal(await page.locator('#vinyl-hex-2').inputValue(), '#2e8b3a');
    assert.equal(await page.locator('#vinyl-swatches-2 [aria-label="Green"]').getAttribute('aria-pressed'), 'true');
    await save();
    assert.deepEqual((await saved('okc')).vinyl, { color: '#cc0000', color2: '#2e8b3a', pattern: 'splatter' });
    await spin('Radiohead');
    assert.equal(await bigDisc(), 'splatter #cc0000 #2e8b3a', 'green speckles');

    await openTab(page, 'collection');
    await editOkc();
    await page.click('#vinyl-patterns button:has-text("Solid")');
    assert.equal(await page.locator('#vinyl-color2-row').isVisible(), false, 'solid has one color');
    await page.click('#vinyl-swatches .auto');
    await save();
    assert.equal((await saved('okc')).vinyl, null);

    // A barcode names the pressing, so its colors are looked up after adding, once
    await openTab(page, 'add');
    await page.locator('#search-form [name=q]').fill('0 724352 775324');
    await page.locator('#search-form [name=q]').press('Enter');
    await page.locator('#search-results .result').getByRole('button', { name: 'Add' }).click();
    await page.waitForFunction(() => {
      const kida = JSON.parse(localStorage.getItem('alexandria.records.v1')).find((r) => r.title === 'Kid A');
      return kida && kida.pressing && kida.pressing.label;
    });
    const kida = (await page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')))).find((r) => r.title === 'Kid A');
    assert.deepEqual(kida.pressing, { id: 'rel-kida', colors: [], pattern: null, note: '', about: '2000 · GB · Parlophone KIDA 1', label: { image: null, crop: null, color: null }, front: null });
    const lookups = () => mbCalls.filter((u) => u.pathname === '/ws/2/release/rel-kida').length;
    assert.equal(lookups(), 1);
    await page.reload();
    await openTab(page, 'random');
    await page.selectOption('#random-artist', { label: 'Radiohead' });
    await pickUntil(page, 'Kid A');
    assert.equal(lookups(), 1, 'kept with the record, so not looked up again');

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('imports a typed list and looks the records up', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls } = await openApp(browser, { viewport: { width: 420, height: 900 } });
    await page.evaluate(() => {
      localStorage.setItem('alexandria.records.v1', JSON.stringify([{
        id: 'bends', artist: 'Radiohead', artistId: 'a-radiohead', title: 'The Bends', year: 1995, releaseGroupId: 'rg-bends',
        format: 'LP', notes: '', releaseId: null, addedAt: new Date(2024, 0, 1).toISOString(),
      }]));
    });
    await page.reload();
    const records = () => page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')));
    const byTitle = async () => Object.fromEntries((await records()).map((r) => [r.title, r]));

    await fromMenu(page, '#import-btn');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'import-heading', 'the list box waits for a tap');
    await page.fill('#import-form [name=text]', [
      'Radiohead - The Bends',
      'Portishead - Dumy (Signed)',
      'Radiohed - Kid A',
      'Radiohead - Creep (45)',
      'Weezer - Weezer',
      'Weezer - Weezer',
      'a line with no dash',
    ].join('\n'));
    const summary = await text(page, '#import-summary');
    assert.match(summary, /4 records to add/);
    assert.match(summary, /1 record already in your collection is skipped/);
    assert.match(summary, /1 line named an album already on the list/);
    assert.match(summary, /1 line couldn't be read[\s\S]*a line with no dash/);
    assert.equal(await text(page, '#import-submit'), 'Add 4 records');
    await shot(page, 'import-01-dialog');
    await page.click('#import-submit');
    await page.locator('#toast.show', { hasText: 'Added 4 records' }).waitFor();
    assert.equal(await text(page, '#nav-count'), '5');

    // Records are on the shelf straight away, then looked up one by one
    await page.locator('#lookup', { hasText: 'Looking up covers and years' }).waitFor();
    await shot(page, 'import-02-looking-up');
    await page.locator('#lookup', { hasText: 'Found 3 of 4 imported records' }).waitFor({ timeout: 20000 });
    let shelf = await byTitle();
    assert.deepEqual(
      [shelf.Dummy.artist, shelf.Dummy.releaseGroupId, shelf.Dummy.year, shelf.Dummy.notes, shelf.Dummy.format],
      ['Portishead', 'rg-dummy', 1994, 'Signed', 'LP'], 'the typo in the title is fixed');
    assert.deepEqual([shelf['Kid A'].artist, shelf['Kid A'].artistId], ['Radiohead', 'a-radiohead'], 'and the one in the artist');
    assert.deepEqual([shelf.Creep.format, shelf.Creep.releaseGroupId, shelf.Creep.notes], ['45', 'rg-creep', ''], 'a 45 is matched to the single');
    assert.deepEqual([shelf.Weezer.releaseGroupId, shelf.Weezer.notes], [null, '2 copies'], 'two albums called Weezer: too close to call');
    assert.ok(Object.values(shelf).every((r) => !r.pendingLookup));
    assert.equal(mbCalls.filter((url) => url.pathname === '/ws/2/release-group').length, 4, 'one lookup per record');

    // The ones not matched stay listed, even after the app is closed
    await page.reload();
    await page.locator('#lookup', { hasText: 'Found 3 of 4 imported records' }).waitFor();
    await page.click('#lookup summary');
    await shot(page, 'import-03-not-matched');
    await page.locator('#lookup .record', { hasText: 'Weezer' }).click();
    await page.fill('#edit-form [name=title]', 'Weezer (Blue Album)');
    await page.click('#edit-form button[value=save]');
    await page.locator('#lookup', { hasText: 'Found all 4 imported records' }).waitFor({ timeout: 10000 });
    shelf = await byTitle();
    assert.equal(shelf['Weezer (Blue Album)'].releaseGroupId, 'rg-blue', 'fixing the title looks it up again');
    await page.click('#lookup button:has-text("Dismiss")');
    assert.ok(await page.locator('#lookup').isHidden());
    await page.reload();
    assert.ok(await page.locator('#lookup').isHidden());

    // Undo takes the whole import back, and puts back the wishes it ticked off
    await page.evaluate(() => {
      localStorage.setItem('alexandria.wishlist.v1', JSON.stringify([{ id: 'wish-third', artist: 'Portishead', title: 'Third', format: 'LP', notes: '' }]));
    });
    await page.reload();
    const wishes = () => page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.wishlist.v1')).map((w) => w.title));
    await fromMenu(page, '#import-btn');
    await page.fill('#import-form [name=text]', 'Portishead - Third\nPortishead - Portishead');
    await page.click('#import-submit');
    await page.locator('#toast.show', { hasText: 'Added 2 records' }).waitFor();
    assert.deepEqual(await wishes(), [], 'owning Third takes it off the wishlist');
    await page.click('#toast .toast-action');
    assert.equal(await text(page, '#nav-count'), '5');
    assert.deepEqual(await wishes(), ['Third']);
    await page.waitForFunction(() => document.querySelector('#lookup').hidden);

    await assertNoJunkText(page, 'collection after import');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('sorts the collection by genre, fills genres in, and lets you choose one', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const added = '2024-01-01T00:00:00.000Z';
    const record = (id, artist, title, fields = {}) => ({ id, artist, title, year: null, format: 'LP', notes: '', addedAt: added, updatedAt: added, ...fields });
    const seed = (context) => context.addInitScript((records) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('alexandria.records.v1', JSON.stringify(records));
    }, [
      // Saved before genres were: these two get looked up in the background.
      record('okc', 'Radiohead', 'OK Computer', { releaseGroupId: 'rg-okc', artistId: 'a-radiohead' }),
      record('dummy', 'Portishead', 'Dummy', { releaseGroupId: 'rg-dummy', artistId: 'a-portishead' }),
      // Looked up already.
      record('kida', 'Radiohead', 'Kid A', { releaseGroupId: 'rg-kida', artistId: 'a-radiohead', genres: ['alternative rock', 'electronic', 'art rock'], genresCheckedAt: added }),
      record('aja', 'Steely Dan', 'Aja', { releaseGroupId: 'rg-aja', artistId: 'a-sd', genres: ['yacht rock', 'jazz rock'], genresCheckedAt: added }),
      // Typed in by hand: nothing to look up.
      record('demo', 'The Locals', 'Basement Demo'),
    ]);
    const { context, page, errors, genreCalls } = await openApp(browser, { setup: seed, viewport: { width: 420, height: 900 } });
    const headings = () => page.locator('#collection-list .section-title').allTextContents();
    const shelf = () => page.evaluate(() => [...document.querySelectorAll('#collection-list .shelf-section')]
      .map((section) => [section.querySelector('.section-title').textContent, ...[...section.querySelectorAll('.tile-title')].map((el) => el.textContent)]));

    await sortBy(page, 'genre');
    // The two older records are looked up a few seconds after the app opens.
    await page.waitForFunction(() => [...document.querySelectorAll('#collection-list .section-title')].map((el) => el.textContent).join() === 'Alternative rock,Trip hop,Yacht rock,Genre unknown', null, { timeout: 15000 });
    assert.deepEqual(await shelf(), [
      ['Alternative rock', 'Kid A', 'OK Computer'],
      ['Trip hop', 'Dummy'],
      ['Yacht rock', 'Aja'],
      ['Genre unknown', 'Basement Demo'],
    ]);
    assert.deepEqual(genreCalls.map((url) => url.pathname), ['/ws/2/release-group/rg-okc', '/ws/2/release-group/rg-dummy', '/ws/2/artist/a-portishead'],
      'one lookup per record, and the artist only when the album has no genres');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')));
    const okc = saved.find((r) => r.id === 'okc');
    assert.deepEqual(okc.genres, ['alternative rock', 'art rock', 'rock']);
    assert.equal(okc.updatedAt, added, 'a lookup is not an edit');
    assert.deepEqual(saved.find((r) => r.id === 'dummy').genres, ['trip hop', 'electronic']);
    await shot(page, 'genre-sort');

    // The edit dialog offers Kid A's MusicBrainz genres. Picking one moves the record.
    await editFromList(page, page.locator('#collection-list .tile', { hasText: 'Kid A' }));
    assert.equal(await page.getAttribute('#edit-genre', 'placeholder'), 'Alternative rock');
    assert.equal(await page.inputValue('#edit-genre'), '');
    assert.deepEqual(await page.locator('#edit-genre-picks button').allTextContents(), ['Alternative rock', 'Electronic', 'Art rock']);
    assert.equal(await page.getAttribute('#edit-genre-picks button >> nth=0', 'aria-pressed'), 'true');
    await page.click('#edit-genre-picks button:has-text("Electronic")');
    assert.equal(await page.inputValue('#edit-genre'), 'Electronic');
    await shot(page, 'genre-override');
    await page.click('#edit-dialog button[value=save]');
    await backToList(page);
    await page.waitForFunction(() => document.querySelector('#collection-list .section-title').textContent === 'Alternative rock'
      && [...document.querySelectorAll('#collection-list .section-title')].some((el) => el.textContent === 'Electronic'));
    assert.deepEqual(await shelf(), [
      ['Alternative rock', 'OK Computer'],
      ['Electronic', 'Kid A'],
      ['Trip hop', 'Dummy'],
      ['Yacht rock', 'Aja'],
      ['Genre unknown', 'Basement Demo'],
    ]);

    // A genre typed by hand works for a record MusicBrainz knows nothing about, and the filter finds it.
    await editFromList(page, page.locator('#collection-list .tile', { hasText: 'Basement Demo' }));
    assert.equal(await page.locator('#edit-genre-picks button').count(), 0);
    await page.fill('#edit-genre', 'garage rock');
    await page.click('#edit-dialog button[value=save]');
    await backToList(page);
    await page.locator('#collection-list .section-title', { hasText: 'Garage rock' }).waitFor();
    assert.deepEqual(await headings(), ['Alternative rock', 'Electronic', 'Garage rock', 'Trip hop', 'Yacht rock']);
    await page.fill('#filter-text', 'trip hop');
    assert.deepEqual(await shelf(), [['Trip hop', 'Dummy']]);
    await page.fill('#filter-text', '');

    // Picking the top MusicBrainz genre again clears your choice.
    await editFromList(page, page.locator('#collection-list .tile', { hasText: 'Kid A' }));
    assert.equal(await page.inputValue('#edit-genre'), 'Electronic');
    await page.click('#edit-genre-picks button:has-text("Alternative rock")');
    assert.equal(await page.inputValue('#edit-genre'), '');
    await page.click('#edit-dialog button[value=save]');
    await backToList(page);
    await page.waitForFunction(() => ![...document.querySelectorAll('#collection-list .section-title')].some((el) => el.textContent === 'Electronic'));

    await page.reload();
    assert.equal(await chosenIn(page, '#sort-choices'), 'Genre', 'the sort is remembered');
    assert.deepEqual(await headings(), ['Alternative rock', 'Garage rock', 'Trip hop', 'Yacht rock']);
    assert.equal(genreCalls.length, 3, 'nothing is looked up twice');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('two tabs open at once keep both their changes', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page: first, errors } = await openApp(browser);
    const second = await context.newPage();
    second.on('pageerror', (err) => errors.push(err.message));
    await second.goto(PAGE_URL);

    await addByHand(first, 'Steely Dan', 'Aja');
    await second.locator('#nav-count', { hasText: '1' }).waitFor({ timeout: 5000 });
    await addByHand(second, 'Radiohead', 'OK Computer');
    await first.locator('#nav-count', { hasText: '2' }).waitFor({ timeout: 5000 });
    await first.reload();
    assert.equal(await text(first, '#nav-count'), '2');
    const saved = await first.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')).map((record) => record.title).sort());
    assert.deepEqual(saved, ['Aja', 'OK Computer']);

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

// The app's own test for a filled-in config, so a PASTE_ mentioned in a comment doesn't count.
const syncConfigFilledIn = (() => {
  const sandbox = { self: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'sync-config.js'), 'utf8'), sandbox);
  return require('../js/sync.js').isConfigured(sandbox.self.Alexandria.syncConfig);
})();

test('sync stays hidden and loads nothing from Firebase until it is set up', { skip: (!chromium && 'playwright is not installed') || (syncConfigFilledIn && 'js/sync-config.js is filled in') }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, firebaseCalls } = await openApp(browser);
    await page.click('#menu-button');
    assert.equal(await page.locator('#sync-button').isHidden(), true);
    assert.deepEqual(firebaseCalls, []);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('enabled: false hides sync and calls nothing, even when it is set up', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const enabled of [false, true]) {
      const fake = fakeSyncService();
      // Stands in for a filled-in js/sync-config.js with enabled set as given.
      const filledIn = (context) => context.addInitScript((on) => {
        let config;
        Object.defineProperty(window.Alexandria, 'syncConfig', {
          get: () => config,
          set: (value) => {
            config = { ...value, apiKey: 'key', authDomain: 'example.firebaseapp.com', projectId: 'example', appId: 'app', enabled: on };
          },
        });
      }, enabled);
      const { context, page, errors, firebaseCalls } = await openApp(browser, { setup: async (c) => { await fake.install()(c); await filledIn(c); } });
      assert.equal(await page.evaluate(() => Alexandria.syncConfig.enabled), enabled);
      await page.click('#menu-button');
      assert.equal(await page.locator('#sync-button').isVisible(), enabled, `button shown when enabled is ${enabled}`);
      if (!enabled) assert.deepEqual(fake.calls, []);
      assert.deepEqual(firebaseCalls, []);
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('two devices sync their collections after signing in', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    const pc = await openApp(browser, { setup: fake.install() });
    const phone = await openApp(browser, { setup: fake.install(), viewport: { width: 390, height: 844 } });
    await addByHand(pc.page, 'Steely Dan', 'Aja');
    await addByHand(phone.page, 'Can', 'Tago Mago');

    assert.equal(await syncName(pc.page), 'Sync: signed out');
    await openSync(pc.page);
    assert.match(await text(pc.page, '#sync-body'), /Sign in with Google on each device/);
    await pc.page.click('#sync-sign-in');
    await pc.page.locator('#sync-status', { hasText: 'Synced just now.' }).waitFor({ timeout: 5000 });
    assert.match(await text(pc.page, '#sync-body'), /Signed in as owner@example.com\./);
    assert.equal(await syncName(pc.page), 'Sync: synced just now');
    assert.equal(await pc.page.locator('#sync-account-id').count(), 0, 'the owner has no use for the setup help');
    assert.match(await text(pc.page, '#sync-people'), /No requests waiting\.[\s\S]*Nobody else syncs yet\./);

    await openSync(phone.page);
    await phone.page.click('#sync-sign-in');
    await phone.page.locator('#count-collection', { hasText: '2' }).waitFor({ state: 'attached', timeout: 5000 });
    await shot(phone.page, 'sync-signed-in');

    await pc.page.click('#sync-now');
    await pc.page.locator('#nav-count', { hasText: '2' }).waitFor({ timeout: 5000 });
    const titles = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')).map((record) => record.title).sort());
    assert.deepEqual(await titles(pc.page), ['Aja', 'Tago Mago']);
    assert.deepEqual(await titles(phone.page), ['Aja', 'Tago Mago']);

    await phone.page.click('#sync-sign-out');
    await phone.page.locator('#sync-sign-in').waitFor();
    assert.equal(await text(phone.page, '#count-collection'), '2', 'signing out keeps the records');
    await phone.page.click('#sync-close');
    assert.equal(await phone.page.locator('#sync-dialog').isVisible(), false);

    assert.deepEqual([...pc.firebaseCalls, ...phone.firebaseCalls], []);
    assert.deepEqual([...pc.errors, ...phone.errors], []);
    await pc.context.close();
    await phone.context.close();
  } finally {
    await browser.close();
  }
});

test('a guest asks for access, the owner approves, and the guest syncs only their own collection', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    const owner = await openApp(browser, { setup: fake.install() });
    const ana = await openApp(browser, { setup: fake.install(ANA), viewport: { width: 375, height: 760 } });
    await addByHand(owner.page, 'Steely Dan', 'Aja');
    await addByHand(ana.page, 'Can', 'Tago Mago');

    await openSync(ana.page);
    await ana.page.click('#sync-sign-in');
    await ana.page.locator('#sync-request').waitFor({ timeout: 5000 });
    assert.equal(await syncName(ana.page), 'Sync: no access yet');
    assert.equal(await text(ana.page, '#sync-privacy'), "Asking shares your name and email with the site's owner, and your collection is kept in their Firebase project.");
    assert.equal(await ana.page.locator('#sync-people, #sync-now, [data-approve]').count(), 0, 'a guest sees no owner controls and no Sync now');
    assert.equal(await ana.page.locator('.sync-account[open]').count(), 0, 'the setup help starts closed');
    await shot(ana.page, 'sync-guest-request');

    await ana.page.click('#sync-request');
    await ana.page.locator('#sync-status', { hasText: "You're waiting for the site's owner to approve it." }).waitFor({ timeout: 5000 });
    assert.equal(await syncName(ana.page), 'Sync: waiting for approval');
    assert.equal(await ana.page.locator('#sync-account-id').count(), 0);
    assert.deepEqual(fake.buckets.get(ANA.id), undefined, 'nothing synced while pending');

    await openSync(owner.page);
    await owner.page.click('#sync-sign-in');
    await owner.page.locator('#sync-requests [data-person]').waitFor({ timeout: 5000 });
    // The count shows once the access check and the sync after it are done.
    await owner.page.locator('#sync-count').waitFor({ timeout: 5000 });
    assert.equal(await text(owner.page, '#sync-count'), '1');
    assert.equal(await syncName(owner.page), 'Sync: synced just now, 1 request waiting');
    assert.match(await text(owner.page, '#sync-requests'), /Ana Lima\s+ana@example.com/);
    await shot(owner.page, 'sync-owner-requests');
    await owner.page.click(`[data-approve="${ANA.id}"]`);
    await owner.page.locator(`#sync-approved [data-person="${ANA.id}"]`).waitFor({ timeout: 5000 });
    assert.equal(await owner.page.locator('#sync-count').isHidden(), true);
    assert.equal(fake.access.get(ANA.id).status, 'approved');

    await ana.page.click('#sync-check');
    await ana.page.locator('#sync-status', { hasText: 'Synced just now.' }).waitFor({ timeout: 5000 });
    assert.equal(await syncName(ana.page), 'Sync: synced just now');
    const titles = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')).map((record) => record.title).sort());
    assert.deepEqual(await titles(ana.page), ['Tago Mago'], "Ana doesn't get the owner's records");
    await owner.page.click('#sync-now');
    await owner.page.locator('#sync-status', { hasText: 'Synced just now.' }).waitFor({ timeout: 5000 });
    assert.deepEqual(await titles(owner.page), ['Aja'], "the owner doesn't get Ana's records");

    await owner.page.click(`[data-remove="${ANA.id}"]`);
    assert.match(await text(owner.page, `[data-person="${ANA.id}"]`), /Remove Ana Lima\? They can't ask again\./);
    assert.equal(fake.access.get(ANA.id).status, 'approved', 'nothing changes before the second tap');
    await owner.page.click(`[data-confirm="${ANA.id}"]`);
    await owner.page.locator('#sync-people', { hasText: 'Nobody else syncs yet.' }).waitFor({ timeout: 5000 });
    assert.equal(fake.access.get(ANA.id).status, 'denied');

    await ana.page.click('#sync-now');
    await ana.page.locator('#sync-status', { hasText: "You don't have access to sync on this site." }).waitFor({ timeout: 5000 });
    assert.equal(await syncName(ana.page), 'Sync: no access');
    assert.equal(await ana.page.locator('#sync-request, #sync-now').count(), 0);

    assert.deepEqual([...owner.firebaseCalls, ...ana.firebaseCalls], []);
    assert.deepEqual([...owner.errors, ...ana.errors], []);
    await owner.context.close();
    await ana.context.close();
  } finally {
    await browser.close();
  }
});

test('the owner denies a request, and a guest can withdraw one', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    const ana = await openApp(browser, { setup: fake.install(ANA) });
    const ben = await openApp(browser, { setup: fake.install(BEN) });
    for (const guest of [ana, ben]) {
      await openSync(guest.page);
      await guest.page.click('#sync-sign-in');
      await guest.page.click('#sync-request');
      await guest.page.locator('#sync-withdraw').waitFor({ timeout: 5000 });
    }
    await ben.page.click('#sync-withdraw');
    await ben.page.locator('#sync-request').waitFor({ timeout: 5000 });
    assert.equal(fake.access.has(BEN.id), false);

    const owner = await openApp(browser, { setup: fake.install() });
    await openSync(owner.page);
    await owner.page.click('#sync-sign-in');
    await owner.page.locator(`[data-deny="${ANA.id}"]`).waitFor({ timeout: 5000 });
    assert.equal(await owner.page.locator('#sync-requests [data-person]').count(), 1, 'a withdrawn request is gone');
    await owner.page.click(`[data-deny="${ANA.id}"]`);
    await owner.page.click(`[data-person="${ANA.id}"] .link`);
    assert.equal(fake.access.get(ANA.id).status, 'pending', 'Cancel keeps the request');
    await owner.page.click(`[data-deny="${ANA.id}"]`);
    await owner.page.click(`[data-confirm="${ANA.id}"]`);
    await owner.page.locator('#sync-people', { hasText: 'No requests waiting.' }).waitFor({ timeout: 5000 });
    assert.equal(fake.access.get(ANA.id).status, 'denied');

    await ana.page.click('#sync-check');
    await ana.page.locator('#sync-status', { hasText: "You don't have access to sync on this site." }).waitFor({ timeout: 5000 });
    assert.deepEqual([...ana.errors, ...ben.errors, ...owner.errors], []);
    for (const device of [ana, ben, owner]) await device.context.close();
  } finally {
    await browser.close();
  }
});

test('sync says what went wrong, with the account id for setting up the rules', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    const { context, page, errors, firebaseCalls } = await openApp(browser, { setup: fake.install() });
    fake.fail = 'permission-denied';
    await openSync(page);
    await page.click('#sync-sign-in');
    await page.locator('#sync-problem').waitFor({ timeout: 5000 });
    assert.equal(await text(page, '#sync-problem'), "Firebase didn't allow that. If you run this site, check that its access rules are published with your account id.");
    assert.equal(await syncName(page), 'Sync: something went wrong');
    assert.doesNotMatch(await text(page, '#sync-body'), /\b(null|undefined|NaN)\b/, 'no stray placeholder text while access is unknown');
    await page.click('.sync-account summary');
    assert.equal(await text(page, '#sync-account-id'), 'test-account-id');

    fake.fail = 'resource-exhausted';
    await page.click('#sync-sign-out');
    await page.click('#sync-sign-in');
    await page.locator('#sync-problem', { hasText: "This site has used up today's free Firebase reads." }).waitFor({ timeout: 5000 });

    fake.fail = null;
    await page.click('#sync-sign-out');
    await page.click('#sync-sign-in');
    await page.locator('#sync-status', { hasText: 'Synced just now.' }).waitFor({ timeout: 5000 });
    assert.equal(await page.locator('#sync-problem').count(), 0);

    fake.fail = 'unavailable';
    await page.click('#sync-now');
    await page.locator('#sync-problem', { hasText: "Couldn't reach the sync service." }).waitFor({ timeout: 5000 });

    assert.deepEqual(firebaseCalls, []);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('sync runs on its own: on opening, after changes, from other devices, back online, until the quota runs out', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    const phone = await openApp(browser, { setup: fake.install(), viewport: { width: 390, height: 844 } });
    await addByHand(phone.page, 'Can', 'Tago Mago');
    await openSync(phone.page);
    await phone.page.click('#sync-sign-in');
    await phone.page.locator('#sync-status', { hasText: 'Synced just now.' }).waitFor({ timeout: 5000 });
    await phone.page.click('#sync-close');

    // The PC opens with the session Firebase kept, and a clock the test moves.
    const pc = await openApp(browser, {
      setup: async (context) => {
        await context.clock.install();
        await fake.install(OWNER, { signedIn: true })(context);
      },
    });
    const { page, context } = pc;
    await page.locator('#nav-count', { hasText: '1' }).waitFor({ timeout: 5000 });
    assert.equal(await syncName(page), 'Sync: synced just now', 'opening the page synced, with no tap');
    await page.clock.pauseAt(Date.now() + 60000);
    const writes = () => fake.calls.filter((call) => call === 'write').length;
    const reads = () => fake.calls.filter((call) => call === 'read').length;

    await addByHand(page, 'Steely Dan', 'Aja');
    assert.equal(await syncName(page), 'Sync: changes waiting to sync');
    const before = writes();
    await page.clock.runFor(4000);
    assert.equal(writes(), before, 'not before the edits pause');
    await page.clock.runFor(1500);
    await page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: synced just now');
    assert.equal(writes(), before + 1);
    assert.ok(fake.texts(OWNER.id).some((state) => state.includes('Aja')), 'the change reached the fake project');

    // The PC listens for changes, so the phone's record arrives with no tap and no switching back.
    await addByHand(phone.page, 'Faust', 'IV');
    await openSync(phone.page);
    await phone.page.click('#sync-now');
    await phone.page.locator('#sync-status', { hasText: 'Synced just now.' }).waitFor({ timeout: 5000 });
    await phone.page.click('#sync-close');
    const liveReads = reads();
    for (let i = 0; i < 50 && (await text(page, '#nav-count')) !== '3'; i++) {
      await page.clock.runFor(200);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(await text(page, '#nav-count'), '3');
    assert.equal(reads(), liveReads + 1, 'one sync took it in');
    await page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: synced just now');
    const showAgain = () => page.evaluate(() => {
      for (const state of ['hidden', 'visible']) {
        Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      }
    });
    const quietReads = reads();
    await showAgain();
    await page.clock.runFor(100);
    await page.clock.runFor(30000);
    await showAgain();
    await page.clock.runFor(100);
    assert.equal(reads(), quietReads, 'while it listens, coming back into view costs no sync');

    await context.setOffline(true);
    await page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: offline');
    await addByHand(page, 'Neu!', 'Neu!');
    assert.equal(await syncName(page), 'Sync: offline, changes will sync when back online');
    const offlineReads = reads();
    await page.clock.runFor(120000);
    await showAgain();
    await page.clock.runFor(100);
    assert.equal(reads(), offlineReads, 'nothing is tried while offline');
    await shot(page, 'sync-offline');
    await context.setOffline(false);
    await page.clock.runFor(100);
    await page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: synced just now');
    assert.ok(fake.texts(OWNER.id).some((state) => state.includes('Neu!')));

    fake.fail = 'resource-exhausted';
    await addByHand(page, 'Can', 'Future Days');
    await page.clock.runFor(5500);
    await page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: something went wrong');
    const stoppedCalls = fake.calls.length;
    await addByHand(page, 'Can', 'Soon Over Babaluma');
    await page.clock.runFor(3600000);
    await showAgain();
    await page.clock.runFor(100);
    assert.equal(fake.calls.length, stoppedCalls, 'a used-up quota stops automatic syncs');
    await openSync(page);
    assert.match(await text(page, '#sync-problem'), /This site has used up today's free Firebase reads\./);

    fake.fail = null;
    await page.click('#sync-now');
    await page.locator('#sync-status', { hasText: 'Synced just now.' }).waitFor({ timeout: 5000 });
    assert.equal(await page.locator('#sync-problem').count(), 0);
    assert.ok(fake.texts(OWNER.id).some((state) => state.includes('Soon Over Babaluma')), 'Sync now sent the waiting changes');

    assert.deepEqual([...pc.firebaseCalls, ...phone.firebaseCalls], []);
    assert.deepEqual([...pc.errors, ...phone.errors], []);
    await pc.context.close();
    await phone.context.close();
  } finally {
    await browser.close();
  }
});

test('a record added on one device shows up on another that is open, with no taps', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    const pc = await openApp(browser, { setup: fake.install(OWNER, { signedIn: true }) });
    const phone = await openApp(browser, { setup: fake.install(OWNER, { signedIn: true }), viewport: { width: 390, height: 844 } });
    for (const { page } of [pc, phone]) await page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: synced just now');
    await openSync(pc.page);
    assert.match(await text(pc.page, '#sync-auto'), /Changes from your other devices show up here within seconds\./);
    await pc.page.click('#sync-close');
    const exchanges = () => fake.calls.filter((call) => call === 'write').length;
    const before = exchanges();

    await addByHand(phone.page, 'Steely Dan', 'Aja');
    const added = Date.now();
    await pc.page.locator('#nav-count', { hasText: '1' }).waitFor({ timeout: 15000 });
    const waited = Date.now() - added;
    assert.ok(waited < 5000 + 3000, `the PC had it within a few seconds of the phone's sync (${waited} ms after the edit)`);
    await openTab(pc.page, 'collection');
    await pc.page.locator('#collection-list', { hasText: 'Aja' }).waitFor();
    assert.equal(await syncName(pc.page), 'Sync: synced just now');
    assert.equal(exchanges(), before + 2, 'the phone synced its change, and the PC synced once to take it in');

    await new Promise((resolve) => setTimeout(resolve, 3000));
    assert.equal(exchanges(), before + 2, "neither device syncs again from the other's echo or its own");

    assert.deepEqual([...pc.firebaseCalls, ...phone.firebaseCalls], []);
    assert.deepEqual([...pc.errors, ...phone.errors], []);
    await pc.context.close();
    await phone.context.close();
  } finally {
    await browser.close();
  }
});

test('the owner pauses sync for everyone, a friend sees why, and both sync again on resume', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    fake.access.set(ANA.id, { ...ANA, status: 'approved', requestedAt: new Date().toISOString(), decidedAt: new Date().toISOString() });
    const owner = await openApp(browser, { setup: fake.install(OWNER, { signedIn: true }) });
    const ana = await openApp(browser, { setup: fake.install(ANA, { signedIn: true }), viewport: { width: 390, height: 844 } });
    await owner.page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: synced just now');
    await ana.page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: synced just now');

    await openSync(ana.page);
    assert.equal(await ana.page.locator('#sync-pause').count(), 0, 'a friend has no switch');
    await ana.page.click('#sync-close');

    await openSync(owner.page);
    const toggle = owner.page.locator('#sync-pause');
    assert.equal(await toggle.isChecked(), false);
    assert.equal(await toggle.getAttribute('role'), 'switch');
    await toggle.click();
    await owner.page.locator('#sync-status', { hasText: 'Sync is paused for everyone, you included.' }).waitFor({ timeout: 5000 });
    assert.equal(await owner.page.locator('#sync-pause').isChecked(), true);
    assert.equal(fake.settings.paused, true);
    assert.equal(await syncName(owner.page), 'Sync: paused for everyone');

    await ana.page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: paused by the owner', null, { timeout: 5000 });
    await owner.page.click('#sync-close');
    await addByHand(ana.page, 'Can', 'Tago Mago');
    await addByHand(owner.page, 'Steely Dan', 'Aja');
    await ana.page.waitForTimeout(6500);
    assert.equal(await syncName(ana.page), 'Sync: paused by the owner, changes will sync when it resumes');
    assert.equal(await ana.page.locator('#sync-button').getAttribute('data-tone'), 'paused');
    await openSync(ana.page);
    assert.equal(await text(ana.page, '#sync-status'), 'Sync is paused by the owner. Your records are saved on this device and will sync when it resumes.');
    const writes = fake.calls.filter((call) => call === 'write' || call === 'read').length;
    await ana.page.click('#sync-now');
    await ana.page.locator('#sync-now:not([disabled])').waitFor();
    assert.equal(fake.calls.filter((call) => call === 'write' || call === 'read').length, writes, 'Check again reads and writes no buckets while paused');
    assert.equal(fake.texts(ANA.id).join('').includes('Tago Mago'), false, 'nothing synced while paused');
    assert.equal(fake.texts(OWNER.id).join('').includes('Aja'), false, "the owner's change waits too");

    await openSync(owner.page);
    await owner.page.locator('#sync-pause').click();
    const synced = (page) => page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: synced just now', null, { timeout: 8000 });
    await synced(owner.page);
    await synced(ana.page);
    await owner.page.locator('#sync-status', { hasText: 'Synced just now.' }).waitFor();
    await ana.page.locator('#sync-status', { hasText: 'Synced just now.' }).waitFor();
    assert.equal(fake.settings.paused, false);
    assert.ok(fake.texts(ANA.id).join('').includes('Tago Mago'), "the friend's change synced on resume");
    assert.ok(fake.texts(OWNER.id).join('').includes('Aja'), "the owner's change synced on resume");
    assert.equal(await syncName(ana.page), 'Sync: synced just now');

    assert.deepEqual([...owner.firebaseCalls, ...ana.firebaseCalls], []);
    assert.deepEqual([...owner.errors, ...ana.errors], []);
    await owner.context.close();
    await ana.context.close();
  } finally {
    await browser.close();
  }
});

test('the app keeps syncing when the rules refuse to read the pause setting', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    fake.settings = { paused: true, pausedAt: new Date().toISOString(), message: '' };
    const { context, page, errors } = await openApp(browser, {
      setup: async (ctx) => {
        await fake.install(OWNER, { signedIn: true })(ctx);
        // Rules from before the setting refuse the read.
        await ctx.addInitScript(() => {
          window.Alexandria.syncService.watchSettings = (onSettings, onError) => {
            setTimeout(() => onError(Object.assign(new Error('Fake sync: permission-denied'), { code: 'permission-denied' })), 0);
            return () => {};
          };
        });
      },
    });
    await page.waitForFunction(() => document.querySelector('#sync-button').getAttribute('aria-label') === 'Sync: synced just now', null, { timeout: 5000 });
    await openSync(page);
    assert.equal(await page.locator('#sync-pause').isChecked(), false);
    assert.equal(await page.locator('#sync-problem').count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

const wantedVinyl = { color: '#1d4ed8', pattern: 'marbled' };

test('a private link shows a wishlist to someone with no account, follows changes, and stops', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    const setup = async (context) => {
      await fake.install(OWNER, { signedIn: true })(context);
      await withCollection({
        records: [{ id: 'r1', artist: 'Radiohead', title: 'Kid A', year: 2000, format: 'LP', releaseGroupId: 'rg-kida', notes: 'Found in Austin', addedAt: '2026-01-01T00:00:00.000Z' }],
        wishlist: [
          { id: 'w1', artist: 'Radiohead', title: 'OK Computer', year: 1997, format: 'LP', releaseGroupId: 'rg-okc', vinyl: wantedVinyl, notes: 'Only if cheap', addedAt: '2026-01-02T00:00:00.000Z' },
          { id: 'w2', artist: 'Portishead', title: 'Dummy', year: 1994, format: 'CD', releaseGroupId: 'rg-dummy', ownPressing: { note: 'Gold disc' }, addedAt: '2026-01-03T00:00:00.000Z' },
        ],
      })(context);
    };
    const mine = await openApp(browser, { setup, viewport: { width: 390, height: 844 } });
    const { page } = mine;
    await page.locator('#menu-button[data-tone="ok"]').waitFor();
    await fromMenu(page, '#share-btn');
    await page.locator('#share-make').waitFor();
    assert.equal(await page.locator('#share-wishlist').isChecked(), true);
    assert.equal(await page.locator('#share-collection').isChecked(), false);
    await page.fill('#share-name', 'R');
    await shot(page, 'share-start-390');
    await page.press('#share-name', 'Enter');
    await page.locator('#share-link-row').waitFor();
    assert.equal(await page.locator('#share-dialog').isVisible(), true, 'Enter in the name box keeps the window open');
    const link = await page.inputValue('#share-link');
    assert.match(link, /#shared\/[\w-]{22}$/);
    assert.equal(await page.locator('#share-wishlist').isDisabled(), true, 'the last list on goes off with Stop sharing');
    assert.match(await text(page, '#share-text'), /Your link is on/);
    await shot(page, 'share-on-390');

    const guest = await openApp(browser, { setup: fake.install(BEN), viewport: { width: 390, height: 844 } });
    const visit = async (url) => {
      await guest.page.goto('about:blank');
      await guest.page.goto(url);
    };
    await visit(link);
    await guest.page.locator('#shared-list li').first().waitFor();
    assert.equal(await text(guest.page, '#shared-heading'), "R's wishlist");
    assert.deepEqual(await guest.page.locator('#shared-list .record-title').allInnerTexts(), ['Dummy', 'OK Computer']);
    assert.match(await text(guest.page, '#shared-list li:nth-child(2) .record-meta'), /^Radiohead · 1997 · LP · colored vinyl$/);
    assert.equal(await text(guest.page, '#shared-list li:nth-child(1) .record-meta'), 'Portishead · 1994 · CD · Gold disc', 'what you typed about the edition shows');
    assert.equal(await guest.page.locator('#shared-switch').isVisible(), false, 'one list needs no switch');
    assert.match(await text(guest.page, '#shared-summary'), /^2 albums · updated just now$/);
    assert.doesNotMatch(await text(guest.page, 'main'), /Only if cheap|Austin|example\.com/);
    assert.doesNotMatch(JSON.stringify([...fake.shares.values()]), /Only if cheap|Austin|example\.com/);
    const find = guest.page.getByRole('link', { name: 'Find OK Computer on Discogs' });
    assert.equal(await find.getAttribute('href'), 'https://www.discogs.com/search/?type=all&q=Radiohead%20OK%20Computer');
    await assertNoJunkText(guest.page, 'the shared page');
    assert.equal(await guest.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0);
    await shot(guest.page, 'shared-wishlist-390');

    // Turning the collection on adds it to the same link.
    await page.click('#share-dialog label:has(#share-collection)');
    await page.waitForFunction(() => !document.querySelector('#share-wishlist').disabled);
    await visit(link);
    await guest.page.click('#shared-switch [data-list="collection"]');
    assert.deepEqual(await guest.page.locator('#shared-list .record-title').allInnerTexts(), ['Kid A']);
    assert.equal(await text(guest.page, '#shared-heading'), "R's records");
    assert.equal(await guest.page.locator('#shared-list a').count(), 0, 'nothing to buy in the collection');
    await guest.page.fill('#shared-filter', 'zzz');
    assert.match(await text(guest.page, '#shared-summary'), /^Showing 0 of 1 record/);
    await shot(guest.page, 'shared-both-390');

    // Got it takes the wish off the shared list with the next sync.
    await page.click('#share-close');
    await openTab(page, 'wishlist');
    await page.locator('.wish', { hasText: 'OK Computer' }).getByRole('button', { name: 'Got it' }).click();
    await openSync(page);
    await page.click('#sync-now');
    await page.waitForFunction(() => !document.querySelector('#sync-now').disabled);
    await page.click('#sync-close');
    await visit(link);
    await guest.page.locator('#shared-list li').first().waitFor();
    assert.deepEqual(await guest.page.locator('#shared-list .record-title').allInnerTexts(), ['Dummy']);

    // A new link ends the old one, and stopping ends them all. Both ask first.
    await fromMenu(page, '#share-btn');
    await page.click('#share-renew');
    await page.click('#share-confirm');
    await page.waitForFunction((old) => document.querySelector('#share-link').value !== old, link);
    const second = await page.inputValue('#share-link');
    await visit(link);
    await guest.page.locator('#shared-status', { hasText: "This link doesn't work" }).waitFor();
    await shot(guest.page, 'shared-gone-390');
    await page.click('#share-stop');
    await page.click('#share-cancel');
    assert.equal(fake.shares.size, 1);
    await page.click('#share-stop');
    await shot(page, 'share-confirm-390');
    await page.click('#share-confirm');
    await page.locator('#share-make').waitFor();
    assert.equal(fake.shares.size, 0);
    await visit(second);
    await guest.page.locator('#shared-status', { hasText: "This link doesn't work" }).waitFor();

    assert.deepEqual([...mine.errors, ...guest.errors], []);
    await mine.context.close();
    await guest.context.close();
  } finally {
    await browser.close();
  }
});

test('Share says what is missing: signing in, access, the new rules, or a connection', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    fake.oldRules = true;
    const { context, page, errors } = await openApp(browser, { setup: fake.install(), viewport: { width: 1100, height: 900 }, colorScheme: 'dark' });
    await fromMenu(page, '#share-btn');
    assert.match(await text(page, '#share-text'), /Sign in to make a private link/);
    await page.click('#share-connect');
    await page.locator('#share-text', { hasText: 'Sharing needs new access rules' }).waitFor();
    assert.equal(await page.locator('#sync-button').getAttribute('data-tone'), 'ok', 'sync works as before');
    fake.oldRules = false;
    await page.click('#share-connect');
    await page.locator('#share-make').waitFor();
    fake.fail = 'unavailable';
    await page.click('#share-make');
    await page.locator('#share-problem', { hasText: "Couldn't reach the sync service" }).waitFor();
    fake.fail = null;
    await page.click('#share-make');
    await page.locator('#share-link-row').waitFor();
    assert.equal(await page.locator('#share-problem').isVisible(), false);
    await shot(page, 'share-on-1100-dark');
    fake.fail = 'unavailable';
    await page.click('#share-open');
    await page.locator('#shared-retry').waitFor();
    assert.match(await text(page, '#shared-status'), /Couldn't load this list/);
    fake.fail = null;
    await page.click('#shared-retry');
    await page.locator('#shared-lists').waitFor();
    assert.equal(await text(page, '#shared-heading'), 'Shared wishlist');
    assert.match(await text(page, '#shared-summary'), /^Nothing here yet/);
    await shot(page, 'shared-empty-1100-dark');
    assert.deepEqual(errors, []);
    await context.close();

    const guest = await openApp(browser, { setup: fake.install(ANA, { signedIn: true }) });
    await fromMenu(guest.page, '#share-btn');
    await guest.page.locator('#share-text', { hasText: "this site's owner" }).waitFor();
    await guest.page.click('#share-connect');
    await guest.page.locator('#sync-request').waitFor();
    assert.equal(await guest.page.locator('#share-dialog').isVisible(), false);
    await guest.context.close();

    const off = await openApp(browser);
    if (!syncConfigFilledIn) assert.equal(await off.page.locator('#share-btn').isVisible(), false, 'no Share until sync is set up');
    await off.context.close();
  } finally {
    await browser.close();
  }
});

test('the menu button fits the header on a phone and on a desktop, in light and dark mode', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const fake = fakeSyncService();
    fake.access.set(ANA.id, { ...ANA, status: 'pending', requestedAt: new Date().toISOString(), decidedAt: null });
    for (const [width, height] of [[375, 760], [1100, 900]]) {
      for (const colorScheme of ['light', 'dark']) {
        const plain = await openApp(browser, { viewport: { width, height }, colorScheme });
        const before = await plain.page.locator('.app-header').boundingBox();
        await plain.context.close();
        const { context, page, errors } = await openApp(browser, { setup: fake.install(), viewport: { width, height }, colorScheme });
        const header = () => page.locator('.app-header').boundingBox();
        await openSync(page);
        await page.click('#sync-sign-in');
        await page.locator('#sync-requests [data-person]').waitFor({ timeout: 5000 });
        await shot(page, `sync-dialog-${width}-${colorScheme}`);
        await page.click('#sync-close');
        const button = await page.locator('#menu-button').boundingBox();
        const brand = await page.locator('.brand').boundingBox();
        const tabs = await page.locator('.tabs').boundingBox();
        const end = await page.locator('.header-inner').evaluate((el) => el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight));
        assert.equal((await header()).height, before.height, `the button adds no height at ${width}px`);
        assert.ok(Math.abs(button.x + button.width - end) < 1, `the button ends at the header's right edge at ${width}px`);
        assert.ok(Math.abs(button.y + button.height / 2 - (brand.y + brand.height / 2)) < 4, `the button lines up with the name at ${width}px`);
        assert.ok(button.x >= (width < 640 ? brand.x + brand.width : tabs.x + tabs.width), `the button doesn't cover the name or the tabs at ${width}px`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `no sideways scroll at ${width}px (${colorScheme})`);
        assert.equal(await page.locator('#sync-count').isVisible(), true);
        assert.equal(await text(page, '#sync-count'), '1');
        await shot(page, `sync-header-${width}-${colorScheme}`);
        assert.deepEqual(errors, []);
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});

test('imports spreadsheets saved as Excel or CSV, and says what to do with a Numbers file', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 420, height: 900 } });
    await page.evaluate(() => {
      localStorage.setItem('alexandria.records.v1', JSON.stringify([{
        id: 'dummy', artist: 'Portishead', artistId: 'a-portishead', title: 'Dummy', year: 1994, releaseGroupId: 'rg-dummy',
        format: 'LP', notes: '', releaseId: null, addedAt: new Date(2024, 0, 1).toISOString(),
      }]));
    });
    await page.reload();
    const records = () => page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')));

    assert.equal(await page.locator('.import-open:visible').count(), 0, 'with records, Import is in the menu');
    await fromMenu(page, '#import-btn');
    await page.fill('#import-form [name=text]', 'Steely Dan - Aja');
    await page.setInputFiles('#import-file', path.join(__dirname, 'fixtures', 'records.numbers'));
    await page.locator('#import-summary', { hasText: "can't read Numbers or old Excel (.xls) files" }).waitFor();
    assert.equal(await text(page, '#import-file-name'), 'records.numbers', 'the file shows by name in place of the paste box');
    assert.ok(await page.locator('#import-form [name=text]').isHidden());
    assert.ok(await page.locator('#import-submit').isDisabled());
    await page.click('#import-paste-btn');
    assert.ok(await page.locator('#import-chosen').isHidden());
    assert.equal(await page.inputValue('#import-form [name=text]'), 'Steely Dan - Aja', 'Paste instead brings back what was pasted');
    await page.locator('#import-summary', { hasText: '1 record to add.' }).waitFor();

    // An .xlsx file, unzipped by the browser itself
    await page.setInputFiles('#import-file', path.join(__dirname, 'fixtures', 'records-xlsxwriter.xlsx'));
    await page.locator('#import-summary', { hasText: '5 records and 1 CD to add.' }).waitFor();
    assert.match(await text(page, '#import-summary'), /Read the Artist, Album, Year, Format, Label and Notes columns\./);
    assert.equal(await text(page, '#import-submit'), 'Add 5 records and 1 CD');
    await shot(page, 'import-05-excel');

    // Excel on Windows saves CSV in Windows-1252, where ö and ’ are single bytes.
    const csv = [
      'Artist,Album,Year,Format,Label,Price',
      'Portishead,Dummy,1994,LP,Go! Beat',
      '"Crosby, Stills & Nash",Crosby Stills & Nash,1969,LP,Atlantic',
      'Motörhead,Ace of Spades (Signed),1980,"7""",Bronze',
      'Björk,Homogenic,1997-09-22,,One Little Indian',
      ',Didn’t Say,1999,LP,',
      'Prince,Purple Rain,1984,Cassette,Warner Bros.',
    ].join('\r\n');
    const windows1252 = Buffer.from([...csv].map((ch) => (ch === '’' ? 0x92 : ch.charCodeAt(0))));
    await page.setInputFiles('#import-file', { name: 'records.csv', mimeType: 'text/csv', buffer: windows1252 });
    await page.locator('#import-summary', { hasText: '3 records and 1 cassette to add.' }).waitFor();
    assert.equal(await text(page, '#import-file-name'), 'records.csv');
    const summary = await text(page, '#import-summary');
    assert.match(summary, /Read the Artist, Album, Year, Format and Label columns and left out the Price column\./);
    assert.match(summary, /1 record already in your collection is skipped/);
    assert.match(summary, /1 row couldn't be read[\s\S]*Each row needs an artist and a title\.[\s\S]*Didn’t Say, 1999, LP/);
    assert.ok(await page.locator('#import-format-field').isVisible());
    await page.selectOption('#import-format', 'CD');
    assert.match(await text(page, '#import-summary'), /2 records, 1 CD and 1 cassette to add\./, 'the row with no format counts as what Add as says');
    await page.selectOption('#import-format', 'Double LP');
    await shot(page, 'import-04-spreadsheet');
    await page.click('#import-submit');
    await page.locator('#toast.show', { hasText: 'Added 3 records and 1 cassette' }).waitFor();
    assert.equal(await text(page, '#nav-count'), '5');
    assert.deepEqual((await records()).filter((r) => r.format === 'Cassette').map((r) => [r.artist, r.title, r.year]), [['Prince', 'Purple Rain\u00a0(Cassette)', 1984]]);

    const added = Object.fromEntries((await records()).map((r) => [r.title, [r.artist, r.year, r.format, r.notes]]));
    assert.deepEqual(added['Crosby Stills & Nash'], ['Crosby, Stills & Nash', 1969, 'LP', 'Label: Atlantic']);
    assert.deepEqual(added['Ace of Spades'], ['Motörhead', 1980, '45', 'Signed; Label: Bronze'], 'the umlaut survives and 7" is a 45');
    assert.deepEqual(added.Homogenic, ['Björk', 1997, 'Double LP', 'Label: One Little Indian'], 'no format in the file, so Add as decides');
    await page.locator('#lookup', { hasText: 'Found 0 of 4 imported albums' }).waitFor({ timeout: 20000 });

    // A Discogs collection export, pasted. Its columns are from memory and other parsers, not a real export.
    await fromMenu(page, '#import-btn');
    await page.fill('#import-form [name=text]', [
      'Catalog#,Artist,Title,Label,Format,Rating,Released,release_id,CollectionFolder,Date Added,Collection Media Condition,Collection Sleeve Condition,Collection Notes',
      'DGC-24425,Nirvana (2),Nevermind,DGC,"LP, Album",,1991,1111111,Uncategorized,2023-01-07 10:00:00,Very Good Plus (VG+),,',
    ].join('\n'));
    assert.match(await text(page, '#import-summary'), /1 record to add\.[\s\S]*Collection Notes columns of this Discogs export and left out the Rating, release_id, CollectionFolder and Date Added columns\./);
    await page.click('#import-submit');
    await page.locator('#toast.show', { hasText: 'Added 1 record' }).waitFor();
    const nevermind = (await records()).find((r) => r.title === 'Nevermind');
    assert.deepEqual([nevermind.artist, nevermind.year, nevermind.notes], ['Nirvana', null, 'Label: DGC; Catalog number: DGC-24425; Pressing year: 1991; Media condition: VG+']);

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

// Chromium on Linux has no BarcodeDetector and the test has no camera. The camera here films a
// sleeve drawn on a canvas, with the barcode in real EAN-13 bars that the fallback reader can read.
// builtIn lists the formats a stand-in for the browser's own detector reads, or is null for none.
// Like the real one, the stand-in reports only the formats it was asked for, a few frames in.
// With holdRead, its first read waits until the test calls releaseRead().
function fakeCamera({ builtIn = ['qr_code', 'ean_13', 'upc_a'], cameraError = null, barcode = '0724352775323', holdRead = false } = {}) {
  return (context) => context.addInitScript((fake) => {
    window.cameraStreams = [];
    // A test sets window.fakeBarcode to hold another sleeve up to the camera.
    const sleeve = () => [{ format: 'qr_code', rawValue: 'https://example.com/promo' }, { format: 'ean_13', rawValue: window.fakeBarcode || fake.barcode }];
    if (fake.builtIn) {
      window.BarcodeDetector = class {
        static async getSupportedFormats() { return fake.builtIn; }

        constructor({ formats }) {
          this.formats = formats;
          this.frames = 0;
        }

        async detect(video) {
          this.frames += 1;
          const seen = () => sleeve().filter((code) => this.formats.includes(code.format));
          if (fake.holdRead) {
            window.readHeld = true;
            return new Promise((resolve) => { window.releaseRead = () => resolve(seen()); });
          }
          if (!fake.barcode || this.frames < 4 || video.readyState < 2) return [];
          return seen();
        }
      };
    }
    navigator.mediaDevices.getUserMedia = async () => {
      if (fake.cameraError) throw new DOMException('Camera unavailable', fake.cameraError);
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#000';
      if (fake.barcode) [...ean13Bars(fake.barcode)].forEach((bar, i) => bar === '1' && ctx.fillRect(130 + i * 4, 80, 4, 200));
      const stream = canvas.captureStream();
      window.cameraStreams.push(stream);
      return stream;
    };

    // The 95 modules of an EAN-13 barcode, 1 for a black bar.
    function ean13Bars(digits) {
      const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
      const R = L.map((code) => code.replace(/./g, (bit) => (bit === '0' ? '1' : '0')));
      const G = R.map((code) => [...code].reverse().join(''));
      const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLG', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
      const [first, ...rest] = [...digits].map(Number);
      const left = rest.slice(0, 6).map((digit, i) => (PARITY[first][i] === 'L' ? L : G)[digit]).join('');
      const right = rest.slice(6).map((digit) => R[digit]).join('');
      return `101${left}01010${right}101`;
    }
  }, { builtIn, cameraError, barcode, holdRead });
}

const noCamera = (context) => context.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
const cameraOff = (page) => page.evaluate(() => window.cameraStreams.every((stream) => stream.getTracks().every((track) => track.readyState === 'ended')));
const PHONE = { viewport: { width: 375, height: 760 } };
const needsFallback = (!chromium && 'playwright is not installed') || (!FALLBACK_INSTALLED && 'the fallback barcode reader is not in node_modules (npm install)');

test('a barcode MusicBrainz lacks is looked up on Discogs', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, discogsCalls } = await openApp(browser, { viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    await openTab(page, 'add');
    const searchBox = page.locator('#search-form [name=q]');
    const status = page.locator('#search-status');
    const manual = page.locator('#manual-form');
    const lookUp = async (barcode, message) => {
      await searchBox.fill(barcode);
      await searchBox.press('Enter');
      await status.filter({ hasText: message }).waitFor();
    };

    // Discogs names it, and MusicBrainz has the album: it shows, credited to Discogs
    await lookUp('0602455238054', "MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs.");
    await page.locator('#search-results .result', { hasText: 'Unreal Unearth' }).waitFor();
    assert.match(await text(page, '#search-results .result'), /Vinyl not confirmed/);
    assert.equal(await page.locator('#manual-add').getAttribute('open'), null, 'Add it by hand stays closed when there are results');
    assert.deepEqual([...discogsCalls[0].url.searchParams], [['barcode', '0602455238054']], 'only the digits go to Discogs');
    assert.equal(discogsCalls[0].headers.referer, undefined, 'no referrer goes to Discogs');
    assert.equal(discogsCalls[0].headers.cookie, undefined);
    await shot(page, 'discogs-found');
    await page.locator('#search-results .result').getByRole('button', { name: 'Add' }).click();
    await page.locator('#toast.show', { hasText: 'Added Unreal Unearth' }).waitFor();

    // Discogs names it, and MusicBrainz has nothing: Add it by hand opens, filled in
    await lookUp('5012345678900', "MusicBrainz doesn't list this pressing. Discogs says it's Basement Tapes by Obscure Band, so it's filled in below to add by hand. Data from Discogs.");
    assert.equal(await page.locator('#search-results .result').count(), 0);
    assert.notEqual(await page.locator('#manual-add').getAttribute('open'), null);
    assert.equal(await manual.locator('[name=artist]').inputValue(), 'Obscure Band');
    assert.equal(await manual.locator('[name=title]').inputValue(), 'Basement Tapes');
    assert.equal(await manual.locator('[name=year]').inputValue(), '2019');
    await shot(page, 'discogs-prefilled');
    await manual.locator('button[type=submit]').click();
    await page.locator('#toast.show', { hasText: 'Added Basement Tapes' }).waitFor();

    // Discogs has it only on CD: one tap adds it as that, beside the vinyl
    await lookUp('0602455237989', 'Discogs lists that barcode as Unreal Unearth by Hozier, on CD. You can add it as a CD. Data from Discogs.');
    await page.locator('#search-results .result').getByRole('button', { name: 'Add as CD' }).click();
    await page.locator('#toast.show', { hasText: 'Added Unreal Unearth' }).waitFor();
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')).filter((r) => r.artist === 'Hozier').map((r) => r.format)), ['LP', 'CD']);
    assert.equal(await page.locator('#search-results .result').getByRole('button').textContent(), 'In collection');

    // Nobody knows it
    await lookUp('5000000000999', 'Neither MusicBrainz nor Discogs knows this barcode. Check the numbers under the bars, or type the artist and album instead.');

    // Discogs refuses: a plain not-found, with no word of Discogs
    await lookUp('5000000000429', "MusicBrainz doesn't know this barcode. Check the numbers under the bars, or type the artist and album instead.");
    assert.equal(discogsCalls.length, 5, 'one Discogs request per barcode MusicBrainz lacked');

    // A barcode MusicBrainz has never reaches Discogs
    await searchBox.fill('0 724352 775324');
    await searchBox.press('Enter');
    await page.locator('#search-results .result', { hasText: 'Kid A' }).waitFor();
    assert.equal(discogsCalls.length, 5);
    await assertNoJunkText(page, 'the Add page after Discogs lookups');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

const savedList = (page, list) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]'), `alexandria.${list}.v1`);
const toastSays = (page, message) => page.waitForFunction((m) => {
  const el = document.querySelector('#toast.show');
  return el && el.firstChild.textContent === m;
}, message);

test('a search result goes on the wishlist and off it from the same button, with Undo', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 844 } });
    await openTab(page, 'wishlist');
    assert.equal(await text(page, '#wishlist-empty-text'), "Search on Add or open an artist's discography, and tap Wishlist on the records you're hunting for.");
    await openTab(page, 'add');
    await page.fill('#search-form [name=q]', 'ok computer');
    const row = page.locator('#search-results .result').first();
    const button = (name) => row.getByRole('button', { name, exact: true });
    const titles = async (list) => (await savedList(page, list)).map((r) => r.title);

    await button('Wishlist').click();
    await toastSays(page, 'Added OK Computer to your wishlist');
    assert.deepEqual(await titles('wishlist'), ['OK Computer']);
    assert.deepEqual(await titles('records'), []);
    assert.ok(await button('Add').isVisible());
    assert.doesNotMatch(await row.innerText(), /On your wishlist/);
    await page.click('.toast-action');
    await button('Wishlist').waitFor();
    assert.deepEqual(await titles('wishlist'), [], 'Undo takes it off');

    await button('Wishlist').click();
    await button('Wishlisted').click();
    await toastSays(page, 'Removed OK Computer from your wishlist');
    assert.deepEqual(await titles('wishlist'), []);
    await page.click('.toast-action');
    await button('Wishlisted').waitFor();
    assert.deepEqual(await titles('wishlist'), ['OK Computer'], 'Undo puts it back');

    // Adding it takes it off the wishlist, and Undo puts it back there
    await button('Add').click();
    await toastSays(page, 'Added OK Computer');
    assert.deepEqual(await row.getByRole('button').allTextContents(), ['In collection']);
    assert.deepEqual([await titles('records'), await titles('wishlist')], [['OK Computer'], []]);
    await page.click('.toast-action');
    await button('Wishlisted').waitFor();
    assert.deepEqual([await titles('records'), await titles('wishlist')], [[], ['OK Computer']]);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('a wish made from a barcode keeps its pressing through Got it, and goes on its own medium', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 844 } });
    const lookUp = async (barcode, title) => {
      await page.fill('#search-form [name=q]', barcode);
      await page.press('#search-form [name=q]', 'Enter');
      await page.locator('#search-results .result', { hasText: title }).waitFor();
    };
    const exact = (r) => [r.format, r.releaseId];
    await openTab(page, 'add');
    await lookUp('0 724352 775324', 'Kid A');
    await page.getByRole('button', { name: 'Wishlist', exact: true }).click();
    await toastSays(page, 'Added Kid A to your wishlist');
    assert.deepEqual((await savedList(page, 'wishlist')).map(exact), [['Double LP', 'rel-kida']]);

    // A CD's barcode while adding vinyl
    await lookUp('0724384260927', 'Pablo Honey');
    assert.deepEqual(await page.locator('#search-results .actions button').allTextContents(), ['Wishlist', 'Add as CD']);
    await page.getByRole('button', { name: 'Wishlist', exact: true }).click();
    await toastSays(page, 'Added Pablo Honey to your wishlist on CD');
    assert.deepEqual(await page.locator('#search-results .actions button').allTextContents(), ['Wishlisted', 'Add as CD']);

    await openTab(page, 'collection');
    await openTab(page, 'wishlist');
    for (const title of ['Kid A', 'Pablo Honey']) {
      await page.locator('#collection-list .wish', { hasText: title }).getByRole('button', { name: 'Got it' }).click();
      await page.locator('#toast.show', { hasText: `Added ${title}` }).waitFor();
    }
    assert.deepEqual((await savedList(page, 'records')).map(exact), [['Double LP', 'rel-kida'], ['CD', 'rel-pablo-cd']]);
    assert.deepEqual(await savedList(page, 'wishlist'), []);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('alexandria.records.v1'))[0].pressing, null, { timeout: 10000 });

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('Add it by hand puts a record on the wishlist', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 844 } });
    await openTab(page, 'add');
    await page.click('#manual-add summary');
    const field = (name) => page.locator(`#manual-form [name=${name}]`);
    await field('artist').fill('Can');
    await page.click('#manual-wish');
    assert.deepEqual(await savedList(page, 'wishlist'), [], 'the title is required');

    await field('title').fill('Tago Mago');
    await field('year').fill('1971');
    await field('format').selectOption('Double LP');
    await field('notes').fill('Original sleeve');
    await page.click('#manual-wish');
    await toastSays(page, 'Added Tago Mago to your wishlist');
    const facts = (r) => [r.artist, r.title, r.year, r.format, r.notes];
    assert.deepEqual((await savedList(page, 'wishlist')).map(facts), [['Can', 'Tago Mago', 1971, 'Double LP', 'Original sleeve']]);
    assert.deepEqual(await savedList(page, 'records'), []);
    assert.deepEqual([await field('artist').inputValue(), await field('title').inputValue()], ['Can', '']);

    // Filled in from Discogs by a barcode MusicBrainz lacks
    await page.fill('#search-form [name=q]', '5012345678900');
    await page.waitForFunction(() => document.querySelector('#manual-form [name=title]').value === 'Basement Tapes');
    await page.click('#manual-wish');
    await toastSays(page, 'Added Basement Tapes to your wishlist');

    await openTab(page, 'collection');
    await openTab(page, 'wishlist');
    await page.locator('#collection-list .wish', { hasText: 'Tago Mago' }).getByRole('button', { name: 'Got it' }).click();
    await toastSays(page, 'Added Tago Mago');
    assert.deepEqual((await savedList(page, 'records')).map(facts), [['Can', 'Tago Mago', 1971, 'Double LP', 'Original sleeve']]);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

// A picture like one off a phone: bigger than a cover, taller than wide and full of detail, with a green
// band above and below the square in its middle that the app should cut off.
const sleevePhoto = async (page, color) => Buffer.from(await page.evaluate((fill) => {
  const canvas = document.createElement('canvas');
  canvas.width = 1500;
  canvas.height = 2000;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#00ff00';
  ctx.fillRect(0, 0, 1500, 2000);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 250, 1500, 1500);
  for (let i = 0; i < 3000; i++) {
    ctx.fillStyle = `hsl(${(i * 47) % 60} 80% ${30 + (i % 50)}% / 0.35)`;
    ctx.beginPath();
    ctx.arc((i * 7919) % 1500, 950 + ((i * 104729) % 740), 12 + (i % 40), 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#fff4e0';
  ctx.font = '700 190px sans-serif';
  ctx.fillText('THE LOCALS', 110, 560);
  ctx.font = '400 110px sans-serif';
  ctx.fillText('Garage Demo', 110, 730);
  return canvas.toDataURL('image/png').split(',')[1];
}, color), 'base64');
const picture = (name, buffer) => ({ name, mimeType: 'image/png', buffer });

test('a record added by hand takes a cover, a genre and pressing details of your own', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, coverCalls } = await openApp(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    await openTab(page, 'add');
    await page.click('#manual-add > summary');
    const form = page.locator('#manual-form');
    const field = (name) => form.locator(`[name=${name}]`);
    const detail = (name) => form.locator(`[data-field=${name}]`);
    await field('artist').fill('The Locals');
    await field('title').fill('Garage Demo');
    await field('year').fill('1984');
    await field('genre').fill('surf rock');
    assert.equal(await detail('note').isVisible(), false, 'pressing details stay folded away until asked for');

    // A file that isn't a picture says so, and a real one shows at once
    await page.setInputFiles('#manual-cover-file', picture('notes.png', Buffer.from('not a picture')));
    await page.locator('#manual-cover-status', { hasText: "can't open that file" }).waitFor();
    assert.equal(await page.locator('#manual-cover img').count(), 0);
    await page.setInputFiles('#manual-cover-file', picture('front.png', await sleevePhoto(page, '#b3261e')));
    await page.locator('#manual-cover img.shown').waitFor();
    assert.equal(await page.locator('#manual-cover-status').isVisible(), false);
    assert.equal(await text(page, '#manual-cover-add'), 'Change cover');

    await page.click('#manual-pressing summary');
    // A year the browser refuses opens the details again to show which box is wrong
    await detail('year').fill('84');
    await page.click('#manual-pressing summary');
    await page.click('#manual-submit');
    await detail('year').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('alexandria.records.v1')), null);
    await detail('year').fill('1985');
    await detail('note').fill('Blue marbled');
    await detail('country').fill('US');
    await detail('label').fill('Garage Tapes');
    await detail('catalog').fill('GT 001');
    await shot(page, 'own-cover-add-form');
    await page.click('#manual-submit');
    await toastSays(page, 'Added Garage Demo');

    const [saved] = await savedList(page, 'records');
    assert.deepEqual([saved.year, saved.genre], [1984, 'surf rock']);
    assert.deepEqual(saved.ownPressing, { year: '1985', country: 'US', label: 'Garage Tapes', catalog: 'GT 001', note: 'Blue marbled' });
    assert.ok(saved.ownCover.length > 5000 && saved.ownCover.length <= 40000, `${saved.ownCover.length} characters`);
    const kept = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return { size: [img.naturalWidth, img.naturalHeight], corner: [...ctx.getImageData(3, 3, 1, 1).data] };
    }, saved.ownCover);
    assert.equal(kept.size[0], kept.size[1], 'square');
    assert.ok(kept.size[0] >= 300);
    assert.ok(kept.corner[0] > 150 && kept.corner[1] < 80, `the green band is cut off: ${kept.corner}`);

    // The form is empty again for the next one
    assert.equal(await page.locator('#manual-cover img').count(), 0);
    assert.equal(await text(page, '#manual-cover-add'), 'Add a cover');
    assert.equal(await detail('note').isVisible(), false);

    // The collection, the record's page and Random show the cover
    await openTab(page, 'collection');
    const tile = page.locator('#collection-list .tile', { hasText: 'Garage Demo' });
    await tile.locator('img.shown[src^="data:image/jpeg"]').waitFor();
    await shot(page, 'own-cover-collection');
    await tile.click();
    await page.locator('#record-page .art-sleeve img.shown[src^="data:image/jpeg"]').waitFor();
    const facts = await page.locator('.record-pressing .fact').allInnerTexts();
    assert.deepEqual(facts.map((fact) => fact.split(/\n+/)), [['Released', '1985 · United States'], ['Label', 'Garage Tapes'], ['Catalog no.', 'GT 001'], ['Vinyl', 'Blue marbled']]);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('alexandria.records.v1'))[0].coverColor);
    await shot(page, 'own-cover-record-page');
    await openTab(page, 'random');
    await page.click('#spin-btn');
    await page.locator(`${PICKED} img.shown[src^="data:image/jpeg"]`).waitFor();
    await shot(page, 'own-cover-random');

    assert.deepEqual(coverCalls, [], 'nothing about it was asked of the Cover Art Archive');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('the edit screen swaps an album\'s cover for your own and back, and takes pressing details', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
    await seedShelf(page, [{ id: 'bleachers', artist: 'Bleachers', title: 'Bleachers', year: 2024, releaseGroupId: 'rg-bleachers', artistId: 'a-bleachers' }]);
    const tile = page.locator('#collection-list .tile', { hasText: 'Bleachers' });
    const own = '#edit-cover img[src^="data:image/jpeg"]';
    const save = () => page.click('#edit-dialog button[value=save]');
    await editFromList(page, tile);
    await page.setInputFiles('#edit-cover-file', picture('front.png', await sleevePhoto(page, '#1f5fbf')));
    await page.locator(own).waitFor();

    // Cancel keeps nothing
    await page.click('#edit-cancel');
    assert.equal((await savedRecord(page, 'bleachers')).ownCover, undefined);
    await page.click('#record-edit');
    await page.locator('#edit-cover img[src*="rg-bleachers"]').waitFor();

    // A pressing with a cover of its own doesn't take over from yours, or offer the choice
    await page.setInputFiles('#edit-cover-file', picture('front.png', await sleevePhoto(page, '#1f5fbf')));
    await page.locator(own).waitFor();
    await page.click('#edit-pressing-btn');
    await page.locator('.pressing-row', { hasText: 'DH04' }).getByRole('button', { name: 'This one' }).click();
    await page.locator('#edit-pressing-summary', { hasText: 'Dirty Hit' }).waitFor();
    assert.equal(await page.locator('#edit-cover-choice').isVisible(), false);
    assert.equal(await page.locator(own).count(), 1);
    await page.click('#edit-own-pressing summary');
    await page.fill('#edit-own-pressing [data-field=note]', 'Pink');
    assert.equal(await page.inputValue('#vinyl-hex'), '#f08bb4', 'the disc follows the color as you type it');
    await shot(page, 'own-cover-edit');
    await save();
    await page.locator('#record-page .art-sleeve img[src^="data:image/jpeg"]').first().waitFor();
    assert.deepEqual((await savedRecord(page, 'bleachers')).ownPressing, { note: 'Pink' });
    await page.locator('.record-pressing .fact', { hasText: 'Pink' }).waitFor();

    // Removing it brings the pressing's cover back
    await page.click('#record-edit');
    assert.equal(await page.locator('#edit-own-pressing').getAttribute('open'), '');
    await page.click('#edit-cover-remove');
    await page.locator('#edit-cover img[src*="/release/rel-bl-alt/777-"]').waitFor();
    assert.equal(await page.locator('#edit-cover-choice').isVisible(), true);
    await page.fill('#edit-own-pressing [data-field=note]', '');
    await save();
    await page.locator('#record-page .art-sleeve img[src*="/release/rel-bl-alt/777-"]').first().waitFor();
    const saved = await savedRecord(page, 'bleachers');
    assert.ok(!('ownCover' in saved) && !('ownPressing' in saved));
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

// Serves the project as GitHub Pages does, with files the browser may keep for ten minutes, until
// publish() puts a new version live, whose js/app.js marks the page.
async function liveSite() {
  let version = 1;
  const site = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://localhost').pathname;
    fs.readFile(path.join(ROOT, name), (err, body) => {
      if (err) return res.writeHead(404).end();
      const etag = `"${name === '/js/app.js' ? version : 1}"`;
      const headers = { 'content-type': TYPES[path.extname(name)] || 'application/octet-stream', 'cache-control': 'max-age=600', etag };
      if (req.headers['if-none-match'] === etag) return res.writeHead(304, headers).end();
      res.writeHead(200, headers);
      return res.end(name === '/js/app.js' ? `document.documentElement.dataset.version = ${version};\n${body}` : body);
    });
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${site.address().port}/index.html`, publish: () => ++version, close: () => site.close() };
}

test('an open page moves to a new version by itself, and waits for an edit to be finished', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  const site = await liveSite();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 500 } });
    await page.clock.install();
    await page.goto(site.url);
    await seedShelf(page, Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, artist: `Artist ${i}`, title: `Album ${i}` })));
    const version = () => page.evaluate(() => Number(document.documentElement.dataset.version));
    const runs = (n) => page.waitForFunction((v) => Number(document.documentElement.dataset.version) === v, n);
    const quiet = async () => {
      // In steps, so the files a check asks for arrive in between.
      for (let i = 0; i < 8; i++) {
        await page.clock.runFor(2500);
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    };
    const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.equal(await version(), 1);
    await page.waitForLoadState('networkidle');

    // Nothing in progress: it reloads, back at the same spot. The old files were still in the browser's cache.
    await page.evaluate(() => window.scrollTo(0, 300));
    site.publish();
    await quiet();
    await runs(2);
    await page.waitForFunction(() => window.scrollY === 300);
    await page.waitForLoadState('networkidle');
    await quiet();
    assert.equal(await version(), 2);

    // An edit in progress waits, and is still there to save
    await page.locator('#collection-list .tile').first().click();
    await page.click('#record-edit');
    await page.fill('#edit-form [name=notes]', 'First press');
    site.publish();
    await page.clock.runFor(61000);
    await comeBack();
    await quiet();
    assert.equal(await version(), 2);
    assert.equal(await page.inputValue('#edit-form [name=notes]'), 'First press');
    await page.click('#edit-dialog button[value=save]');
    await quiet();
    await runs(3);
    assert.ok((await savedList(page, 'records')).some((record) => record.notes === 'First press'));
    assert.match(page.url(), /#record\//, 'on the same screen');
    await page.waitForLoadState('networkidle');

    // A record half typed on Add waits too
    await openTab(page, 'add');
    await page.click('#manual-add > summary');
    await page.fill('#manual-form [name=title]', 'Half ty');
    site.publish();
    await page.clock.runFor(61000);
    await comeBack();
    await page.locator('#toast.show', { hasText: 'A new version is ready' }).getByRole('button', { name: 'Reload' }).waitFor();
    await quiet();
    assert.equal(await version(), 3);
    assert.equal(await page.inputValue('#manual-form [name=title]'), 'Half ty');
    site.publish();
    await page.fill('#manual-form [name=title]', '');
    await quiet();
    await runs(5);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    site.close();
    await browser.close();
  }
});

test("a version with only small fixes is in the list, but the app doesn't ask about it", { skip: !chromium && 'playwright is not installed' }, async () => {
  const { LATEST } = require('../js/changelog.js');
  const small = LATEST.replace(/\d+$/, (last) => Number(last) + 1);
  const browser = await chromium.launch();
  try {
    const setup = async (context) => {
      await withCollection(bothMedia)(context);
      const file = fs.readFileSync(path.join(ROOT, 'js/changelog.js'), 'utf8');
      const release = { version: small, date: '2027-01-01', changes: [{ kind: 'fixed', name: 'Small bug fix' }] };
      await context.route('**/js/changelog.js', (route) => route.fulfill({
        contentType: 'text/javascript', body: file.replace('const RELEASES = [', (start) => `${start}${JSON.stringify(release)},`),
      }));
    };
    // The page has seen LATEST, so only the small one is unseen
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 844 }, setup });
    await page.locator('#collection-list .tile').first().waitFor();
    assert.equal(await page.isVisible('#news-dialog'), false);
    await fromMenu(page, '#news-btn');
    const first = page.locator('.news-release').first();
    await first.waitFor();
    assert.match(await first.innerText(), new RegExp(`Version ${small}\\s+New to you\\s+Jan 1, 2027\\s+Fixed\\s+Small bug fix$`));
    assert.equal(await page.locator('.news-unseen').count(), 1);
    await shot(page, 'news-03-small');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('search results with two buttons keep their titles readable on narrow phones', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 360, 375, 390]) {
      for (const colorScheme of ['light', 'dark']) {
        const { context, page, errors } = await openApp(browser, { viewport: { width, height: 760 }, colorScheme });
        await openTab(page, 'add');
        const check = async (name) => {
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert.ok(overflow <= 0, `${name} at ${width}px scrolls sideways by ${overflow}px`);
          for (const row of await page.locator('#search-results .result').all()) {
            const title = (await row.locator('.result-text').boundingBox()).width;
            assert.ok(title >= 100, `${name} at ${width}px leaves ${title}px for the title`);
          }
          for (const button of await page.locator('#search-results .actions button').all()) assert.ok((await button.boundingBox()).height >= 36);
          await shot(page, `add-wish-${width}-${colorScheme}-${name}`);
        };
        await page.fill('#search-form [name=q]', 'ok computer');
        await page.locator('#search-results .result').nth(1).getByRole('button', { name: 'Wishlist' }).click();
        await page.locator('#search-results .result').first().getByRole('button', { name: 'Add', exact: true }).click();
        await check('states');
        await page.fill('#search-form [name=q]', '0602455238054');
        await page.locator('#search-results', { hasText: 'Vinyl not confirmed' }).getByRole('button', { name: 'Wishlist' }).click();
        await check('not-confirmed');
        await pickMedium(page, 'CD');
        await page.fill('#search-form [name=q]', '0724352775324');
        await page.locator('#search-results', { hasText: 'Add as vinyl' }).getByRole('button', { name: 'Wishlist' }).click();
        await toastSays(page, 'Added Kid A to your wishlist on vinyl');
        await check('as-vinyl');
        await page.click('#manual-add summary');
        await check('by-hand');
        assert.deepEqual(errors, []);
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});

test('offers Scan barcode wherever the page can use the camera', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    {
      const { context, page } = await openApp(browser, { ...PHONE, setup: noCamera });
      await openTab(page, 'add');
      assert.ok(await page.locator('#scan-btn').isHidden(), 'no Scan button without camera access');
      await context.close();
    }
    for (const [name, setup] of [['no built-in reader', undefined], ['a built-in reader for QR codes only', fakeCamera({ builtIn: ['qr_code'] })], ['a built-in reader', fakeCamera()]]) {
      const { context, page, errors, cdnCalls } = await openApp(browser, { ...PHONE, setup });
      await openTab(page, 'add');
      assert.ok(await page.locator('#scan-btn').isVisible(), `Scan shows with ${name}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 0, `the Add page scrolls sideways by ${overflow}px with the Scan button`);
      assert.deepEqual(cdnCalls, [], `nothing loads before the first scan, with ${name}`);
      assert.deepEqual(errors, []);
      await shot(page, 'scan-01-button');
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('scans with the browser\'s own barcode reader and loads no other', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls, cdnCalls } = await openApp(browser, { ...PHONE, setup: fakeCamera() });
    await openTab(page, 'add');
    await page.click('#scan-btn');
    await page.locator('#scan-dialog').waitFor();
    await page.locator('#search-results .result', { hasText: 'Kid A' }).waitFor();
    assert.ok(await page.locator('#scan-dialog').isHidden());
    assert.equal(await page.locator('#search-form [name=q]').inputValue(), '0724352775323');
    assert.equal(mbCalls.at(-1).searchParams.get('query'), 'barcode:0724352775323');
    assert.ok(await cameraOff(page), 'the camera is off after a read');
    assert.deepEqual(cdnCalls, [], 'the fallback reader is not loaded');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('scans with the fallback reader where the browser has none for record barcodes', { skip: needsFallback }, async () => {
  const browser = await chromium.launch();
  try {
    for (const [name, builtIn] of [['no built-in reader', null], ['a built-in reader for QR codes only', ['qr_code']]]) {
      const { context, page, errors, mbCalls, cdnCalls } = await openApp(browser, { ...PHONE, setup: fakeCamera({ builtIn }) });
      await openTab(page, 'add');
      await page.click('#scan-btn');
      await page.locator('#search-results .result', { hasText: 'Kid A' }).waitFor();
      assert.ok(await page.locator('#scan-dialog').isHidden());
      assert.equal(await page.locator('#search-form [name=q]').inputValue(), '0724352775323', name);
      assert.equal(mbCalls.at(-1).searchParams.get('query'), 'barcode:0724352775323');
      assert.ok(await cameraOff(page), 'the camera is off after a read');
      const loaded = cdnCalls.map((url) => new URL(url)).map((url) => url.host + url.pathname).sort();
      assert.deepEqual(loaded, [
        'cdn.jsdelivr.net/npm/barcode-detector@3.2.3/dist/iife/ponyfill.js',
        'cdn.jsdelivr.net/npm/zxing-wasm@3.1.6/dist/reader/zxing_reader.wasm',
      ], `the pinned script and WebAssembly load once, with ${name}`);

      await page.click('#scan-btn');
      await page.locator('#scan-dialog').waitFor({ state: 'hidden' });
      assert.equal(cdnCalls.length, 2, 'a second scan loads nothing again');
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('says when the fallback reader can\'t load, and tries again on the next scan', { skip: needsFallback }, async () => {
  const browser = await chromium.launch();
  // Each change leaves a file that still works, so only the hash check can refuse it. The WebAssembly
  // gets an extra custom section: id 0, 5 bytes long, named "test".
  const appended = (extra) => (route) => fulfillCdn(route, Buffer.concat([fromNodeModules(route.request().url()), extra]));
  const failures = [
    ['the connection drops', /jsdelivr/, (route) => route.abort('internetdisconnected')],
    ['the script changed on the CDN', /ponyfill\.js$/, appended(Buffer.from('\n'))],
    ['the WebAssembly changed on the CDN', /\.wasm$/, appended(Buffer.from([0, 5, 4, ...Buffer.from('test')]))],
  ];
  try {
    for (const [name, pattern, fail] of failures) {
      const { context, page, mbCalls } = await openApp(browser, { ...PHONE, setup: fakeCamera({ builtIn: null }) });
      await context.route(pattern, fail);
      await openTab(page, 'add');
      await page.click('#scan-btn');
      await page.locator('#search-status[data-kind=error]', { hasText: "Couldn't load the barcode reader." }).waitFor();
      assert.ok(await page.locator('#scan-dialog').isHidden(), name);
      assert.ok(await cameraOff(page), `the camera is off when ${name}`);
      assert.equal(mbCalls.length, 0);

      await context.unroute(pattern, fail);
      await page.click('#scan-btn');
      await page.locator('#search-results .result', { hasText: 'Kid A' }).waitFor();
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('Cancel wins over a barcode read at the same moment', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls } = await openApp(browser, { ...PHONE, setup: fakeCamera({ holdRead: true }) });
    await openTab(page, 'add');
    await page.click('#scan-btn');
    await page.waitForFunction(() => window.readHeld);
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.evaluate(() => window.releaseRead());
    await page.waitForFunction(() => window.cameraStreams.every((stream) => stream.getTracks().every((track) => track.readyState === 'ended')));
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#search-form [name=q]').inputValue(), '', 'a cancelled scan fills nothing in');
    assert.equal(mbCalls.length, 0, 'a cancelled scan searches nothing');
    assert.ok(await page.locator('#search-status').isHidden(), 'a cancelled scan shows no message');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('explains a blocked camera, and helps when nothing is read', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  const phone = { viewport: { width: 375, height: 760 } };
  try {
    {
      const { context, page, errors, mbCalls } = await openApp(browser, { ...phone, setup: fakeCamera({ cameraError: 'NotAllowedError' }) });
      await openTab(page, 'add');
      await page.click('#scan-btn');
      await page.locator('#search-status[data-kind=error]', { hasText: 'The camera is blocked for this site.' }).waitFor();
      assert.ok(await page.locator('#scan-dialog').isHidden());
      assert.equal(mbCalls.length, 0);
      assert.deepEqual(errors, []);
      await context.close();
    }

    const { context, page, errors, mbCalls } = await openApp(browser, { ...phone, setup: fakeCamera({ barcode: null }) });
    await page.clock.install();
    await page.reload();
    await openTab(page, 'add');
    await page.click('#scan-btn');
    await page.locator('#scan-dialog').waitFor();
    assert.ok(await page.locator('#scan-hint').isHidden(), 'no hint straight away');
    await page.clock.runFor(9000);
    await page.locator('#scan-hint', { hasText: 'Nothing read yet.' }).waitFor();
    await shot(page, 'scan-02-nothing-read');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#scan-dialog').isHidden());
    await page.clock.runFor(500);
    assert.ok(await cameraOff(page), 'the camera is off after Escape');
    assert.equal(mbCalls.length, 0);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('uses Unbounded and Inter, and follows the phone\'s light or dark setting', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const [colorScheme, background] of [['light', 'rgb(243, 245, 251)'], ['dark', 'rgb(7, 9, 15)']]) {
      const { context, page, errors } = await openApp(browser, { colorScheme });
      const styles = await page.evaluate(() => ({
        heading: getComputedStyle(document.querySelector('#collection-heading')).fontFamily,
        body: getComputedStyle(document.body).fontFamily,
        background: getComputedStyle(document.body).backgroundColor,
      }));
      assert.match(styles.heading, /^"?Unbounded"?,/);
      assert.match(styles.body, /^"?Inter"?,/);
      assert.equal(styles.background, background, `${colorScheme} background`);
      assert.equal(await page.locator('#theme-btn, #look-dialog').count(), 0, 'there is no theme picker');

      // The Temple logo is a soft blue with a dark record, a little deeper on the light page, and never white
      const logoColors = await page.evaluate(() => {
        const roof = document.querySelector('#logo-record > path');
        const beam = document.querySelector('#logo-record rect');
        return { record: getComputedStyle(roof).fill, blue: getComputedStyle(beam).fill };
      });
      assert.deepEqual(logoColors, colorScheme === 'dark'
        ? { record: 'rgb(20, 25, 39)', blue: 'rgb(110, 146, 255)' }
        : { record: 'rgb(26, 31, 44)', blue: 'rgb(91, 133, 255)' });
      assert.equal(await page.locator('#logo-record rect[height="10"]').count(), 4, 'four columns');
      const paints = await page.locator('#logo-record *').evaluateAll((els) => els.flatMap((el) => [getComputedStyle(el).fill, getComputedStyle(el).stroke]));
      assert.ok(!paints.includes('rgb(255, 255, 255)'), 'no white in the logo');

      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('installs as Alexandria from the web app manifest, with the Temple icons', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser);
    const head = await page.evaluate(() => {
      const attr = (selector, name) => document.querySelector(selector)?.getAttribute(name);
      return {
        title: document.title,
        manifest: document.querySelector('link[rel=manifest]')?.href,
        icon: document.querySelector('link[rel=icon]')?.href,
        touchIcon: document.querySelector('link[rel=apple-touch-icon]')?.href,
        appleTitle: attr('meta[name=apple-mobile-web-app-title]', 'content'),
        appleCapable: attr('meta[name=apple-mobile-web-app-capable]', 'content'),
        themeColors: [...document.querySelectorAll('meta[name=theme-color]')].map((m) => [m.media, m.content]),
        ogTitle: attr('meta[property="og:title"]', 'content'),
        ogImage: attr('meta[property="og:image"]', 'content'),
        twitterCard: attr('meta[name="twitter:card"]', 'content'),
      };
    });
    assert.equal(head.title, 'Alexandria');
    assert.equal(head.appleTitle, 'Alexandria');
    assert.equal(head.appleCapable, 'yes');
    assert.deepEqual(head.themeColors, [['(prefers-color-scheme: light)', '#f3f5fb'], ['(prefers-color-scheme: dark)', '#07090f']]);
    assert.equal(head.ogTitle, 'Alexandria');
    assert.equal(head.ogImage, 'https://romcond.github.io/AlexandriaVPAP/icons/og-image.png');
    assert.equal(head.twitterCard, 'summary_large_image');

    // Fetched over the local server, the way a phone fetches it when you add the app to the home screen
    const root = path.join(__dirname, '..');
    const fileOf = (url) => path.join(root, decodeURIComponent(new URL(url).pathname));
    assert.equal(fileOf(head.manifest), path.join(root, 'manifest.webmanifest'));
    const served = await page.request.get(head.manifest);
    assert.equal(served.status(), 200);
    assert.equal(served.headers()['content-type'], 'application/manifest+json');
    const manifest = await served.json();
    assert.equal(manifest.name, 'Alexandria');
    assert.equal(manifest.short_name, 'Alexandria');
    assert.equal(manifest.display, 'standalone');
    // Relative, so it works under /AlexandriaVPAP/ on GitHub Pages
    assert.equal(manifest.start_url, './');
    assert.equal(manifest.scope, './');
    assert.deepEqual(manifest.icons.map((i) => [i.src, i.sizes, i.purpose]), [
      ['icons/icon-192.png', '192x192', 'any'],
      ['icons/icon-512.png', '512x512', 'any'],
      ['icons/icon-maskable-512.png', '512x512', 'maskable'],
    ]);

    // Every icon file is there, and its PNG size matches what the manifest says
    const pngSize = (file) => { const b = fs.readFileSync(file); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
    for (const icon of manifest.icons) assert.equal(pngSize(path.join(root, icon.src)), icon.sizes, icon.src);
    assert.equal(pngSize(fileOf(head.touchIcon)), '180x180');
    assert.equal(pngSize(path.join(root, 'icons/og-image.png')), '1200x630');
    assert.match(fs.readFileSync(fileOf(head.icon), 'utf8'), /^<svg /);

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('fits a phone screen in light and dark mode', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const colorScheme of ['light', 'dark']) {
      const { context, page, errors } = await openApp(browser, { viewport: { width: 375, height: 760 }, colorScheme });
      await page.evaluate(() => {
        const records = [
          ['Radiohead', 'a-radiohead', 'OK Computer', 1997, 'rg-okc', 'LP'],
          ['Radiohead', 'a-radiohead', 'Kid A', 2000, 'rg-kida', 'Double LP'],
          ['Portishead', null, 'Dummy', 1994, 'rg-dummy', 'LP'],
          ['Godspeed You! Black Emperor', null, 'Lift Your Skinny Fists Like Antennas to Heaven', 2000, null, 'Box set'],
        ].map(([artist, artistId, title, year, releaseGroupId, format], i) => ({
          id: `r${i}`, artist, artistId, title, year, releaseGroupId, format, notes: '', releaseId: null, addedAt: new Date(2024, 0, i + 1).toISOString(),
        }));
        localStorage.setItem('alexandria.records.v1', JSON.stringify(records));
        localStorage.setItem('alexandria.wishlist.v1', JSON.stringify([{
          id: 'w1', artist: 'Radiohead', artistId: 'a-radiohead', title: 'Amnesiac', year: 2001, releaseGroupId: 'rg-amnesiac',
          format: 'LP', notes: '', releaseId: null, addedAt: new Date(2024, 1, 1).toISOString(),
        }]));
      });
      // A long collection gets the A to Z down the side; tapping a letter scrolls to it
      await page.evaluate(() => {
        const records = JSON.parse(localStorage.getItem('alexandria.records.v1'));
        for (let i = 0; i < 40; i++) {
          records.push({ id: `x${i}`, artist: `${'ABCDEFGHJKLMNOPRSTW'[i % 19]}rtist ${i}`, title: `Album ${i}`, year: 1970 + i, format: 'LP', notes: '', addedAt: new Date(2023, 0, 1).toISOString() });
        }
        localStorage.setItem('alexandria.records.v1', JSON.stringify(records));
      });
      await page.reload();
      assert.ok(await page.locator('#az-rail').isVisible());
      assert.equal(await page.locator('#az-rail .off').count(), 27 - 19, 'letters nobody starts with are dimmed');
      await page.locator('#az-rail [data-letter="P"]').click();
      const sectionTop = await page.locator('li[data-letter="P"]').evaluate((el) => el.getBoundingClientRect().top);
      const headerBottom = await page.locator('.app-header').evaluate((el) => el.getBoundingClientRect().bottom);
      assert.ok(Math.abs(sectionTop - headerBottom - 8) < 2, `P lands just under the header (${sectionTop} vs ${headerBottom})`);
      await page.locator('#az-rail [data-letter="Q"]').click();
      assert.ok(Math.abs(await page.locator('li[data-letter="R"]').evaluate((el) => el.getBoundingClientRect().top) - headerBottom - 8) < 2, 'Q has nothing, so R');

      for (const view of ['collection', 'wishlist', 'add', 'random', 'discography']) {
        await page.goto(`${PAGE_URL}#${view}`);
        await page.reload();
        if (view === 'random') await page.click('#spin-btn');
        if (view === 'discography') {
          await page.selectOption('#disco-artist', { label: 'Radiohead (2)' });
          await discoReady(page);
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(overflow <= 0, `${view} (${colorScheme}) scrolls sideways by ${overflow}px`);
        await assertNoJunkText(page, `${view} (${colorScheme})`);
        await shot(page, `phone-${colorScheme}-${view}`);
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('a collection saved before the app was called Alexandria opens, under the new keys', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const seedOldKeys = (context) => context.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.clear();
      localStorage.setItem('recordcatalog.records.v1', JSON.stringify([
        { id: 'okc', artist: 'Radiohead', title: 'OK Computer', year: 1997, format: 'LP', notes: '', addedAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' },
      ]));
      localStorage.setItem('recordcatalog.wishlist.v1', JSON.stringify([
        { id: 'third', artist: 'Portishead', title: 'Third', format: 'LP', notes: '', addedAt: '2024-02-01T00:00:00.000Z', updatedAt: '2024-02-01T00:00:00.000Z' },
      ]));
    });
    const { context, page, errors } = await openApp(browser, { setup: seedOldKeys });
    await openTab(page, 'collection');
    assert.deepEqual(await page.locator('#collection-list .tile-title').allTextContents(), ['OK Computer']);
    await openTab(page, 'wishlist');
    assert.deepEqual(await page.locator('#collection-list .record-title').allTextContents(), ['Third']);

    const saved = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((key) => [key, JSON.parse(localStorage.getItem(key))])));
    assert.deepEqual(saved['alexandria.records.v1'].map((r) => [r.title, r.updatedAt]), [['OK Computer', '2024-01-01T00:00:00.000Z']]);
    assert.deepEqual(saved['alexandria.wishlist.v1'].map((w) => w.title), ['Third']);
    assert.deepEqual(Object.keys(saved).filter((key) => key.startsWith('recordcatalog.')), [], 'the old keys are gone');

    await page.reload();
    assert.deepEqual(await page.locator('#collection-list .record-title').allTextContents(), ['Third'], 'still there after a reload');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

// ---------- The record page ----------

// Rumours with its pressing chosen, Random Access Memories on the wishlist with only its album
// known, and enough other records that the collection scrolls.
async function seedRecordPage(page, { rumours = {} } = {}) {
  await page.evaluate((extra) => {
    const at = (day) => new Date(2026, 2, day).toISOString();
    const records = [{
      id: 'rumours', artist: 'Fleetwood Mac', artistId: 'a-fleetwood-mac', title: 'Rumours', year: 1977, format: 'LP', releaseGroupId: 'rg-rumours', releaseId: 'rel-rumours',
      notes: 'Original US pressing with the textured sleeve.', addedAt: at(2), ...extra,
    }];
    for (let i = 0; i < 40; i++) {
      records.push({ id: `x${i}`, artist: `${'ABCDEGHJKLMNOPRSTW'[i % 18]}rtist ${i}`, title: `Album ${i}`, year: 1970 + i, format: 'LP', notes: '', addedAt: at(1) });
    }
    localStorage.setItem('alexandria.records.v1', JSON.stringify(records));
    localStorage.setItem('alexandria.wishlist.v1', JSON.stringify([{
      id: 'ram', artist: 'Daft Punk', artistId: 'a-daft-punk', title: 'Random Access Memories', year: 2013, format: 'Double LP', releaseGroupId: 'rg-ram', notes: '', addedAt: at(5),
    }]));
  }, rumours);
  await page.reload();
}

const detailLookups = (mbCalls) => mbCalls.filter((u) => u.pathname.startsWith('/ws/2/release/') && (u.searchParams.get('inc') || '').includes('recordings'));
const recordReady = (page) => page.locator('#record-page[aria-busy="false"] .record-tracks .track').first().waitFor();
// The app opens at the plain address, which shows the collection like #collection does.
const onCollection = (page) => page.waitForFunction(() => ['', '#collection'].includes(location.hash) && !document.querySelector('#view-collection').hidden);
// A record's page has shown once its history entry has its id, which happens as the page is drawn.
const onRecordPage = (page, id) => page.waitForFunction((i) => location.hash === `#record/${i}` && !document.querySelector('#view-record').hidden && (history.state || {}).entry, id);
const currentTab = (page) => page.locator('.tabs a[aria-current="page"]').innerText();
const scrollY = (page) => page.evaluate(() => window.scrollY);

// Opens a record's edit screen from the list: its page first, then Edit.
async function editFromList(page, item) {
  await item.click();
  await page.locator('#record-edit').click();
  await page.locator('#edit-dialog[open]').waitFor();
}

async function backToList(page) {
  await page.click('#record-back');
  await onCollection(page);
}

async function openRumours(page) {
  await page.locator('#collection-list .tile', { hasText: 'Rumours' }).click();
  await onRecordPage(page, 'rumours');
}

test('a record\'s page opens from the collection, Random and the wishlist, and Back returns to the same place', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls, coverCalls } = await openApp(browser, { viewport: { width: 390, height: 760 }, colorScheme: 'dark' });
    await seedRecordPage(page);
    assert.equal(await page.locator('#collection-list .tile button, #collection-list .tile [aria-label*="etails" i]').count(), 0, 'no info buttons on the covers');

    // Collection: scroll down to Rumours and tap it
    await page.locator('#collection-list .tile', { hasText: 'Rumours' }).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 120));
    const spot = await scrollY(page);
    assert.ok(spot > 300, `the collection is scrolled (${spot})`);
    await openRumours(page);
    await recordReady(page);
    assert.equal(await page.locator('#edit-dialog[open]').count(), 0);
    assert.equal(await scrollY(page), 0, 'the page opens at its top');
    assert.match(await currentTab(page), /Collection/);
    assert.equal(await text(page, '#record-back'), 'Collection');
    assert.equal(await text(page, '#record-title'), 'Rumours');
    assert.equal(await text(page, '.record-facts'), '1977 · LP · 2 sides · 39:03');
    assert.deepEqual(await page.locator('.genres li').allTextContents(), ['Rock', 'Soft rock', 'Pop rock']);
    assert.deepEqual(await page.locator('.side-head span:first-child').allTextContents(), ['Side One', 'Side Two']);
    assert.equal(await page.locator('.record-tracks .track').count(), 11);
    assert.deepEqual(await page.locator('.record-pressing dt').allTextContents(), ['Released', 'Label', 'Catalog no.', 'Format', 'Vinyl']);
    assert.match(await text(page, '.record-pressing'), /Warner Bros\. Records[\s\S]*BSK 3010[\s\S]*12" Vinyl[\s\S]*Black/);
    assert.match(await text(page, '.record-notes'), /Original US pressing with the textured sleeve\.\s+Added/);
    assert.equal(await text(page, '.record-links'), 'More on Discogs, Wikipedia and MusicBrainz.');
    assert.equal(await page.locator('.record-links a', { hasText: 'Wikipedia' }).getAttribute('href'), 'https://www.wikidata.org/wiki/Special:GoToLinkedPage/enwiki/Q207000');
    assert.deepEqual(await page.locator('.photo-caption').allTextContents(), ['Front', 'Back', 'Label, side A']);

    // Credits: short, with Show all
    assert.equal(await page.locator('.record-credits .fact').count(), 3);
    await page.click('.record-credits .show-all');
    assert.equal(await page.locator('.record-credits .fact').count(), 8);
    assert.equal(await page.locator('.record-credits .show-all').getAttribute('aria-expanded'), 'true');

    // One release lookup and one Cover Art Archive listing
    assert.equal(detailLookups(mbCalls).length, 1);
    assert.equal(detailLookups(mbCalls)[0].pathname, '/ws/2/release/rel-rumours');
    assert.ok(coverCalls.some((url) => url.endsWith('/release/rel-rumours')));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `the page scrolls sideways by ${overflow}px`);
    await assertNoJunkText(page, 'the record page');
    await shot(page, 'record-page-phone');

    // Browser back: the collection at the same spot
    await page.goBack();
    await onCollection(page);
    assert.equal(await scrollY(page), spot);

    // The page's own back button does the same, and the saved copy opens with no new lookup
    await openRumours(page);
    await recordReady(page);
    await page.click('#record-back');
    await onCollection(page);
    assert.equal(await scrollY(page), spot);
    assert.equal(detailLookups(mbCalls).length, 1, 'opened from the cache');

    // Random: Details beside Pick another, which keeps its pick
    await openTab(page, 'random');
    assert.equal(await page.locator('#random-details').isDisabled(), true, 'nothing picked yet');
    await page.selectOption('#random-artist', { label: 'Fleetwood Mac' });
    await page.click('#spin-btn');
    await page.click('#random-details');
    await onRecordPage(page, 'rumours');
    assert.equal(await text(page, '#record-back'), 'Random');
    assert.match(await currentTab(page), /Random/);
    // The header tabs work as anywhere, and Back comes back through the page to Random
    await page.click('.tabs a[href="#add"]');
    await page.waitForFunction(() => location.hash === '#add');
    await page.goBack();
    await onRecordPage(page, 'rumours');
    await recordReady(page);
    await page.goBack();
    await page.waitForFunction(() => location.hash === '#random');
    assert.equal(await text(page, '.pick-title'), 'Rumours', 'the same pick');
    assert.equal(await text(page, `${WORDS} .big-title`), 'Rumours', 'on the record too');
    assert.equal(await page.locator('#random-details').isEnabled(), true);

    // Wishlist: tapping the cover or title opens the page. Only the album is known, so the app browses its
    // releases and shows the earliest vinyl one's tracklist.
    await openTab(page, 'collection');
    await openTab(page, 'wishlist');
    await page.locator('#collection-list .wish', { hasText: 'Random Access Memories' }).locator('.cover').click();
    await onRecordPage(page, 'ram');
    await recordReady(page);
    assert.equal(await text(page, '#record-back'), 'Wishlist');
    assert.deepEqual(await page.locator('.side-head span:first-child').allTextContents(), ['Side A', 'Side B', 'Side C', 'Side D']);
    assert.equal(await text(page, '.tracks-from'), 'From the 2013 Germany pressing.');
    assert.equal(await page.locator('#record-edit').count(), 0, 'a wishlist record has no edit dialog');
    assert.equal(await page.locator('.record-pressing').count(), 0);
    assert.ok(await page.locator('#record-to-collection').isVisible());
    const ramCalls = mbCalls.filter((u) => u.searchParams.get('release-group') === 'rg-ram' || u.pathname === '/ws/2/release/rel-ram');
    assert.equal(ramCalls.length, 2, 'a browse of the album, then the release lookup');
    await shot(page, 'record-page-wishlist');
    await page.goBack();
    await page.waitForFunction(() => location.hash === '#wishlist');

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('a tap on the artwork puts the record away, then shows it alone, then both again', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const { context, page, errors } = await openApp(browser, { viewport: { width: 1100, height: 900 }, reducedMotion });
      await seedRecordPage(page, { rumours: { vinyl: { color: '#c8102e', pattern: 'splatter' } } });
      await page.goto(`${PAGE_URL}#record/rumours`);
      await recordReady(page);
      const art = page.locator('#record-art');
      // The disc is drawn in the record's own vinyl color
      assert.equal(await page.locator('.art-disc').getAttribute('data-vinyl-source'), 'manual');
      assert.equal(await page.locator('.art-disc').getAttribute('data-pattern'), 'splatter');
      assert.match(await text(page, '.record-pressing'), /Vinyl\s+Red splatter, your choice/);

      const look = () => page.evaluate(() => {
        const sleeve = getComputedStyle(document.querySelector('.art-sleeve'));
        const disc = getComputedStyle(document.querySelector('.art-disc'));
        return { sleeve: sleeve.transform, opacity: sleeve.opacity, disc: disc.transform, duration: sleeve.transitionDuration };
      });
      assert.equal(await art.getAttribute('data-art'), 'out');
      assert.match(await art.getAttribute('aria-label'), /sleeve with the record out/);
      const out = await look();
      assert.equal(out.sleeve, 'none');
      assert.equal(out.disc, 'none');

      await art.click();
      assert.equal(await art.getAttribute('data-art'), 'cover');
      assert.match(await art.getAttribute('aria-label'), /Artwork: the sleeve\. Press to show the record on its own/);
      // Keyboard: Enter and Space work, since it is a button
      await art.focus();
      await page.keyboard.press('Enter');
      assert.equal(await art.getAttribute('data-art'), 'disc');
      await page.waitForTimeout(reducedMotion === 'reduce' ? 50 : 800);
      const disc = await look();
      assert.equal(disc.opacity, '0', 'the sleeve is out of view');
      assert.match(disc.sleeve, /^matrix\(1, 0, 0, 1, [\d.]+, [\d.]+\)$/, 'moved by transform only');
      if (reducedMotion === 'reduce') assert.ok(parseFloat(disc.duration) < 0.01, `instant with reduced motion (${disc.duration})`);
      else assert.equal(disc.duration, '0.6s, 0.45s');
      await page.keyboard.press('Space');
      assert.equal(await art.getAttribute('data-art'), 'out');

      // A change to the record redraws the page but keeps the artwork where it is
      await art.click();
      await page.click('#record-edit');
      await page.click('#edit-dialog button[value=save]');
      await page.locator('#toast', { hasText: 'Saved' }).waitFor();
      assert.equal(await page.locator('#record-art').getAttribute('data-art'), 'cover');
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('the record page shows placeholders while it loads, and Try again when the lookup fails', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, hold, mbCalls } = await openApp(browser, { viewport: { width: 390, height: 760 } });
    await seedRecordPage(page);
    let release;
    hold.details = new Promise((resolve) => { release = resolve; });
    await page.goto(`${PAGE_URL}#record/rumours`);
    await page.locator('#record-page[aria-busy="true"]').waitFor();
    // What's saved on the record shows at once; the rest has placeholders
    assert.equal(await text(page, '#record-title'), 'Rumours');
    assert.match(await text(page, '.record-notes'), /textured sleeve/);
    assert.equal(await text(page, '.loading-note'), 'Loading tracks and credits from MusicBrainz…');
    assert.ok(await page.locator('.record-tracks .placeholder').count() > 5);
    assert.ok(await page.locator('.record-pressing .placeholder').count() > 0);
    assert.ok(await page.locator('#record-delete').isVisible(), 'the actions work while it loads');
    await shot(page, 'record-page-loading');

    hold.failDetails = true;
    release();
    await page.locator('#record-retry').waitFor();
    assert.match(await text(page, '.record-tracks'), /Couldn't load the tracklist and credits\. MusicBrainz returned an error \(500\)/);
    assert.equal(await page.locator('#record-page').getAttribute('aria-busy'), 'false');

    hold.details = null;
    hold.failDetails = false;
    await page.click('#record-retry');
    await recordReady(page);
    assert.equal(await page.locator('.record-tracks .track').count(), 11);
    assert.equal(detailLookups(mbCalls).length, 2);

    // Saved for next time: opening it again asks nothing
    await page.reload();
    await recordReady(page);
    assert.equal(detailLookups(mbCalls).length, 2);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.details.v1')));
    assert.deepEqual(Object.keys(saved), ['release:rel-rumours']);
    assert.ok(JSON.stringify(saved).length < 6000, `trimmed (${JSON.stringify(saved).length} bytes)`);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('Delete and Move to wishlist work from the record page, with Undo', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 760 } });
    await seedRecordPage(page);
    const saved = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).map((r) => r.id), key);

    // Move to wishlist: the page stays, now showing the record on the wishlist
    await openRumours(page);
    await recordReady(page);
    await page.click('#record-to-wishlist');
    assert.match(await page.locator('#toast').textContent(), /Moved Rumours to your wishlist/);
    assert.ok(!(await saved('alexandria.records.v1')).includes('rumours'));
    assert.ok((await saved('alexandria.wishlist.v1')).includes('rumours'));
    assert.match(await text(page, '.record-facts'), /On your wishlist/);
    assert.ok(await page.locator('#record-to-collection').isVisible());
    await page.click('.toast-action');
    assert.ok((await saved('alexandria.records.v1')).includes('rumours'), 'Undo puts it back in the collection');
    assert.ok(!(await saved('alexandria.wishlist.v1')).includes('rumours'));
    assert.ok(await page.locator('#record-delete').isVisible());

    // Delete: back where you came from, with Undo
    await page.click('#record-delete');
    await onCollection(page);
    assert.match(await page.locator('#toast').textContent(), /Deleted Rumours/);
    assert.equal(await page.locator('#collection-list .tile', { hasText: 'Rumours' }).count(), 0);
    await page.click('.toast-action');
    await page.locator('#collection-list .tile', { hasText: 'Rumours' }).waitFor();

    // A page opened from a saved link goes back to the collection, in place of the page
    await page.goto(`${PAGE_URL}#record/rumours`);
    await recordReady(page);
    const length = await page.evaluate(() => history.length);
    await page.click('#record-back');
    await onCollection(page);
    assert.equal(await page.evaluate(() => history.length), length);
    await page.goto(`${PAGE_URL}#record/nothing`);
    assert.equal(await text(page, '#record-title'), 'Record not found');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('the tracklist keeps two sides side by side down to 360px wide, and stacks below that', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 360, height: 760 } });
    await seedRecordPage(page);
    await page.goto(`${PAGE_URL}#record/ram`);
    await recordReady(page);
    const columns = () => page.locator('.sides').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    assert.equal(await columns(), 2);
    // No title breaks inside a word at 360px
    const broken = await page.locator('.track-title').evaluateAll((els) => els.filter((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = [...range.getClientRects()].length;
      return lines > el.textContent.split(' ').length;
    }).map((el) => el.textContent));
    assert.deepEqual(broken, []);
    await page.setViewportSize({ width: 340, height: 760 });
    assert.equal(await columns(), 1);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `the page scrolls sideways by ${overflow}px`);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

// Records for the colored pressing finder and Scan my shelf, saved before the app opens again.
async function seedShelf(page, records) {
  await page.evaluate((list) => {
    const at = (day) => new Date(2026, 2, day).toISOString();
    localStorage.setItem('alexandria.records.v1', JSON.stringify(list.map((record, i) => ({ format: 'LP', notes: '', addedAt: at(i + 1), updatedAt: at(i + 1), ...record }))));
  }, records);
  await page.reload();
}

const savedRecord = (page, id) => page.evaluate((i) => JSON.parse(localStorage.getItem('alexandria.records.v1')).find((record) => record.id === i), id);

test('the colored pressing finder lists only albums with colored pressings, and a tap sets the pressing', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls } = await openApp(browser, { viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    await seedShelf(page, [
      { id: 'okc', artist: 'Radiohead', title: 'OK Computer', year: 1997, releaseGroupId: 'rg-okc', artistId: 'a-radiohead' },
      { id: 'dummy', artist: 'Portishead', title: 'Dummy', year: 1994, releaseGroupId: 'rg-dummy', artistId: 'a-portishead' },
      { id: 'bleachers', artist: 'Bleachers', title: 'Bleachers', year: 2024, releaseGroupId: 'rg-bleachers' },
      { id: 'rumours', artist: 'Fleetwood Mac', title: 'Rumours', year: 1977, releaseGroupId: 'rg-rumours', releaseId: 'rel-rumours' },
      { id: 'typed', artist: 'Obscure Band', title: 'Basement Tapes' },
    ]);
    const browses = () => mbCalls.filter((url) => url.pathname === '/ws/2/release' && url.searchParams.get('release-group')).map((url) => url.searchParams.get('release-group'));
    assert.deepEqual(browses(), [], 'nothing is checked before the finder is opened');

    await fromMenu(page, '#colors-btn');
    await page.locator('#colors-progress', { hasText: 'Checked all 3 albums.' }).waitFor();
    assert.deepEqual(browses().sort(), ['rg-bleachers', 'rg-dummy', 'rg-okc'], 'each album without a pressing or color is read once');
    assert.match(await currentTab(page), /^Collection/, 'the Collection tab stays lit');
    const rows = page.locator('#color-finds .color-find');
    assert.deepEqual(await rows.locator('.record-title').allInnerTexts(), ['Bleachers', 'OK Computer'], 'only albums with colored pressings, latest check first');
    const bleachers = rows.filter({ hasText: 'Bleachers' });
    assert.deepEqual(await bleachers.locator('.color-choice').allInnerTexts(), ['Red · 2024 US', 'Black'], 'the two red pressings are one choice');
    const dummy = await savedRecord(page, 'dummy');
    assert.equal(dummy.updatedAt, new Date(2026, 2, 2).toISOString(), 'a check is not an edit');
    assert.equal(dummy.colorCheck.releaseGroupId, 'rg-dummy');
    assert.deepEqual(dummy.colorCheck.looks, []);
    await shot(page, 'colors-01-results');

    // A colored choice sets the pressing that has a photo of the disc, and Undo takes it back
    const okc = rows.filter({ hasText: 'OK Computer' });
    await okc.getByRole('button', { name: 'White · 2016 Europe' }).click();
    await okc.locator('.color-done', { hasText: 'Set to White · 2016 Europe.' }).waitFor();
    let saved = await savedRecord(page, 'okc');
    assert.equal(saved.releaseId, 'rel-okc-16');
    assert.deepEqual(saved.pressing.colors, ['#f2f2f2']);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('alexandria.records.v1')).find((r) => r.id === 'okc').pressing.label);
    assert.equal((await savedRecord(page, 'okc')).pressing.label.image, '222', 'the label photo is read');
    await okc.getByRole('button', { name: 'Undo' }).click();
    await okc.locator('.color-choice').first().waitFor();
    saved = await savedRecord(page, 'okc');
    assert.equal(saved.releaseId, null);
    assert.equal(saved.pressing, null);
    await bleachers.getByRole('button', { name: 'Red · 2024 US' }).click();
    assert.equal((await savedRecord(page, 'bleachers')).releaseId, 'rel-bl-red-shop', 'of two red pressings, the one with more photos');
    await bleachers.getByRole('button', { name: 'Undo' }).click();
    await bleachers.locator('.color-choice').first().waitFor();

    // Mine's different opens the pressing picker for that record
    await bleachers.getByRole('button', { name: "Mine's different" }).click();
    await page.locator('#edit-dialog[open]').waitFor();
    await page.locator('#pressing-list .pressing-row').first().waitFor();
    assert.ok(await page.locator('#pressing-picker').isVisible());
    await page.click('#edit-cancel');

    // Black records a choice of your own, so the album is never asked about again
    await bleachers.getByRole('button', { name: 'Black' }).click();
    await bleachers.locator('.color-done', { hasText: 'Marked as black.' }).waitFor();
    assert.deepEqual((await savedRecord(page, 'bleachers')).vinyl, { color: '#111111', pattern: 'solid' });
    await okc.getByRole('button', { name: 'White · 2016 Europe' }).click();
    await shot(page, 'colors-02-chosen');

    // Coming back: nothing left to ask, and nothing read again
    const read = browses().length; // the checks, and the pressing picker's list
    await page.goto(`${PAGE_URL}#collection`);
    await page.reload();
    await fromMenu(page, '#colors-btn');
    await page.locator('#colors-empty', { hasText: 'MusicBrainz notes no colored pressings for the rest of your albums.' }).waitFor();
    await page.waitForTimeout(300);
    assert.equal(browses().length, read, 'never checked twice');
    await assertNoJunkText(page, 'the colored pressing finder');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('the colored pressing finder checks albums only while its page is open', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls } = await openApp(browser);
    await seedShelf(page, ['rg-okc', 'rg-dummy', 'rg-bleachers'].map((releaseGroupId, i) => ({ id: `r${i}`, artist: `Artist ${i}`, title: `Album ${i}`, releaseGroupId })));
    const browses = () => mbCalls.map((url) => url.searchParams.get('release-group')).filter(Boolean);
    // Holds the first check's answer until the page has been left.
    let answer;
    const held = new Promise((resolve) => { answer = resolve; });
    const isCheck = (url) => url.hostname === 'musicbrainz.org' && url.searchParams.has('release-group');
    const asked = page.waitForRequest((request) => isCheck(new URL(request.url())));
    await page.route(isCheck, async (route) => {
      await held;
      await route.fallback();
    });

    await fromMenu(page, '#colors-btn');
    await asked;
    await openTab(page, 'collection');
    answer();
    const checked = () => page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')).filter((record) => record.colorCheck).length);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('alexandria.records.v1')).some((record) => record.colorCheck));
    await page.waitForTimeout(3500);
    assert.equal(browses().length, 1, 'leaving stops it after the request it was on');
    assert.equal(await checked(), 1, 'and that answer is kept');

    // Opening the app again doesn't start it either
    await page.reload();
    await page.waitForTimeout(4500);
    assert.equal(browses().length, 1);

    await fromMenu(page, '#colors-btn');
    await page.locator('#colors-progress', { hasText: 'Checked all 3 albums.' }).waitFor();
    assert.deepEqual(browses().sort(), ['rg-bleachers', 'rg-dummy', 'rg-okc'], 'coming back checks the rest, and nothing twice');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('a pressing with its own front cover shows it everywhere, and Use the album cover switches back', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser);
    await seedShelf(page, [{ id: 'bleachers', artist: 'Bleachers', title: 'Bleachers', year: 2024, releaseGroupId: 'rg-bleachers', artistId: 'a-bleachers' }]);
    const ALBUM = '/release-group/rg-bleachers/front-';
    const OWN = '/release/rel-bl-alt/777-';
    const tile = page.locator('#collection-list .tile', { hasText: 'Bleachers' });
    const coverColor = async () => (await savedRecord(page, 'bleachers')).coverColor;
    const colorSettles = (not) => page.waitForFunction((was) => {
      const color = JSON.parse(localStorage.getItem('alexandria.records.v1')).find((r) => r.id === 'bleachers').coverColor;
      return color && color !== was;
    }, not);
    const spin = async () => {
      await openTab(page, 'random');
      await page.click('#spin-btn');
    };
    const sleeves = async (selector) => (await page.locator(`${selector} img`).evaluateAll((imgs) => imgs.map((img) => new URL(img.src).pathname))).join(' ');

    await tile.locator(`img.shown[src$="${ALBUM}500"]`).waitFor();
    await spin();
    await page.locator(`${PICKED} img[src$="${ALBUM}1200"]`).waitFor();
    await colorSettles(null);
    const albumColor = await coverColor();

    // The picker shows each pressing's own front cover where it has one
    await openTab(page, 'collection');
    await editFromList(page, tile);
    assert.equal(await page.locator('#edit-cover-choice').isVisible(), false, 'no pressing chosen, no choice of cover');
    await page.click('#edit-pressing-btn');
    const alt = page.locator('.pressing-row', { hasText: 'DH04' });
    await alt.waitFor();
    await alt.scrollIntoViewIfNeeded();
    await alt.locator('.pressing-front img.shown[src$="/release/rel-bl-alt/front-250"]').waitFor();
    await page.locator('.pressing-row', { hasText: 'DH01' }).locator('.pressing-front img').waitFor({ state: 'detached' });

    // Each row shows MusicBrainz's note once, and the filter finds its words
    assert.deepEqual(await page.locator('.pressing-row').evaluateAll((rows) => rows.map((row) => [...row.querySelectorAll('.pressing-note')].map((note) => note.textContent))),
      [[], ['Red'], ['shop exclusive red vinyl'], ['Dirty Hit alternative cover']]);
    await page.fill('#pressing-filter', 'alternative');
    assert.equal(await page.locator('.pressing-row').count(), 1);
    await page.fill('#pressing-filter', '');

    // Choosing it shows its cover in the dialog, then everywhere once saved
    await alt.getByRole('button', { name: 'This one' }).click();
    await page.locator(`#edit-cover img[src$="${OWN}500.jpg"]`).waitFor();
    assert.equal(await page.locator('#edit-cover-choice [aria-pressed="true"]').innerText(), "Use this pressing's cover");
    const before = (await savedRecord(page, 'bleachers')).updatedAt;
    await page.click('#edit-dialog button[value=save]');
    await page.waitForFunction((at) => JSON.parse(localStorage.getItem('alexandria.records.v1')).find((r) => r.id === 'bleachers').updatedAt !== at, before);
    let saved = await savedRecord(page, 'bleachers');
    assert.equal(saved.releaseId, 'rel-bl-alt');
    assert.equal(saved.pressing.front, '777');
    assert.equal(saved.albumCover, false);
    await backToList(page);
    await tile.locator(`img.shown[src$="${OWN}500.jpg"]`).waitFor();
    assert.ok(!(await sleeves('#collection-list .tile')).includes(ALBUM), 'the grid shows the pressing\'s cover only');

    await spin();
    await page.locator(`${PICKED} img.shown[src$="${OWN}1200.jpg"]`).waitFor();
    assert.ok(!(await sleeves(PICKED)).includes(ALBUM));
    await colorSettles(albumColor);
    const ownColor = await coverColor();
    await page.waitForFunction((color) => document.querySelector('.big-disc[data-pick="now"]').style.getPropertyValue('--album') === color, ownColor);

    await page.click('#random-details');
    await page.locator(`#record-page .art-sleeve img[src$="${OWN}1200.jpg"]`).waitFor();
    assert.ok(!(await sleeves('#record-page .art-sleeve')).includes(ALBUM));

    // Use the album cover switches back everywhere
    await openTab(page, 'collection');
    await editFromList(page, tile);
    await page.click('#edit-cover-choice button:has-text("Use the album cover")');
    await page.locator(`#edit-cover img[src$="${ALBUM}500"]`).waitFor();
    saved = await savedRecord(page, 'bleachers');
    await page.click('#edit-dialog button[value=save]');
    await page.waitForFunction((at) => JSON.parse(localStorage.getItem('alexandria.records.v1')).find((r) => r.id === 'bleachers').updatedAt !== at, saved.updatedAt);
    saved = await savedRecord(page, 'bleachers');
    assert.equal(saved.albumCover, true);
    assert.equal(saved.releaseId, 'rel-bl-alt', 'the pressing stays');
    await backToList(page);
    await tile.locator(`img.shown[src$="${ALBUM}500"]`).waitFor();
    await spin();
    await page.locator(`${PICKED} img[src$="${ALBUM}1200"]`).waitFor();
    assert.ok(!(await sleeves(PICKED)).includes(OWN));
    await colorSettles(ownColor);
    assert.equal(await coverColor(), albumColor, 'the album cover\'s color again');

    // A pressing chosen before the app kept front covers gets its front when the record shows,
    // from the one list of the release's images, without counting as a change
    await seedShelf(page, [{
      id: 'bleachers', artist: 'Bleachers', title: 'Bleachers', year: 2024, releaseGroupId: 'rg-bleachers', releaseId: 'rel-bl-alt',
      pressing: { id: 'rel-bl-alt', colors: [], pattern: null, note: '', about: '2024 · XW · Dirty Hit DH04', label: { image: null, crop: null, color: null } },
      coverColor: albumColor,
    }]);
    const seededAt = (await savedRecord(page, 'bleachers')).updatedAt;
    await spin();
    await page.locator(`${PICKED} img.shown[src$="${OWN}1200.jpg"]`).waitFor();
    saved = await savedRecord(page, 'bleachers');
    assert.equal(saved.pressing.front, '777');
    assert.equal(saved.updatedAt, seededAt, 'not a change you made');
    await colorSettles(albumColor);
    assert.equal(await coverColor(), ownColor);

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('Scan my shelf sets the pressing of each record scanned, and offers to add the rest', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls, discogsCalls } = await openApp(browser, { ...PHONE, colorScheme: 'dark', setup: fakeCamera({ barcode: '0724352775323' }) });
    await seedShelf(page, [
      { id: 'kida', artist: 'Radiohead', title: 'Kid A', year: 2000, releaseGroupId: 'rg-kida', artistId: 'a-radiohead' },
      { id: 'uu', artist: 'Hozier', title: 'Unreal Unearth', year: 2023, releaseGroupId: 'rg-uu' },
    ]);
    await fromMenu(page, '#shelf-btn');
    await page.locator('#shelf-dialog[open]').waitFor();
    const entries = page.locator('#shelf-list .shelf-entry');

    // On MusicBrainz: the record takes that pressing
    const kida = entries.filter({ hasText: 'Kid A' });
    await kida.filter({ hasText: '2000 GB pressing, black vinyl' }).waitFor();
    assert.equal((await savedRecord(page, 'kida')).releaseId, 'rel-kida');
    await page.waitForTimeout(800);
    assert.equal(await entries.count(), 1, 'the same sleeve held up is one scan');
    assert.equal(mbCalls.filter((url) => url.searchParams.get('query') === 'barcode:0724352775323').length, 1);

    // On Discogs only: the record takes the color Discogs names
    await page.evaluate(() => { window.fakeBarcode = '0602455238061'; });
    await entries.filter({ hasText: 'Red vinyl. Data from Discogs.' }).waitFor();
    assert.deepEqual((await savedRecord(page, 'uu')).vinyl, { color: '#c8102e', pattern: 'solid' });
    assert.deepEqual([...discogsCalls.at(-1).url.searchParams], [['barcode', '0602455238061']], 'only the digits go to Discogs');

    // In nobody's collection: Add to collection
    await page.evaluate(() => { window.fakeBarcode = '5012345678900'; });
    const basement = entries.filter({ hasText: 'Basement Tapes' });
    await basement.filter({ hasText: 'Obscure Band. Not in your collection. Data from Discogs.' }).waitFor();
    await shot(page, 'shelf-01-scanned');
    await basement.getByRole('button', { name: 'Add to collection' }).click();
    await basement.filter({ hasText: 'Added to your collection.' }).waitFor();
    assert.deepEqual(await entries.locator('.record-title').allInnerTexts(), ['Basement Tapes', 'Unreal Unearth', 'Kid A'], 'newest first');

    // Undo puts the pressing back as it was
    await kida.getByRole('button', { name: 'Undo' }).click();
    await kida.filter({ hasText: 'Undone.' }).waitFor();
    assert.equal((await savedRecord(page, 'kida')).releaseId, null);

    await page.click('#shelf-done');
    assert.ok(await page.locator('#shelf-dialog').isHidden());
    await page.waitForFunction(() => window.cameraStreams.every((stream) => stream.getTracks().every((track) => track.readyState === 'ended')));
    assert.match(await text(page, '#collection-list'), /Basement Tapes/);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('Stats shows the collection by genre, artist and decade, and a tap selects a slice', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const added = '2024-01-01T00:00:00.000Z';
    let n = 0;
    const record = (artist, genre, year) => ({ id: `st${++n}`, artist, title: `Album ${n}`, year, genre, format: 'LP', notes: '', addedAt: added, updatedAt: added });
    const records = [
      ...[1971, 1977, 1979, 1983, 1997, 2003].map((year) => record('Fleetwood Mac', 'Rock', year)),
      ...[1993, 1995, 1997, 2000, 2001].map((year) => record('Radiohead', 'Alternative rock', year)),
      ...[2014, 2017, 2021, 2024].map((year) => record('Bleachers', 'Indie', year)),
      ...[2012, 2015, 2017].map((year) => record('Kendrick Lamar', 'Hip hop', year)),
      record('Daft Punk', 'Electronic', 2013), record('Daft Punk', 'Electronic', 2001),
      record('Miles Davis', 'Jazz', 1959), record('Miles Davis', 'Jazz', 1970),
      record('Taylor Swift', 'Pop', 2020), record('Aretha Franklin', 'Soul', 1967), record('Joni Mitchell', 'Folk', 1971),
      record('The Locals', '', 2019), // typed in by hand with no genre
      record('Unknown Band', 'Rock', null), // no year
    ];
    const seed = (context) => context.addInitScript((saved) => {
      // Once only, so a second tab and a reload keep what changed.
      if (localStorage.getItem('alexandria.records.v1')) return;
      localStorage.setItem('alexandria.records.v1', JSON.stringify(saved.records));
      localStorage.setItem('alexandria.wishlist.v1', JSON.stringify(saved.wishes));
    }, { records, wishes: [{ ...record('Wished For', 'Polka', 1990), id: 'wish1' }] });
    const { context, page, errors } = await openApp(browser, { setup: seed, viewport: { width: 390, height: 844 } });
    const rows = () => page.locator('.stats-row').evaluateAll((els) => els.map((el) => el.innerText.replace(/\s+/g, ' ').trim()));
    const center = () => page.locator('.chart-label text').allTextContents();
    const smallWidth = () => page.locator('.chart-small').evaluate((el) => el.getComputedTextLength());
    const noSideScroll = async (where) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `no sideways scroll on ${where}`);

    await page.locator('.tabs a[href="#stats"]').waitFor();
    assert.ok(await page.locator('.tabs').evaluate((el) => el.scrollWidth <= el.clientWidth), 'all five tabs fit a phone');
    await openTab(page, 'stats');
    assert.equal(await text(page, '#stats-heading'), 'Your shelf');
    assert.equal(await page.getAttribute('#stats-switch [data-by="genre"]', 'aria-pressed'), 'true');

    // Genre: the top six, the rest folded into one grey slice, and the record with no genre left out.
    assert.deepEqual(await rows(), [
      'Rock · 7 27%', 'Alternative rock · 5 19%', 'Indie · 4 15%', 'Hip hop · 3 12%', 'Electronic · 2 8%', 'Jazz · 2 8%', 'Other genres · 3 12%',
    ]);
    assert.equal(await page.locator('.slice').count(), 7);
    assert.deepEqual(await center(), ['26', 'records']);
    assert.equal(await page.getAttribute('.stats-row >> nth=0', 'aria-label'), 'Rock, 7 records, 27 percent');
    assert.equal(await page.getAttribute('.slice >> nth=0', 'aria-label'), 'Rock, 7 records, 27 percent');
    assert.equal(await page.locator('.slice >> nth=6').evaluate((el) => getComputedStyle(el).fill), await page.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--chart-other)';
      document.body.append(probe);
      return getComputedStyle(probe).color;
    }), 'the folded slice is grey');
    await noSideScroll('Stats by genre');
    await assertNoJunkText(page, 'Stats');

    // A tap on a slice moves it out, dims the rest, lights its row and puts its share in the middle.
    await page.locator('.slice >> nth=0').click();
    assert.deepEqual(await center(), ['27%', 'Rock · 7']);
    assert.equal(await page.getAttribute('.slice >> nth=0', 'aria-pressed'), 'true');
    assert.equal(await page.locator('.slice.dim').count(), 6);
    assert.equal(await page.locator('.stats-row.on').innerText().then((t) => t.split('\n')[0].trim()), 'Rock · 7');
    assert.match(await text(page, '#stats-tip'), /Rock is selected/);
    // Another tap switches; a tap on the selected one clears.
    await page.locator('.stats-row >> nth=1').click();
    assert.deepEqual(await center(), ['19%', 'Alternative r… · 5']);
    await page.locator('.stats-row >> nth=1').click();
    assert.deepEqual(await center(), ['26', 'records']);
    assert.equal(await page.locator('.slice.dim').count(), 0);
    // The keyboard reaches the slices too.
    await page.locator('.slice >> nth=2').focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await center(), ['15%', 'Indie · 4']);
    await page.keyboard.press(' ');
    assert.deepEqual(await center(), ['26', 'records']);

    // Artist, with a slice selected.
    await page.click('#stats-switch [data-by="artist"]');
    assert.deepEqual((await rows()).map((row) => row.replace(/ \d+%$/, '')), [
      'Fleetwood Mac · 6', 'Radiohead · 5', 'Bleachers · 4', 'Kendrick Lamar · 3', 'Daft Punk · 2', 'Miles Davis · 2', 'Everyone else (5 artists) · 5',
    ]);
    assert.equal(await page.locator('.stats-missing').count(), 0, 'every record has an artist');
    await page.locator('.slice >> nth=6').click();
    assert.deepEqual(await center(), ['19%', 'Everyone else · 5']);
    assert.ok(await smallWidth() < 95, 'it shrinks to stay inside the label');
    await noSideScroll('Stats by artist');

    // Decade: the biggest first, the smallest folded into Other decades, and the record with no year left out.
    await page.click('#stats-switch [data-by="decade"]');
    assert.deepEqual((await rows()).map((row) => row.replace(/ \d+%$/, '')), [
      '2010s · 7', '1970s · 5', '2000s · 4', '1990s · 4', '2020s · 3', '1980s · 1', 'Other decades · 2',
    ]);
    assert.deepEqual(await page.locator('.slice').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label'))),
      await page.locator('.stats-row').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label'))), 'the wedges go in the same order as the rows');
    assert.deepEqual(await center(), ['26', 'records'], 'switching clears the selection');
    await page.locator('.slice >> nth=6').click();
    assert.deepEqual(await center(), ['8%', 'Other decades · 2']);
    assert.ok(await smallWidth() < 95, 'it shrinks to stay inside the label');
    assert.equal(await text(page, '#stats-missing-btn'), '1 record has no year yet');
    await noSideScroll('Stats by decade');

    // The records with no genre are two taps from their editor.
    await page.click('#stats-switch [data-by="genre"]');
    assert.equal(await text(page, '#stats-missing-btn'), '1 record has no genre yet');
    assert.equal(await page.locator('#stats-missing-list').isVisible(), false);
    await page.click('#stats-missing-btn');
    await page.locator('#stats-missing-list .record', { hasText: 'The Locals' }).click();
    await page.locator('#edit-dialog[open]').waitFor();
    await page.fill('#edit-genre', 'Indie');
    await page.click('#edit-dialog button[value=save]');
    // Pointing at a slice shows it like a tap would, so the mouse moves off the record first.
    await page.mouse.move(0, 0);
    // The chart counts it straight away, and the line is gone.
    await page.waitForFunction(() => document.querySelector('.chart-big').textContent === '27');
    assert.equal(await page.locator('.stats-missing').count(), 0);
    assert.equal((await rows())[2], 'Indie · 5 19%');

    // A change from somewhere else, here another tab, shows up without a tap.
    const other = await context.newPage();
    await other.goto(`${PAGE_URL}#collection`);
    await other.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('alexandria.records.v1'));
      saved.push({ id: 'st-new', artist: 'Lorde', title: 'Melodrama', year: 2017, genre: 'Pop', format: 'LP', notes: '', addedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      localStorage.setItem('alexandria.records.v1', JSON.stringify(saved));
    });
    await page.waitForFunction(() => document.querySelector('.chart-big').textContent === '28');
    await other.close();
    await shot(page, 'stats-phone');

    // On a desktop the list sits beside the record with the totals under it.
    await page.setViewportSize({ width: 1280, height: 900 });
    const chartBox = await page.locator('.stats-chart-card').boundingBox();
    const listBox = await page.locator('.stats-list-card').boundingBox();
    assert.ok(listBox.x > chartBox.x + chartBox.width - 1, 'the list is beside the record');
    assert.deepEqual(await page.locator('.stats-fact').evaluateAll((els) => els.map((el) => el.innerText.replace(/\s+/g, ' '))), ['28 records', '12 artists', '9 genres']);
    await noSideScroll('Stats on a desktop');
    await shot(page, 'stats-desktop');

    // With nothing on the shelf there is no chart, just a plain line.
    await page.evaluate(() => localStorage.setItem('alexandria.records.v1', '[]'));
    await page.reload();
    assert.equal(await page.locator('.stats-chart').count(), 0);
    assert.equal(await page.locator('#stats-switch').isVisible(), false);
    assert.match(await page.locator('#stats-body').innerText(), /Nothing to count yet/);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

const TABS = ['Collection', 'Add', 'Random', 'Discography', 'Stats'];

// Forty records, enough for the A to Z and to scroll, and one on the wishlist.
const longCollection = (context) => context.addInitScript(() => {
  if (localStorage.getItem('alexandria.records.v1')) return;
  const saved = (id, artist, title) => ({ id, artist, title, year: 1970, genre: 'Rock', format: 'LP', notes: '', addedAt: '2024-01-01T00:00:00.000Z', updatedAt: '2024-01-01T00:00:00.000Z' });
  localStorage.setItem('alexandria.records.v1', JSON.stringify(Array.from({ length: 40 }, (_, i) => saved(`n${i}`, `${'ABCDEFGHJKLMNOPRSTWY'[i % 20]}rtist ${i}`, `Album ${i}`))));
  localStorage.setItem('alexandria.wishlist.v1', JSON.stringify([saved('w0', 'Portishead', 'Third')]));
});

test('on a phone the tabs sit at the bottom with their full names, and cover nothing', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 360, 412]) {
      const { context, page, errors } = await openApp(browser, { setup: longCollection, viewport: { width, height: 760 } });
      const box = (selector) => page.locator(selector).evaluate((el) => { const { top, bottom, left, right } = el.getBoundingClientRect(); return { top, bottom, left, right }; });
      const names = await page.locator('.tabs a').evaluateAll((links) => links.map((el) => ({ name: el.innerText.trim(), cut: el.scrollWidth > el.clientWidth, left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right })));
      assert.deepEqual(names.map((tab) => tab.name), TABS, `full names at ${width}px`);
      assert.ok(names.every((tab) => !tab.cut && tab.left >= 0 && tab.right <= width), `every name fits at ${width}px`);
      assert.equal((await box('.tabs')).bottom, 760, 'at the bottom edge');

      // The end of the page, the A to Z and the Undo message all stay clear of the tabs.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const tabs = await box('.tabs');
      assert.equal(tabs.bottom, 760, 'still at the bottom after scrolling');
      assert.ok((await box('#collection-list')).bottom <= tabs.top, `the last records clear the tabs at ${width}px`);
      await page.evaluate(() => window.scrollTo(0, 400));
      assert.ok((await box('#az-rail')).bottom <= tabs.top, `the letters clear the tabs at ${width}px`);
      await page.locator('#collection-list .tile').first().click();
      await page.click('#record-delete');
      await onCollection(page);
      await page.locator('#toast.show').waitFor();
      await page.waitForFunction(() => document.querySelector('#toast').getAnimations().length === 0);
      assert.ok((await box('#toast')).bottom <= tabs.top, `Undo clears the tabs at ${width}px`);
      await page.click('#toast .toast-action');
      assert.equal(await page.locator('#collection-list .tile').count(), 40, 'Undo can be tapped');

      for (const name of TABS) {
        await openTab(page, name.toLowerCase());
        assert.equal((await currentTab(page)).trim(), name);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `no sideways scroll on ${name} at ${width}px`);
        await shot(page, `tabs-${width}-${name.toLowerCase()}`);
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('on a wide screen the tabs stay in the header, on one row with the name', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [820, 1280]) {
      const { context, page } = await openApp(browser, { setup: longCollection, viewport: { width, height: 800 } });
      const [header, brand, tabs] = await Promise.all(['.app-header', '.brand', '.tabs'].map((s) => page.locator(s).boundingBox()));
      assert.ok(tabs.y >= header.y && tabs.y + tabs.height <= header.y + header.height, `inside the header at ${width}px`);
      assert.ok(tabs.x >= brand.x + brand.width && Math.abs(tabs.y + tabs.height / 2 - brand.y - brand.height / 2) < 2, `beside the name at ${width}px`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('titles in lists are the size of the text, and page titles keep clear of the header', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1100]) {
      const { context, page } = await openApp(browser, { setup: longCollection, viewport: { width, height: 844 } });
      const size = (selector) => page.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      await showAs(page, 'list');
      assert.equal(await size('#collection-list .record-title'), 16, `collection list at ${width}px`);
      await openTab(page, 'wishlist');
      assert.equal(await size('#collection-list .record-title'), 16, `wishlist at ${width}px`);
      await openTab(page, 'add');
      await page.fill('#search-form [name=q]', 'radiohead');
      await page.locator('#search-results .record-title').first().waitFor();
      assert.equal(await size('#search-results .record-title'), 16, `search results at ${width}px`);

      for (const view of ['add', 'random', 'discography', 'stats']) {
        await openTab(page, view);
        const gap = await page.evaluate((v) => document.querySelector(`#view-${v} .view-title`).getBoundingClientRect().top - document.querySelector('.app-header').getBoundingClientRect().bottom, view);
        assert.ok(gap >= 16, `${view}'s title is ${gap}px under the header at ${width}px`);
      }

      // A record's own page keeps its big title.
      await page.goto(`${PAGE_URL}#record/n0`);
      await page.locator('#record-title').waitFor();
      assert.ok(await size('#record-title') >= 27, `the record page's title at ${width}px`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

// ---------- Vinyl, CDs and cassettes ----------

// Aja on vinyl and CD, one more record, one more CD, a cassette, and a wish on vinyl and on CD.
const bothMedia = (() => {
  const saved = (id, artist, title, year, format, extra = {}) => ({ id, artist, title, year, format, notes: '', addedAt: '2026-01-01T00:00:00.000Z', genres: ['rock'], genresCheckedAt: '2099-01-01T00:00:00.000Z', ...extra });
  return {
    records: [
      saved('aja-lp', 'Steely Dan', 'Aja', 1977, 'LP'), saved('aja-cd', 'Steely Dan', 'Aja', 1977, 'CD'),
      saved('okc-lp', 'Radiohead', 'OK Computer', 1997, 'Double LP', { releaseGroupId: 'rg-okc', artistId: 'a-radiohead' }),
      saved('tape', 'Prince', '1999', 1982, 'Cassette'),
      saved('dummy-cd', 'Portishead', 'Dummy', 1994, 'Double CD', { releaseGroupId: 'rg-dummy', artistId: 'a-portishead', genres: ['trip hop'] }),
    ],
    wishlist: [saved('w-lp', 'Can', 'Tago Mago', 1971, 'LP'), saved('w-cd', 'Radiohead', 'OK Computer', 1997, 'CD', { releaseGroupId: 'rg-okc', artistId: 'a-radiohead' })],
  };
})();
// Puts a collection in the browser before the page first opens.
const withCollection = ({ records, wishlist = [] }) => (context) => context.addInitScript(([r, w]) => {
  if (localStorage.getItem('alexandria.records.v1')) return;
  localStorage.setItem('alexandria.records.v1', r);
  localStorage.setItem('alexandria.wishlist.v1', w);
}, [JSON.stringify(records), JSON.stringify(wishlist)]);

// Chooses a format: on the chips, or on the collection's shelves, which have See all and All shelves.
async function pickMedium(page, name) {
  if (await page.locator('#media-switch').isVisible()) {
    await page.locator('#media-switch').getByRole('button', { name: new RegExp(`^${name}( \\d+)?$`) }).click();
    return;
  }
  if (await page.locator('#all-shelves').isVisible()) await page.click('#all-shelves');
  if (name !== 'All') await page.locator(`.shelf[data-medium="${name.toLowerCase()}"] header button`).click();
}
// What the chips offer, with the one that's on in brackets, as a screen reader would tell them apart.
const switchShows = (page) => page.locator('#media-switch button:visible').evaluateAll((buttons) => buttons.map((b) => (b.getAttribute('aria-pressed') === 'true' ? `[${b.textContent}]` : b.textContent)).join(' '));

// The shelves on the Collection page: each one's heading, count and titles, in order.
const shelvesShow = (page) => page.locator('.shelf').evaluateAll((els) => els.map((el) => `${el.querySelector('h2').textContent} ${el.querySelector('header span').textContent}: ${[...el.querySelectorAll('.tile-title')].map((title) => title.textContent).join(', ')}`));

test('the collection has a shelf for each format, and the chips choose one everywhere else', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 844 }, setup: withCollection(bothMedia) });
    const tiles = () => page.locator('#collection-list .tile').evaluateAll((els) => els.map((el) => [...el.children].filter((part) => part.getAttribute('aria-hidden') !== 'true').map((part) => part.innerText).join(' / ')).sort());
    assert.ok(await page.locator('#media-switch').isHidden(), 'the shelves say it, so there are no chips here');
    assert.deepEqual(await shelvesShow(page), ['Vinyl 2: OK Computer, Aja', 'CDs 2: Dummy, Aja', 'Cassettes 1: 1999']);
    assert.deepEqual(await tiles(), ['1999 / Prince', 'Aja / Steely Dan', 'Aja / Steely Dan', 'Dummy / Portishead', 'OK Computer / Radiohead'], 'the shelf says what they are on');
    await shot(page, 'cd-01-all');

    // The sheet beside the search sorts every shelf. Covers or a list is for one format.
    await page.click('#sort-button');
    assert.ok(await page.locator('#view-field').isHidden());
    await page.click('#sort-dialog [data-sort=year]');
    await page.keyboard.press('Escape');
    assert.deepEqual(await shelvesShow(page), ['Vinyl 2: Aja, OK Computer', 'CDs 2: Aja, Dummy', 'Cassettes 1: 1999']);
    await sortBy(page, 'artist');

    // A search leaves the shelves with a match
    await page.fill('#filter-text', 'aja');
    assert.deepEqual(await shelvesShow(page), ['Vinyl 1: Aja', 'CDs 1: Aja']);
    await page.fill('#filter-text', '');

    // See all opens one, and All shelves goes back. The keyboard goes along.
    const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim());
    await page.getByRole('button', { name: 'See all Cassettes' }).click();
    assert.deepEqual(await tiles(), ['1999 / Prince']);
    assert.equal(await text(page, '#shelf-name'), 'Cassettes');
    assert.equal(await text(page, '#shelf-size'), '1');
    await page.click('#all-shelves');
    assert.equal(await focused(), 'See all Cassettes');
    assert.equal(await page.locator('.shelf').count(), 3);
    await page.getByRole('button', { name: 'See all CDs' }).click();
    assert.deepEqual(await tiles(), ['Aja / Steely Dan', 'Dummy / Portishead']);
    await showAs(page, 'list');
    assert.match(await text(page, '#collection-list'), /Dummy\nPortishead · 1994 · Double CD\nAja\nSteely Dan · 1977 · CD/);
    await showAs(page, 'grid');
    assert.deepEqual([await text(page, '#count-collection'), await text(page, '#count-wishlist')], ['2', '1']);

    await openTab(page, 'wishlist');
    assert.equal(await switchShows(page), 'All 2 Vinyl 1 [CD 1] Cassette 0');
    assert.match(await text(page, '#collection-list'), /^OK Computer\n[\s\S]*Radiohead · 1997\nGot it$/);
    await page.reload();
    assert.equal(await switchShows(page), 'All 2 Vinyl 1 [CD 1] Cassette 0', 'remembered on this device');

    // Got it keeps a wish on its own medium, while the album is owned on vinyl
    await page.getByRole('button', { name: 'Got it' }).click();
    await page.locator('#toast.show', { hasText: 'Added OK Computer' }).waitFor();
    assert.equal(await text(page, '#wishlist-empty-title'), 'No CDs on your wishlist yet');
    await page.locator('#toast .toast-action').click();

    // Random picks from what the switch shows, and drops a pick it leaves out
    await openTab(page, 'random');
    assert.equal(await text(page, '#spin-btn'), 'Pick a CD');
    for (let i = 0; i < 4; i++) {
      await page.click('#spin-btn');
      assert.match(await text(page, '.pick-meta'), /CD$/);
    }
    await pickMedium(page, 'Vinyl');
    assert.equal(await page.locator('.pick-title').count(), 0);
    assert.equal(await text(page, '#spin-btn'), 'Pick a record');
    await pickMedium(page, 'All');
    assert.equal(await text(page, '#spin-btn'), 'Pick an album');
    const picked = new Set();
    for (let i = 0; i < 12; i++) {
      await page.click('#spin-btn');
      picked.add(/CD$/.test(await text(page, '.pick-meta')));
    }
    assert.equal(picked.size, 2, 'CDs and the rest come up on All');

    // Stats counts what the switch shows
    await openTab(page, 'stats');
    assert.equal(await text(page, '.stats-split'), '2 records, 2 CDs and 1 cassette');
    assert.match(await page.locator('.chart-label').textContent(), /5albums/);
    assert.equal(await page.locator('.stats-row').first().getAttribute('aria-label'), 'Rock, 4 albums, 80 percent');
    await shot(page, 'cd-02-stats-all');
    await pickMedium(page, 'CD');
    assert.equal(await page.locator('.stats-split').count(), 0);
    assert.match(await page.locator('.chart-label').textContent(), /2CDs/);
    await shot(page, 'cd-03-stats-cd');
    await assertNoJunkText(page, 'Stats on CD');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('a search that finds nothing in the collection or the wishlist goes on to Add', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 320, height: 640 }, setup: withCollection({ records: bothMedia.records.filter((r) => r.title !== 'OK Computer'), wishlist: bothMedia.wishlist.slice(0, 1) }) });
    const found = page.locator('#find-to-add');
    const inAdd = () => page.locator('#search-form [name=q]').inputValue();
    await page.fill('#filter-text', 'dummy');
    assert.equal(await found.count(), 0, 'not when there is a match');
    await page.fill('#filter-text', ' ok comp ');
    assert.equal(await text(page, '.no-match p'), 'No albums match "ok comp".');
    assert.equal(await found.innerText(), 'Add album');
    await page.fill('#filter-text', '');
    await pickMedium(page, 'CD');
    await page.fill('#filter-text', ' ok comp ');
    assert.equal(await found.innerText(), 'Add CD');
    await shot(page, 'find-to-add');

    // On vinyl, Add searches vinyl, with no second tap
    await page.fill('#filter-text', '');
    await pickMedium(page, 'Vinyl');
    await page.fill('#filter-text', ' ok comp ');
    assert.equal(await found.innerText(), 'Add record');
    await found.click();
    await page.locator('#search-results .result', { hasText: 'OK Computer' }).first().waitFor();
    assert.equal(await inAdd(), 'ok comp');
    assert.equal(await switchShows(page), '[Vinyl] CD Cassette');
    await page.locator('#search-results .result', { hasText: 'OK Computer' }).first().getByRole('button', { name: 'Add' }).click();

    // Back shows it in the collection, under the same search
    await page.goBack();
    await page.locator('#collection-list .tile', { hasText: 'OK Computer' }).waitFor();
    assert.equal(await page.inputValue('#filter-text'), ' ok comp ');

    // A new search leaves none of the last one's results up. The wishlist has the button too.
    await page.click('.segmented a[href="#wishlist"]');
    await page.fill('#filter-text', '0 724352 775324');
    await found.click();
    await page.waitForFunction(() => /Kid A/.test(document.querySelector('#search-results').textContent));
    assert.doesNotMatch(await text(page, '#search-results'), /OK Computer/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, 'no sideways scroll');

    // A long search wraps
    await openTab(page, 'collection');
    await page.fill('#filter-text', 'x'.repeat(80));
    assert.ok(await found.isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, 'no sideways scroll for a long search');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('with one format, All shows its covers with no shelves or chips, and a wish for another brings the chips', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { setup: withCollection({ records: bothMedia.records.filter((r) => r.format.includes('LP')) }) });
    assert.equal(await page.locator('.shelf').count(), 0);
    assert.ok(await page.locator('#shelf-back').isHidden());
    assert.equal(await page.getAttribute('#filter-text', 'placeholder'), 'Search records');
    for (const tab of ['wishlist', 'random', 'stats']) {
      await openTab(page, tab);
      assert.ok(await page.locator('#media-switch').isHidden(), `nothing to choose on ${tab}`);
      await openTab(page, 'collection');
    }
    // Rows name the medium only once there are two kinds to tell apart, a wish for a CD included
    await showAs(page, 'list');
    assert.match(await text(page, '#collection-list'), /Aja\nSteely Dan · 1977 · LP/);
    await page.evaluate((wish) => {
      localStorage.setItem('alexandria.wishlist.v1', JSON.stringify([wish]));
      window.dispatchEvent(new Event('storage'));
    }, bothMedia.wishlist[1]);
    assert.match(await text(page, '#collection-list'), /Aja\nSteely Dan · 1977 · Vinyl · LP/);
    await showAs(page, 'grid');
    await openTab(page, 'stats');
    assert.equal(await switchShows(page), '[All 2] Vinyl 2 CD 0');
    assert.match(await page.locator('.chart-label').textContent(), /2records/);
    await openTab(page, 'random');
    assert.equal(await text(page, '#spin-btn'), 'Pick a record');
    await pickMedium(page, 'CD');
    await openTab(page, 'collection');
    assert.equal(await text(page, '#collection-empty-title'), 'No CDs yet');
    await page.click('#all-shelves');
    assert.equal(await page.locator('#collection-list .tile').count(), 2);
    await openTab(page, 'add');
    await pickMedium(page, 'Cassette');
    await openTab(page, 'collection');
    assert.equal(await text(page, '#collection-empty-title'), 'No cassettes yet');
    await page.click('#collection-empty-add');
    await page.locator('#add-heading', { hasText: 'Add a cassette' }).waitFor();
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('Add and Discography work on one medium, and going back to the collection returns to All', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls } = await openApp(browser, { setup: withCollection(bothMedia) });
    await openTab(page, 'add');
    assert.equal(await switchShows(page), '[Vinyl] CD Cassette', 'vinyl, when none was ever picked');
    assert.equal(await text(page, '#add-heading'), 'Add a record');
    await openTab(page, 'collection');
    assert.equal(await page.locator('.shelf').count(), 3, 'left alone, the shelves come back');

    // A search follows the switch, and what it finds is added as a CD
    await openTab(page, 'add');
    await page.fill('#search-form [name=q]', 'ok computer');
    await page.locator('#search-results .result').first().getByRole('button', { name: 'In collection' }).waitFor();
    await pickMedium(page, 'CD');
    assert.equal(await text(page, '#add-heading'), 'Add a CD');
    assert.deepEqual(await page.locator('#add-format option').allTextContents(), ['CD', 'Double CD', 'CD single', 'CD box set']);
    assert.ok(await page.locator('#small-records').isHidden());
    await page.selectOption('#add-format', 'Double CD');
    await page.locator('#search-results .result', { hasText: 'OK Computer' }).first().getByRole('button', { name: 'Add', exact: true }).click();
    await page.locator('#toast.show', { hasText: 'Added OK Computer' }).waitFor();
    assert.match(mbCalls.at(-1).searchParams.get('query'), /format:\(cd OR/);
    const okc = () => page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1')).filter((r) => r.artist === 'Radiohead').map((r) => r.format).sort());
    assert.deepEqual(await okc(), ['Double CD', 'Double LP'], 'the format chosen under Add as');
    await openTab(page, 'collection');
    assert.equal(await text(page, '#shelf-name'), 'CDs', 'a tap there changes the one choice');

    // Vinyl's barcode while adding CDs is offered as vinyl
    await openTab(page, 'add');
    await page.fill('#search-form [name=q]', '0 724352 775324');
    await page.press('#search-form [name=q]', 'Enter');
    await page.locator('#search-status', { hasText: 'MusicBrainz lists that barcode on vinyl. You can add it as vinyl.' }).waitFor();
    await page.getByRole('button', { name: 'Add as vinyl' }).click();
    await page.locator('#toast.show', { hasText: 'Added Kid A to your records' }).waitFor();

    // The discography is worked out for both at once, so switching asks for nothing
    await openTab(page, 'collection');
    await page.click('#all-shelves');
    await openTab(page, 'discography');
    assert.equal(await switchShows(page), 'Vinyl [CD] Cassette', 'the one picked last');
    await page.selectOption('#disco-artist', { label: 'Radiohead (1)' });
    await discoReady(page);
    assert.deepEqual(await page.locator('#disco-filters .toggle').evaluateAll((els) => els.slice(0, 2).map((el) => el.innerText.replace(/\n.*/, ''))), ['CD only', 'Studio albums'], 'no 45s on CD');
    assert.match(await text(page, '#disco-missing'), /^Pablo Honey\n1993 · Album\nWishlist/, 'out on CD');
    assert.match(await text(page, '#disco-missing'), /The Bends\n1995 · Album\nCD not confirmed\nConfirm/);
    assert.match(await text(page, '#disco-owned'), /OK Computer\n1997 · Album · You have: Double CD/);
    await shot(page, 'cd-04-discography');
    await page.locator('#disco-missing .result', { hasText: 'The Bends' }).getByRole('button', { name: 'Confirm' }).click();
    await page.locator('#toast.show', { hasText: 'Confirmed The Bends on CD' }).waitFor();
    await page.locator('#disco-missing .result', { hasText: 'Pablo Honey' }).getByRole('button', { name: 'Got it' }).click();
    await page.locator('#toast.show', { hasText: 'Added Pablo Honey' }).waitFor();
    const calls = mbCalls.length;
    await pickMedium(page, 'Vinyl');
    assert.match(await text(page, '#disco-missing'), /^Pablo Honey\n1993 · Album\nVinyl not confirmed/, 'still missing on vinyl');
    assert.match(await text(page, '#disco-owned'), /OK Computer\n1997 · Album · You have: Double LP[\s\S]*Kid A/);
    assert.doesNotMatch(await text(page, '#disco-missing'), /The Bends\n1995 · Album\nCD/);
    assert.equal(mbCalls.length, calls);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('a cassette can be found, scanned, wished for, opened and picked on Random', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls } = await openApp(browser, { viewport: { width: 390, height: 844 }, setup: withCollection({ records: bothMedia.records.slice(0, 2) }) });
    const cassettes = async (key) => (await savedList(page, key)).filter((r) => r.format === 'Cassette').map((r) => [r.artist, r.title, r.pressing && r.pressing.id]);

    // Its barcode says what it is, whatever you're adding
    await openTab(page, 'add');
    await page.fill('#search-form [name=q]', tuskCassette.barcode);
    await page.press('#search-form [name=q]', 'Enter');
    await page.locator('#search-status', { hasText: 'MusicBrainz lists that barcode on cassette. You can add it as a cassette.' }).waitFor();
    await page.getByRole('button', { name: 'Add as cassette' }).waitFor();

    // A search while adding cassettes looks for cassettes, and the wishlist keeps one
    await pickMedium(page, 'Cassette');
    assert.equal(await text(page, '#add-heading'), 'Add a cassette');
    assert.deepEqual(await page.locator('#add-format option').allTextContents(), ['Cassette', 'Double cassette', 'Cassette single']);
    await page.fill('#search-form [name=q]', 'tusk');
    await page.waitForFunction(() => /Fleetwood Mac/.test(document.querySelector('#search-results').textContent) && !document.querySelector('#search-status').textContent.includes('barcode'));
    assert.match(mbCalls.at(-1).searchParams.get('query'), /format:\(cassette\)/);
    await page.locator('#search-results .result').getByRole('button', { name: 'Wishlist' }).click();
    await page.locator('#toast.show').waitFor();
    assert.deepEqual(await cassettes('wishlist'), [['Fleetwood Mac', 'Tusk\u00a0(Cassette)', null]]);
    await openTab(page, 'collection');
    await openTab(page, 'wishlist');
    assert.equal(await switchShows(page), 'All 1 Vinyl 0 CD 0 [Cassette 1]');
    await page.getByRole('button', { name: 'Got it' }).click();
    await page.locator('#toast.show', { hasText: 'Added Tusk' }).waitFor();
    assert.equal((await cassettes('records')).length, 1);

    // It has a shelf of its own, and its page has a case and a tape. A tap goes round the three views.
    await openTab(page, 'collection');
    await page.click('#all-shelves');
    assert.deepEqual(await shelvesShow(page), ['Vinyl 1: Aja', 'CDs 1: Aja', 'Cassettes 1: Tusk']);
    await page.locator('.shelf[data-medium=cassette] .tile').click();
    await page.locator('.record-pressing h2', { hasText: 'Your edition' }).waitFor();
    const art = page.locator('#record-art');
    assert.equal(await page.locator('#record-art .tape-case').count(), 1);
    assert.match(await page.locator('#record-art .tape').textContent(), /Tusk/);
    const seen = [];
    for (let i = 0; i < 4; i++) {
      seen.push(await art.getAttribute('data-art'));
      assert.match(await art.getAttribute('aria-label'), /tape|case/);
      await art.click();
    }
    assert.equal(new Set(seen).size, 3);
    assert.equal(seen[3], seen[0]);
    await shot(page, 'tape-01-page');

    // The edition is chosen from the cassettes only, and there is no vinyl color
    await page.click('#record-edit');
    assert.equal(await text(page, '#edit-heading'), 'Edit cassette');
    assert.ok(await page.locator('#vinyl-choice').isHidden());
    await page.getByRole('button', { name: 'Which edition do I have?' }).click();
    await page.locator('.pressing-row').waitFor();
    assert.deepEqual(await page.locator('.pressing-when').allTextContents(), ['1979-10-12 · US'], 'only the cassette');
    await page.locator('.pressing-row').getByRole('button', { name: 'This one' }).click();
    await page.click('#edit-form button[value=save]');
    await page.locator('#toast.show', { hasText: 'Saved' }).waitFor();

    // Changing it to a CD swaps the art, and back
    for (const [format, part] of [['CD', '.cd'], ['Cassette', '.tape-case']]) {
      await page.click('#record-edit');
      await page.selectOption('#edit-form [name=format]', format);
      await page.click('#edit-form button[value=save]');
      await page.locator(`#record-art ${part}`).first().waitFor();
      assert.equal(await page.locator('#record-art .tape-case').count(), format === 'CD' ? 0 : 1);
    }

    await openTab(page, 'random');
    await pickMedium(page, 'Cassette');
    assert.equal(await text(page, '#spin-btn'), 'Pick a cassette');
    await page.click('#spin-btn');
    assert.equal(await text(page, '.pick-title'), 'Tusk');
    assert.equal(await page.locator('.big-disc[data-pick="now"]').getAttribute('data-medium'), 'cassette');
    assert.match(await page.locator('.big-disc[data-pick="now"] .tape').textContent(), /Tusk/);
    await shot(page, 'tape-02-random');
    await openTab(page, 'stats');
    await page.click('#stats-switch [data-by=artist]');
    assert.match(await page.locator('.chart-label').textContent(), /1cassette/);
    await assertNoJunkText(page, 'Stats on cassette');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('the menu and the sort sheet open, close and fit on a phone and on a computer', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    for (const [width, colorScheme] of [[320, 'light'], [1280, 'dark']]) {
      const { context, page, errors } = await openApp(browser, { viewport: { width, height: 700 }, colorScheme, setup: async (ctx) => {
        await fakeSyncService().install()(ctx);
        await withCollection(bothMedia)(ctx);
      } });
      for (const [button, sheet] of [['#menu-button', '#menu-dialog'], ['#sort-button', '#sort-dialog']]) {
        await page.click(button);
        await page.waitForFunction((q) => document.querySelector(q).getAnimations().every((a) => a.playState === 'finished'), sheet);
        const box = await page.locator(sheet).boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 700, `${sheet} fits at ${width}px`);
        const small = await page.locator(`${sheet} button:visible, ${sheet} a:visible`).evaluateAll((els) => els.filter((el) => el.offsetHeight < 40).map((el) => el.textContent));
        assert.deepEqual(small, [], 'big enough to tap');
        await shot(page, `sheet-${sheet.slice(1)}-${width}`);
        await page.keyboard.press('Escape');
        assert.ok(await page.locator(sheet).isHidden());
        assert.equal(await page.evaluate(() => `#${document.activeElement.id}`), button, 'the keyboard goes back to the button');
        // A tap outside closes it too
        await page.click(button);
        await page.mouse.click(10, 650 * (width < 640 ? 0.05 : 1));
        assert.ok(await page.locator(sheet).isHidden(), `a tap outside closes ${sheet}`);
      }
      // Going somewhere from the menu closes it
      await fromMenu(page, '#colors-btn');
      await page.locator('#view-colors').waitFor();
      assert.ok(await page.locator('#menu-dialog').isHidden());
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('a soundtrack that never came out on CD can be found and added as a CD', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, mbCalls } = await openApp(browser, { viewport: { width: 390, height: 844 } });
    await openTab(page, 'add');
    await page.fill('#search-form [name=q]', 'skylark ost');
    await page.locator('#search-status', { hasText: 'No vinyl records found' }).waitFor();
    await pickMedium(page, 'CD');
    const row = page.locator('#search-results .result');
    await row.waitFor();
    assert.match(await row.innerText(), /^Skylark: Original Soundtrack\nSome Composer · 2018 · Album \+ Soundtrack\nCD not confirmed\nConfirm\n(Wishlist\n)?Add$/);
    assert.equal(mbCalls.length, 2, 'one request for each search');
    await shot(page, 'cd-10-download-search');
    await row.getByRole('button', { name: 'Add', exact: true }).click();
    await page.locator('#toast.show', { hasText: 'Added Skylark: Original Soundtrack' }).waitFor();
    assert.match(await row.innerText(), /Album \+ Soundtrack\nIn collection$/, 'owning it on CD settles it');

    // Its page: the download's tracks, a plain silver disc, and no edition to choose
    const id = await page.evaluate(() => JSON.parse(localStorage.getItem('alexandria.records.v1'))[0].id);
    await page.goto(`${PAGE_URL}#record/${id}`);
    await recordReady(page);
    assert.deepEqual(await page.locator('.track-title').allTextContents(), ['Prologue', 'First Steps']);
    assert.equal(await text(page, '.tracks-from'), 'From the 2018 Worldwide release.');
    assert.equal(await text(page, '.pressing-why'), 'MusicBrainz lists no CDs of this album.');
    assert.equal(await page.locator('#record-change-pressing').count(), 0);
    await page.locator('#record-art .cd-front img.shown, #record-art .cd img.shown').first().waitFor();
    await page.waitForTimeout(2200);
    assert.equal(await page.locator('#record-art .has-photo').count(), 0);
    await shot(page, 'cd-11-download-page');

    await openTab(page, 'random');
    await page.click('#spin-btn');
    assert.equal(await text(page, '.pick-title'), 'Skylark: Original Soundtrack');

    // In the discography, a soundtrack is under Other, on CD or not
    await openTab(page, 'discography');
    await page.selectOption('#disco-artist', { label: 'Some Composer (1)' });
    await discoReady(page);
    await page.locator('#disco-filters .toggle', { hasText: 'Other' }).click();
    assert.match(await text(page, '#disco-owned'), /Skylark: Original Soundtrack\n2018 · Album \+ Soundtrack · You have: CD/);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('the name and the menu button share one row at every width, and the tabs join them on a computer', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page } = await openApp(browser, { setup: async (ctx) => {
      await fakeSyncService().install()(ctx);
      await withCollection(bothMedia)(ctx);
    } });
    // The wide heading font isn't loaded here, so a stand-in as wide as it checks the room.
    await page.addStyleTag({ content: '.brand { font-family: "DejaVu Sans", Verdana, sans-serif; font-weight: 700; }' });
    for (const width of [320, 360, 412, 761, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const boxes = await page.evaluate(() => ['.brand', '.tabs', '#menu-button'].filter((q) => getComputedStyle(document.querySelector(q)).position !== 'fixed').map((q) => {
        const { left, right, top, bottom } = document.querySelector(q).getBoundingClientRect();
        return { q, left, right, middle: (top + bottom) / 2 };
      }));
      assert.equal(boxes.length, width > 760 ? 3 : 2);
      boxes.slice(1).forEach((box, i) => assert.ok(box.left >= boxes[i].right, `${box.q} runs into ${boxes[i].q} at ${width}px`));
      assert.ok(boxes.every((box) => Math.abs(box.middle - boxes[0].middle) < 2), `one row at ${width}px`);
      assert.ok(boxes[0].left >= 0 && boxes.at(-1).right <= width, `inside the screen at ${width}px`);
      await openTab(page, 'wishlist');
      const chips = await page.locator('#media-switch').evaluate((el) => ({ right: el.lastElementChild.getBoundingClientRect().right, end: document.documentElement.clientWidth, spare: el.scrollWidth - el.clientWidth }));
      assert.ok(chips.right <= chips.end && chips.spare <= 0, `the chips fit at ${width}px`);
      const small = await page.locator('#media-switch button').evaluateAll((buttons) => buttons.filter((b) => b.offsetHeight < 36 || b.offsetWidth < 30).length);
      assert.equal(small, 0, `big enough to tap at ${width}px`);
    }
    await context.close();
  } finally {
    await browser.close();
  }
});

test('a CD\'s page and edit dialog talk about its edition, and have no vinyl color', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const record = { ...bothMedia.records[2], id: 'okc-cd', format: 'CD' };
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 844 }, setup: withCollection({ records: [bothMedia.records[2], record] }) });
    await pickMedium(page, 'CD');
    await editFromList(page, page.locator('#collection-list .tile'));
    assert.equal(await text(page, '#edit-heading'), 'Edit CD');
    assert.ok(await page.locator('#vinyl-choice').isHidden() && await page.locator('#edit-disc').isHidden());
    await page.getByRole('button', { name: 'Which edition do I have?' }).click();
    await page.locator('.pressing-row').waitFor();
    assert.deepEqual(await page.locator('.pressing-when').allTextContents(), ['1997-05-21 · GB'], 'only the CD');
    await page.locator('.pressing-row').getByRole('button', { name: 'This one' }).click();
    assert.match(await text(page, '#edit-pressing-summary'), /1997 · GB · Parlophone CDNODATA 02/);
    await shot(page, 'cd-05-edit');

    // Changing the format to vinyl brings the vinyl choices, with no pressing chosen, and back
    await page.selectOption('#edit-form [name=format]', 'EP');
    assert.ok(await page.locator('#vinyl-choice').isVisible());
    assert.match(await text(page, '#edit-pressing-summary'), /Pressing not chosen/);
    await page.click('#edit-form button[value=save]');
    await page.locator('#toast.show', { hasText: '"OK Computer" is already in your collection on vinyl.' }).waitFor();

    await page.click('#record-edit');
    await page.getByRole('button', { name: 'Which edition do I have?' }).click();
    await page.locator('.pressing-row').getByRole('button', { name: 'This one' }).click();
    await page.click('#edit-form button[value=save]');
    await page.locator('#toast.show', { hasText: 'Saved' }).waitFor();
    await page.locator('.record-pressing h2', { hasText: 'Your edition' }).waitFor();
    assert.equal(await page.locator('.record-pressing dt', { hasText: 'Vinyl' }).count(), 0);
    await backToList(page);
    assert.equal(await text(page, '#shelf-name'), 'CDs');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

const boxOf = (page, selector) => page.locator(`${selector}:visible`).first().evaluate((el) => {
  const { left, right, top, bottom, width } = el.getBoundingClientRect();
  return { left, right, top, bottom, width };
});
const oneCd = { records: [{ ...bothMedia.records[2], id: 'okc-cd', format: 'CD' }] };

test('a CD on Random opens its small case in place, clear of the buttons, and its disc fills the screen', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 360, height: 780 }, setup: withCollection(oneCd) });
    for (const width of [360, 320, 1280]) {
      await page.setViewportSize({ width, height: 780 });
      await page.goto(`${PAGE_URL}#random`);
      await page.reload();
      await page.waitForFunction(() => document.querySelectorAll('.big-disc').length === 2);
      await page.evaluate(() => {
        document.querySelector('#spin-btn').click();
        window.opening = document.querySelector('#pick-cover [data-pick="now"]').getAnimations({ subtree: true }).filter((animation) => !(animation instanceof CSSTransition));
        for (const animation of window.opening) animation.pause();
      });
      let widest = 0;
      const [slot, button] = [await boxOf(page, '#pick-cover'), await boxOf(page, '#spin-btn')];
      for (let ms = 600; ms <= 2100; ms += 100) {
        await page.evaluate((time) => window.opening.forEach((animation) => { animation.currentTime = time; }), ms);
        const [lid, tray] = [await boxOf(page, `${PICKED} .cd-face`), await boxOf(page, `${PICKED} .cd-tray`)];
        if (ms >= 800) assert.ok(lid.left >= slot.left - 6, `the lid stays in its place ${ms} ms in at ${width}px`);
        assert.ok(tray.left < slot.left + 130 && button.left > slot.right, 'and off the buttons');
        widest = Math.max(widest, tray.width - lid.width);
      }
      assert.ok(widest > slot.width * 0.6, `the lid opens, by ${Math.round(widest)}px`);
      // Slowly enough to see: the disc is still coming out after the big one has landed, and is gone before the lid shuts
      const small = (time) => page.evaluate((at) => {
        window.opening.forEach((animation) => { animation.currentTime = at; });
        const style = getComputedStyle(document.querySelector('#pick-cover [data-pick="now"] .pick-inside'));
        return { down: new DOMMatrix(style.transform).f, seen: Number(style.opacity) };
      }, time);
      const [landed, late] = [await small(1350), await small(1700)];
      assert.ok(landed.down > 10 && landed.seen === 1, JSON.stringify(landed));
      assert.equal(late.seen, 0);
    }
    // Made a record from its page, the pick gets a sleeve when you come back
    await page.waitForTimeout(100);
    await page.reload();
    await page.click('#spin-btn');
    assert.equal(await page.locator(`${PICKED} .cd-tray`).count(), 1);
    await shot(page, 'cd-06-random');
    await page.click('#random-details');
    await page.click('#record-edit');
    await page.selectOption('#edit-form [name=format]', 'LP');
    await page.click('#edit-form button[value=save]');
    await page.locator('.record-pressing h2', { hasText: 'Your pressing' }).waitFor();
    assert.equal(await page.locator('#record-art .cd').count(), 0);
    await page.goBack();
    await page.locator(`${PICKED} .pick-sleeve`).waitFor();
    assert.equal(await page.locator(`${PICKED} .cd-tray`).count(), 0);
    assert.equal(await text(page, '.pick-title'), 'OK Computer');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

// ---------- Swiping on Random ----------

const shelfOf = (...titles) => ({
  records: titles.map((title, i) => ({
    id: `s${i}`, artist: `Artist ${i}`, title, year: 1990 + i, format: title.startsWith('CD') ? 'CD' : 'LP', notes: '',
    addedAt: new Date(2024, 0, i + 1).toISOString(), updatedAt: new Date(2024, 0, i + 1).toISOString(),
  })),
});
const picked = (page) => page.evaluate(() => (document.querySelector('.pick-title') || {}).textContent || null);
// Settled: one record showing, and the next one drawn and waiting, or with 1 none, when there's no other.
const atRest = (page, discs = 2) => page.waitForFunction((n) => {
  const all = [...document.querySelectorAll('.big-disc')];
  const count = (pick) => all.filter((disc) => disc.dataset.pick === pick).length;
  return count('now') === 1 && count('next') === n - 1 && !count('old') && all.filter((disc) => disc.classList.contains('waiting')).length === all.length - 1
    && !document.querySelector('.pick-area.dragging') && document.querySelector('.big-disc[data-pick="now"]').getAnimations().length === 0;
}, discs);
const discX = (page, which = '[data-pick="now"]') => page.locator(`.big-disc${which}`).evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).e);
// A finger on the screen: moves it through `points`, `every` ms apart, and lifts it after `rest` ms.
async function finger(page) {
  const session = await page.context().newCDPSession(page);
  const send = (type, points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  return {
    down: (x, y) => send('touchStart', [{ x, y }]),
    async move(from, to, { steps = 10, every = 16 } = {}) {
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', [{ x: from[0] + ((to[0] - from[0]) * i) / steps, y: from[1] + ((to[1] - from[1]) * i) / steps }]);
        await page.waitForTimeout(every);
      }
    },
    second: (...points) => send('touchStart', points.map(([x, y], id) => ({ x, y, id }))),
    up: () => send('touchEnd', []),
    async swipe(from, to, { rest = 0, ...how } = {}) {
      await send('touchStart', [{ x: from[0], y: from[1] }]);
      await this.move(from, to, how);
      if (rest) await page.waitForTimeout(rest);
      await send('touchEnd', []);
    },
  };
}
const TOUCH_PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
async function openRandom(browser, shelf, options = TOUCH_PHONE) {
  const app = await openApp(browser, { ...options, setup: withCollection(shelf) });
  await openTab(app.page, 'random');
  await atRest(app.page, shelf.records.length ? 2 : 1);
  return app;
}

test('on Random a swipe left picks another, a short drag rolls back, and a flick is enough', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openRandom(browser, shelfOf('One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'));
    const touch = await finger(page);
    await page.click('#spin-btn');
    await atRest(page);
    let last = await picked(page);
    const buttons = await page.evaluate(() => ['.pick-box', '#spin-btn', '#random-details'].map((q) => document.querySelector(q).getBoundingClientRect().toJSON()));

    // The record follows the finger, with the next one coming in behind it, before anything is picked
    for (const y of [600, 640]) {
      const from = [275, y];
      await touch.down(...from);
      await touch.move(from, [from[0] - 130, y + 4]);
      await page.waitForTimeout(100);
      const x = await discX(page);
      assert.ok(x < -110 && x >= -130, `the record is ${x}px along`);
      const next = page.locator('.big-disc[data-pick="next"]');
      const box = await next.boundingBox();
      assert.ok(box.x < 390 - 100, 'the next one shows at the other side');
      assert.equal(await picked(page), last, 'nothing is picked yet');
      await touch.up();
      await page.waitForFunction((was) => document.querySelector('.pick-title').textContent !== was, last);
      last = await picked(page);
      await atRest(page);
      assert.equal(await discX(page), 0);
      assert.equal(await text(page, `${WORDS} .big-title`), last, 'the record says what was picked');
    }

    // Let go early, slowly: it rolls back, and the same record stays next
    const nextTitle = () => page.locator('.big-words[data-pick="next"] .big-title').textContent();
    const waiting = await nextTitle();
    await touch.swipe([250, 600], [190, 600], { rest: 120 });
    await atRest(page);
    assert.equal(await picked(page), last);
    assert.equal(await nextTitle(), waiting);

    // As short, but quick
    await touch.swipe([250, 600], [180, 600], { steps: 4, every: 8 });
    await page.waitForFunction((title) => document.querySelector('.pick-title').textContent === title, waiting);
    await atRest(page);

    // Up and down belongs to the page, and so do the screen's edges
    last = await picked(page);
    await touch.swipe([200, 700], [215, 450]);
    await touch.swipe([10, 600], [200, 600]);
    await touch.swipe([380, 600], [150, 600]);
    await page.waitForTimeout(150);
    assert.equal(await picked(page), last);
    assert.equal(await discX(page), 0);
    // The box isn't part of it
    await touch.swipe([300, 215], [100, 215]);
    await page.waitForTimeout(150);
    assert.equal(await picked(page), last);

    // A second finger is a pinch: it lets go of the record
    await touch.down(250, 600);
    await touch.move([250, 600], [150, 600]);
    await touch.second([150, 600], [300, 500]);
    await touch.up();
    await atRest(page);
    assert.equal(await picked(page), last);

    // Many quick swipes, each before the last one has landed
    const seen = [last];
    for (let i = 0; i < 6; i++) {
      await touch.swipe([300, 600], [160, 600], { steps: 3, every: 10 });
      seen.push(await picked(page));
      assert.ok(await page.locator('.big-disc').count() <= 3, 'nothing stacks up');
    }
    await atRest(page);
    for (let i = 1; i < seen.length; i++) assert.ok(!seen.slice(Math.max(0, i - 5), i).includes(seen[i]), `no repeats: ${seen}`);
    assert.equal(await text(page, `${WORDS} .big-title`), await picked(page));
    assert.equal(await page.locator('.pick-art').count(), 3, 'the pick, the next one and the one before');
    assert.deepEqual(await page.evaluate(() => ['.pick-box', '#spin-btn', '#random-details'].map((q) => document.querySelector(q).getBoundingClientRect().toJSON())), buttons, 'the box and its buttons never moved');
    assert.equal(await page.evaluate(() => location.hash), '#random', 'and none of it was a tap');
    await shot(page, '05c-random-swiped');

    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('on a short screen, dragging up on Random\'s record scrolls the page', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openRandom(browser, shelfOf('One', 'Two', 'Three'), { ...TOUCH_PHONE, viewport: { width: 568, height: 320 } });
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 100));
    await page.evaluate(() => document.querySelector('#pick-area').scrollIntoView());
    const before = await page.evaluate(() => scrollY);
    const touch = await finger(page);
    await touch.swipe([280, 180], [290, 250], { steps: 14 });
    await page.waitForFunction((y) => scrollY < y - 30, before);
    assert.equal(await picked(page), null, 'and picks nothing');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('on a PC you can drag Random\'s record, or press the arrow keys', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openRandom(browser, shelfOf('One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'), { viewport: { width: 1280, height: 860 } });
    const cursor = () => page.locator('#pick-area').evaluate((el) => getComputedStyle(el).cursor);
    assert.equal(await cursor(), 'grab');
    const pull = async (from, to) => {
      await page.mouse.move(from, 700);
      await page.mouse.down();
      await page.mouse.move((from + to) / 2, 702, { steps: 5 });
      await page.mouse.move(to, 704, { steps: 5 });
      await page.waitForTimeout(120);
    };
    await pull(800, 500);
    assert.equal(await cursor(), 'grabbing');
    assert.ok(await discX(page) < -250);
    assert.equal(await picked(page), null);
    await page.mouse.up();
    await atRest(page);
    let last = await picked(page);
    assert.ok(last, 'the first pick');
    // Let go over the button, it's a drag and not a click
    await pull(700, 760);
    await page.locator('#spin-btn').hover();
    await page.mouse.move(705, 220);
    await page.mouse.up();
    await atRest(page);
    assert.equal(await picked(page), last, 'a short drag rolls back');

    // Left picks another, and right goes back. Then left is the one you came from.
    const picks = [last];
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowLeft']) {
      await page.locator('#spin-btn').focus();
      await page.keyboard.press(key);
      const now = await picked(page);
      assert.notEqual(now, last, key);
      last = now;
      picks.push(now);
      // It rolls the way the key points
      await page.waitForTimeout(500);
      const x = await discX(page, '[data-pick="old"]');
      assert.ok(key === 'ArrowLeft' ? x < 0 : x > 0, `${key} rolls to ${x}`);
      await atRest(page);
    }
    assert.equal(picks[2], picks[0]);
    assert.equal(picks[3], picks[1]);
    // The menus keep their own keys, and so does every other page
    await page.locator('#random-artist').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await picked(page), last);
    await openTab(page, 'collection');
    await page.keyboard.press('ArrowRight');
    await openTab(page, 'random');
    assert.equal(await picked(page), last);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('Random\'s next record is chosen again when the filters, the switch or that record change', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openRandom(browser, shelfOf('One', 'Two', 'CD Three', 'CD Four'));
    const touch = await finger(page);
    const next = () => page.locator('.big-words[data-pick="next"] .big-title').textContent();
    // Each filter's record is the one that comes in, and only the last one counts as picked
    for (const i of [0, 1, 2, 3]) {
      await page.selectOption('#random-artist', { label: `Artist ${i}` });
      await page.waitForFunction((title) => (document.querySelector('.big-words[data-pick="next"] .big-title') || {}).textContent === title, ['One', 'Two', 'CD Three', 'CD Four'][i]);
      assert.equal(await picked(page), null);
    }
    await touch.swipe([300, 600], [120, 600]);
    await atRest(page, 1);
    assert.equal(await picked(page), 'CD Four');

    // The only one that matches: it gives a little, says why, and stays
    await touch.down(300, 600);
    await touch.move([300, 600], [80, 600]);
    await page.waitForTimeout(80);
    const x = await discX(page);
    assert.ok(x < -10 && x > -50, `it gives ${x}px`);
    await touch.up();
    await page.locator('#random-status', { hasText: "That's the only CD that matches." }).waitFor();
    await atRest(page, 1);
    assert.equal(await picked(page), 'CD Four');
    assert.equal(await discX(page), 0);
    await page.click('#spin-btn');
    await atRest(page, 1);
    assert.equal(await picked(page), 'CD Four');

    // CD to vinyl and back, with the switch
    await page.selectOption('#random-artist', '');
    assert.equal(await page.locator('#random-status').isHidden(), true);
    await pickMedium(page, 'CD');
    await atRest(page);
    assert.equal(await next(), 'CD Three');
    await touch.swipe([300, 600], [120, 600]);
    await atRest(page);
    assert.equal(await picked(page), 'CD Three');
    assert.equal(await page.locator('.big-disc[data-pick="now"]').getAttribute('data-medium'), 'cd');
    await pickMedium(page, 'Vinyl');
    await atRest(page);
    assert.equal(await picked(page), null, 'the switch leaves the pick out');
    await touch.swipe([290, 600], [100, 600]);
    await atRest(page);
    assert.equal(await page.locator('.big-disc[data-pick="now"]').getAttribute('data-medium'), 'vinyl');
    await pickMedium(page, 'All');
    await atRest(page);
    const vinyl = await picked(page);
    await page.selectOption('#random-artist', { label: 'Artist 2' });
    await touch.swipe([290, 600], [100, 600]);
    await atRest(page, 1);
    assert.match(await picked(page), /^CD/, `from ${vinyl} to a CD`);
    assert.equal(await page.locator(`${PICKED} .cd-tray`).count(), 1);

    // The next record deleted on another tab while a finger holds it: nothing is picked
    await page.selectOption('#random-artist', '');
    await pickMedium(page, 'CD');
    await atRest(page);
    const [last, gone] = [await picked(page), await next()];
    await touch.down(300, 600);
    await touch.move([300, 600], [150, 600]);
    await page.evaluate((title) => {
      const left = JSON.parse(localStorage.getItem('alexandria.records.v1')).filter((r) => !r.title.startsWith(title));
      localStorage.setItem('alexandria.records.v1', JSON.stringify(left));
      window.dispatchEvent(new StorageEvent('storage', { key: 'alexandria.records.v1' }));
    }, gone);
    await touch.up();
    await atRest(page, 1);
    assert.equal(await picked(page), last);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('swiping right on Random goes back through the last three, and left comes forward again', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openRandom(browser, shelfOf('One', 'Two', 'Three', 'Four', 'Five', 'Six', 'CD Seven', 'CD Eight'));
    const touch = await finger(page);
    const left = () => touch.swipe([300, 600], [120, 600]);
    const right = () => touch.swipe([90, 600], [270, 600]);
    // Both sides are drawn and waiting, or only the ones named.
    const drawn = (...sides) => page.waitForFunction((want) => ['next', 'back'].every((side) => document.querySelectorAll(`.big-disc.waiting[data-pick="${side}"]`).length === Number(want.includes(side))), sides);
    const go = async (swipe, discs = 2) => {
      await swipe();
      await atRest(page, discs);
      assert.equal(await text(page, `${WORDS} .big-title`), await picked(page));
      return picked(page);
    };
    // Nothing before the first pick, or before the blank page: it gives a little and rolls back
    const nothingBack = async () => {
      const last = await picked(page);
      await drawn('next');
      await touch.down(90, 600);
      await touch.move([90, 600], [300, 600]);
      await page.waitForTimeout(80);
      const x = await discX(page);
      assert.ok(x > 10 && x < 50, `it gives ${x}px`);
      await touch.up();
      await atRest(page);
      assert.equal(await discX(page), 0);
      assert.equal(await picked(page), last);
      assert.equal(await page.locator('#random-status').isHidden(), true);
    };
    await nothingBack();
    const picks = [await go(left)];
    await nothingBack();
    for (let i = 0; i < 4; i++) picks.push(await go(left));

    // One drag can show both sides: the one before on the left, then the next one on the right
    await drawn('next', 'back');
    const coming = (side) => page.locator(`.big-disc[data-pick="${side}"]:not(.waiting)`).count();
    await touch.down(195, 600);
    await touch.move([195, 600], [320, 600]);
    await page.waitForTimeout(80);
    assert.deepEqual([await coming('back'), await coming('next')], [1, 0]);
    await touch.move([320, 600], [70, 600]);
    await page.waitForTimeout(80);
    assert.deepEqual([await coming('back'), await coming('next')], [0, 1]);
    await touch.move([70, 600], [190, 600]);
    await page.waitForTimeout(120);
    await touch.up();
    await atRest(page);
    assert.equal(await picked(page), picks[4]);

    // Three back and no more, and the same three forward, then a new one
    for (const i of [3, 2, 1]) assert.equal(await go(right), picks[i]);
    await nothingBack();
    for (const i of [2, 3, 4]) assert.equal(await go(left), picks[i]);
    picks.push(await go(left));
    assert.ok(!picks.slice(0, 5).includes(picks[5]), `a new one: ${picks}`);

    // Quick swipes, each before the last one has landed
    for (const [swipe, i] of [[right, 4], [right, 3], [left, 4], [right, 3]]) {
      await swipe();
      assert.equal(await picked(page), picks[i]);
    }
    await atRest(page);

    // The button picks a new one from there, and the ones ahead are gone
    const last = await go(() => page.click('#spin-btn'));
    assert.ok(!picks.slice(1).includes(last), `${last} is new after ${picks}`);
    assert.equal(await go(right), picks[3]);
    assert.equal(await go(left), last);

    // Changing a filter does the same
    await go(right);
    const only = picks[3] === 'CD Seven' ? 'CD Eight' : 'CD Seven';
    await page.selectOption('#random-artist', { label: only === 'CD Seven' ? 'Artist 6' : 'Artist 7' });
    assert.equal(await go(left, 1), only);
    assert.equal(await go(right), picks[3], 'the filters only choose new ones');

    // Reloading the app forgets them
    await page.reload();
    await atRest(page);
    await go(left);
    await nothingBack();
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('going back on Random passes over records that are deleted or that the switch leaves out', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openRandom(browser, shelfOf('One', 'CD Two', 'Three', 'Four', 'Five'));
    // Picks these in order, with the artist filter
    for (const i of [0, 1, 2, 3]) {
      await page.selectOption('#random-artist', { label: `Artist ${i}` });
      await page.click('#spin-btn');
      await atRest(page, 1);
    }
    await page.selectOption('#random-artist', '');
    await atRest(page);
    const go = async (key, discs = 2) => {
      await page.locator('#spin-btn').focus();
      await page.keyboard.press(key);
      await atRest(page, discs);
      return picked(page);
    };
    assert.equal(await go('ArrowRight'), 'Three');
    assert.equal(await go('ArrowLeft'), 'Four');
    await page.evaluate(() => {
      const kept = JSON.parse(localStorage.getItem('alexandria.records.v1')).filter((r) => r.title !== 'Three');
      localStorage.setItem('alexandria.records.v1', JSON.stringify(kept));
      window.dispatchEvent(new StorageEvent('storage', { key: 'alexandria.records.v1' }));
    });
    await page.waitForFunction(() => document.querySelector('.big-words[data-pick="back"] .big-title')?.textContent === 'CD Two');
    assert.equal(await go('ArrowRight'), 'CD Two');
    assert.equal(await page.locator(`${PICKED} .cd-tray`).count(), 1);
    assert.equal(await go('ArrowLeft'), 'Four');
    await pickMedium(page, 'Vinyl');
    await atRest(page);
    assert.equal(await go('ArrowRight'), 'One');
    assert.equal(await go('ArrowLeft'), 'Four');
    // The switch can hide the pick itself. Right then brings back the last one it still shows.
    await pickMedium(page, 'CD');
    await atRest(page);
    assert.equal(await picked(page), null);
    assert.equal(await go('ArrowRight', 1), 'CD Two');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('the notes on Random\'s record show whole, with no slanted letter cut off at the end', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const shelf = { records: shelfOf('One').records.map((record) => ({ ...record, notes: 'Half off' })) };
    const { context, page, errors } = await openRandom(browser, shelf, { ...TOUCH_PHONE, deviceScaleFactor: 3, reducedMotion: 'reduce' });
    await page.click('#spin-btn');
    await atRest(page, 1);
    // The app's font isn't loaded here, so a stand-in that leans as far.
    await page.addStyleTag({ content: '.big-notes { font-family: "DejaVu Sans", sans-serif; }' });
    const notes = page.locator(`${WORDS} .big-notes`);
    assert.equal(await notes.textContent(), 'Half off');
    const { x, y, width, height } = await notes.boundingBox();
    const clip = { x: x - 10, y, width: width + 20, height };
    const before = await page.screenshot({ clip });
    await notes.evaluate((el) => { el.style.overflow = 'visible'; });
    assert.ok(before.equals(await page.screenshot({ clip })), 'letting the letters out of their box shows no more of them');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('on Random a cassette drops into the player, which stays put from one cassette to the next', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const tapes = shelfOf('One', 'Two', 'Three');
    for (const record of tapes.records) record.format = 'Cassette';
    const { context, page, errors } = await openRandom(browser, tapes);
    const touch = await finger(page);
    // How far the player is to the side, how far the tape is above its place, in tapes, and whether it plays.
    const state = (which = 'now') => page.evaluate((pick) => {
      const box = (q) => document.querySelector(q).getBoundingClientRect();
      const [front, tape] = [box('.player.front'), box(`.big-disc[data-pick="${pick}"] .tape`)];
      return {
        aside: Math.round(front.left + front.width / 2 - document.documentElement.clientWidth / 2),
        above: (front.top + front.height * 0.4207 - (tape.top + tape.height / 2)) / tape.height,
        playing: document.querySelector('#pick-area').classList.contains('playing'),
      };
    }, which);
    const inside = async (message) => {
      const { aside, above, playing } = await state();
      assert.ok(aside === 0 && Math.abs(above) < 0.02 && playing, `${message}: ${JSON.stringify({ aside, above, playing })}`);
    };
    assert.deepEqual([(await state()).aside, (await state()).playing], [0, false], 'before a pick the player is there and still');

    // The new tape waits above the player, then falls in, and only then does it play
    await page.click('#spin-btn');
    await page.waitForTimeout(200);
    const coming = await state();
    assert.ok(coming.above > 1 && coming.aside === 0 && !coming.playing, JSON.stringify(coming));
    await atRest(page);
    await inside('in the player');
    await shot(page, 'tape-03-player');

    // Under a finger the tape comes up out of it, and goes back in when let go too soon
    await touch.down(300, 600);
    await touch.move([300, 600], [230, 600]);
    await page.waitForTimeout(80);
    const pulled = await state();
    assert.ok(pulled.above > 0.2 && pulled.aside === 0 && !pulled.playing, JSON.stringify(pulled));
    await touch.move([230, 600], [285, 600]);
    await page.waitForTimeout(120);
    await touch.up();
    await atRest(page);
    await inside('back in');

    // A swipe picks another, and a second one right after it starts from the tape in its place
    const first = await picked(page);
    await touch.swipe([300, 600], [120, 600]);
    await touch.swipe([300, 600], [120, 600]);
    await atRest(page);
    assert.notEqual(await picked(page), first);
    await inside('after two quick swipes');
    assert.deepEqual(errors, []);
    await context.close();

    // Between a record and a cassette, the player comes and goes with its tape
    const mixed = shelfOf('Record', 'Tape');
    mixed.records[1].format = 'Cassette';
    const both = await openRandom(browser, mixed);
    await pickUntil(both.page, 'Record');
    await atRest(both.page);
    assert.ok(await both.page.locator('.player.front').isHidden(), 'no player for a record');
    for (const [title, sideways] of [['Tape', 1], ['Record', -1]]) {
      await both.page.click('#spin-btn');
      await both.page.waitForTimeout(350);
      const x = await both.page.locator('.player.front').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).e);
      assert.ok(Math.sign(x) === sideways, `${title}: the player is at ${x}`);
      await atRest(both.page);
      assert.equal(await picked(both.page), title);
      assert.equal(await both.page.locator('.player.front').isVisible(), title === 'Tape');
    }
    assert.deepEqual(both.errors, []);
    await both.context.close();

    // With reduced motion it's just there
    const calm = await openRandom(browser, tapes, { ...TOUCH_PHONE, reducedMotion: 'reduce' });
    await calm.page.click('#spin-btn');
    await atRest(calm.page);
    assert.ok(await calm.page.locator('.player.front').isVisible());
    assert.equal(await calm.page.locator('.big-disc[data-pick="now"] .tape').evaluate((el) => getComputedStyle(el).transform), 'none');
    assert.deepEqual(calm.errors, []);
    await calm.context.close();
  } finally {
    await browser.close();
  }
});

test('on Random a needle comes down on a record, clear of its words, and there is none for a CD or a cassette', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const shelf = shelfOf('A Rather Long Title That Goes On and On for Lines', 'CD Two', 'Tape');
    shelf.records[2].format = 'Cassette';
    const [title] = shelf.records.map((record) => record.title);
    const { context, page, errors } = await openRandom(browser, shelf, { ...TOUCH_PHONE, viewport: { width: 390, height: 844 } });
    const needle = () => page.evaluate(() => {
      const box = (q) => document.querySelector(q).getBoundingClientRect();
      const [head, area] = [box('.needle-head'), box('#pick-area')];
      const [x, y] = [head.left + head.width / 2 - area.left - area.width / 2, area.bottom - head.bottom];
      return { seen: getComputedStyle(document.querySelector('.needle')).opacity === '1', from: Math.hypot(x, y) / area.height, left: head.left, right: head.right, screen: area.right };
    });
    const settled = () => page.waitForFunction(() => !document.querySelector('.needle').getAnimations({ subtree: true }).length);
    for (const [width, height] of [[390, 844], [320, 568], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(250);
      await pickUntil(page, title);
      await atRest(page);
      await settled();
      const down = await needle();
      assert.ok(down.seen && down.from > 0.35 && down.from < 0.95 && down.right < down.screen, `${width}px: ${JSON.stringify(down)}`);
      const words = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.big-words[data-pick="now"] p')].map((p) => p.getBoundingClientRect().right)));
      assert.ok(words <= down.left, `${width}px: the words end at ${words}, the needle is at ${down.left}`);
      if (width === 390) await shot(page, 'needle-01');
      // It's lifted aside while another comes in
      await page.click('#spin-btn');
      assert.equal(await page.evaluate(() => document.querySelector('#pick-area').classList.contains('playing')), false);
      await atRest(page);
      await settled();
      assert.notEqual(await picked(page), title);
      assert.equal((await needle()).seen, false, 'none for a CD or a cassette');
    }
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('Random keeps its pick through Details, and says why when there is nothing to pick', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openRandom(browser, shelfOf('One', 'Two', 'Three'));
    const touch = await finger(page);
    await touch.swipe([300, 600], [120, 600]);
    const last = await picked(page);
    // Straight to Details, while the record is still rolling
    await page.click('#random-details');
    await page.locator('#record-title').waitFor();
    assert.equal(await text(page, '#record-title'), last);
    await page.goBack();
    await atRest(page);
    assert.equal(await picked(page), last);
    assert.equal(await text(page, `${WORDS} .big-title`), last);
    const empty = await openRandom(browser, { records: [] });
    await (await finger(empty.page)).swipe([300, 600], [120, 600]);
    assert.equal(await text(empty.page, '#random-status'), 'Add some records first, then come back for a pick.');
    await empty.page.click('#spin-btn');
    assert.equal(await picked(empty.page), null);
    assert.deepEqual([...errors, ...empty.errors], []);
    await context.close();
    await empty.context.close();
  } finally {
    await browser.close();
  }
});

test('with reduced motion, Random\'s records crossfade and never move or turn', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openRandom(browser, shelfOf('One', 'CD Two', 'Three'), { ...TOUCH_PHONE, reducedMotion: 'reduce' });
    const touch = await finger(page);
    for (let i = 0; i < 3; i++) {
      const last = await picked(page);
      await touch.down(300, 600);
      await touch.move([300, 600], [150, 600]);
      await page.waitForTimeout(60);
      assert.equal(await discX(page), 0, 'it stays under the finger');
      await touch.up();
      await page.waitForFunction((was) => (document.querySelector('.pick-title') || {}).textContent !== was && document.querySelector('.pick-title'), last);
      const moving = await page.evaluate(() => [...new Set(document.getAnimations().filter((a) => !(a instanceof CSSTransition) && a.playState === 'running' && a.effect.target.closest('#view-random')).flatMap((a) => a.effect.getKeyframes().flatMap(Object.keys)))].filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)));
      assert.ok(moving.every((key) => ['opacity', '--album'].includes(key)), `only fades: ${moving}`);
      await atRest(page);
    }
    assert.equal(await page.evaluate(() => document.querySelector('.big-disc[data-pick="now"] canvas').getAnimations().filter((a) => a.playState === 'running').length), 0);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('with reduced motion a CD\'s case goes straight to rest, with the disc out and still', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', setup: withCollection(oneCd) });
    const resting = async (where) => {
      const [disc, tray] = [await boxOf(page, '.cd-disc'), await boxOf(page, '.cd-tray')];
      assert.ok(disc.right > tray.right + disc.width * 0.3, `the disc is out at once ${where}`);
      const turn = () => page.locator('.cd-turn').evaluateAll((els) => els.flatMap((el) => [el, el.firstElementChild]).map((el) => getComputedStyle(el).transform).join());
      const before = await turn();
      await page.waitForTimeout(200);
      assert.equal(await turn(), before, `and still ${where}`);
    };
    await openTab(page, 'random');
    await page.click('#spin-btn');
    await page.click('#random-details');
    await page.locator('#record-art .cd').waitFor();
    await resting('on its page');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('a CD\'s page opens the case once while it fills in, and a tap puts the disc away, then shows it alone', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors, hold } = await openApp(browser, { viewport: { width: 390, height: 844 }, setup: withCollection(oneCd) });
    let release;
    hold.details = new Promise((resolve) => { release = resolve; });
    await page.goto(`${PAGE_URL}#record/okc-cd`);
    const art = page.locator('#record-art');
    await art.locator('.cd').waitFor();
    assert.equal(await art.getAttribute('aria-label'), 'Artwork: the case with the disc out. Press to put the disc back in the case.');
    const opening = () => page.locator('.cd-turn').evaluate((el) => [el, el.firstElementChild].flatMap((part) => part.getAnimations()).map((animation) => Math.round(animation.startTime)));
    await page.waitForFunction(() => document.querySelector('.cd-turn').getAnimations().length > 0);
    const started = await opening();
    release();
    await page.locator('.record-tracks .loading-note').waitFor({ state: 'detached' });
    assert.equal(started.length, 2);
    assert.ok((await opening()).every((time) => started.includes(time)), 'the page drew again without starting the case over');

    // The three states, as a record's artwork has them
    const places = async () => {
      await page.waitForTimeout(750);
      const [stage, disc, tray] = [await boxOf(page, '#record-art'), await boxOf(page, '.cd-disc'), await boxOf(page, '.cd-tray')];
      return { inside: disc.left >= tray.left && disc.right <= tray.right, centered: Math.abs((disc.left + disc.right) - (stage.left + stage.right)) < 3, gone: tray.top > disc.top + disc.width * 0.5 };
    };
    await art.click();
    assert.deepEqual(await places(), { inside: true, centered: false, gone: false }, 'the disc is in the case');
    await art.click();
    assert.deepEqual(await places(), { inside: true, centered: true, gone: true }, 'the case slid away');
    assert.equal(await art.getAttribute('aria-label'), 'Artwork: the disc. Press to show the case and the disc together.');
    await art.click();
    assert.deepEqual(await places(), { inside: false, centered: false, gone: false }, 'both again');
    await shot(page, 'cd-07-page');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('CDs in the cover grid sit in a case, all from one image', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 844 }, setup: withCollection(bothMedia) });
    const cases = page.locator('#collection-list .cd-closed');
    assert.equal(await cases.count(), 2);
    assert.equal(await page.locator('#collection-list .cd-closed svg').count(), 0);
    const images = await cases.evaluateAll((els) => [...new Set(els.map((el) => getComputedStyle(el, '::after').backgroundImage))]);
    assert.equal(images.length, 1);
    assert.match(images[0], /icons\/cd\/closed\.webp/);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('on the shelves, records show their disc in its color, as tall as a case, and nowhere else', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const [aja, ajaCd, okc, tape, dummyCd] = bothMedia.records;
    const records = [aja, ajaCd, { ...okc, vinyl: { color: '#c8102e', pattern: 'solid' } }, tape, dummyCd,
      { ...aja, id: 'split', artist: 'Can', title: 'Ege Bamyasi', vinyl: { color: '#1f5fbf', color2: '#f5d000', pattern: 'split' } }];
    const { context, page, errors } = await openApp(browser, { viewport: { width: 320, height: 700 }, setup: withCollection({ records, wishlist: bothMedia.wishlist }) });
    const discs = () => page.locator('#collection-list .tile').evaluateAll((tiles) => Object.fromEntries(tiles.flatMap((tile) => {
      const box = tile.querySelector('.peek');
      const disc = box && getComputedStyle(box, '::before');
      return disc && disc.display !== 'none' ? [[tile.querySelector('.tile-title').textContent, `${disc.backgroundImage} ${disc.backgroundColor}`]] : [];
    })));
    const shownDiscs = await discs();
    assert.deepEqual(Object.keys(shownDiscs).sort(), ['Aja', 'Ege Bamyasi', 'OK Computer'], 'every record, and no cassette');
    assert.match(shownDiscs['OK Computer'], /rgb\(200, 16, 46\)$/);
    assert.match(shownDiscs['Ege Bamyasi'], /rgb\(31, 95, 191\).*rgb\(245, 208, 0\)/);

    for (const width of [320, 412, 1280]) {
      await page.setViewportSize({ width, height: 700 });
      const heights = await page.locator('#collection-list').evaluate((list) => [...list.querySelectorAll('.peek .cover, .cd-closed')].map((el) => Math.round(el.getBoundingClientRect().height)));
      assert.equal(new Set(heights).size, 1, `sleeves and cases are the same height at ${width}px: ${heights}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `nothing scrolls sideways at ${width}px`);
    }
    await shot(page, 'cd-08-peek');

    // A new color shows at once
    await editFromList(page, page.locator('#collection-list .tile', { hasText: 'OK Computer' }));
    await page.locator('#vinyl-swatches').getByRole('button', { name: 'Green' }).click();
    await page.click('#edit-form button[value=save]');
    await page.locator('#toast.show', { hasText: 'Saved' }).waitFor();
    await backToList(page);
    assert.match((await discs())['OK Computer'], /rgb\(46, 139, 58\)$/);

    await pickMedium(page, 'Vinyl');
    assert.deepEqual(await discs(), {});
    await pickMedium(page, 'All');
    await openTab(page, 'wishlist');
    assert.equal(await page.locator('.peek').count(), 0);
    assert.deepEqual(errors, []);
    await context.close();

    const vinylOnly = await openApp(browser, { setup: withCollection({ records: records.filter((r) => r.format.includes('LP')), wishlist: bothMedia.wishlist }) });
    assert.equal(await vinylOnly.page.locator('#collection-list .tile').count(), 3);
    assert.equal(await vinylOnly.page.locator('.peek').count(), 0, 'a wish for a CD puts none in the grid');
    await vinylOnly.context.close();
  } finally {
    await browser.close();
  }
});

test('Discography opened from an album shows that album\'s medium, and All comes back after', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await openApp(browser, { setup: withCollection({ records: [...bothMedia.records, { ...bothMedia.records[2], id: 'okc-cd', format: 'CD' }] }) });
    await pickMedium(page, 'Vinyl');
    await pickMedium(page, 'All');

    // From a CD's page, with vinyl picked last
    await page.goto(`${PAGE_URL}#record/okc-cd`);
    await page.click('#record-discography');
    await discoReady(page);
    assert.equal(await switchShows(page), 'Vinyl [CD] Cassette');
    assert.match(await text(page, '#disco-owned'), /You have: CD$/);
    assert.match(await text(page, '#disco-filters'), /^CD only/);
    await openTab(page, 'collection');
    assert.equal(await page.locator('.shelf').count(), 3);
    await page.goBack();
    await page.locator('#disco-owned').waitFor();
    assert.equal(await switchShows(page), 'Vinyl [CD] Cassette', 'Back finds it as it was');
    await openTab(page, 'add');
    assert.equal(await switchShows(page), '[Vinyl] CD Cassette', 'the last one picked, for anything else');

    // From a record in the list, with CD picked last
    await openTab(page, 'collection');
    await pickMedium(page, 'CD');
    await pickMedium(page, 'All');
    await page.locator('#collection-list .tile', { hasText: 'OK Computer' }).first().click();
    await page.click('#record-discography');
    await discoReady(page);
    assert.equal(await switchShows(page), '[Vinyl] CD Cassette');
    assert.match(await text(page, '#disco-owned'), /You have: Double LP$/);

    // A tap there is a choice like any other
    await pickMedium(page, 'CD');
    assert.match(await text(page, '#disco-owned'), /You have: CD$/);
    await openTab(page, 'collection');
    assert.equal(await text(page, '#shelf-name'), 'CDs');
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test('a CD shows a photo of its disc, from your edition or one like it, and plain silver without one', { skip: !chromium && 'playwright is not installed' }, async () => {
  const browser = await chromium.launch();
  try {
    const cd = (id, group, extra = {}) => ({ ...bothMedia.records[2], id, artist: 'Discs', title: id, format: 'CD', releaseGroupId: group, artistId: null, ...extra });
    const setup = withCollection({ records: [cd('any', 'rg-discs'), cd('own', 'rg-discs', { releaseId: 'rel-disc-own' }), cd('none', 'rg-undisc')] });
    const { context, page, errors, coverCalls, mbCalls, hold } = await openApp(browser, { viewport: { width: 390, height: 844 }, setup });
    // Requests for photos of CDs, as release or release/image.
    const asked = () => coverCalls.map((url) => /\/release\/(rel-disc-\w+)(?:\/(\d+)-)?/.exec(url)).filter(Boolean).map((m) => (m[2] ? `${m[1]}/${m[2]}` : m[1]));
    const photos = () => asked().filter((what) => what.includes('/'));
    const openCd = async (id) => {
      await page.goto(`${PAGE_URL}#record/${id}`);
      await page.reload();
      await page.locator('#record-art .cd').waitFor();
    };
    const cached = (key) => page.waitForFunction((k) => JSON.parse(localStorage.getItem('alexandria.details.v1') || '{}')[k], key).then((found) => found.jsonValue());
    const coverOnCase = () => page.locator('#record-art .cd').evaluate((el) => [...el.querySelectorAll('.cd-tray img, .cd-disc img')].filter((img) => img.src.includes('/release-group/')).length);

    // The grid asks for nothing
    await page.locator('#collection-list .cd-closed img.shown').first().waitFor();
    await page.waitForTimeout(500);
    assert.deepEqual(asked(), []);

    // With no edition chosen, the nearest one with a photo of a disc, after the case has opened
    await openCd('any');
    assert.equal(await page.locator('.has-photo').count(), 0, 'silver at first');
    const shownDisc = page.locator('#record-art .has-photo .cd-print img.shown');
    await shownDisc.waitFor();
    assert.match(await shownDisc.getAttribute('src'), /\/rel-disc-good\/802-500\.jpg$/);
    assert.deepEqual([...new Set(photos())], ['rel-disc-back/801', 'rel-disc-good/802'], 'no LP, no edition with only covers, and none after the first that works');
    assert.equal(await coverOnCase(), 0);
    await shot(page, 'cd-09-disc');

    // The second visit has it at once and looks nothing up
    await cached('group:rg-discs:cd');
    const [before, mbBefore] = [asked().length, mbCalls.length];
    await openCd('any');
    await shownDisc.waitFor();
    await page.waitForTimeout(2200);
    assert.deepEqual(asked().slice(before).filter((what) => what !== 'rel-disc-good/802'), []);
    assert.equal(mbCalls.length, mbBefore);

    // Your own edition's photo comes first, and changing the edition changes the disc
    await openCd('own');
    await shownDisc.waitFor();
    assert.match(await shownDisc.getAttribute('src'), /\/rel-disc-own\/803-500\.jpg$/);
    await page.click('#record-change-pressing');
    await page.locator('.pressing-row', { hasText: '2001-01-01' }).getByRole('button', { name: 'This one' }).click();
    await page.click('#edit-form button[value=save]');
    await page.locator('#record-art .cd-print img.shown[src*="/rel-disc-good/802-"]').waitFor();

    // A photo that isn't clearly a disc leaves it silver, and that is remembered too
    await openCd('none');
    assert.equal((await cached('disc:group:rg-undisc:cd')).photo, null);
    assert.equal(await page.locator('#record-art .cd-print img').count(), 0);
    const count = photos().length;
    await openCd('none');
    await page.waitForTimeout(2200);
    assert.equal(photos().length, count);

    // The archive not answering isn't remembered, so the next visit tries again
    await page.evaluate(() => localStorage.removeItem('alexandria.details.v1'));
    hold.failArchive = true;
    await openCd('any');
    await page.waitForTimeout(3500);
    assert.ok(asked().length > count);
    assert.equal(await page.locator('#record-art .cd-print img').count(), 0);
    assert.equal(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('alexandria.details.v1') || '{}')).some((key) => key.startsWith('disc:'))), false);
    hold.failArchive = false;
    await openCd('any');
    await shownDisc.waitFor();

    // Nothing about the photo is on the records, which sync
    assert.doesNotMatch(await page.evaluate(() => localStorage.getItem('alexandria.records.v1')), /80[12]/);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

test("after an update the app asks once if you'd like to see what's new, and someone new isn't asked", { skip: !chromium && 'playwright is not installed' }, async () => {
  const { LATEST, RELEASES, BEFORE_NEWS, isBig } = require('../js/changelog.js');
  // The app doesn't ask about small fixes, so "before the update" is the version below the last big one.
  const beforeBig = RELEASES[RELEASES.findIndex(isBig) + 1].version;
  const browser = await chromium.launch();
  try {
    const asked = (page) => page.isVisible('#news-dialog');

    // Someone new isn't asked, also once they have records. The list is still a tap away.
    const fresh = await openApp(browser, { asksNews: true });
    assert.equal(await asked(fresh.page), false);
    await seedShelf(fresh.page, [{ id: 'r1', artist: 'Radiohead', title: 'Kid A' }]);
    assert.equal(await asked(fresh.page), false);
    assert.equal(await fresh.page.locator('#news-version').textContent(), LATEST);
    await fromMenu(fresh.page, '#news-btn');
    await fresh.page.locator('#view-news').waitFor();
    assert.equal(await fresh.page.locator('.news-release').count(), RELEASES.length);
    assert.equal(await fresh.page.locator('.news-unseen').count(), 0);
    assert.deepEqual(fresh.errors, []);
    await fresh.context.close();

    // Someone who used the app before it kept track is asked about the latest changes
    for (const colorScheme of ['light', 'dark']) {
      const { context, page, errors } = await openApp(browser, { viewport: { width: 390, height: 844 }, colorScheme, asksNews: true, setup: withCollection(bothMedia) });
      await page.locator('#news-dialog').waitFor();
      assert.match(await text(page, '#news-ask-text'), /^Cassettes, A shelf for each format, .* Would you like to look\?$/);
      await shot(page, `news-01-ask-${colorScheme}`);
      await page.getByRole('button', { name: 'Yes, show me' }).click();
      await page.locator('#view-news').waitFor();
      assert.equal(await asked(page), false);
      const unseen = RELEASES.findIndex((release) => release.version === BEFORE_NEWS);
      assert.equal(await page.locator('.news-unseen').count(), unseen);
      assert.equal(await page.locator('.tabs [aria-current=page]').getAttribute('href'), '#collection');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await shot(page, `news-02-list-${colorScheme}`);

      // Once answered, it doesn't ask again
      await page.goBack();
      await page.locator('#collection-list .tile').first().waitFor();
      await page.reload();
      assert.equal(await asked(page), false);

      // A later update asks again, and No thanks or Escape is enough to stop it
      const update = async () => {
        await page.evaluate((version) => {
          const prefs = JSON.parse(localStorage.getItem('alexandria.prefs.v1'));
          localStorage.setItem('alexandria.prefs.v1', JSON.stringify({ ...prefs, seenVersion: version }));
        }, beforeBig);
        await page.reload();
      };
      for (const no of [() => page.getByRole('button', { name: 'No thanks' }).click(), () => page.keyboard.press('Escape')]) {
        await update();
        await page.locator('#news-dialog').waitFor();
        await no();
        await page.waitForFunction((version) => JSON.parse(localStorage.getItem('alexandria.prefs.v1')).seenVersion === version, LATEST);
        assert.match(page.url(), /index\.html(#collection)?$/);
        await page.reload();
        assert.equal(await asked(page), false);
      }

      // Not over a shared list, which is what they came for, but the next time they open the app
      await page.goto(`${PAGE_URL}#shared/${'a'.repeat(22)}`);
      await update();
      await page.locator('#view-shared').waitFor();
      assert.equal(await asked(page), false);
      await page.goto(`${PAGE_URL}#collection`);
      await page.reload();
      await page.locator('#news-dialog').waitFor();
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
