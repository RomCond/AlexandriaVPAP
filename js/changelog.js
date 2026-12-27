/*
 * The change log: every version of the app and what changed in it, in the words people see on
 * What's new (#news). It is the only copy. Loaded as a plain script in the browser
 * (window.Alexandria.changelog), and with require() in Node tests.
 *
 * To add a version, put it first in RELEASES and set the same version in package.json. `date` is the
 * day it goes live. Each change has a kind from KINDS and a short name.
 * - A feature or a big change raises the middle number, 1.9.0 to 1.10.0. Its `text` says in a sentence or
 *   two what it does and where to find it, for someone who has never seen the code.
 * - A small fix or touch-up raises the last number, 1.10.0 to 1.10.1. A short name is enough, with no
 *   `text`: { kind: 'fixed', name: 'Small bug fix' }. The app doesn't ask people to look at these.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.Alexandria = root.Alexandria || {}).changelog = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KINDS = { new: 'New', better: 'Better', fixed: 'Fixed' };

  const RELEASES = [
    {
      version: '1.10.0',
      date: '2026-12-27',
      changes: [
        { kind: 'new', name: 'Cassettes', text: 'Keep cassettes beside your vinyl and CDs. On Add, tap Cassette, then search or scan the barcode. Each one has a case with the cover in it, and on Random its tape drops into a player.' },
        { kind: 'new', name: 'A shelf for each format', text: 'The Collection page has a shelf for vinyl, one for CDs and one for cassettes. Slide a shelf sideways, or tap See all to open it. All shelves takes you back.' },
        { kind: 'better', name: 'One menu for the extras', text: "Sync, Share my lists, Import, Export backup, Find colored pressings, Scan my shelf and What's new are now in one menu. Tap the three dots at the top of any page." },
        { kind: 'better', name: 'Sorting in one place', text: 'The button beside the search box sorts your collection. After See all, it also switches between covers and a list. To find one format, like 45 or box set, type its name in the search box.' },
        { kind: 'better', name: 'Choose a format where you need it', text: 'The switch at the top is gone. The wishlist, Add, Random, Discography and Stats have buttons for vinyl, CDs and cassettes at the top of the page.' },
        { kind: 'better', name: 'More to watch on Random', text: "A needle comes down on the record the app picks, and a CD takes its time coming out of its case." },
      ],
    },
    {
      version: '1.9.1',
      date: '2026-12-26',
      changes: [
        { kind: 'fixed', name: 'Small fixes and touch-ups' },
      ],
    },
    {
      version: '1.9.0',
      date: '2026-12-25',
      changes: [
        { kind: 'new', name: 'A list of changes', text: 'This page lists what changed in each version. After an update, the app asks if you want to look. You can always open it from the bottom of the Collection page.' },
      ],
    },
    {
      version: '1.8.0',
      date: '2026-12-24',
      changes: [
        { kind: 'new', name: 'Share your lists', text: 'Make a private link to your wishlist, your collection or both. Anyone with the link can look, without an account. Tap Share at the bottom of the Collection page. You need to be signed in to sync.' },
        { kind: 'new', name: 'Your own covers', text: "Use a photo of your own as a record's cover. Open the record, tap Edit, then Use my own cover." },
        { kind: 'new', name: 'Your own pressing details', text: 'Type in the vinyl color, year, country, label, catalog number or barcode yourself. It is under Pressing details when you edit a record or add one by hand.' },
        { kind: 'new', name: 'Swipe on Random', text: 'The pick is now a big record that fills the screen. Swipe left for another one, and right to go back through the last three.' },
        { kind: 'better', name: 'Updates by themselves', text: 'An open page moves to a new version on its own, once nothing you are doing would be lost.' },
      ],
    },
    {
      version: '1.7.0',
      date: '2026-12-23',
      changes: [
        { kind: 'new', name: 'CDs', text: 'Keep CDs beside your vinyl. The switch at the top shows all, only vinyl or only CDs, and a CD has a case that opens.' },
        { kind: 'new', name: 'Wishlist from Add', text: 'Search results on Add have a Wishlist button beside Add.' },
        { kind: 'new', name: 'Add what a search missed', text: 'When a search of your collection finds nothing, a button looks for the same thing on Add.' },
        { kind: 'better', name: 'Details first', text: 'Tapping a record opens its page. Edit is at the top of it.' },
        { kind: 'better', name: 'Tabs along the bottom', text: 'On a phone, the tabs are in a bar at the bottom of the screen.' },
        { kind: 'better', name: 'Slimmer wishlist', text: 'More albums fit on the screen. Tap one for its page, where you can also remove it.' },
        { kind: 'better', name: 'Decades in Stats', text: 'The biggest decade comes first, like genres and artists.' },
      ],
    },
    {
      version: '1.6.0',
      date: '2026-12-01',
      changes: [
        { kind: 'new', name: 'Stats', text: 'See your collection as a colored record, split by genre, artist or decade.' },
      ],
    },
    {
      version: '1.5.0',
      date: '2026-11-30',
      changes: [
        { kind: 'new', name: 'Record pages', text: 'Each record has a page with its tracklist, credits, pressing, photos and links.' },
        { kind: 'new', name: 'Vinyl colors', text: 'Pick the pressing you have, or a color, and the record is drawn that way.' },
        { kind: 'new', name: 'Find colored pressings', text: 'Checks which of your albums came out on colored vinyl, so you can pick yours. It is at the bottom of the Collection page.' },
        { kind: 'new', name: 'Scan my shelf', text: 'Scan the barcodes on your sleeves one after another to set which pressing each record is.' },
        { kind: 'new', name: 'Genres', text: 'Records get a genre by themselves. Sort by it under Filter, or choose your own when you edit a record.' },
        { kind: 'better', name: 'More barcodes', text: "When MusicBrainz doesn't know a barcode, the app asks Discogs." },
        { kind: 'better', name: 'A new look', text: 'A new logo and lettering, and an icon for your home screen.' },
      ],
    },
    {
      version: '1.4.0',
      date: '2026-11-22',
      changes: [
        { kind: 'new', name: 'The name Alexandria', text: 'The app got its name.' },
        { kind: 'better', name: 'Sync by itself', text: 'A change on one device shows up on your others in a moment, with no button to tap.' },
      ],
    },
    {
      version: '1.3.0',
      date: '2026-11-21',
      changes: [
        { kind: 'new', name: 'Barcode scanning', text: 'Add a record by pointing the camera at its barcode, from Scan barcode on Add.' },
      ],
    },
    {
      version: '1.2.0',
      date: '2026-11-20',
      changes: [
        { kind: 'new', name: 'Sync between devices', text: 'Sign in with Google from the cloud button at the top to have the same collection on your phone and computer.' },
        { kind: 'new', name: 'Import from a file', text: 'Import takes a backup, a spreadsheet, a Discogs export or a typed list.' },
        { kind: 'better', name: 'Search on Add', text: 'Well-known albums come first, and an artist has a link to all their albums.' },
      ],
    },
    {
      version: '1.1.0',
      date: '2026-11-10',
      changes: [
        { kind: 'new', name: 'Covers or a list', text: 'Browse your collection as covers or as a slim list, with letters down the side to jump by.' },
        { kind: 'new', name: 'Paste a list', text: 'Add many records at once by pasting them, one per line.' },
      ],
    },
    {
      version: '1.0.0',
      date: '2026-10-27',
      changes: [
        { kind: 'new', name: 'The first version', text: "Keep track of your records, pick one at random, see what's missing from an artist's discography, and keep a wishlist." },
      ],
    },
  ];

  // What someone who used the app before it kept track is taken to have seen last.
  const BEFORE_NEWS = '1.7.0';

  function compareVersions(a, b) {
    const [x, y] = [a, b].map((version) => version.split('.').map(Number));
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  }

  // Whether a release has a feature or a big change, and not only small fixes.
  const isBig = (release) => release.version.endsWith('.0');

  // The releases after the one seen last, the latest first.
  const since = (seen, releases = RELEASES) => releases.filter((release) => compareVersions(release.version, seen) > 0);

  // "Share your lists, Your own covers, Swipe on Random and 3 more", with what's new before the rest.
  function summary(releases, most = 3) {
    const changes = releases.flatMap((release) => release.changes);
    const names = Object.keys(KINDS).flatMap((kind) => changes.filter((change) => change.kind === kind)).map((change) => change.name);
    const more = names.length - most;
    const listed = more > 0 ? [...names.slice(0, most), `${more} more`] : names;
    return listed.length > 1 ? `${listed.slice(0, -1).join(', ')} and ${listed.at(-1)}` : listed.join('');
  }

  return { KINDS, RELEASES, LATEST: RELEASES[0].version, BEFORE_NEWS, compareVersions, isBig, since, summary };
});
