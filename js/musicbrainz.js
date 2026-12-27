/*
 * Small client for the MusicBrainz API and the Cover Art Archive. Both are free and need no key.
 * MusicBrainz asks for no more than one request per second, so every call goes through one queue.
 * For a barcode MusicBrainz has no release for, discogsBarcode asks Discogs what the record is.
 * API docs: https://musicbrainz.org/doc/MusicBrainz_API
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.Alexandria = root.Alexandria || {}).mb = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const API = 'https://musicbrainz.org/ws/2/';
  const COVERS = 'https://coverartarchive.org/release-group/';
  const CAA_RELEASES = 'https://coverartarchive.org/release/';
  // Discogs' database search finds many barcodes MusicBrainz doesn't have. It answers browsers (CORS)
  // and needs no token, at 25 requests a minute per address. Its terms ask for a credit, which the
  // app gives in the message that shows its data. It gets the barcode's digits and nothing else.
  const DISCOGS_SEARCH = 'https://api.discogs.com/database/search';
  const DISCOGS_PER_MINUTE = 25;
  const DISCOGS_TIMEOUT_MS = 5000;
  const MIN_GAP_MS = 1100;
  const MAX_DISCOGRAPHY_PAGES = 15;
  // 5,000 releases. The Beatles have 2,308 official and promotional albums, EPs and singles.
  const MAX_RELEASE_PAGES = 50;
  // MusicBrainz scores text only, so a tribute album titled "Radiohead" can outrank Radiohead's own
  // records. How many pressings of an album a search returns is a fair sign of how well known it is,
  // so an album's best score gets this times the natural log of its pressings on top.
  const PRESSINGS_WEIGHT = 5;

  // Many soundtracks, EPs and mixtapes only came out as downloads, and people burn those to CD. So a
  // search for CDs shows them too, marked "CD not confirmed". See rankOnCd for these numbers.
  const DOWNLOAD_KINDS = ['Soundtrack', 'Mixtape/Street'];
  const DOWNLOAD_PENALTY = 25;
  const SOUNDTRACK_PENALTY = 25;
  const NAMED_WEIGHT = 60;

  // The formats that count for each medium, and the words the search index has for them: MusicBrainz
  // stores each format there as a single squashed, lowercase word ('12" Vinyl' becomes "12vinyl"), so
  // searching for plain "vinyl" would miss most pressings. For vinyl, Flexi-disc and VinylDisc (a
  // CD/vinyl hybrid) don't count. LPs and 12" records always count; 45s (7") and 10" records are
  // "small" and count only when turned on. Every kind of audio CD counts, like "SHM-CD" and "Hybrid
  // SACD", but video CDs (VCD, CDV) don't.
  const ON_MEDIUM = {
    vinyl: { format: /^((7|10|12)" )?Vinyl$/i, words: ['vinyl', '12vinyl'], smallWords: ['7vinyl', '10vinyl'] },
    cd: { format: /^(?!VinylDisc)(?:.*[^V])?CD(?!V)/i, words: ['cd', '8cmcd', 'cdr', 'enhancedcd', 'copycontrolcd', 'hdcd', 'hqcd', 'shmcd', 'bluspeccd', 'sacd', 'hybridsacd', 'shmsacd'], smallWords: [] },
    cassette: { format: /^Cassette$/i, words: ['cassette'], smallWords: [] },
  };
  const LARGE_VINYL = /^(12" )?Vinyl$/i;
  const SMALL_VINYL = /^(7|10)" Vinyl$/i;

  function formatQuery(medium, small) {
    const { words, smallWords } = ON_MEDIUM[medium];
    return `format:(${[...words, ...(small ? smallWords : [])].join(' OR ')})`;
  }

  // The medium of a release, from its formats: vinyl when any of it is, so an LP with a CD in the
  // sleeve is vinyl, else CD, else cassette, or null for anything else.
  const mediumOf = (formats) => Object.keys(ON_MEDIUM).find((medium) => formats.some((format) => ON_MEDIUM[medium].format.test(format))) || null;

  // Whether a release counts for a medium, leaving out 45s and 10" records unless `small` is on.
  const countsFor = (medium, formats, small) => mediumOf(formats) === medium
    && (medium !== 'vinyl' || formats.some((format) => LARGE_VINYL.test(format) || (small && SMALL_VINYL.test(format))));
  const SKIPPED_STATUSES = ['Bootleg', 'Pseudo-Release'];

  // Deluxe and expanded editions add songs, so they get their own line next to the original.
  // store.js uses the same words to spot them in records you typed in.
  const DELUXE_WORDS = /\b(deluxe|expanded)\b/i;

  const RETRY_WAITS_MS = [2000, 4000, 8000, 16000];
  const OFFLINE = "Couldn't reach MusicBrainz. Check your connection and try again.";
  const BUSY = 'MusicBrainz is busy right now. Try again in a minute.';

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) return reject(abortError());
      let timer = null;
      const onAbort = () => {
        clearTimeout(timer);
        reject(abortError());
      };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => {
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
    });
  }

  let queue = Promise.resolve();
  let lastCall = 0;

  const abortError = () => new DOMException('Search cancelled', 'AbortError');

  // A call cancelled while it waits its turn never reaches MusicBrainz, so it doesn't use up the rate limit.
  function throttled(task, signal) {
    const run = queue.then(async () => {
      const wait = lastCall + MIN_GAP_MS - Date.now();
      if (wait > 0 && !(signal && signal.aborted)) await sleep(wait);
      if (signal && signal.aborted) throw abortError();
      lastCall = Date.now();
      return task();
    });
    queue = run.catch(() => {});
    return run;
  }

  // Requests started and not finished, so background work can wait for a quiet moment.
  let active = 0;

  async function get(path, params, signal) {
    active += 1;
    try {
      return await request(path, params, signal);
    } finally {
      active -= 1;
    }
  }

  async function request(path, params, signal) {
    const url = new URL(path, API);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    url.searchParams.set('fmt', 'json');

    for (let attempt = 0; ; attempt++) {
      let reply = null;
      try {
        reply = await throttled(async () => {
          const res = await fetch(url, { signal });
          return { status: res.status, data: res.ok ? await res.json() : null };
        }, signal);
      } catch (e) {
        if (e.name === 'AbortError') throw e;
      }
      if (reply && reply.status >= 200 && reply.status < 300) return reply.data;
      // 503 means MusicBrainz is busy or we hit the rate limit.
      if (reply && reply.status !== 503) throw Object.assign(new Error(`MusicBrainz returned an error (${reply.status}). Try again in a moment.`), { status: reply.status });
      const wait = RETRY_WAITS_MS[attempt];
      if (wait === undefined) throw new Error(reply ? BUSY : OFFLINE);
      await sleep(wait, signal);
      if (!reply && typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error(OFFLINE);
    }
  }

  // ---------- Search query building (Lucene syntax) ----------

  function escapeWord(word) {
    return word.replace(/([+\-!(){}[\]^"~*?:\\/]|&&|\|\|)/g, '\\$1');
  }

  // Lowercasing keeps words like AND, OR and NOT in a title from acting as operators.
  // With prefixLast, a half-typed last word also matches as a prefix, so "radioh" finds "Radiohead".
  function terms(text, prefixLast) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean).map(escapeWord);
    const last = words[words.length - 1];
    if (prefixLast && last && last.length >= 3) words.push(`${last}*`);
    return words.join(' ');
  }

  function phrase(text) {
    return `"${text.replace(/["\\]/g, '\\$&')}"`;
  }

  // An exact phrase match ranks first; loose word matches still show up below it.
  function field(name, text, prefixLast) {
    return `(${name}:${phrase(text.trim())}^3 OR ${name}:(${terms(text, prefixLast)}))`;
  }

  // Matches only when every word turns up in one of the fields, in any order, so "radiohead kid"
  // needs "radiohead" somewhere and "kid" somewhere. A word of 4 letters or more may have one typo
  // ("metalica"), and the last word also counts as a prefix however short it is, since the other
  // words narrow it down ("dark side of the mo").
  function everyWord(fields, text) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean).map(escapeWord);
    return `(${words.map((word, i) => {
      const forms = [word];
      if (i === words.length - 1) forms.push(`${word}*`);
      if (word.length >= 4 && /^[\p{L}\p{N}]+$/u.test(word)) forms.push(`${word}~1`);
      return `(${fields.map((name) => `${name}:(${forms.join(' ')})`).join(' OR ')})`;
    }).join(' AND ')})`;
  }

  // Words with an allowance for typos: "metalica~" also finds "Metallica". Punctuation splits words
  // ("T.Rex" is "t rex"); short words and ones with apostrophes are matched as typed.
  function fuzzyTerms(text) {
    return text.toLowerCase().replace(/[^\p{L}\p{N}'’]+/gu, ' ').split(/\s+/).filter(Boolean)
      .map((word) => (word.length >= 4 && /^[\p{L}\p{N}]+$/u.test(word) ? `${word}~` : escapeWord(word)))
      .join(' ');
  }

  // A search or a title without words like "soundtrack" or "ost", which soundtracks' titles spell in
  // different ways or leave out. "Original" and the like go only along with one of those.
  const SOUNDTRACK = /\b(?:(?:the|original|official|video|game|motion|picture|movie|film)\s+)*(?:sound ?tracks?|ost)\b/gi;
  const withoutSoundtrack = (text) => plain(text.replace(SOUNDTRACK, ' '));

  // Soundtracks with every word of a name in the title or the artist, and at least one in the title.
  function soundtrackQuery(name) {
    return `(secondarytype:soundtrack^0 AND release:(${terms(name, true)}) AND ${everyWord(['release', 'artist'], name)})^4`;
  }

  // 8 to 14 digits (spaces and dashes allowed) is a barcode. Shorter numbers are titles like "1989".
  function looksLikeBarcode(text) {
    return /^\d{8,14}$/.test(text.replace(/[\s-]/g, ''));
  }

  // Tiebreak for results MusicBrainz scores the same: plain albums, then EPs, singles, and the rest.
  function typeRank(group) {
    if ((group['secondary-types'] || []).length) return 3;
    const rank = { Album: 0, EP: 1, Single: 2 }[group['primary-type']];
    return rank === undefined ? 4 : rank;
  }

  // ---------- Response mapping ----------

  function creditName(credit) {
    return (credit || []).map((part) => part.name + (part.joinphrase || '')).join('').trim();
  }

  function mainArtistId(credit) {
    return (credit && credit[0] && credit[0].artist && credit[0].artist.id) || null;
  }

  // A release's medium formats, like ['12" Vinyl', 'CD'].
  function formatsOf(release) {
    return (release.media || []).map((medium) => medium.format).filter(Boolean);
  }

  function yearOf(date) {
    const match = /^(\d{4})/.exec(date || '');
    return match ? Number(match[1]) : null;
  }

  // The app's format for a release, or null when it mixes media and can't be told.
  function formatFromMedia(media, primaryType) {
    if (!media.length) return null;
    const every = (pattern) => media.every((format) => pattern.test(format));
    if (every(ON_MEDIUM.cd.format)) {
      if (media.length >= 3) return 'CD box set';
      if (media.length === 2) return 'Double CD';
      return primaryType === 'Single' ? 'CD single' : 'CD';
    }
    if (every(ON_MEDIUM.cassette.format)) {
      if (media.length >= 2) return 'Double cassette';
      return primaryType === 'Single' ? 'Cassette single' : 'Cassette';
    }
    if (!every(ON_MEDIUM.vinyl.format)) return null;
    if (media.length >= 3) return 'Box set';
    if (media.length === 2) return 'Double LP';
    if (every(/^7"/)) return '45';
    if (every(/^10"/)) return '10"';
    if (primaryType === 'Single') return '12" single';
    if (primaryType === 'EP') return 'EP';
    return 'LP';
  }

  function mediaLabel(media) {
    const counts = new Map();
    for (const format of media) counts.set(format, (counts.get(format) || 0) + 1);
    return [...counts].map(([format, n]) => (n > 1 ? `${n} x ${format}` : format)).join(' + ');
  }

  // ---------- The artist a search names ----------

  // Lowercase, accents off, and anything but letters and digits as a space: "Sigur Rós" is "sigur ros".
  function plain(text) {
    return (text || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function editDistance(a, b) {
    const row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let diagonal = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const next = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
        diagonal = row[j];
        row[j] = next;
      }
    }
    return row[b.length];
  }

  /*
   * A search for just "radiohead" or "low" lists albums, and MusicBrainz ranks albums titled after the
   * band above the band's own records. So the search also names an artist, for a row above the albums,
   * when their name is what was typed or the words at its start or end ("radiohead kid"). One typo is
   * fine in a name of 5 letters or more, and a leading "The" can be left off. A two-word name also
   * matches by its last word when that has 4 letters or more ("bowie"); shorter ones are too common
   * ("Toner Low" would match "low"). The artist comes from the pressings already found, so it costs
   * no extra request; with several, the one with the most pressings wins. Returns { id, name } or null.
   * The name is the one that matched what was typed: the artist's own name when that matched, or else
   * the name the records credit most often, so "takanaka" shows "Masayoshi Takanaka", not 高中正義.
   */
  function artistInResults(releases, text) {
    const words = plain(text).split(' ').filter(Boolean);
    const runs = [];
    for (let k = words.length; k >= 1; k--) {
      runs.push(words.slice(0, k).join(' '));
      if (k < words.length) runs.push(words.slice(words.length - k).join(' '));
    }
    const close = (run, name) => run === name || (name.length >= 5 && editDistance(run, name) <= 1);
    const formsOf = (name) => {
      const full = plain(name);
      if (!full) return [];
      const parts = full.split(' ');
      return [full, full.replace(/^the /, ''), ...(parts.length === 2 && parts[1].length >= 4 ? [parts[1]] : [])];
    };
    const matches = (run, names) => names.some((name) => close(run, name));

    const artists = new Map();
    for (const release of releases) {
      const part = (release['artist-credit'] || [])[0];
      if (!part || !part.artist || !part.artist.id || SKIPPED_STATUSES.includes(release.status)) continue;
      const artist = artists.get(part.artist.id)
        || { id: part.artist.id, name: part.artist.name, own: formsOf(part.artist.name), credits: new Map(), pressings: 0 };
      artist.pressings += 1;
      const credited = part.name || part.artist.name;
      const credit = artist.credits.get(credited) || { forms: formsOf(credited), pressings: 0 };
      credit.pressings += 1;
      artist.credits.set(credited, credit);
      artists.set(artist.id, artist);
    }

    let best = null;
    for (const artist of artists.values()) {
      const credits = [...artist.credits].sort((a, b) => b[1].pressings - a[1].pressings);
      const run = runs.find((r) => matches(r, artist.own) || credits.some(([, credit]) => matches(r, credit.forms)));
      if (!run) continue;
      const length = run.split(' ').length;
      if (!best || artist.pressings > best.pressings || (artist.pressings === best.pressings && length > best.length)) {
        const name = matches(run, artist.own) ? artist.name : credits.find(([, credit]) => matches(run, credit.forms))[0];
        best = { id: artist.id, name, pressings: artist.pressings, length };
      }
    }
    return best && { id: best.id, name: best.name };
  }

  const studioAlbum = (group) => group['primary-type'] === 'Album' && !(group['secondary-types'] || []).length;
  const isSoundtrack = (group) => (group['secondary-types'] || []).includes('Soundtrack');
  // What a search for CDs shows without a CD, besides studio albums. Live albums, compilations and
  // remixes still need one.
  const mayBeBurned = (group) => ['Album', 'EP'].includes(group['primary-type'])
    && (group['secondary-types'] || []).every((type) => DOWNLOAD_KINDS.includes(type));

  /*
   * What a search for CDs sorts by: `known`, the rank from the match and the pressings, except that
   * - an album with no CD goes DOWNLOAD_PENALTY down, unless it's a studio album
   * - a soundtrack with a word of the name in its title goes SOUNDTRACK_PENALTY down when none was
   *   asked for, since soundtrackQuery lifts those
   * - a soundtrack whose title is just the name typed goes NAMED_WEIGHT up, since albums by an artist
   *   of that name match better: "celeste" is a game and a few singers
   * - without asking for a soundtrack, neither kind passes the CD with the most pressings of those
   *   titled just what was typed, so "thriller" lists Michael Jackson's before the film's
   */
  function rankOnCd(albums, { known, countOf, name, asked }) {
    const [namesake] = asked ? [] : albums
      .filter((album) => album.listed && !isSoundtrack(album.group) && plain(album.groupTitle) === name)
      .sort((a, b) => countOf(b) - countOf(a));
    const typed = new Set(name.split(' '));
    return (album) => {
      const soundtrack = isSoundtrack(album.group);
      const download = !album.listed && !studioAlbum(album.group);
      if (!download && !soundtrack) return known(album);
      const named = soundtrack && withoutSoundtrack(album.groupTitle) === name;
      const lifted = soundtrack && plain(album.groupTitle).split(' ').some((word) => typed.has(word));
      const own = known(album) + (named ? NAMED_WEIGHT : 0) - (download ? DOWNLOAD_PENALTY : 0) - (lifted && !asked ? SOUNDTRACK_PENALTY : 0);
      return namesake && countOf(namesake) > countOf(album) ? Math.min(own, known(namesake) - (named ? 1 : 2)) : own;
    };
  }

  // Whether every word of a search is in a text, with the last one half typed or a typo, as in everyWord.
  function hasEveryWord(text, name) {
    const words = plain(text).split(' ');
    return name.split(' ').every((word, i, all) => words.some((found) => found === word
      || (i === all.length - 1 && found.startsWith(word)) || (word.length >= 4 && editDistance(word, found) <= 1)));
  }

  // ---------- Public calls ----------

  /*
   * Free text matched against release titles and artist names, so any part of either works.
   * Searches a medium's releases plus studio albums' releases (bootlegs left out), then groups them back
   * into albums: each album or single shows once however many pressings match, and a deluxe or
   * expanded edition gets its own line, like in the discography.
   * Anything needs a release on the medium to show, except studio albums: MusicBrainz is often missing
   * pressings of albums that have them, so those show anyway with listed: false ("Vinyl not
   * confirmed"). On CD, soundtracks, EPs and mixtapes with every word of the search in their title,
   * artist or note show that way too, and soundtracks are found by name whether or not "soundtrack" or
   * "ost" was typed. The year is the earliest vinyl pressing, or the earliest release when there's none.
   * On CD and cassette it is always the earliest release, since albums from before those came out on
   * them years later. 45s and 10" records count only when small is on.
   * Resolves to { results, artist }, where artist is the one artistInResults names, or null.
   */
  async function searchReleaseGroups(text, signal, small, medium = 'vinyl') {
    // Results matching every word, in the title, the artist or a release note like "blue album", rank
    // well above those matching only some.
    const words = [field('release', text, true), field('artist', text, true), `${everyWord(['release', 'artist', 'comment'], text)}^4`];
    const allowed = [formatQuery(medium, small), 'primarytype:album'];
    const name = withoutSoundtrack(text);
    const asked = name !== plain(text);
    if (medium === 'cd') {
      if (name) words.push(soundtrackQuery(name));
      allowed.push('primarytype:ep^0'); // ^0 keeps EPs from scoring higher for being fewer
    }
    const query = `(${words.join(' OR ')}) AND (${allowed.join(' OR ')})`;
    const data = await get('release', { query, limit: 100 }, signal);

    // Every release counts here, on any medium, as a sign of how well known the album is.
    const pressings = new Map();
    const albums = new Map();
    for (const release of data.releases || []) {
      const group = release['release-group'] || {};
      if (!group.id || SKIPPED_STATUSES.includes(release.status)) continue;
      const seen = pressings.get(group.id) || { count: 0, score: 0 };
      pressings.set(group.id, { count: seen.count + 1, score: Math.max(seen.score, release.score || 0) });
      const listed = countsFor(medium, formatsOf(release), small);
      const studio = studioAlbum(group);

      const groupTitle = group.title || release.title;
      const words = `${release.title || ''} ${release.disambiguation || ''}`;
      const edition = DELUXE_WORDS.test(words) && !DELUXE_WORDS.test(groupTitle) ? (/\bdeluxe\b/i.test(words) ? 'Deluxe' : 'Expanded') : null;
      const download = medium === 'cd' && mayBeBurned(group) && hasEveryWord(`${groupTitle} ${words} ${creditName(release['artist-credit'])}`, name || plain(text));
      if (!listed && (edition || !(studio || download))) continue;

      const key = edition ? `${group.id}:deluxe` : group.id;
      const album = albums.get(key) || { group, groupTitle, edition, credit: release['artist-credit'], score: 0, listed: false, listedDate: '', anyDate: '' };
      if (edition === 'Deluxe') album.edition = 'Deluxe';
      album.score = Math.max(album.score, release.score || 0);
      const earlier = (date, than) => date && (!than || date < than);
      if (earlier(release.date, album.anyDate)) album.anyDate = release.date;
      if (listed) {
        album.listed = true;
        if (earlier(release.date, album.listedDate)) album.listedDate = release.date;
      }
      albums.set(key, album);
    }

    const dateOf = (album) => (album.listed && medium === 'vinyl' ? album.listedDate : album.anyDate) || '';
    const known = (album) => {
      const { count, score } = pressings.get(album.group.id);
      return score + PRESSINGS_WEIGHT * Math.log(count);
    };
    const rank = medium === 'cd' ? rankOnCd([...albums.values()], { known, name, asked, countOf: (album) => pressings.get(album.group.id).count }) : known;
    const results = [...albums.values()]
      .sort((a, b) => rank(b) - rank(a)
        || b.score - a.score
        || Number(b.listed) - Number(a.listed)
        || typeRank(a.group) - typeRank(b.group)
        || (dateOf(a) || '9999').localeCompare(dateOf(b) || '9999'))
      .map((album) => ({
        releaseGroupId: album.group.id,
        releaseId: null,
        title: album.edition ? `${album.groupTitle} (${album.edition} Edition)` : album.groupTitle,
        deluxe: Boolean(album.edition),
        artist: creditName(album.credit),
        artistId: mainArtistId(album.credit),
        year: yearOf(dateOf(album)),
        primaryType: album.group['primary-type'] || null,
        secondaryTypes: album.group['secondary-types'] || [],
        medium,
        listed: album.listed,
        formatHint: null,
        media: '',
      }));
    // "ost" in a search for CDs isn't the band OST.
    return { results, artist: artistInResults(data.releases || [], medium === 'cd' && name ? name : text) };
  }

  // The releases with a barcode on the medium asked for (45s and 10" only when small is on). A release
  // that names no format counts. When there are none, the releases on the other media come back
  // instead, and each result says its medium. hiddenOther counts the matches on none, like DVDs, and
  // hiddenSmall the 45s and 10" records left out.
  async function searchBarcode(barcode, signal, small, medium = 'vinyl') {
    const data = await get('release', { query: `barcode:${barcode}`, limit: 10 }, signal);
    const all = (data.releases || []).map((release) => {
      const formats = formatsOf(release);
      return { release, formats, medium: formats.length ? mediumOf(formats) : medium };
    });
    const asked = all.filter((found) => found.medium === medium);
    const allowed = asked.filter(({ formats }) => !formats.length || countsFor(medium, formats, small));
    const shown = asked.length ? allowed : all.filter((found) => found.medium);
    const results = shown.map(({ release, medium: on }) => {
      const group = release['release-group'] || {};
      const media = formatsOf(release);
      // Keep "deluxe edition" and the like in the title so the record shows which version it is.
      const note = release.disambiguation || '';
      const title = DELUXE_WORDS.test(note) && !DELUXE_WORDS.test(release.title) ? `${release.title} (${note})` : release.title;
      return {
        releaseGroupId: group.id || null,
        releaseId: release.id,
        title,
        artist: creditName(release['artist-credit']),
        artistId: mainArtistId(release['artist-credit']),
        year: yearOf(release.date),
        primaryType: group['primary-type'] || null,
        secondaryTypes: group['secondary-types'] || [],
        medium: on,
        listed: true,
        formatHint: formatFromMedia(media, group['primary-type']),
        media: mediaLabel(media),
      };
    });
    return {
      results,
      hiddenOther: all.filter((found) => !found.medium).length,
      hiddenSmall: asked.length - allowed.length,
    };
  }

  // What Discogs calls the formats that count as CDs.
  const DISCOGS_CD = ['CD', 'CDr', 'SACD'];
  const discogsMedium = (formats) => (formats.includes('Vinyl') ? 'vinyl'
    : formats.some((format) => DISCOGS_CD.includes(format)) ? 'cd'
      : formats.includes('Cassette') ? 'cassette' : null);

  /*
   * What Discogs lists under a barcode, for when MusicBrainz has none. Resolves to { record }, where
   * record is { artist, title, year, medium, formats, discogsId }, or null when Discogs has nothing
   * under it. medium is 'vinyl', 'cd', 'cassette', or null for anything else.
   * Resolves to null when Discogs wasn't asked or didn't answer: it refused, failed or took over 5
   * seconds, or this page already asked it 25 times in the last minute. The caller then shows a plain
   * not-found message. The medium asked for wins over the others, and a regular pressing over a
   * mispress, whose title is often odd. Discogs adds a number to tell artists with the same name apart, "Nirvana (2)",
   * and a star to a name as credited; both go. Only the digits leave the page: no cookies, no
   * referrer, no extra headers.
   */
  const discogsCalls = [];
  async function discogsBarcode(barcode, signal, medium = 'vinyl') {
    const digits = String(barcode).replace(/\D/g, '');
    if (!/^\d{8,14}$/.test(digits)) return null;
    const now = Date.now();
    while (discogsCalls.length && now - discogsCalls[0] > 60000) discogsCalls.shift();
    if (discogsCalls.length >= DISCOGS_PER_MINUTE) return null;
    discogsCalls.push(now);

    const url = new URL(DISCOGS_SEARCH);
    url.searchParams.set('barcode', digits);
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), DISCOGS_TIMEOUT_MS);
    let data = null;
    try {
      const res = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (res.ok) data = await res.json();
    } catch {
      data = null;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
    if (signal && signal.aborted) throw abortError();
    if (!data || !Array.isArray(data.results)) return null;
    const results = data.results.filter((r) => typeof r.title === 'string' && r.title.includes(' - '));
    const formats = (r) => (Array.isArray(r.format) ? r.format : []);
    const rank = (r) => {
      const on = discogsMedium(formats(r));
      return (on === medium ? 0 : on ? 2 : 4) + Number(formats(r).includes('Mispress'));
    };
    const best = results.slice().sort((a, b) => rank(a) - rank(b))[0];
    if (!best) return { record: null };
    const [artist, ...title] = best.title.split(' - ');
    return {
      record: {
        artist: artist.replace(/\s*\(\d+\)$/, '').replace(/\*$/, '').trim(),
        title: title.join(' - ').trim(),
        year: Number(best.year) || null,
        medium: discogsMedium(formats(best)),
        // The format, its descriptions and its free text, like ["Vinyl", "LP", "Limited Edition",
        // "Purple, Alternative Artwork"]. The text often names the vinyl's color.
        formats: [...formats(best), ...(Array.isArray(best.formats) ? best.formats : []).map((format) => format && format.text)]
          .filter((format) => typeof format === 'string' && format),
        discogsId: best.id || null,
      },
    };
  }

  /*
   * Whether an album the text search found is the record Discogs named. The artist has to match, one
   * name within the other, unless Discogs says "Various". The title has to match too, or one title
   * has to start with the other followed by a note like "Unending" or "Deluxe Edition", as long as the
   * shorter one is at least half the longer one's words. So "Juice" isn't "Juice Newton's Greatest
   * Hits", and "Sun" isn't "Sun Comes Up". Brackets and words like "Edition" don't count, so "Kid A
   * (Deluxe)" is "Kid A", and "Unreal Unearth Unending Companion Edition" is "Unreal Unearth".
   */
  const EDITION_WORDS = new Set(['edition', 'version', 'deluxe', 'expanded', 'companion', 'special', 'limited', 'anniversary', 'remastered', 'remaster', 'reissue']);
  function sameRecord(result, discogs) {
    const words = (text) => plain(String(text || '').replace(/[([][^)\]]*[)\]]/g, ' '))
      .split(' ').filter((word) => !EDITION_WORDS.has(word)).join(' ');
    const a = words(result.title);
    const b = words(discogs.title);
    if (!a || !b) return false;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    const titleOk = short === long
      || (long.startsWith(`${short} `) && short.split(' ').length * 2 >= long.split(' ').length);
    const artist = plain(discogs.artist);
    const theirs = plain(result.artist);
    const artistOk = artist === 'various' || (artist && theirs && (theirs.includes(artist) || artist.includes(theirs)));
    return Boolean(titleOk && artistOk);
  }

  // What the single search box on the Add page calls, for the medium you're adding. Pass { small: true }
  // to include 45s and 10" records. Resolves to { results, artist, hiddenOther, hiddenSmall, discogs,
  // discogsAnswered }; artist is null for a barcode. A barcode that is only on another medium gives
  // results on that one, by their medium. When MusicBrainz has no release at all with a barcode, the
  // app asks Discogs: discogsAnswered says whether it answered, and discogs is the record it named, or
  // null. When that is on a medium the app keeps, the results are then the app's text search for its artist and title.
  async function search(text, signal, { small = false, medium = 'vinyl' } = {}) {
    if (looksLikeBarcode(text)) {
      const barcode = text.replace(/\D/g, '');
      const found = await searchBarcode(barcode, signal, small, medium);
      const none = { artist: null, discogs: null, discogsAnswered: false };
      if (found.results.length || found.hiddenOther || found.hiddenSmall) return { ...found, ...none };
      const answer = await discogsBarcode(barcode, signal, medium);
      if (!answer) return { ...found, ...none };
      const discogs = answer.record;
      if (!discogs || !discogs.medium) return { ...found, ...none, discogs, discogsAnswered: true };
      // The text search matches loosely, so it keeps only albums that are what Discogs named. With
      // none, or if MusicBrainz can't be searched just now, Discogs' name fills in Add it by hand.
      let named = [];
      try {
        named = (await searchReleaseGroups(`${discogs.artist} ${discogs.title}`, signal, small, discogs.medium)).results
          .filter((result) => sameRecord(result, discogs));
      } catch (e) {
        if (e.name === 'AbortError') throw e;
      }
      return { ...found, results: named, artist: null, discogs, discogsAnswered: true };
    }
    return { ...(await searchReleaseGroups(text, signal, small, medium)), hiddenOther: 0, hiddenSmall: 0, discogs: null, discogsAnswered: false };
  }

  /*
   * Releases that might be what a typed-in record means, typos and all, for store.bestAlbumMatch to
   * choose from. When nothing turns up, the artist may be filed under another name (Masayoshi Takanaka
   * is 高中正義), so they're looked up by alias and their releases searched by id; those candidates
   * come back with artistFound set.
   */
  async function searchAlbumCandidates(artist, title, signal) {
    const part = (name, text) => `(${name}:${phrase(text.trim())}^3 OR ${name}:(${fuzzyTerms(text)}))`;
    const titlePart = `(${part('releasegroup', title)} OR ${part('alias', title)})`;
    const groupsFor = async (artistPart, extra) => {
      const data = await get('release-group', { query: `${artistPart} AND ${titlePart}`, limit: 25 }, signal);
      return (data['release-groups'] || []).map((group) => ({
        releaseGroupId: group.id,
        title: group.title,
        artist: creditName(group['artist-credit']),
        artistId: mainArtistId(group['artist-credit']),
        year: yearOf(group['first-release-date']),
        primaryType: group['primary-type'] || null,
        secondaryTypes: group['secondary-types'] || [],
        ...extra,
      }));
    };
    const byName = await groupsFor(part('artist', artist), {});
    if (byName.length) return byName;
    const name = phrase(artist.trim());
    const data = await get('artist', { query: `alias:${name} OR artist:${name}`, limit: 3 }, signal);
    const ids = (data.artists || []).filter((found) => (found.score || 0) >= 95).map((found) => `"${found.id}"`);
    return ids.length ? groupsFor(`arid:(${ids.join(' OR ')})`, { artistFound: true }) : [];
  }

  async function searchArtists(name) {
    const data = await get('artist', { query: field('artist', name.trim()), limit: 8 });
    return (data.artists || []).map((artist) => ({
      id: artist.id,
      name: artist.name,
      disambiguation: artist.disambiguation || '',
      type: artist.type || '',
      country: artist.country || '',
      score: artist.score,
    }));
  }

  // A release group as the discography keeps it, before any of its releases are looked at.
  function newGroup(group) {
    return {
      id: group.id,
      title: group.title,
      date: group['first-release-date'] || '',
      primaryType: group['primary-type'] || null,
      secondaryTypes: group['secondary-types'] || [],
      vinyl: false,
      small: false,
      cd: false,
      cassette: false,
      deluxe: null,
    };
  }

  /*
   * Folds one release into its release group: an LP or 12" pressing sets vinyl, a 45 or 10" one
   * small, a CD cd and a cassette cassette. A release that says deluxe or expanded, when its album's own title doesn't, goes into the
   * group's deluxe entry instead, which every such release of the album shares. The entry is named
   * "Deluxe" if any of them says so.
   */
  function addRelease(byId, release) {
    const found = release['release-group'];
    if (!found || !found.id) return;
    if (!byId.has(found.id)) byId.set(found.id, newGroup(found));
    const group = byId.get(found.id);
    const formats = formatsOf(release);
    const mark = (entry) => {
      if (formats.some((format) => LARGE_VINYL.test(format))) entry.vinyl = true;
      if (formats.some((format) => SMALL_VINYL.test(format))) entry.small = true;
      const medium = mediumOf(formats);
      if (medium === 'cd' || medium === 'cassette') entry[medium] = true;
    };
    const words = `${release.title || ''} ${release.disambiguation || ''}`;
    if (!DELUXE_WORDS.test(words) || DELUXE_WORDS.test(group.title)) {
      mark(group);
      return;
    }
    const entry = group.deluxe || (group.deluxe = { title: `${group.title} (Expanded Edition)`, date: '', vinyl: false, small: false, cd: false, cassette: false, releaseIds: [] });
    entry.releaseIds.push(release.id);
    if (/\bdeluxe\b/i.test(words)) entry.title = `${group.title} (Deluxe Edition)`;
    mark(entry);
    if (release.date && (!entry.date || release.date < entry.date)) entry.date = release.date;
  }

  // Every album, EP and single credited to the artist, 100 at a time, added to byId.
  async function browseGroups(artistId, byId, signal, onPage) {
    let loaded = 0;
    let total = 0;
    for (let page = 0; page < MAX_DISCOGRAPHY_PAGES; page++) {
      const data = await get('release-group', { artist: artistId, type: 'album|ep|single', limit: 100, offset: loaded }, signal);
      total = data['release-group-count'] || 0;
      const batch = data['release-groups'] || [];
      for (const group of batch) if (!byId.has(group.id)) byId.set(group.id, newGroup(group));
      loaded += batch.length;
      onPage(loaded, total);
      if (!batch.length || loaded >= total) break;
    }
    return { total, truncated: loaded < total };
  }

  /*
   * An artist's albums, EPs and singles. Each says whether the original has an LP or 12" pressing
   * (vinyl), a 45 or 10" one (small), a CD (cd) and a cassette (cassette), and carries a `deluxe` entry, with the same flags,
   * when MusicBrainz has a deluxe or expanded edition filed under it. One browse gives the flags for
   * all three media, so switching between them asks for nothing.
   *
   * Studio albums come first, from one search, so they can show at once. Then the artist's official
   * and promotional releases are browsed 100 at a time with their formats. Browsing pages through the
   * database in a fixed order. Paging through a search doesn't: MusicBrainz returns results that tie
   * on score in a different order each time, which used to lose about a fifth of the pressings.
   * Bootlegs, pseudo-releases and releases with no status don't count.
   *
   * Release groups with no official or promotional release, mostly bootlegs, are left out. They only
   * show with Vinyl only (or CD only, or Cassette only) off, and addAllReleaseGroups fetches them
   * then. An artist with more studio albums than one search page holds gets every group up front
   * instead (allGroups).
   *
   * onProgress gets { step, loaded, total, discography } after each request, with what's known so far.
   * Pass a signal to stop it.
   */
  async function getDiscography(artistId, onProgress, { signal } = {}) {
    const byId = new Map();
    const state = { total: 0, truncated: false, releasesComplete: true, allGroups: false };
    // A copy, since later pages keep changing the groups.
    const copy = (group) => ({ ...group, deluxe: group.deluxe && { ...group.deluxe, releaseIds: [...group.deluxe.releaseIds] } });
    const snapshot = () => ({ ...state, groups: [...byId.values()].map(copy), total: state.allGroups ? state.total : byId.size });
    const report = (step) => (loaded, total) => onProgress && onProgress({ step, loaded, total, discography: snapshot() });

    const query = `arid:"${artistId}" AND primarytype:album AND NOT secondarytype:[* TO *]`;
    const studio = await get('release-group', { query, limit: 100 }, signal);
    const albums = studio['release-groups'] || [];
    if ((studio.count || 0) > albums.length) {
      Object.assign(state, await browseGroups(artistId, byId, signal, report('groups')), { allGroups: true });
    } else {
      for (const group of albums) byId.set(group.id, newGroup(group));
      report('studio')(albums.length, albums.length);
    }

    let loaded = 0;
    let total = 0;
    for (let page = 0; page < MAX_RELEASE_PAGES; page++) {
      const data = await get('release', {
        artist: artistId, type: 'album|ep|single', status: 'official|promotion', inc: 'media+release-groups', limit: 100, offset: loaded,
      }, signal);
      total = data['release-count'] || 0;
      const batch = data.releases || [];
      for (const release of batch) addRelease(byId, release);
      loaded += batch.length;
      report('releases')(loaded, total);
      if (!batch.length || loaded >= total) break;
    }
    state.releasesComplete = loaded >= total;
    return snapshot();
  }

  // The discography with every album, EP and single added, including those with no official release.
  // onProgress gets { step: 'groups', loaded, total }.
  async function addAllReleaseGroups(discography, artistId, onProgress, { signal } = {}) {
    const byId = new Map(discography.groups.map((group) => [group.id, group]));
    const done = await browseGroups(artistId, byId, signal, (loaded, total) => onProgress && onProgress({ step: 'groups', loaded, total }));
    return { ...discography, ...done, groups: [...byId.values()], allGroups: true };
  }

  // ---------- Pressings ----------

  /*
   * One release as the pressing picker shows it. note and annotation are the text that may name the
   * vinyl's color. front says the Cover Art Archive holds the pressing's own front cover. extraArt
   * says it holds more than a front and back cover, so a photo of the disc may be among them.
   */
  function pressingFromRelease(release) {
    // "Columbia / Legacy 19075883491" when two labels share a catalog number. The same number written
    // with and without spaces or dashes, like "KLP-893" and "KLP 893", shows once.
    const byNumber = new Map();
    for (const info of release['label-info'] || []) {
      const number = info['catalog-number'] && info['catalog-number'] !== '[none]' ? info['catalog-number'] : '';
      const name = info.label && info.label.name !== '[no label]' ? info.label.name : '';
      const key = number.toLowerCase().replace(/[^a-z0-9]/g, '');
      const entry = byNumber.get(key) || byNumber.set(key, { number, names: [] }).get(key);
      if (name && !entry.names.includes(name)) entry.names.push(name);
    }
    const labels = [...byNumber.values()].map(({ number, names }) => [names.join(' / '), number].filter(Boolean).join(' ')).filter(Boolean);
    const art = release['cover-art-archive'] || {};
    return {
      id: release.id,
      title: release.title || '',
      date: release.date || '',
      country: release.country || '',
      labels: labels.join(', '),
      media: mediaLabel(formatsOf(release)),
      disambiguation: release.disambiguation || '',
      annotation: release.annotation || '',
      front: Boolean(art.front),
      extraArt: Number(art.count) > Number(Boolean(art.front)) + Number(Boolean(art.back)),
    };
  }

  const PRESSING_INC = 'media+annotation+labels';
  const isPressing = (release, medium) => mediumOf(formatsOf(release)) === medium && release.status !== 'Pseudo-Release';

  // An album's pressings on a medium, 100 releases at a time. onPage gets the pressings found so far,
  // and how many of the album's releases have been read out of how many.
  async function getPressings(releaseGroupId, onPage, { signal, medium = 'vinyl' } = {}) {
    const found = [];
    let loaded = 0;
    for (let page = 0; page < MAX_RELEASE_PAGES; page++) {
      const data = await get('release', { 'release-group': releaseGroupId, inc: PRESSING_INC, limit: 100, offset: loaded }, signal);
      const batch = data.releases || [];
      found.push(...batch.filter((release) => isPressing(release, medium)).map(pressingFromRelease));
      loaded += batch.length;
      const total = data['release-count'] || loaded;
      if (onPage) onPage(found.slice(), { loaded, total });
      if (!batch.length || loaded >= total) break;
    }
    return found;
  }

  // One pressing, as getPressings describes it.
  async function getPressing(releaseId, { signal } = {}) {
    return pressingFromRelease(await get(`release/${releaseId}`, { inc: PRESSING_INC }, signal));
  }

  /*
   * A release's images in the Cover Art Archive that the app keeps with a pressing: the id of its first
   * photo of the disc ("Medium") and of its own front cover, each null when it has none. discs are all
   * its disc photos, with a set's later discs last. The archive has no rate limit like MusicBrainz's,
   * so this doesn't wait in its queue.
   */
  const LATER_DISC = /\b(?:dis[ck]|cd)\s*(?:[2-9]|1\d|two|three|four)\b/i;
  async function findReleaseArt(releaseId, { signal } = {}) {
    const res = await fetch(`${CAA_RELEASES}${releaseId}`, { signal });
    if (res.status === 404) return { disc: null, front: null, discs: [] };
    if (!res.ok) throw new Error(`The Cover Art Archive returned an error (${res.status}).`);
    const images = (await res.json()).images || [];
    const idOf = (image) => (image ? String(image.id) : null);
    const discs = images.filter((img) => (img.types || []).includes('Medium'));
    const later = (img) => Number(LATER_DISC.test(img.comment || ''));
    return {
      disc: idOf(discs[0]),
      discs: discs.slice().sort((a, b) => later(a) - later(b)).map(idOf),
      front: idOf(images.find((img) => img.front === true) || images.find((img) => (img.types || []).includes('Front'))),
    };
  }

  // MusicBrainz's "Various Artists". Its genres say nothing about one compilation.
  const VARIOUS_ARTISTS = '89ad4ac3-39f7-470e-963a-56509c546377';

  /*
   * The genres voters gave a release group, and its artist's when the release group's aren't `enough`
   * on their own: one request, or two. By default the album's are enough when any has a vote; pass
   * `enough` to decide otherwise. Pass the artist's id when you know it, and an `artists` Map to keep
   * artists' genres in, so records by the same artist share one artist lookup.
   * Resolves to { album: [{ name, count }], artist: [{ name, count }] }.
   */
  async function lookupGenres({ releaseGroupId, artistId }, { signal, artists, enough = (album) => album.some((genre) => genre.count > 0) } = {}) {
    // Something merged away or deleted on MusicBrainz (404) has no genres to give.
    const lookUp = (path, inc) => get(path, { inc }, signal).catch((e) => {
      if (e.status === 404) return {};
      throw e;
    });
    let album = [];
    let artist = artistId || null;
    if (releaseGroupId) {
      const data = (await lookUp(`release-group/${encodeURIComponent(releaseGroupId)}`, 'genres+artist-credits')) || {};
      album = Array.isArray(data.genres) ? data.genres : [];
      artist = mainArtistId(data['artist-credit']) || artist;
    }
    if (enough(album) || !artist || artist === VARIOUS_ARTISTS) return { album, artist: [] };
    if (artists && artists.has(artist)) return { album, artist: artists.get(artist) };
    const data = (await lookUp(`artist/${encodeURIComponent(artist)}`, 'genres')) || {};
    const genres = Array.isArray(data.genres) ? data.genres : [];
    if (artists) artists.set(artist, genres);
    return { album, artist: genres };
  }

  function coverUrl(releaseGroupId, size) {
    return `${COVERS}${releaseGroupId}/front-${size}`;
  }

  // ---------- A record's details ----------

  // One lookup returns the tracklist with lengths and side numbers, the labels, the people and places
  // credited on the release and its recordings, the links to Discogs and Wikidata, and the genres.
  const DETAILS_INC = 'recordings+artist-credits+labels+artist-rels+place-rels+url-rels+release-groups+genres+release-group-level-rels+recording-level-rels';
  const MAX_CREDIT_ROLES = 60;
  const MAX_CREDIT_NAMES = 20;
  const MAX_PHOTOS = 12;

  // Credit roles by relationship type, and the order the first ones show in. Anything else shows by
  // its own name, in the order it first appears.
  const CREDIT_ROLES = {
    producer: 'Producer',
    'recorded at': 'Recorded at',
    engineer: 'Engineer',
    recording: 'Recorded by',
    mix: 'Mixed by',
    'mixed at': 'Mixed at',
    mastering: 'Mastered by',
    'mastered at': 'Mastered at',
    'engineered at': 'Engineered at',
    'produced at': 'Produced at',
    audio: 'Audio engineer',
    sound: 'Sound engineer',
    'design/illustration': 'Design and illustration',
    'graphic design': 'Graphic design',
    'art direction': 'Art direction',
    'liner notes': 'Liner notes',
    'performing orchestra': 'Orchestra',
    vocal: 'Vocals',
  };
  const ROLE_ORDER = ['Producer', 'Recorded at', 'Engineer', 'Recorded by', 'Mixed by', 'Mixed at', 'Mastered by', 'Mastered at'];
  // Words MusicBrainz adds to a role that change what it is called, like "executive" producer.
  const ROLE_PREFIXES = ['executive', 'co', 'associate', 'assistant', 'additional'];
  const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

  function creditRole(relation) {
    const type = relation.type || '';
    const attributes = (relation.attributes || []).map((attribute) => String(attribute).toLowerCase());
    if (type === 'instrument') {
      const instruments = attributes.filter((attribute) => !['additional', 'guest', 'solo'].includes(attribute));
      return instruments.length ? capitalize(instruments.join(' and ')) : 'Instruments';
    }
    if (type === 'vocal') {
      const voices = attributes.filter((attribute) => !['additional', 'guest', 'solo'].includes(attribute));
      return voices.length ? capitalize(voices.join(' and ')) : 'Vocals';
    }
    const base = CREDIT_ROLES[type] || capitalize(type);
    const prefix = ROLE_PREFIXES.find((word) => attributes.includes(word));
    if (!prefix) return base;
    return prefix === 'co' ? `Co-${base.toLowerCase()}` : `${capitalize(prefix)} ${base.toLowerCase()}`;
  }

  // People and places credited on the release, then on its recordings: [{ role, names }], with the
  // usual studio credits first.
  function creditsOf(release) {
    const roles = new Map();
    const add = (relation) => {
      const target = relation['target-type'] === 'artist' ? relation.artist : relation['target-type'] === 'place' ? relation.place : null;
      if (!target || !target.name || !relation.type) return;
      const role = creditRole(relation);
      if (!roles.has(role)) {
        if (roles.size >= MAX_CREDIT_ROLES) return;
        roles.set(role, []);
      }
      const names = roles.get(role);
      const name = relation['target-credit'] || target.name;
      if (!names.includes(name) && names.length < MAX_CREDIT_NAMES) names.push(name);
    };
    (release.relations || []).forEach(add);
    for (const medium of release.media || []) {
      for (const track of medium.tracks || []) (((track.recording || {}).relations) || []).forEach(add);
    }
    const rank = (role) => (ROLE_ORDER.includes(role) ? ROLE_ORDER.indexOf(role) : ROLE_ORDER.length);
    return [...roles].map(([role, names], i) => ({ role, names, i }))
      .sort((a, b) => rank(a.role) - rank(b.role) || a.i - b.i)
      .map(({ role, names }) => ({ role, names }));
  }

  // Discogs, Wikipedia and MusicBrainz. Wikipedia comes from its own link or, more often, from the
  // album's Wikidata entry, which sends you on to the English article.
  function linksOf(release) {
    const urls = (relations) => (relations || []).filter((relation) => relation.url && relation.url.resource);
    const find = (relations, type, test = () => true) => {
      const found = urls(relations).find((relation) => relation.type === type && test(relation.url.resource));
      return found ? found.url.resource : null;
    };
    const group = release['release-group'] || {};
    const links = { musicbrainz: `https://musicbrainz.org/release/${release.id}` };
    const discogs = find(release.relations, 'discogs') || find(group.relations, 'discogs');
    if (discogs) links.discogs = discogs;
    const wikipedia = find(release.relations, 'wikipedia', (url) => /\/\/en\./.test(url)) || find(group.relations, 'wikipedia', (url) => /\/\/en\./.test(url));
    const wikidata = find(release.relations, 'wikidata') || find(group.relations, 'wikidata');
    const entity = wikidata && /\/(Q\d+)$/.exec(wikidata);
    if (wikipedia) links.wikipedia = wikipedia;
    else if (entity) links.wikipedia = `https://www.wikidata.org/wiki/Special:GoToLinkedPage/enwiki/${entity[1]}`;
    return links;
  }

  // The album's genres, most voted first. The album's own count for more than the one release's.
  function genresOf(release) {
    const group = release['release-group'] || {};
    const pick = (list) => (list || []).filter((genre) => genre && genre.name).sort((a, b) => (b.count || 0) - (a.count || 0)).map((genre) => genre.name);
    const names = [...pick(group.genres), ...pick(release.genres)];
    return [...new Set(names)].slice(0, 5);
  }

  /*
   * The parts of a release lookup the record page shows, about 2 KB instead of the 80 to 200 KB
   * MusicBrainz sends: the pressing's facts, the tracks on each medium, the genres, the credits and
   * the links. Track lengths are in milliseconds, or null when MusicBrainz has none.
   */
  function trimRelease(release) {
    const pressing = pressingFromRelease(release);
    const names = [];
    const numbers = [];
    const seen = new Set();
    for (const info of release['label-info'] || []) {
      const name = info.label && info.label.name !== '[no label]' ? info.label.name : '';
      if (name && !names.includes(name)) names.push(name);
      const number = info['catalog-number'] && info['catalog-number'] !== '[none]' ? info['catalog-number'] : '';
      const key = number.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (number && !seen.has(key)) {
        seen.add(key);
        numbers.push(number);
      }
    }
    const group = release['release-group'] || {};
    return {
      id: release.id,
      title: release.title || '',
      date: release.date || '',
      country: release.country || '',
      barcode: release.barcode || '',
      label: names.join(' / '),
      catalog: numbers.join(', '),
      format: pressing.media,
      note: release.disambiguation || '',
      groupDate: group['first-release-date'] || '',
      media: (release.media || []).map((medium) => ({
        format: medium.format || '',
        title: medium.title || '',
        tracks: (medium.tracks || []).map((track) => ({
          number: String(track.number || track.position || ''),
          title: track.title || (track.recording && track.recording.title) || '',
          length: Number(track.length || (track.recording && track.recording.length)) || null,
        })),
      })),
      genres: genresOf(release),
      credits: creditsOf(release),
      links: linksOf(release),
    };
  }

  /*
   * Tracks grouped the way they sit on the record: [{ side, label, tracks, length }]. Vinyl numbers
   * its tracks by side, like "A1" or "B3", and some pressings spell the side out as on the sleeve,
   * like "ONE 1" and "TWO 1". A medium numbered that way groups by side, and a spelled out side's
   * tracks show just their number. A medium numbered 1, 2, 3, like the CD in a box set, is one
   * group: "Disc 2" and so on, or no label when it's the only medium. length is the group's
   * running time in milliseconds, or null when a track has no length.
   */
  const SIDE_NUMBER = /^([A-Z]+)(?:[\s.\-]*(\d.*))?$/i;

  function groupSides(media) {
    const discs = (media || []).length;
    const groups = [];
    const byKey = new Map();
    (media || []).forEach((medium, m) => {
      const tracks = medium.tracks || [];
      const bySide = tracks.length > 0 && tracks.every((track) => SIDE_NUMBER.test(String(track.number || '').trim()));
      for (const track of tracks) {
        let key = `disc-${m}`;
        let number = track.number;
        let label = discs > 1 ? `Disc ${m + 1}` : '';
        let side = null;
        if (bySide) {
          const [, letters, rest] = SIDE_NUMBER.exec(String(track.number).trim());
          side = letters.toUpperCase();
          key = `side-${side}`;
          const word = side.length > 2;
          label = `Side ${word ? side.charAt(0) + side.slice(1).toLowerCase() : side}`;
          if (word) number = rest || side;
        }
        if (!byKey.has(key)) {
          const group = { side, label, tracks: [] };
          byKey.set(key, group);
          groups.push(group);
        }
        byKey.get(key).tracks.push({ number, title: track.title, length: track.length });
      }
    });
    for (const group of groups) {
      group.length = group.tracks.every((track) => track.length) ? group.tracks.reduce((sum, track) => sum + track.length, 0) : null;
    }
    return groups;
  }

  // 263000 → "4:23"; an hour or more → "1:02:05".
  function duration(ms) {
    if (!ms) return '';
    const total = Math.round(ms / 1000);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = String(total % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
  }

  async function getReleaseDetails(releaseId, { signal } = {}) {
    return trimRelease(await get(`release/${releaseId}`, { inc: DETAILS_INC }, signal));
  }

  // The release whose tracklist stands for an album when you haven't said which pressing you have:
  // the earliest release on your medium alone, then the earliest with anything on it, then the earliest
  // of all. Also says how many pressings on that medium MusicBrainz lists, and gives them as editions.
  // One request, of up to 100 releases.
  async function pickAlbumRelease(releaseGroupId, { signal, medium = 'vinyl' } = {}) {
    const data = await get('release', { 'release-group': releaseGroupId, inc: PRESSING_INC, limit: 100 }, signal);
    const releases = (data.releases || []).filter((release) => !SKIPPED_STATUSES.includes(release.status));
    const pressings = releases.filter((release) => isPressing(release, medium));
    // A plain vinyl pressing stands for the album better than a box set that adds CDs.
    const plain = pressings.filter((release) => formatsOf(release).every((format) => ON_MEDIUM[medium].format.test(format)));
    const byDate = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.status === 'Official' ? -1 : 0) - (b.status === 'Official' ? -1 : 0);
    const pick = (plain.length ? plain : pressings.length ? pressings : releases).slice().sort(byDate)[0];
    return { releaseId: pick ? pick.id : null, pressings: pressings.length, total: data['release-count'] || releases.length, editions: pressings.map(pressingFromRelease) };
  }

  // The ids of the editions with more photos in the Cover Art Archive than their covers, so maybe one of
  // the disc: the release given first, then the ones most like it, by year and then by country.
  function editionsWithPhotos(editions, releaseId) {
    const like = editions.find((item) => item.id === releaseId) || {};
    const apart = (item) => (item.id === releaseId ? -1 : Math.abs((yearOf(item.date) || 9999) - (yearOf(like.date) || 9999)) + (item.country === like.country ? 0 : 0.5));
    return editions.filter((item) => item.extraArt).sort((a, b) => apart(a) - apart(b)).map((item) => item.id);
  }

  // The Cover Art Archive's images of a release, trimmed to { id, types, comment }: the front and back
  // covers, and often photos of the disc, the inner sleeve or the booklet. An empty list when there
  // are none. The archive has no rate limit like MusicBrainz's, so this doesn't wait in its queue.
  function trimCoverArt(data) {
    return ((data && data.images) || []).slice(0, MAX_PHOTOS).map((image) => ({
      id: String(image.id),
      types: (image.types || []).filter((type) => typeof type === 'string'),
      comment: typeof image.comment === 'string' ? image.comment.slice(0, 60) : '',
    }));
  }

  async function getCoverArtList(releaseId, { signal } = {}) {
    const res = await fetch(`${CAA_RELEASES}${releaseId}`, { signal });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`The Cover Art Archive returned an error (${res.status}).`);
    return trimCoverArt(await res.json());
  }

  function releaseImageUrl(releaseId, imageId, size = 250) {
    return `${CAA_RELEASES}${releaseId}/${imageId}-${size}.jpg`;
  }

  // A release's own front cover, for when its image id isn't known yet.
  function releaseFrontUrl(releaseId, size = 250) {
    return `${CAA_RELEASES}${releaseId}/front-${size}`;
  }

  return {
    search,
    searchReleaseGroups,
    searchBarcode,
    discogsBarcode,
    searchArtists,
    searchAlbumCandidates,
    looksLikeBarcode,
    getDiscography,
    addAllReleaseGroups,
    lookupGenres,
    busy: () => active > 0,
    coverUrl,
    getPressings,
    getPressing,
    findReleaseArt,
    getReleaseDetails,
    pickAlbumRelease,
    editionsWithPhotos,
    getCoverArtList,
    releaseImageUrl,
    releaseFrontUrl,
    trimRelease,
    trimCoverArt,
    groupSides,
    duration,
    yearOf,
    internals: { field, formatFromMedia, mediaLabel, creditName, sameRecord },
  };
});
