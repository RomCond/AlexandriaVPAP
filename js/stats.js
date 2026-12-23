/*
 * What the Stats tab counts: the collection grouped by genre, artist or decade.
 * Loaded as a plain script in the browser (window.Alexandria.stats), after js/store.js, and with require() in Node tests.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = node ? factory(require('./store.js')) : factory(root.Alexandria.store);
  if (node) module.exports = api;
  else (root.Alexandria = root.Alexandria || {}).stats = api;
})(typeof self !== 'undefined' ? self : this, function (store) {
  'use strict';

  // The chart shows this many groups in their own colors. The rest share one grey slice.
  const TOP = 6;

  const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

  /*
   * How each view groups a record: a key that decides which records go together, and the name shown.
   * Null means the record has nothing to group by yet, like a record with no genre or no year.
   * Genres are the ones the collection sorts by, and "jazz" and "Jazz" count as one, spelled as the
   * first record has it. Artists go together as the collection groups them, ignoring case and "The".
   */
  const VIEWS = {
    genre: {
      of: (record) => {
        const name = store.primaryGenre(record);
        return name ? { key: store.fold(name), name } : null;
      },
      other: () => 'Other genres',
    },
    artist: {
      of: (record) => {
        const name = String(record.artist || '').trim();
        return name ? { key: store.normArtist(name), name } : null;
      },
      other: (groups) => `Everyone else (${plural(groups, 'artist')})`,
    },
    decade: {
      of: (record) => {
        const year = store.parseYear(record.year);
        if (!year) return null;
        const decade = Math.floor(year / 10) * 10;
        return { key: String(decade), name: `${decade}s` };
      },
      other: () => 'Other decades',
    },
  };

  const largestFirst = (a, b) => b.count - a.count || a.name.localeCompare(b.name);
  // Two decades of the same size go newest first.
  const largestDecadeFirst = (a, b) => b.count - a.count || b.key - a.key;

  /*
   * The records grouped one way: { view, counted, missing, groups }. counted is how many records are
   * in the chart, and missing lists the ones left out for having no genre or no year. Each group is
   * { key, name, count, share, percent, other }, where share is of the counted records and percent is
   * share as a whole number. Past the top six, the rest are one group with other: true and size, the
   * number of groups folded into it.
   */
  function group(records, view) {
    const how = VIEWS[view];
    if (!how) throw new Error(`Unknown view: ${view}`);
    const byKey = new Map();
    const missing = [];
    for (const record of records) {
      const found = how.of(record);
      if (!found) {
        missing.push(record);
        continue;
      }
      if (!byKey.has(found.key)) byKey.set(found.key, { ...found, count: 0 });
      byKey.get(found.key).count += 1;
    }
    const all = [...byKey.values()].sort(view === 'decade' ? largestDecadeFirst : largestFirst);
    const counted = records.length - missing.length;
    const shown = all.length > TOP ? all.slice(0, TOP) : all;
    const rest = all.slice(shown.length);
    const groups = shown.map(({ key, name, count }) => ({ key, name, count, other: false }));
    if (rest.length) {
      groups.push({ key: '', name: how.other(rest.length), count: rest.reduce((sum, g) => sum + g.count, 0), other: true, size: rest.length });
    }
    for (const g of groups) {
      g.share = counted ? g.count / counted : 0;
      g.percent = Math.round(g.share * 100);
    }
    return { view, counted, missing, groups };
  }

  // The small totals under the list: records, artists and genres in the collection.
  function totals(records) {
    const genres = new Set(records.map(store.primaryGenre).filter(Boolean).map(store.fold));
    return { records: records.length, artists: store.collectionArtists(records).length, genres: genres.size };
  }

  // A share as the list writes it. A slice too small to round up to 1% says so instead of 0%.
  const percentText = (group) => (group.count && group.percent === 0 ? '<1%' : `${group.percent}%`);

  return { TOP, VIEWS: Object.keys(VIEWS), group, totals, percentText };
});
