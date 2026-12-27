/*
 * Record storage and matching helpers.
 * Loaded as a plain script in the browser (window.Alexandria.store), after js/xlsx.js and js/vinyl.js, and with require() in Node tests.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = node ? factory(require('./xlsx.js'), require('./vinyl.js')) : factory(root.Alexandria.xlsx, root.Alexandria.vinyl);
  if (node) module.exports = api;
  else (root.Alexandria = root.Alexandria || {}).store = api;
})(typeof self !== 'undefined' ? self : this, function (xlsx, vinyl) {
  'use strict';

  const KEYS = {
    records: 'alexandria.records.v1',
    wishlist: 'alexandria.wishlist.v1',
    confirmed: 'alexandria.confirmed.v2', // releases you've confirmed came out on vinyl, CD or cassette, and when (v2: with times)
    deleted: 'alexandria.deleted.v1', // what you deleted and when, so syncing another device's copy doesn't bring it back
    discographies: 'alexandria.discographies.v8', // v8: which releases came out on cassette, beside vinyl and CD
    details: 'alexandria.details.v1', // what the record page shows from MusicBrainz and the Cover Art Archive, by release
    prefs: 'alexandria.prefs.v1',
  };
  // Discography caches nothing reads anymore, which createStore deletes.
  const OLD_DISCOGRAPHIES = ['alexandria.discographies.v6', 'alexandria.discographies.v7'];
  // Keys saved before the app was called Alexandria. createStore moves each renamed one to its
  // current key and deletes the rest. These are the only places the old names may appear.
  const PRE_ALEXANDRIA_KEYS = {
    renamed: [
      ['recordcatalog.records.v1', KEYS.records],
      ['recordcatalog.wishlist.v1', KEYS.wishlist],
      ['recordcatalog.confirmed.v2', KEYS.confirmed],
      ['recordcatalog.deleted.v1', KEYS.deleted],
      ['recordcatalog.prefs.v1', KEYS.prefs],
      // Copies that couldn't be read, kept aside by loadList.
      ['recordcatalog.records.v1.unreadable', `${KEYS.records}.unreadable`],
      ['recordcatalog.wishlist.v1.unreadable', `${KEYS.wishlist}.unreadable`],
    ],
    // Confirmations saved as a plain list, before they had times. loadConfirmed upgrades them.
    confirmedV1: 'recordcatalog.confirmed.v1',
    dropped: ['recordcatalog.discographies.v1', 'recordcatalog.discographies.v2', 'recordcatalog.discographies.v3', 'recordcatalog.discographies.v4', 'recordcatalog.discographies.v5', 'recordcatalog.discographies.v6'],
  };

  // The formats offered for each medium, the usual one first.
  const FORMATS = {
    vinyl: ['LP', 'Double LP', 'EP', '45', '10"', '12" single', 'Box set', 'Other'],
    cd: ['CD', 'Double CD', 'CD single', 'CD box set'],
    cassette: ['Cassette', 'Double cassette', 'Cassette single'],
  };
  const MEDIA = Object.keys(FORMATS);
  // A record's format decides its medium. A format the app doesn't know counts as vinyl.
  const mediumOf = (record) => MEDIA.find((medium) => FORMATS[medium].includes(record.format)) || 'vinyl';
  // How a message names each medium, as in "on CD".
  const MEDIUM_NAMES = { vinyl: 'vinyl', cd: 'CD', cassette: 'cassette' };
  // 45s (7") and 10" records are only offered when the person turns them on.
  const SMALL_FORMATS = ['45', '10"'];
  // Owning a record in one of these formats shows its release came out on that medium ("Other" might not be vinyl).
  const CONFIRMING_FORMATS = Object.values(FORMATS).flat().filter((format) => format !== 'Other');

  // Formats renamed since earlier versions, fixed up when records are read.
  const RENAMED_FORMATS = { '7" single': '45' };
  const currentFormat = (format) => RENAMED_FORMATS[format] || format;

  // Buckets for the discography filters, in display order.
  const CATEGORIES = [
    { key: 'album', label: 'Studio albums' },
    { key: 'ep', label: 'EPs' },
    { key: 'single', label: 'Singles' },
    { key: 'live', label: 'Live' },
    { key: 'compilation', label: 'Compilations' },
    { key: 'other', label: 'Other' },
  ];

  const DAY = 24 * 60 * 60 * 1000;
  // A saved discography is refreshed in the background once it's a week old, and shown while that
  // happens. After four weeks it's deleted, and the artist loads from scratch.
  const DISCOGRAPHY_FRESH_FOR = 7 * DAY;
  const DISCOGRAPHY_KEPT_FOR = 28 * DAY;
  // A record page's details follow the same rules: fresh for a week, then refreshed behind the page,
  // and dropped after four weeks.
  const DETAILS_FRESH_FOR = 7 * DAY;
  const DETAILS_KEPT_FOR = 28 * DAY;

  const now = () => new Date().toISOString();
  // The time of a change nobody wrote down, like a confirmation saved before they had times. Older than any real change.
  const UNKNOWN_TIME = new Date(0).toISOString();

  // ---------- Text matching ----------

  // Parenthetical notes like "(2009 Remaster)" are dropped so a reissue matches the original title.
  const EDITION_WORDS = /remaster|deluxe|edition|anniversary|expanded|reissue|version|bonus|mono|stereo/;

  // Letters that Unicode normalization leaves alone but people type as plain ASCII.
  const LETTERS = { æ: 'ae', œ: 'oe', ø: 'o', ß: 'ss', ð: 'd', þ: 'th', ł: 'l', đ: 'd', ı: 'i' };

  function fold(text) {
    return String(text || '')
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .toLowerCase()
      .replace(/[æœøßðþłđı]/g, (ch) => LETTERS[ch])
      .replace(/&/g, ' and ');
  }

  function squash(text) {
    return text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function normTitle(title) {
    const folded = fold(title).replace(/\s*[([][^)\]]*[)\]]/g, (note) => (EDITION_WORDS.test(note) ? '' : note));
    return squash(folded) || fold(title).trim();
  }

  function normArtist(name) {
    return squash(fold(name)).replace(/^the /, '') || fold(name).trim();
  }

  function parseYear(value) {
    const match = /^\s*(\d{4})/.exec(value == null ? '' : String(value));
    return match ? Number(match[1]) : null;
  }

  // A cover's main color, as the app reads it: "rgb(12 34 56)".
  const COVER_COLOR = /^rgb\(\d{1,3} \d{1,3} \d{1,3}\)$/;
  // Which cover a record shows, so its saved color can be dropped when that changes: your own image,
  // its pressing's front image id, or '' for the album's cover.
  const shownCover = (record) => record.ownCover || vinyl.shownFront(record) || '';
  // A record whose shown cover changed from before's no longer has the right color saved.
  const recolored = (record, before) => (shownCover(record) === shownCover(before) ? record : { ...record, coverColor: null });

  /*
   * A cover you added yourself is a small JPEG kept in the record as a data: address, so it syncs and
   * goes into backups with it. The limits keep room for the records: browsers save about 5 MB for a
   * site, and a synced bucket holds up to 400,000 characters (js/sync.js).
   */
  const OWN_COVER_LENGTH = 40000;
  const OWN_COVERS_TOTAL = 1200000;
  const OWN_COVER = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
  const cleanOwnCover = (value) => (typeof value === 'string' && value.length <= OWN_COVER_LENGTH && OWN_COVER.test(value) ? value : null);

  // What you typed about your pressing or edition. `note` is the vinyl's color, or what sets a CD's
  // edition apart. Null when nothing is filled in.
  const OWN_PRESSING = ['year', 'country', 'label', 'catalog', 'barcode', 'note'];
  const OWN_PRESSING_LENGTH = 80;
  function cleanOwnPressing(input) {
    if (!input || typeof input !== 'object') return null;
    const clean = {};
    for (const field of OWN_PRESSING) {
      const text = ['string', 'number'].includes(typeof input[field]) ? String(input[field]).replace(/\s+/g, ' ').trim().slice(0, OWN_PRESSING_LENGTH) : '';
      if (text) clean[field] = text;
    }
    return Object.keys(clean).length ? clean : null;
  }

  function newId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function cleanRecord(input) {
    const artist = String(input.artist || '').trim();
    const title = String(input.title || '').trim();
    if (!artist || !title) throw new Error('Artist and title are both required.');
    const format = currentFormat(String(input.format || '').trim()) || 'LP';
    const isVinyl = mediumOf({ format }) === 'vinyl';
    const ownCover = cleanOwnCover(input.ownCover);
    const ownPressing = cleanOwnPressing(input.ownPressing);
    return {
      id: input.id ? String(input.id) : newId(),
      artist,
      title,
      year: parseYear(input.year),
      format,
      notes: String(input.notes || '').trim(),
      artistId: input.artistId || null,
      releaseGroupId: input.releaseGroupId || null,
      releaseId: input.releaseId || null,
      // Left out when empty, so other records are saved as before. They come right before coverColor
      // because a version of the app that doesn't know them drops them, and with the same change time
      // mergeEntries then keeps the copy that has them.
      ...(ownCover ? { ownCover } : {}),
      ...(ownPressing ? { ownPressing } : {}),
      coverColor: COVER_COLOR.test(input.coverColor) ? input.coverColor : null,
      // The vinyl color you chose for your copy, { color, pattern }, or null to go by the pressing. A CD has none.
      vinyl: isVinyl ? vinyl.cleanVinyl(input.vinyl) : null,
      // What MusicBrainz and the Cover Art Archive say about the pressing, looked up once and kept.
      pressing: vinyl.cleanPressing(input.pressing),
      // You chose the album's cover over your pressing's own front cover.
      albumCover: input.albumCover === true,
      // When the colored pressing finder checked the album's pressings, and the colored looks it found.
      colorCheck: isVinyl ? cleanColorCheck(input.colorCheck) : null,
      // Imported records wait for a MusicBrainz lookup to fill in covers and years.
      pendingLookup: Boolean(input.pendingLookup),
      ...cleanGenres(input),
      addedAt: input.addedAt || now(),
      // When this copy last changed, so two devices can tell which copy of a record is newer.
      updatedAt: now(),
      // A field added to records from here on goes at the end, right above `newer`. See FIELDS.
      ...(input.newer && Object.keys(input.newer).length ? { newer: input.newer } : {}),
    };
  }

  // ---------- Genres ----------

  // A record keeps the top few genres MusicBrainz voters gave its album, or its artist when the album
  // has none, as MusicBrainz names them ("alternative rock"), plus when it looked them up. `genre` is
  // what you typed in the edit dialog, and wins over the looked-up ones.
  const GENRES_KEPT = 3;
  const GENRE_LENGTH = 40;
  // A lookup that found no genres is tried again after this long, since voters add them over time.
  const GENRES_RECHECK_AFTER = 90 * DAY;
  const genreName = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, GENRE_LENGTH) : '');
  const isTime = (value) => typeof value === 'string' && Boolean(Date.parse(value));

  function cleanGenres(input) {
    const genres = [];
    for (const name of Array.isArray(input.genres) ? input.genres : []) {
      const clean = genreName(name);
      if (clean && !genres.includes(clean) && genres.length < GENRES_KEPT) genres.push(clean);
    }
    return { genres, genresCheckedAt: isTime(input.genresCheckedAt) ? input.genresCheckedAt : null, genre: genreName(input.genre) };
  }

  // An album's genres decide on their own when the top one has at least this many votes and no other
  // genre ties it. Fewer votes are often one listener's guess: Heaven or Las Vegas has "downtempo" at 2
  // votes, while Cocteau Twins have "dream pop" at 19.
  const ALBUM_VOTES_NEEDED = 3;

  // A MusicBrainz genre list as a Map from each cleaned name to its votes, leaving out genres with no votes left.
  function genreVotes(list) {
    const votes = new Map();
    for (const item of Array.isArray(list) ? list : []) {
      const name = item && genreName(item.name).toLowerCase();
      const count = item ? Number(item.count) : 0;
      if (name && count > 0 && !(votes.get(name) >= count)) votes.set(name, count);
    }
    return votes;
  }

  // A MusicBrainz genre list as [{ name, count }], most votes first. Ties go to the genre with more votes
  // in `tiebreak`, another genre list, then alphabetically, so every device picks the same.
  function rankGenres(list, tiebreak = []) {
    const extra = genreVotes(tiebreak);
    return [...genreVotes(list)].map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || (extra.get(b.name) || 0) - (extra.get(a.name) || 0) || compareText(a.name, b.name));
  }

  // Whether an album's own genres are enough to pick from, without its artist's.
  function albumGenresDecide(albumGenres) {
    const [first, second] = rankGenres(albumGenres);
    return Boolean(first) && first.count >= ALBUM_VOTES_NEEDED && !(second && second.count === first.count);
  }

  /*
   * The genres to keep for a record, from MusicBrainz genre lists ({ name, count }), the first one being
   * the genre it sorts under. The album's own genres win when they have votes enough (ALBUM_VOTES_NEEDED),
   * with a tie at the top settled by the artist's votes. With fewer votes, the artist's genres win, and
   * the album's are used only when the artist has none.
   */
  function pickGenres(albumGenres, artistGenres) {
    const album = rankGenres(albumGenres, artistGenres);
    const artist = rankGenres(artistGenres);
    const decides = album.length && album[0].count >= ALBUM_VOTES_NEEDED;
    return (decides || !artist.length ? album : artist).slice(0, GENRES_KEPT).map((genre) => genre.name);
  }

  // A few genres MusicBrainz spells in ways a heading shouldn't.
  const GENRE_WORDS = { 'r&b': 'R&B', edm: 'EDM', idm: 'IDM', mpb: 'MPB', uk: 'UK', dj: 'DJ', 'j-pop': 'J-pop', 'k-pop': 'K-pop', 'j-rock': 'J-rock' };

  // How a genre shows as a heading: MusicBrainz's lowercase names get a capital, "alternative rock" as
  // "Alternative rock". A name you typed with capitals in it stays as you typed it.
  function displayGenre(name) {
    const clean = genreName(name);
    if (!clean || clean !== clean.toLowerCase()) return clean;
    const words = clean.split(' ').map((word) => GENRE_WORDS[word] || word);
    const [first, ...rest] = words;
    return [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(' ');
  }

  // The genre a record sorts under: yours, or the top one looked up. Null when there is neither.
  function primaryGenre(record) {
    const name = genreName(record.genre) || (Array.isArray(record.genres) ? genreName(record.genres[0]) : '');
    return name ? displayGenre(name) : null;
  }

  // What a record's genres were looked up from: its album, or its artist when it has no album link.
  const genreBasis = (record) => (record.releaseGroupId ? `rg:${record.releaseGroupId}` : record.artistId ? `artist:${record.artistId}` : '');

  // Whether a record's genres should be looked up: it is linked to MusicBrainz, and was never looked
  // up, or the lookup found nothing a while ago.
  function needsGenres(record, at = Date.now()) {
    if (!genreBasis(record)) return false;
    if (!isTime(record.genresCheckedAt)) return true;
    return !(record.genres || []).length && at - Date.parse(record.genresCheckedAt) > GENRES_RECHECK_AFTER;
  }

  /*
   * Looking up genres changes neither a record's change time nor anything you typed, so when two
   * devices hold copies with the same change time, or one device has an older copy with genres
   * filled in, the copy that wins a merge still takes the latest lookup for the same album. The
   * genre you typed (`genre`) is an edit, and goes with the copy that wins.
   */
  function withLatestGenres(winner, other) {
    if (!other || other === winner || genreBasis(other) !== genreBasis(winner)) return winner;
    const at = (record) => (isTime(record.genresCheckedAt) ? Date.parse(record.genresCheckedAt) : 0);
    const later = at(other) - at(winner) || compareText(JSON.stringify(other.genres || []), JSON.stringify(winner.genres || []));
    return later > 0 ? { ...winner, genres: other.genres, genresCheckedAt: other.genresCheckedAt } : winner;
  }

  // ---------- Colored pressing finder ----------

  /*
   * The finder checks the vinyl pressings of each album you haven't said the pressing or color of, and
   * keeps on the record what it found: { releaseGroupId, at, looks }, where looks are the colored
   * looks among the album's pressings (vinyl.pressingLooks), often none. Like a genre lookup, a check
   * isn't an edit: it keeps the record's change time, so a choice made on another device wins a sync.
   */
  function cleanColorCheck(input) {
    if (!input || typeof input !== 'object' || typeof input.releaseGroupId !== 'string' || !isTime(input.at)) return null;
    return { releaseGroupId: input.releaseGroupId, at: input.at, looks: vinyl.cleanLooks(input.looks) };
  }

  const checkedFor = (record) => Boolean(record.colorCheck && record.colorCheck.releaseGroupId === record.releaseGroupId);

  // Albums the finder can say something about: vinyl linked to MusicBrainz, with no pressing or color of your own.
  const colorUnknown = (record) => Boolean(mediumOf(record) === 'vinyl' && record.releaseGroupId && !record.releaseId && !record.vinyl && !record.ownPressing);

  // Whether the finder should check a record's album, which it does once.
  const needsColorCheck = (record) => colorUnknown(record) && !checkedFor(record);

  // The records whose album has colored pressings and that are still undecided, latest check first.
  function colorFinds(records) {
    return records.filter((record) => colorUnknown(record) && checkedFor(record) && record.colorCheck.looks.length)
      .sort((a, b) => compareText(b.colorCheck.at, a.colorCheck.at) || compareText(a.id, b.id));
  }

  // The copy that wins a merge takes the other copy's check when its own is missing or older, as long
  // as both are for the same album.
  function withLatestColorCheck(winner, other) {
    if (!other || other === winner || !checkedFor(other) || other.releaseGroupId !== winner.releaseGroupId) return winner;
    if (checkedFor(winner) && compareText(other.colorCheck.at, winner.colorCheck.at) <= 0) return winner;
    return { ...winner, colorCheck: other.colorCheck };
  }

  /*
   * The records a scanned barcode is, from what musicbrainz.js search found for it: { results,
   * discogs }. results carry a release group, and an exact release (releaseId) when MusicBrainz knows
   * the barcode. A record matches by release group first. With none, a record typed in by hand matches
   * a result by artist and title, and any record matches the record Discogs named. `sameName(record,
   * other)` compares artist and title (musicbrainz.js sameRecord). Returns [{ record, result }], with
   * result null for a match on Discogs' name alone.
   */
  function scanMatches(records, { results = [], discogs = null }, sameName) {
    const found = new Map();
    const take = (record, result) => {
      if (!found.has(record.id)) found.set(record.id, { record, result });
    };
    for (const result of results) {
      for (const record of records) if (result.releaseGroupId && record.releaseGroupId === result.releaseGroupId) take(record, result);
    }
    if (!found.size) {
      for (const result of results) for (const record of records) if (!record.releaseGroupId && sameName(record, result)) take(record, result);
      if (discogs) for (const record of records) if (sameName(record, discogs)) take(record, null);
    }
    return [...found.values()];
  }

  /*
   * A page can keep running an older version of the app than the one that saved a record. Whatever a
   * saved record holds that this version doesn't know is kept as is under `newer`, through edits and
   * merges too, and goes back to the end of the record when it's saved, synced or backed up. New fields
   * sit at the end as well, so an older and a newer version write a record as the same text, and don't
   * sync it back and forth. This works for whole fields only: a new value inside a field that exists,
   * like another vinyl pattern, is still cleaned away by an older version.
   */
  const FIELDS = new Set([...Object.keys(cleanRecord({ artist: '-', title: '-' })), 'ownCover', 'ownPressing', 'newer']);
  function gatherNewer(saved) {
    const unknown = Object.entries(saved).filter(([field]) => !FIELDS.has(field));
    if (!unknown.length) return saved;
    const known = Object.fromEntries(Object.entries(saved).filter(([field]) => FIELDS.has(field)));
    return { ...known, newer: { ...known.newer, ...Object.fromEntries(unknown) } };
  }
  const spreadNewer = ({ newer, ...record }) => (newer ? { ...record, ...newer } : record);

  /*
   * Versions from before CDs keep one copy per album whatever its format, and versions from before
   * cassettes take a cassette for vinyl. A tab still running one, in this browser or on another
   * device, would drop the CD of an album you also have on vinyl, or the other way round, and take it
   * out of storage and Firebase. So a CD or a cassette is saved and synced with a mark on its title
   * and release group, which those versions read as another album and leave alone. The no-break space
   * tells the mark from a title you typed. It also sorts the marked copy as the newer one when an old
   * version holds the same record without it (see mergeEntries), so the two settle.
   */
  const MARKS = {
    cd: { title: '\u00a0(CD)', group: 'cd:' },
    cassette: { title: '\u00a0(Cassette)', group: 'cassette:' },
  };
  function packRecord(record) {
    const mark = MARKS[mediumOf(record)];
    return spreadNewer(mark
      ? { ...record, title: record.title + mark.title, releaseGroupId: record.releaseGroupId && mark.group + record.releaseGroupId }
      : record);
  }

  function unpackRecord(input) {
    const saved = gatherNewer(input);
    const { title, releaseGroupId } = saved;
    const marks = Object.values(MARKS);
    const marked = typeof title === 'string' && marks.find((mark) => title.endsWith(mark.title));
    const linked = typeof releaseGroupId === 'string' && marks.find((mark) => releaseGroupId.startsWith(mark.group));
    if (!marked && !linked) return saved;
    return {
      ...saved,
      title: marked ? title.slice(0, -marked.title.length) : title,
      releaseGroupId: linked ? releaseGroupId.slice(linked.group.length) : releaseGroupId,
    };
  }

  // A record as another copy of the app saved it, in a backup or on another device. It keeps the time
  // it last changed. Copies saved before records had that time count from when the record was added.
  function readRecord(input) {
    const record = cleanRecord(unpackRecord(input));
    record.updatedAt = typeof input.updatedAt === 'string' ? input.updatedAt : record.addedAt;
    return record;
  }

  // ---------- Collection helpers ----------

  function collectionArtists(records) {
    const byKey = new Map();
    for (const record of records) {
      const key = normArtist(record.artist);
      if (!byKey.has(key)) byKey.set(key, { key, name: record.artist, records: [] });
      byKey.get(key).records.push(record);
    }
    return [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
  }

  function sameArtist(record, artist) {
    if (record.artistId && artist.id) return record.artistId === artist.id;
    return normArtist(record.artist) === normArtist(artist.name);
  }

  function categoryOf(group) {
    const secondary = (group.secondaryTypes || []).map((type) => type.toLowerCase());
    if (secondary.includes('live')) return 'live';
    if (secondary.includes('compilation')) return 'compilation';
    if (secondary.length) return 'other';
    const primary = (group.primaryType || '').toLowerCase();
    return ['album', 'ep', 'single'].includes(primary) ? primary : 'other';
  }

  const SINGLE_FORMATS = ['45', '12" single', 'CD single', 'Cassette single'];
  const CATEGORY_RANK = { album: 0, ep: 1, single: 2, live: 3, compilation: 4, other: 5 };

  // When a title matches more than one release group (an album and its title single),
  // a single-format record goes to the single and anything else goes to the album.
  function matchRank(group, wantSingle) {
    const category = categoryOf(group);
    return wantSingle && category === 'single' ? -1 : CATEGORY_RANK[category];
  }

  // Deluxe and expanded editions add songs, so they get their own line next to the original.
  // musicbrainz.js uses the same words to find them.
  const DELUXE_WORDS = /\b(deluxe|expanded)\b/i;

  // What a confirmation is about: a release group, plus ":deluxe" for its deluxe edition, plus ":cd"
  // or ":cassette" for a confirmation that it came out on one. Matches the keys of compareDiscography's lines.
  function releaseKey(releaseGroupId, deluxe, medium) {
    return releaseGroupId ? `${releaseGroupId}${deluxe ? ':deluxe' : ''}${medium && medium !== 'vinyl' ? `:${medium}` : ''}` : null;
  }

  // You keep one copy of each album on each medium: the same release group, or the same artist and
  // title when either was typed in by hand, in the same edition (the original and its deluxe are
  // different albums).
  function sameAlbum(a, b) {
    if (mediumOf(a) !== mediumOf(b)) return false;
    if (DELUXE_WORDS.test(a.title) !== DELUXE_WORDS.test(b.title)) return false;
    if (a.releaseGroupId && b.releaseGroupId) return a.releaseGroupId === b.releaseGroupId;
    return normArtist(a.artist) === normArtist(b.artist) && normTitle(a.title) === normTitle(b.title);
  }

  // sameAlbum's two ways of matching as keys: by release group, or by artist and title.
  const editionOf = (record) => (DELUXE_WORDS.test(record.title) ? 'deluxe' : 'original');
  const groupKey = (record) => `${record.releaseGroupId}|${editionOf(record)}|${mediumOf(record)}`;
  const nameKey = (record) => `${normArtist(record.artist)}|${normTitle(record.title)}|${editionOf(record)}|${mediumOf(record)}`;

  /*
   * Finds the record for the same album by sameAlbum's rules, working out each record's keys once, so
   * checking a long import against a big collection doesn't compare every pair.
   */
  function albumIndex(records) {
    const byGroup = new Map();
    const byName = new Map();
    const add = (record) => {
      const group = record.releaseGroupId && groupKey(record);
      if (group && !byGroup.has(group)) byGroup.set(group, record);
      const name = nameKey(record);
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(record);
    };
    records.forEach(add);
    return {
      add,
      // Two linked records match only by release group, so a linked input matches by name only records typed in by hand.
      find(input) {
        const linked = input.releaseGroupId && byGroup.get(groupKey(input));
        if (linked) return linked;
        return (byName.get(nameKey(input)) || []).find((record) => !input.releaseGroupId || !record.releaseGroupId) || null;
      },
    };
  }

  function isDeluxeRecord(record, group) {
    if (!group.deluxe) return false;
    if (record.releaseId && group.deluxe.releaseIds.includes(record.releaseId)) return true;
    return DELUXE_WORDS.test(record.title) && !DELUXE_WORDS.test(group.title);
  }

  /*
   * Lines up an artist's release groups with the records you own on one medium. Each release group is
   * one entry, plus a second one for its deluxe edition when it has one. `listed` says MusicBrainz
   * lists the entry on that medium, and `small` that it lists a 45 or 10" record. A record matches by
   * MusicBrainz release group id first, then by normalized title for records by the same
   * artist (covers manual entries). Owning one edition doesn't count as owning the other.
   */
  function compareDiscography(groups, allRecords, artist, medium = 'vinyl') {
    const records = allRecords.filter((record) => mediumOf(record) === medium);
    const byId = new Map(groups.map((group) => [group.id, group]));
    const standard = new Map(groups.map((group) => [group.id, []]));
    const deluxe = new Map(groups.filter((group) => group.deluxe).map((group) => [group.id, []]));
    const place = (record, group) => (isDeluxeRecord(record, group) ? deluxe : standard).get(group.id).push(record);
    const byTitle = new Map();
    for (const group of groups) {
      const key = normTitle(group.title);
      if (!byTitle.has(key)) byTitle.set(key, []);
      byTitle.get(key).push(group);
    }

    const unmatched = [];
    for (const record of records) {
      if (record.releaseGroupId && byId.has(record.releaseGroupId)) {
        place(record, byId.get(record.releaseGroupId));
        continue;
      }
      if (!sameArtist(record, artist)) continue;
      const candidates = byTitle.get(normTitle(record.title));
      if (!candidates) {
        unmatched.push(record);
        continue;
      }
      const wantSingle = SINGLE_FORMATS.includes(record.format);
      const best = candidates.slice().sort((a, b) => matchRank(a, wantSingle) - matchRank(b, wantSingle))[0];
      place(record, best);
    }

    const line = (group, edition, { title, date, small, [medium]: listed }, owned) => ({
      key: releaseKey(group.id, edition === 'deluxe', medium), group, edition, title, date, listed: Boolean(listed), small: medium === 'vinyl' && Boolean(small), records: owned.get(group.id),
    });
    const items = groups.flatMap((group) => [
      line(group, 'standard', group, standard),
      ...(group.deluxe ? [line(group, 'deluxe', group.deluxe, deluxe)] : []),
    ]);
    return { items, unmatched };
  }

  // ---------- Importing a typed list ----------

  // "Artist - Title" (any dash with spaces around it) or "Artist<tab>Title", as pasted from a spreadsheet.
  const LIST_SEPARATOR = /\s+[-–—]\s+|\t/;
  // Numbering or bullets at the start of a line: "1. ", "2) ", "- ", "* ", "• ".
  const LIST_BULLET = /^\s*(?:\d+[.)]|[-*•])\s+/;
  const TRAILING_BRACKETS = /\s*[([]([^()[\]]*)[)\]]\s*$/;

  function formatFromNote(note, medium) {
    if (medium === 'cd' && /\bsingle\b/i.test(note)) return 'CD single';
    if (medium === 'cd' && /\bbox\b/i.test(note)) return 'CD box set';
    if (medium === 'cassette' && /\bsingle\b/i.test(note)) return 'Cassette single';
    if (medium === 'cassette' && /\bbox\b/i.test(note)) return 'Cassette';
    if (/\b45\b|\bsingle\b|7"/i.test(note)) return '45';
    if (/10"/.test(note)) return '10"';
    if (/\bbox\b/i.test(note)) return 'Box set';
    return null;
  }

  // A note that only names the format, like "(45)" or "(Single/45)", isn't kept as a note too.
  const FORMAT_WORD = '(?:45s?|singles?|7"|7 ?inch|10"|10 ?inch|box set|box|lp)';
  const FORMAT_ONLY_NOTE = new RegExp(`^\\s*${FORMAT_WORD}(?:(?:\\s*[/,&+]\\s*|\\s+and\\s+|\\s+)${FORMAT_WORD})*\\s*$`, 'i');

  /*
   * One record from an import, or null without an artist and a title. Brackets at the end of a title
   * become notes, like "(Signed)" or "(I have 2)", except deluxe or expanded editions, which stay in
   * the title; "(Single)" or "(45)" also makes it a 45 unless a format is given. "(Single)" is a CD
   * or cassette single when `medium`, what the rest of the import is added as, is one of those.
   */
  function readEntry({ artist, title, year = null, format = null, notes = [], medium }) {
    const name = String(artist || '').trim();
    let rest = String(title || '').trim();
    const found = [];
    let noteFormat = null;
    let match;
    while ((match = TRAILING_BRACKETS.exec(rest)) && match.index > 0) {
      const note = match[1].trim();
      if (DELUXE_WORDS.test(note)) break;
      rest = rest.slice(0, match.index).trim();
      if (note && !FORMAT_ONLY_NOTE.test(note)) found.unshift(note);
      noteFormat = noteFormat || formatFromNote(note, medium);
    }
    if (!name || !rest) return null;
    return { artist: name, title: rest, year: parseYear(year), format: format || noteFormat, notes: [...found, ...notes.filter(Boolean)] };
  }

  /*
   * Entries naming the same album on the same medium become one record, since you keep one copy of
   * each. An entry with no format goes by `medium`. Their notes are combined, plus "2 copies" and so
   * on. Returns { items: [{ artist, title, year, format, notes }], merged }, where merged counts the
   * entries folded into an earlier one.
   */
  function foldRepeats(entries, medium) {
    const byAlbum = new Map();
    let merged = 0;
    for (const entry of entries) {
      const key = nameKey({ ...entry, format: entry.format || FORMATS[medium][0] });
      const item = byAlbum.get(key);
      if (!item) {
        byAlbum.set(key, { ...entry, notes: entry.notes.slice(), copies: 1 });
        continue;
      }
      merged += 1;
      item.copies += 1;
      for (const note of entry.notes) if (!item.notes.includes(note)) item.notes.push(note);
      item.format = item.format || entry.format;
      item.year = item.year || entry.year;
    }
    const items = [...byAlbum.values()].map(({ copies, notes, ...item }) => ({
      ...item,
      notes: [...notes, ...(copies > 1 ? [`${copies} copies`] : [])].join('; '),
    }));
    return { items, merged };
  }

  // Reads a pasted list of records, one per line. Returns { items, unreadable: [line], merged }.
  function parseRecordList(text, medium) {
    const entries = [];
    const unreadable = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.replace(LIST_BULLET, '').trim();
      if (!line) continue;
      const at = line.search(LIST_SEPARATOR);
      const entry = at > 0 && readEntry({ artist: line.slice(0, at), title: line.slice(at).replace(LIST_SEPARATOR, ''), medium });
      if (entry) entries.push(entry);
      else unreadable.push(raw.trim());
    }
    return { ...foldRepeats(entries, medium), unreadable };
  }

  // What a spreadsheet's format column says, like "2xLP, Album", '7"' or "Vinyl". The first pattern
  // that fits its medium wins. Three CDs or more are a box set, as formatFromMedia in musicbrainz.js has it.
  const COLUMN_FORMATS = {
    vinyl: [
      ['12" single', /12"\s*single|\bmaxi\b/i],
      ['Box set', /\bbox\b/i],
      ['Double LP', /\b(?:2\s*x\s*lp|2lp|double)\b/i],
      ['45', /\b45\b|7"|\b7 ?inch|\bsingle\b/i],
      ['10"', /10"|\b10 ?inch/i],
      ['EP', /\bep\b/i],
      ['LP', /\blp\b|12"|\b12 ?inch|\bvinyl\b/i],
    ],
    cd: [
      ['CD box set', /\bbox\b|\b(?:[3-9]|\d\d+)\s*x?\s*(?:sa|hd)?cd/i],
      ['Double CD', /\b2\s*x?\s*(?:sa|hd)?cd|\bdouble\b/i],
      ['CD single', /\bsingle\b|\bmaxi\b/i],
      ['CD', /./],
    ],
    cassette: [
      ['Cassette single', /\bsingle\b|\bmaxi\b/i],
      ['Double cassette', /\b2\s*x?\s*cass|\bdouble\b/i],
      ['Cassette', /./],
    ],
  };
  const formatFromColumn = (value, medium) => (COLUMN_FORMATS[medium].find(([, pattern]) => pattern.test(value)) || [null])[0];

  const DELIMITERS = [',', '\t', ';'];
  const yearIn = (text) => (/\b(?:19|20)\d\d\b/.exec(text) || [''])[0];
  // "Very Good Plus (VG+)" is VG+.
  const grade = (condition) => (/\(([^()]+)\)\s*$/.exec(condition) || [null, condition])[1];

  /*
   * How a spreadsheet lays out its columns: when its first row fits, the names that row may give each
   * field (compared after fold and squash), the fields kept in a record's notes with the name each gets
   * there, as in "Label: Mercury", and how to clean up an artist's name. The first layout that fits is used.
   */
  const LAYOUTS = [
    {
      // Discogs' collection export: Catalog#, Artist, Title, Label, Format, Rating, Released, release_id,
      // CollectionFolder, Date Added, Collection Media Condition, Collection Sleeve Condition, Collection Notes.
      // Released is when that pressing came out, so MusicBrainz gives the year instead.
      app: 'Discogs',
      fits: (names) => names.includes('release id') && names.includes('collectionfolder'),
      columns: {
        artist: ['artist'],
        title: ['title'],
        format: ['format'],
        notes: ['collection notes'],
        label: ['label'],
        catalog: ['catalog'],
        pressed: ['released'],
        media: ['collection media condition'],
        sleeve: ['collection sleeve condition'],
      },
      notes: [['label', 'Label'], ['catalog', 'Catalog number'], ['pressed', 'Pressing year', yearIn], ['media', 'Media condition', grade], ['sleeve', 'Sleeve condition', grade]],
      // Discogs tells apart artists with the same name by a number, like "Nirvana (2)".
      artist: (name) => name.replace(/\s\(\d+\)/g, ''),
    },
    {
      app: null,
      fits: () => true,
      columns: {
        artist: ['artist', 'artists', 'artist name', 'album artist', 'band', 'performer'],
        title: ['title', 'album', 'album title', 'album name', 'record', 'release', 'release title'],
        year: ['year', 'release year', 'released', 'release date'],
        format: ['format', 'media', 'medium'],
        notes: ['notes', 'note', 'comments', 'comment'],
        label: ['label', 'record label'],
        catalog: ['catalog', 'catalog number', 'catalog no', 'catalogue', 'catalogue number', 'catalogue no', 'cat no', 'catno'],
        condition: ['condition', 'media condition', 'record condition'],
      },
      notes: [['label', 'Label'], ['catalog', 'Catalog number'], ['condition', 'Condition']],
      artist: (name) => name,
    },
  ];

  // The layout and which column holds each field, or null unless the header row names an artist and a title column.
  function readHeader(cells) {
    const names = cells.map((cell) => squash(fold(cell)));
    const layout = LAYOUTS.find((candidate) => candidate.fits(names));
    const at = {};
    names.forEach((name, index) => {
      const field = Object.keys(layout.columns).find((key) => layout.columns[key].includes(name));
      if (field && !(field in at)) at[field] = index;
    });
    return 'artist' in at && 'title' in at ? { layout, at } : null;
  }

  // Splits CSV or TSV text into rows of cells. A quoted cell can hold the delimiter, a line break, or "" for a quote.
  function splitRows(text, delimiter) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch !== '"') cell += ch;
        else if (text[i + 1] === '"') cell += text[++i];
        else quoted = false;
      } else if (ch === '"' && !cell) {
        quoted = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
    row.push(cell);
    rows.push(row);
    return rows;
  }

  // The medium a format column names, or null when it names none. "2xLP + CD" is
  // vinyl, and "CD + Cassette" a CD.
  const COLUMN_MEDIA = [
    ['vinyl', /\b(?:\d*x?lp|vinyl|45|33)\b|\d+"|\d+ ?inch/i],
    ['cd', /\b(?:\d+\s*x?\s*)?(?:cds?|cdr|sacd|hdcd|compact dis[ck]s?)\b/i],
    ['cassette', /\b(?:\d+\s*x?\s*)?(?:cassettes?|cass)\b/i],
  ];
  const columnMedium = (format) => (COLUMN_MEDIA.find(([, pattern]) => pattern.test(format)) || [null])[0];

  const rowText = (cells) => cells.map((value) => value.trim()).filter(Boolean).join(', ');

  /*
   * Reads a spreadsheet's rows of cells whose first row names the columns, or returns null when that
   * row names no artist and title column. Returns { app, columns: [name], ignored: [name], items,
   * unreadable: [row], merged }, where app names the app that exported it, if known, columns are the
   * ones read, and ignored are the rest.
   */
  function readTable(rows, medium) {
    const [head, ...body] = rows.filter((cells) => cells.some((cell) => cell.trim()));
    const header = head && readHeader(head);
    if (!header) return null;
    const { layout, at } = header;
    const cell = (cells, field) => (field in at ? (cells[at[field]] || '').trim() : '');
    const note = (cells, [field, name, clean = (value) => value]) => {
      const value = clean(cell(cells, field));
      return value && `${name}: ${value}`;
    };
    const entries = [];
    const unreadable = [];
    for (const cells of body) {
      const format = cell(cells, 'format');
      const named = columnMedium(format);
      const entry = readEntry({
        artist: layout.artist(cell(cells, 'artist')),
        title: cell(cells, 'title'),
        year: yearIn(cell(cells, 'year')),
        format: format ? formatFromColumn(format, named || 'vinyl') : null,
        medium: named || medium,
        notes: [cell(cells, 'notes'), ...layout.notes.map((field) => note(cells, field))],
      });
      if (entry) entries.push(entry);
      else unreadable.push(rowText(cells));
    }
    const used = Object.values(at);
    return {
      app: layout.app,
      columns: head.filter((name, index) => used.includes(index)).map((name) => name.trim()),
      ignored: head.filter((name, index) => name.trim() && !used.includes(index)).map((name) => name.trim()),
      ...foldRepeats(entries, medium),
      unreadable,
    };
  }

  // CSV or TSV text read as a table, with whichever delimiter makes the first row name the columns.
  function parseRecordTable(text, medium) {
    const lines = text.replace(/\r\n?/g, '\n');
    for (const delimiter of DELIMITERS) {
      const table = readTable(splitRows(lines, delimiter), medium);
      if (table) return table;
    }
    return null;
  }

  // .xlsx and .numbers files are zip archives, and .xls files start with D0 CF 11 E0.
  const ZIP = [0x50, 0x4b, 0x03, 0x04];
  const OLD_EXCEL = [0xd0, 0xcf, 0x11, 0xe0];
  const startsWith = (bytes, signature) => signature.every((byte, i) => bytes[i] === byte);

  const namesColumns = (rows) => {
    const head = rows.find((cells) => cells.some((cell) => cell.trim()));
    return Boolean(head && readHeader(head));
  };

  /*
   * What a chosen file holds, from its bytes: rows of cells from an .xlsx file's first sheet whose first
   * row names the columns (or its first sheet, when none does), or else the file's text. Both go to
   * readImport. Excel saves "Unicode Text" as UTF-16 and, on Windows, CSV as Windows-1252, so a file
   * that isn't valid UTF-8 is read as Windows-1252.
   */
  async function fileContent(bytes) {
    if (startsWith(bytes, ZIP)) {
      const sheets = await xlsx.workbookSheets(bytes);
      return sheets.find(namesColumns) || sheets[0];
    }
    if (startsWith(bytes, OLD_EXCEL)) throw new Error(xlsx.NOT_EXCEL);
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }

  // A backup is a JSON object, or a JSON array of records from an early version.
  const BACKUP_START = /^\s*(?:\{|\[\s*[{\]])/;

  function parseBackup(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error("That isn't a valid backup.");
    }
    const records = Array.isArray(data) ? data : data && data.records;
    if (!Array.isArray(records)) throw new Error("That doesn't look like an Alexandria backup.");
    const list = (value) => (Array.isArray(value) ? value : []);
    return { records, wishlist: list(data.wishlist), vinylConfirmed: list(data.vinylConfirmed) };
  }

  /*
   * Reads pasted text or what fileContent read from a file, whichever kind it is:
   *   { kind: 'backup', records, wishlist, vinylConfirmed }                          an Alexandria backup, for importBackup
   *   { kind: 'table', app, columns, ignored, items, unreadable, merged } a spreadsheet whose first row names the columns
   *   { kind: 'list', items, unreadable, merged }                                    one "Artist - Title" per line
   * Items are { artist, title, year, format, notes }. A null format means the import didn't name one,
   * and it counts as `medium`, the medium the import adds such records as.
   * A sheet's rows without column names read like its columns pasted in, as a list.
   * Throws when text that starts like a backup isn't one.
   */
  function readImport(content, medium = 'vinyl') {
    if (Array.isArray(content)) {
      const table = readTable(content, medium);
      return table ? { kind: 'table', ...table } : { kind: 'list', ...parseRecordList(content.map((cells) => cells.join('\t')).join('\n'), medium) };
    }
    const source = String(content || '');
    if (BACKUP_START.test(source)) return { kind: 'backup', ...parseBackup(source) };
    const table = parseRecordTable(source, medium);
    return table ? { kind: 'table', ...table } : { kind: 'list', ...parseRecordList(source, medium) };
  }

  // How alike two strings are, from 0 to 1: one minus the edit distance over the longer length.
  // Swapping two neighbouring letters ("Maladriot") counts as one edit, like a missing or wrong one.
  function similarity(a, b) {
    if (a === b) return 1;
    if (!a || !b) return 0;
    let before = [];
    let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const current = [i];
      for (let j = 1; j <= b.length; j++) {
        current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) current[j] = Math.min(current[j], before[j - 2] + 1);
      }
      before = previous;
      previous = current;
    }
    return 1 - previous[b.length] / Math.max(a.length, b.length);
  }

  /*
   * How a typed artist name compares with one on MusicBrainz: fit from 0 to 1, and whether to use
   * MusicBrainz's spelling. Typos and initials ("Mike O." for Mike Oldfield) take it. A name inside a
   * longer credit ("Prince" in "Prince and the Revolution", "Jimi Hendrix" in "The Jimi Hendrix
   * Experience") still fits but keeps your spelling, so it stays grouped with your other records.
   */
  function artistFit(typed, found) {
    const a = normArtist(typed);
    const b = normArtist(found);
    const close = similarity(a, b);
    if (close >= 0.8) return { fit: close, rename: true };
    const typedWords = a.split(' ');
    const foundWords = b.split(' ');
    const initials = typedWords.length === foundWords.length
      && typedWords.every((word, i) => word === foundWords[i] || (word.length === 1 && foundWords[i].startsWith(word)));
    if (initials) return { fit: 0.9, rename: true };
    const [shorter, longer] = [typedWords, foundWords].sort((x, y) => x.length - y.length);
    const inside = shorter.every((word) => longer.includes(word)) && (shorter.length >= 2 || longer[0] === shorter[0]);
    return { fit: inside ? 0.9 : close, rename: false };
  }

  // Titles compared without "deluxe" or "expanded", which a typed list writes in many ways.
  const plainTitle = (title) => normTitle(title).replace(/\b(deluxe|expanded)( edition)?\b/g, ' ').replace(/\s+/g, ' ').trim();

  // Digits and roman numerals in a title. They have to agree: "Toto I" isn't "Toto IV", however close.
  const ROMAN = /^(i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xiv|xv)$/;
  const numbersIn = (title) => [...(title.match(/\d+/g) || []).map((n) => String(Number(n))), ...title.split(' ').filter((w) => ROMAN.test(w))].sort().join(',');

  // How alike a typed title and a MusicBrainz title are, from 0 to 1, and whether it took leaving off
  // the MusicBrainz title's subtitle ("Get Yer Ya-Ya's Out! The Rolling Stones in Concert" for "Get
  // Yer Ya-Ya's Out!"), which costs a little. Numbers have to agree: "Toto" isn't "Toto IV".
  const SUBTITLE = /[:!?]\s+|\s+[-–—]\s+/;

  function titleFit(typed, found) {
    const fit = (a, b) => (numbersIn(a) === numbersIn(b) ? similarity(a, b) : 0);
    const a = plainTitle(typed);
    const whole = fit(a, plainTitle(found));
    const cut = found.search(SUBTITLE);
    const short = cut > 0 ? fit(a, plainTitle(found.slice(0, cut))) - 0.05 : 0;
    return short > whole ? { fit: short, subtitle: true } : { fit: whole, subtitle: false };
  }

  // Which kinds of release a typed record most likely is, best first: studio albums, then soundtracks
  // (often original albums, like Purple Rain), other albums (live, compilations), EPs, singles, and
  // anything else. A 45 or CD single can only be a single (first) or an EP, so anything else is ruled out (null).
  function kindRank(candidate, typedFormat) {
    const secondary = candidate.secondaryTypes || [];
    if (typedFormat === '45' || typedFormat === 'CD single') return candidate.primaryType === 'Single' ? 0 : candidate.primaryType === 'EP' ? 1 : null;
    if (candidate.primaryType === 'Album') return !secondary.length ? 0 : secondary.every((type) => type === 'Soundtrack') ? 1 : 2;
    return { EP: 3, Single: 4 }[candidate.primaryType] ?? 5;
  }

  /*
   * Picks the MusicBrainz release a typed-in record most likely means, or null when nothing fits well
   * enough or it's too close to call. Small typos are fine: artist and title each need to be at least
   * 80% alike, and numbers have to agree. Of the releases scoring nearly as well as the best one, the
   * likeliest kind wins (see kindRank), so an album beats a single of the same name, but a loose typo
   * never beats an exact title. If two different releases are left that fit about as well (like
   * Weezer's several albums called "Weezer"), it's too close to call.
   * Candidates found by the artist's MusicBrainz id (artistFound) fit by artist already.
   * Returns the candidate plus renameArtist, whether to switch to MusicBrainz's spelling of the artist.
   */
  function bestAlbumMatch(typed, candidates) {
    const fits = candidates
      .map((candidate) => {
        const artist = candidate.artistFound ? { fit: 1, rename: false } : artistFit(typed.artist, candidate.artist);
        const title = titleFit(typed.title, candidate.title);
        return { candidate, artist, title, score: artist.fit + title.fit, kind: kindRank(candidate, typed.format) };
      })
      .filter((fit) => fit.kind !== null && fit.artist.fit >= 0.8 && fit.title.fit >= 0.8);
    // A title that only fits without its subtitle is a weaker clue. It can pick between releases when
    // another one fits outright (Get Yer Ya-Ya's Out! is the live album, not a later EP of that name),
    // and it can stand alone for the likeliest kinds, a studio album or soundtrack (Labyrinth) or a 45's
    // single, but not for anything else: Chicago II isn't "Chicago II: Live on Soundstage".
    const outright = fits.some((fit) => !fit.title.subtitle);
    const usable = fits.filter((fit) => !fit.title.subtitle || outright || fit.kind <= 1);
    if (!usable.length) return null;
    const top = Math.max(...usable.map((fit) => fit.score));
    const contenders = usable.filter((fit) => fit.score >= top - 0.15);
    const kind = Math.min(...contenders.map((fit) => fit.kind));
    const [first, second] = contenders.filter((fit) => fit.kind === kind).sort((a, b) => b.score - a.score);
    if (second && second.candidate.releaseGroupId !== first.candidate.releaseGroupId && first.score - second.score < 0.2) return null;
    return { ...first.candidate, renameArtist: first.artist.rename };
  }

  function pickRandom(pool, recentIds, random) {
    if (!pool.length) return null;
    const fresh = pool.filter((record) => !recentIds.includes(record.id));
    const from = fresh.length ? fresh : pool;
    return from[Math.floor((random || Math.random)() * from.length)];
  }

  // ---------- Persistence ----------

  function memoryStorage() {
    const data = new Map();
    return {
      getItem: (key) => (data.has(key) ? data.get(key) : null),
      setItem: (key, value) => void data.set(key, String(value)),
      removeItem: (key) => void data.delete(key),
    };
  }

  // { key: time } as saved, or as another device sent it, read into a Map. Entries without a time are left out.
  function timesFrom(value) {
    const times = new Map();
    if (!value || typeof value !== 'object' || Array.isArray(value)) return times;
    for (const [key, at] of Object.entries(value)) if (typeof at === 'string') times.set(key, at);
    return times;
  }

  const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  // In key order, so two devices holding the same times write them the same way.
  const timesObject = (times) => Object.fromEntries([...times].sort(([a], [b]) => compareText(a, b)));

  // What you deleted, by list: record ids, wish ids and release keys, each with when you deleted it.
  const markersFrom = (value) => ({
    records: timesFrom(value && value.records),
    wishlist: timesFrom(value && value.wishlist),
    confirmed: timesFrom(value && value.confirmed),
  });
  const markersObject = (marks) => ({
    records: timesObject(marks.records),
    wishlist: timesObject(marks.wishlist),
    confirmed: timesObject(marks.confirmed),
  });

  // ---------- Syncing between devices ----------

  const timeOf = (at) => Date.parse(at) || 0;
  // Records saved before they had a change time count from when they were added.
  const changedAt = (record) => timeOf(record.updatedAt || record.addedAt);

  /*
   * One list as two devices hold it, merged entry by entry. Each side is { live, deleted }: Maps from a
   * key to its entry, and from a key to when it was deleted. The newer copy of an entry wins. A
   * deletion wins over any copy that isn't newer than it. Two copies changed at the same moment are
   * told apart by their contents, so both devices pick the same one.
   */
  function mergeEntries(mine, theirs, changedAtOf) {
    const newer = (a, b) => (changedAtOf(a) - changedAtOf(b) || compareText(JSON.stringify(a), JSON.stringify(b))) > 0;
    const later = (a, b) => (timeOf(a) - timeOf(b) || compareText(a, b)) > 0;
    const live = new Map(mine.live);
    for (const [key, entry] of theirs.live) if (!live.has(key) || newer(entry, live.get(key))) live.set(key, entry);
    const deleted = new Map(mine.deleted);
    for (const [key, at] of theirs.deleted) if (!deleted.has(key) || later(at, deleted.get(key))) deleted.set(key, at);
    for (const [key, entry] of live) {
      if (!deleted.has(key)) continue;
      if (timeOf(deleted.get(key)) >= changedAtOf(entry)) live.delete(key);
      else deleted.delete(key);
    }
    return { live, deleted };
  }

  /*
   * Looking up a pressing fills in facts without making the record newer, so a choice you made on
   * another device still wins. The copy that wins takes the lookup from the other copy when its own is
   * missing, or has checked fewer of the label photo and the front cover, as long as it is for the same
   * pressing. A front cover that comes along this way changes the cover shown, so its color is read again.
   */
  function withPressing(record, other) {
    const fits = (copy) => Boolean(copy && copy.pressing && record.releaseId && copy.pressing.id === record.releaseId);
    const checked = (pressing) => Number(Boolean(pressing.label)) + Number('front' in pressing);
    if (!fits(other) || (fits(record) && checked(record.pressing) >= checked(other.pressing))) return record;
    return recolored({ ...record, pressing: other.pressing }, record);
  }

  const byAdded = (a, b) => timeOf(a.addedAt) - timeOf(b.addedAt) || compareText(a.id, b.id);

  // The first copy of each album, in the order they were added. `kept` is an albumIndex that collects
  // them, so this takes seconds less than comparing every pair of thousands of records.
  function firstCopies(items, kept) {
    return [...items].sort(byAdded).filter((item) => {
      if (kept.find(item)) return false;
      kept.add(item);
      return true;
    });
  }

  const side = (state, list) => ({ live: new Map(state[list].map((record) => [record.id, record])), deleted: timesFrom(state.deleted[list]) });

  /*
   * The state two devices should both hold after a sync, from what each holds now. The result
   * depends only on the two states, so merging in either order, or merging again, gives the same one.
   * - The newer copy of a record, a wish or a confirmation wins, as a whole.
   * - A deletion wins over any copy that isn't newer than it, so the other device can't bring it back.
   * - You keep one copy per album on each medium. If both devices added the same one, the copy added first stays.
   * - A wish for an album you own on that medium leaves the wishlist.
   * - What was looked up about a record's pressing, genres and colored pressings comes along from
   *   either copy (see withPressing, withLatestGenres and withLatestColorCheck).
   */
  function mergeSyncStates(mine, theirs) {
    const myRecords = side(mine, 'records');
    const theirRecords = side(theirs, 'records');
    const records = mergeEntries(myRecords, theirRecords, changedAt);
    for (const [id, record] of records.live) {
      const other = myRecords.live.get(id) === record ? theirRecords.live.get(id) : myRecords.live.get(id);
      records.live.set(id, withPressing(withLatestColorCheck(withLatestGenres(record, other), other), other));
    }
    const wishes = mergeEntries(side(mine, 'wishlist'), side(theirs, 'wishlist'), changedAt);
    const confirmed = mergeEntries(
      { live: timesFrom(mine.confirmed), deleted: timesFrom(mine.deleted.confirmed) },
      { live: timesFrom(theirs.confirmed), deleted: timesFrom(theirs.deleted.confirmed) },
      timeOf,
    );
    const owned = albumIndex([]);
    return {
      records: firstCopies(records.live.values(), owned),
      wishlist: firstCopies([...wishes.live.values()].filter((wish) => !owned.find(wish)), albumIndex([])),
      confirmed: timesObject(confirmed.live),
      deleted: markersObject({ records: records.deleted, wishlist: wishes.deleted, confirmed: confirmed.deleted }),
    };
  }

  // Another device's sync state, which arrives over the network. Records that can't be read are left
  // out, and so are confirmations and deletions without a time.
  function readSyncState(value) {
    const data = value && typeof value === 'object' ? value : {};
    const list = (items) => (Array.isArray(items) ? items : []).flatMap((item) => {
      if (!item || typeof item.id !== 'string') return [];
      try {
        return [readRecord(item)];
      } catch (e) {
        return [];
      }
    });
    return {
      records: list(data.records),
      wishlist: list(data.wishlist),
      confirmed: timesObject(timesFrom(data.confirmed)),
      deleted: markersObject(markersFrom(data.deleted)),
    };
  }

  /*
   * Pass window.localStorage in the browser. Pass nothing (or null) when storage is
   * blocked and the store keeps everything in memory for this visit only.
   */
  function createStore(storage) {
    const backend = storage || memoryStorage();
    const listeners = new Set();

    function read(key, fallback) {
      try {
        const raw = backend.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    }

    function write(key, value) {
      backend.setItem(key, JSON.stringify(value));
    }

    function loadList(key) {
      let raw = null;
      try {
        raw = backend.getItem(key);
      } catch (e) {
        return [];
      }
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch (e) {
        // Keep the unreadable copy aside so the next save can't destroy it.
        try {
          backend.setItem(`${key}.unreadable`, raw);
        } catch (ignored) {}
        return [];
      }
    }

    // Moves each renamed key's saved text as is, without notifying, so the move doesn't count as a
    // change to sync. When both keys exist, the current one is newer and the old one is dropped.
    // Running it again finds nothing to move.
    function renameOldKeys() {
      for (const [old, current] of PRE_ALEXANDRIA_KEYS.renamed) {
        try {
          const saved = backend.getItem(old);
          if (saved == null) continue;
          if (backend.getItem(current) == null) backend.setItem(current, saved);
          backend.removeItem(old);
        } catch (ignored) {}
      }
    }

    // Confirmations saved as a plain list, before they had times, move to the new key with unknown times.
    function loadConfirmed() {
      const saved = read(KEYS.confirmed, null);
      if (saved) {
        // A plain list left beside it was upgraded into it already.
        try {
          backend.removeItem(PRE_ALEXANDRIA_KEYS.confirmedV1);
        } catch (ignored) {}
        return timesFrom(saved);
      }
      const old = read(PRE_ALEXANDRIA_KEYS.confirmedV1, null);
      const times = new Map((Array.isArray(old) ? old : []).filter((key) => typeof key === 'string').map((key) => [key, UNKNOWN_TIME]));
      if (Array.isArray(old)) {
        try {
          write(KEYS.confirmed, timesObject(times));
          backend.removeItem(PRE_ALEXANDRIA_KEYS.confirmedV1);
        } catch (ignored) {}
      }
      return times;
    }

    const readSaved = (saved) => {
      const record = unpackRecord(saved);
      return RENAMED_FORMATS[record.format] ? { ...record, format: currentFormat(record.format) } : record;
    };
    let records;
    let wishes;
    let confirmed; // releaseKey → when you confirmed it
    let deleted;
    function load() {
      records = loadList(KEYS.records).map(readSaved);
      wishes = loadList(KEYS.wishlist).map(readSaved);
      confirmed = loadConfirmed();
      deleted = markersFrom(read(KEYS.deleted, null));
    }
    renameOldKeys();
    load();
    for (const key of [...PRE_ALEXANDRIA_KEYS.dropped, ...OLD_DISCOGRAPHIES]) {
      try {
        backend.removeItem(key);
      } catch (ignored) {}
    }

    function syncState() {
      return {
        records: records.slice(),
        wishlist: wishes.slice(),
        confirmed: timesObject(confirmed),
        deleted: markersObject(deleted),
      };
    }

    const notify = () => listeners.forEach((listener) => listener());
    const saveRecords = () => write(KEYS.records, records.map(packRecord));

    function save() {
      const state = syncState();
      saveRecords();
      write(KEYS.wishlist, wishes.map(packRecord));
      write(KEYS.confirmed, state.confirmed);
      write(KEYS.deleted, state.deleted);
    }

    function commit() {
      save();
      notify();
    }

    // Saves a record that may bring a cover of its own, the one thing big enough to fill the storage.
    // When it doesn't fit, everything goes back to what was saved before.
    function commitCover(ownCover) {
      if (!ownCover) return commit();
      try {
        save();
      } catch (e) {
        load();
        throw new Error("This device has no room left for that cover, so it wasn't saved.");
      }
      return notify();
    }

    // Getting a record ticks it off the wishlist.
    function dropWishesYouOwn() {
      if (!wishes.length) return;
      const owned = albumIndex(records);
      const at = now();
      wishes = wishes.filter((wish) => {
        if (!owned.find(wish)) return true;
        deleted.wishlist.set(wish.id, at);
        return false;
      });
    }

    function find(id) {
      return records.find((record) => record.id === id) || null;
    }

    return {
      persistent: Boolean(storage),

      all: () => records.slice(),
      get: find,

      // The record you already have for this album on the input's medium, if any.
      findCopy(input) {
        return records.find((record) => sameAlbum(record, input)) || null;
      },

      // The inputs whose album isn't in your collection yet.
      notInCollection(inputs) {
        const owned = albumIndex(records);
        return inputs.filter((input) => !owned.find(input));
      },

      add(input) {
        const record = cleanRecord(input);
        const copy = records.find((r) => sameAlbum(r, record));
        if (copy) throw new Error(`"${copy.title}" is already in your collection.`);
        if (find(record.id)) record.id = newId();
        records.push(record);
        deleted.records.delete(record.id);
        dropWishesYouOwn();
        commitCover(record.ownCover);
        return record;
      },

      // ----- Wishlist: records you're looking for, kept apart from the collection -----

      wishlist: () => wishes.slice(),

      findWish(input) {
        return wishes.find((wish) => sameAlbum(wish, input)) || null;
      },

      addToWishlist(input) {
        const wish = cleanRecord(input);
        const copy = records.find((r) => sameAlbum(r, wish));
        if (copy) throw new Error(`"${copy.title}" is already in your collection.`);
        const wanted = wishes.find((w) => sameAlbum(w, wish));
        if (wanted) throw new Error(`"${wanted.title}" is already on your wishlist.`);
        if (wishes.some((w) => w.id === wish.id)) wish.id = newId();
        wishes.push(wish);
        deleted.wishlist.delete(wish.id);
        commitCover(wish.ownCover);
        return wish;
      },

      // ----- Confirmations: releases MusicBrainz doesn't list on a medium, but you know came out on it -----

      // Whether you've confirmed it, or own it on that medium.
      isConfirmed(key) {
        if (!key) return false;
        if (confirmed.has(key)) return true;
        return records.some((record) => CONFIRMING_FORMATS.includes(record.format)
          && releaseKey(record.releaseGroupId, DELUXE_WORDS.test(record.title), mediumOf(record)) === key);
      },

      confirmedByYou: (key) => confirmed.has(key),

      confirm(key) {
        if (!key || confirmed.has(key)) return;
        confirmed.set(key, now());
        deleted.confirmed.delete(key);
        commit();
      },

      unconfirm(key) {
        if (!confirmed.delete(key)) return;
        deleted.confirmed.set(key, now());
        commit();
      },

      removeFromWishlist(id) {
        const wish = wishes.find((w) => w.id === id) || null;
        if (!wish) return null;
        wishes = wishes.filter((w) => w.id !== id);
        deleted.wishlist.set(id, now());
        commit();
        return wish;
      },

      update(id, patch) {
        const index = records.findIndex((record) => record.id === id);
        if (index < 0) throw new Error('That record no longer exists.');
        const before = records[index];
        const next = cleanRecord({ ...before, ...patch, id, addedAt: before.addedAt });
        // Moving a record to another medium must not leave two copies there, since a sync keeps one.
        const moved = mediumOf(next) !== mediumOf(before);
        const copy = moved && records.find((record) => record.id !== id && sameAlbum(record, next));
        if (copy) throw new Error(`"${copy.title}" is already in your collection on ${MEDIUM_NAMES[mediumOf(next)]}.`);
        // A different artist name means the old MusicBrainz artist link no longer applies,
        // unless the change comes with a new one.
        if (!('artistId' in patch) && normArtist(next.artist) !== normArtist(before.artist)) next.artistId = null;
        // A different album means the saved cover color and pressing no longer apply, and a vinyl
        // pressing says nothing about a CD.
        if (next.releaseGroupId !== before.releaseGroupId) {
          if (!('coverColor' in patch)) next.coverColor = null;
          if (!('releaseId' in patch)) next.releaseId = null;
        }
        if (moved && !('releaseId' in patch)) next.releaseId = null;
        if (!('pressing' in patch) && next.releaseId !== before.releaseId) next.pressing = null;
        if (!('coverColor' in patch) && shownCover(next) !== shownCover(before)) next.coverColor = null;
        // Looked-up genres belong to the album or artist they were looked up for.
        if (!('genres' in patch) && genreBasis(next) !== genreBasis(before)) Object.assign(next, { genres: [], genresCheckedAt: null });
        records[index] = next;
        commitCover(next.ownCover !== before.ownCover && next.ownCover);
        return next;
      },

      // Whether a newer version of the app saved something here that this one doesn't know.
      hasNewer: () => [...records, ...wishes].some((record) => record.newer),

      // Whether a cover of your own still fits beside the others, not counting the one it replaces on record `id`.
      hasRoomForCover(ownCover, id = null) {
        const others = [...records, ...wishes].filter((record) => record.id !== id);
        return others.reduce((sum, record) => sum + (record.ownCover || '').length, ownCover.length) <= OWN_COVERS_TOTAL;
      },

      // Keeps the main color read from a record's cover, so it isn't read again. front is the cover the
      // color was read from, as shownCover gives it, or null for the album's; a color read from a cover
      // the record no longer shows is ignored. Nothing on screen depends on it, so this saves without
      // telling listeners, and a full storage is ignored.
      setCoverColor(id, color, front = null) {
        const index = records.findIndex((record) => record.id === id);
        if (index < 0 || !COVER_COLOR.test(color) || records[index].coverColor === color) return;
        if (shownCover(records[index]) !== (front || '')) return;
        records[index] = { ...records[index], coverColor: color };
        try {
          saveRecords();
        } catch (ignored) {}
      },

      // Keeps what was looked up about a record's pressing. It only fills in facts, so it doesn't count
      // as a change you made: the record's change time stays, and a choice made on another device still
      // wins a sync. mergeSyncStates carries it over. Ignored when the record has moved to another pressing.
      setPressing(id, pressing) {
        const index = records.findIndex((record) => record.id === id);
        const clean = vinyl.cleanPressing(pressing);
        if (index < 0 || !clean || records[index].releaseId !== clean.id) return;
        if (JSON.stringify(records[index].pressing) === JSON.stringify(clean)) return;
        records[index] = recolored({ ...records[index], pressing: clean }, records[index]);
        commit();
      },

      // Keeps the genres looked up for a record, if it still has the album or artist they were looked up
      // for. Like a cover color, this isn't an edit: it keeps the record's change time and saves without
      // telling listeners, and a full storage is ignored. Returns whether it saved them.
      setGenres(id, lookedUp) {
        const index = records.findIndex((record) => record.id === id);
        if (index < 0 || genreBasis(records[index]) !== genreBasis(lookedUp)) return false;
        const { genres, genresCheckedAt } = cleanGenres({ genres: lookedUp.genres, genresCheckedAt: lookedUp.checkedAt || now() });
        records[index] = { ...records[index], genres, genresCheckedAt };
        try {
          saveRecords();
        } catch (ignored) {}
        return true;
      },

      // Keeps what the colored pressing finder found for a record's album: the colored looks among its
      // pressings, often none. Like genres, this keeps the record's change time and saves without
      // telling listeners. Ignored once the record has another album, a pressing or a color of your own.
      // Returns whether it saved.
      setColorCheck(id, { releaseGroupId, looks }) {
        const index = records.findIndex((record) => record.id === id);
        if (index < 0 || !colorUnknown(records[index]) || records[index].releaseGroupId !== releaseGroupId) return false;
        records[index] = { ...records[index], colorCheck: cleanColorCheck({ releaseGroupId, at: now(), looks }) };
        try {
          saveRecords();
        } catch (ignored) {}
        return true;
      },

      // Adds several records at once, skipping albums you already have. Returns { added, skipped }.
      addMany(inputs) {
        const owned = albumIndex(records);
        const ids = new Set(records.map((record) => record.id));
        const added = [];
        const skipped = [];
        for (const input of inputs) {
          let record;
          try {
            record = cleanRecord(input);
          } catch (e) {
            skipped.push(input);
            continue;
          }
          if (owned.find(record)) {
            skipped.push(input);
            continue;
          }
          if (ids.has(record.id)) record.id = newId();
          ids.add(record.id);
          owned.add(record);
          records.push(record);
          deleted.records.delete(record.id);
          added.push(record);
        }
        if (added.length) {
          dropWishesYouOwn();
          commit();
        }
        return { added, skipped };
      },

      removeMany(ids) {
        const gone = new Set(ids);
        const at = now();
        const before = records.length;
        records = records.filter((r) => {
          if (!gone.has(r.id)) return true;
          deleted.records.set(r.id, at);
          return false;
        });
        if (records.length !== before) commit();
      },

      remove(id) {
        const record = find(id);
        if (!record) return null;
        records = records.filter((r) => r.id !== id);
        deleted.records.set(id, now());
        commit();
        return record;
      },

      // Remembers which MusicBrainz artist a hand-typed artist name refers to.
      linkArtist(name, artistId) {
        const key = normArtist(name);
        const updatedAt = now();
        let changed = 0;
        records = records.map((record) => {
          if (record.artistId || normArtist(record.artist) !== key) return record;
          changed++;
          return { ...record, artistId, updatedAt };
        });
        if (changed) commit();
        return changed;
      },

      exportJSON() {
        return JSON.stringify({
          app: 'alexandria', version: 3, exportedAt: now(), records: records.map(spreadNewer), wishlist: wishes.map(spreadNewer), vinylConfirmed: [...confirmed.keys()],
        }, null, 2);
      },

      // Merges in a backup as readImport reads it. Albums you already have, or already want, are skipped.
      importBackup(backup) {
        const ids = new Set([...records, ...wishes].map((record) => record.id));
        const merge = (items, into, marks, alsoSkip = []) => {
          let count = 0;
          let skipped = 0;
          const known = albumIndex([...into, ...alsoSkip]);
          for (const item of items) {
            let record;
            try {
              record = readRecord(item || {});
            } catch (e) {
              skipped++;
              continue;
            }
            if (ids.has(record.id) || known.find(record)) {
              skipped++;
              continue;
            }
            // Bringing back something you deleted counts as a change made now, so a sync keeps it.
            if (marks.delete(record.id)) record.updatedAt = now();
            ids.add(record.id);
            into.push(record);
            known.add(record);
            count++;
          }
          return { count, skipped };
        };

        const fromRecords = merge(backup.records, records, deleted.records);
        const fromWishlist = merge(backup.wishlist, wishes, deleted.wishlist, records);
        dropWishesYouOwn();
        const confirmedBefore = confirmed.size;
        for (const key of backup.vinylConfirmed) {
          if (typeof key !== 'string' || confirmed.has(key)) continue;
          // A backup doesn't say when you confirmed, so the time is unknown, unless it brings back one you took back.
          confirmed.set(key, deleted.confirmed.delete(key) ? now() : UNKNOWN_TIME);
        }
        if (fromRecords.count || fromWishlist.count || confirmed.size > confirmedBefore) commit();
        return { added: fromRecords.count, skipped: fromRecords.skipped, wishes: fromWishlist.count };
      },

      // What syncs between devices: the records, the wishlist, the confirmations, and what you
      // deleted from each, with times. Preferences and the discography cache stay on this device.
      syncState,

      // Merges another device's sync state into this one and saves the result. Listeners hear about it
      // only when something changed.
      applySyncState(theirs) {
        const mine = syncState();
        const merged = mergeSyncStates(mine, readSyncState(theirs));
        if (JSON.stringify(merged) === JSON.stringify(mine)) return;
        records = merged.records;
        wishes = merged.wishlist;
        confirmed = timesFrom(merged.confirmed);
        deleted = markersFrom(merged.deleted);
        commit();
      },

      // Reads everything that syncs again after another tab saved it. Each tab keeps its own copy in
      // memory and saves all of it, so without this a tab saves over what the other tab just added.
      reload() {
        const before = JSON.stringify(syncState());
        load();
        if (JSON.stringify(syncState()) !== before) notify();
      },

      getDiscography(artistId) {
        const entry = read(KEYS.discographies, {})[artistId];
        if (!entry || Date.now() - entry.fetchedAt > DISCOGRAPHY_KEPT_FOR) return null;
        return entry;
      },

      discographyStale(entry) {
        return Date.now() - entry.fetchedAt > DISCOGRAPHY_FRESH_FOR;
      },

      // A discography only gaining the groups that show with Vinyl only off keeps its fetchedAt.
      saveDiscography(artistId, data) {
        const cache = read(KEYS.discographies, {});
        for (const [id, entry] of Object.entries(cache)) {
          if (Date.now() - entry.fetchedAt > DISCOGRAPHY_KEPT_FOR) delete cache[id];
        }
        cache[artistId] = { ...data, fetchedAt: data.fetchedAt || Date.now() };
        try {
          write(KEYS.discographies, cache);
        } catch (e) {
          // Storage is full. Keep just this artist so the collection itself always has room.
          try {
            write(KEYS.discographies, { [artistId]: cache[artistId] });
          } catch (ignored) {}
        }
        return cache[artistId];
      },

      // ----- The record page's details, cached on this device only and never synced -----

      getDetails(key) {
        const entry = read(KEYS.details, {})[key];
        if (!entry || typeof entry.fetchedAt !== 'number' || Date.now() - entry.fetchedAt > DETAILS_KEPT_FOR) return null;
        return entry;
      },

      detailsStale(entry) {
        return Date.now() - entry.fetchedAt > DETAILS_FRESH_FOR;
      },

      // Saving clears out copies older than four weeks. When storage is full, the oldest copies go
      // first, so the collection itself always has room.
      saveDetails(key, data) {
        const cache = read(KEYS.details, {});
        for (const [id, entry] of Object.entries(cache)) {
          if (!entry || Date.now() - entry.fetchedAt > DETAILS_KEPT_FOR) delete cache[id];
        }
        delete cache[key];
        const entry = { ...data, fetchedAt: data.fetchedAt || Date.now() };
        const oldestFirst = Object.keys(cache).sort((a, b) => cache[a].fetchedAt - cache[b].fetchedAt);
        for (;;) {
          try {
            write(KEYS.details, { ...cache, [key]: entry });
            break;
          } catch (e) {
            if (!oldestFirst.length) break;
            delete cache[oldestFirst.shift()];
          }
        }
        return entry;
      },

      getPref(key, fallback) {
        const prefs = read(KEYS.prefs, {});
        return key in prefs ? prefs[key] : fallback;
      },

      setPref(key, value) {
        const prefs = read(KEYS.prefs, {});
        prefs[key] = value;
        try {
          write(KEYS.prefs, prefs);
        } catch (ignored) {}
      },

      onChange(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  }

  return {
    KEYS,
    FORMATS,
    MEDIA,
    MEDIUM_NAMES,
    mediumOf,
    SMALL_FORMATS,
    CATEGORIES,
    fold,
    normTitle,
    normArtist,
    parseYear,
    OWN_COVER_LENGTH,
    OWN_COVERS_TOTAL,
    shownCover,
    cleanOwnPressing,
    cleanRecord,
    pickGenres,
    albumGenresDecide,
    displayGenre,
    primaryGenre,
    needsGenres,
    needsColorCheck,
    colorFinds,
    scanMatches,
    collectionArtists,
    sameArtist,
    sameAlbum,
    isDeluxe: (title) => DELUXE_WORDS.test(title),
    releaseKey,
    categoryOf,
    compareDiscography,
    pickRandom,
    fileContent,
    readImport,
    similarity,
    bestAlbumMatch,
    mergeSyncStates,
    packRecord,
    readSyncState,
    memoryStorage,
    createStore,
  };
});
