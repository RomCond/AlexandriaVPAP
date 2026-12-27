# Alexandria

Alexandria is a small web app for your vinyl records, CDs and cassettes. It keeps a list of the ones you own and the ones you're looking for, picks one to play at random, and shows which albums from an artist's discography you don't have yet. It runs in the browser with no build step and no server of its own. Record data comes from [MusicBrainz](https://musicbrainz.org) and covers from the [Cover Art Archive](https://coverartarchive.org). Both are free and need no API key.

The app used to be called Record Catalog.

## What it does

- **Keep vinyl, CDs and cassettes together.** They share one collection, with a shelf for each. See [Shelves and formats](#shelves-and-formats).
- **Add records.** Type part of an album or artist name, or a barcode, and tap a result. The app fills in the year and cover. You can also scan the barcode with a phone's camera, or add a record by hand, with a cover and pressing details of your own. See [Your own covers and pressing details](#your-own-covers-and-pressing-details). Tap **Wishlist** instead of **Add** for one you're still looking for. For a barcode MusicBrainz doesn't know, the app asks Discogs what the record is. See [Adding records](#adding-records) and [Barcodes MusicBrainz doesn't know](#barcodes-musicbrainz-doesnt-know).
- **Import a list.** If your records are already in a note or a spreadsheet, open the [menu](#the-menu), tap **Import** and paste the list or choose the file. The app then looks each record up on MusicBrainz in the background. See [Importing records](#importing-records).
- **Browse the collection.** Each format has a shelf you slide sideways, with **See all** for the whole of it. The button beside the search box sorts by artist (ignoring a leading "The"), recently added, year, genre or title, and shows one format's covers as a grid, three across on a phone, or as a slim list. The app remembers both. Sorted by year or genre, records have a heading for each decade or genre. See [Genres](#genres). On a list of more than 20 records sorted by artist or title, a strip of letters shows on the right side. Tap a letter, or slide a finger along the strip, to jump to it. The search looks at artists, titles, notes, years and genres, and a whole format's name, like "45" or "box set", finds the records in it. Tap a record to open its page.
- **Look at a record.** Each record has its own page, with the sleeve and the record pulled out in its vinyl's color, a CD's case with the disc out, or a cassette's case with its tape, the tracklist, credits, photos and links. See [Record pages](#record-pages).
- **Pick one at random.** You can limit the pick to vinyl, CDs, cassettes or an artist. The app avoids repeating any of your last five picks. A big record in the pick's vinyl color, or its CD, turns on the lower half of the screen, and a cassette's tape drops into a player. Tap **Pick another** or swipe left for the next one, and swipe right to go back. See [The Random page](#the-random-page).
- **Show the vinyl's color.** Pick your pressing from the album's vinyl pressings on MusicBrainz, or pick the color yourself. See [Vinyl colors and pressings](#vinyl-colors-and-pressings). For a whole collection, **Find colored pressings** lists only the albums that came out in color, and **Scan my shelf** sets each record's pressing from its barcode. See [Finding colored pressings](#finding-colored-pressings) and [Scan my shelf](#scan-my-shelf).
- **See what you're missing.** Pick an artist, and the app compares their discography with your collection. It lists what you have and what you're missing, and **Copy list** puts the missing titles on your clipboard to take to the record store. Tap **Got it** when you find one, or **Wishlist** to save it for later. See [How the missing list works](#how-the-missing-list-works).
- **See your shelf at a glance.** The Stats tab draws your collection as a colored record, or a silver disc for CDs, split by genre, artist or decade. See [Stats](#stats).
- **Keep a wishlist.** Put records on it from a search on Add, by hand, or from an artist's discography. The Collection tab switches between your records and your wishlist. Tap **Got it** on a wishlist record to move it into your collection, or tap its cover or title to open its page, where you can remove it. Adding a record any other way also takes it off the wishlist.
- **Share your lists.** Send a private link to your wishlist, your collection or both, and whoever has it can see them without an account. See [Sharing](#sharing).
- **Sync between devices.** With a Firebase project set up, you sign in with Google and the same collection shows on your phone and your computer. The owner can pause sync for everyone. See [Sync between devices](#sync-between-devices).

On a phone, the five tabs are a bar along the bottom of the screen. On a wider screen, they sit in the header.

## The menu

The three dots at the top right open the menu, on every page:

- **Sync**, with how it's doing, and **Share my lists**. Both show once sync is set up.
- **Import** and **Export backup**.
- **Find colored pressings** and **Scan my shelf**, for vinyl.
- **What's new**, with the app's version.

A dot on the button shows how sync is doing without opening the menu: green when it's done, blue while it works and red when something needs you. A number is people waiting for your approval.

## Shelves and formats

You can own the same album on vinyl, CD and cassette, one copy of each, and wish for one while you own another. A record's format decides which it is. **CD**, **Double CD**, **CD single** and **CD box set** are CDs. **Cassette**, **Double cassette** and **Cassette single** are cassettes. Every other format counts as vinyl.

The Collection page has a shelf for each format you own: Vinyl, CDs and Cassettes, each with how many there are. On a shelf, records have their disc peeking out of the sleeve in its vinyl's color, and CDs and cassettes are in their cases. **See all** opens one format, and **All shelves** goes back. Each device remembers which was open. With only one format in the collection, the page shows its covers with no shelf.

The wishlist, Random and Stats have chips at the top instead: **All**, **Vinyl**, **CD** and **Cassette**, with how many of each. They and See all are one choice, so opening the CDs also makes Random pick a CD. Formats you don't have have no chip, and with one format there are no chips.

**Add** and **Discography** work on one format at a time, so their chips have no All. Coming from All, they start with the one you picked last, or Vinyl if you never picked one. Discography opened from an album starts on what that album is. If you leave the chips alone, the shelves come back when you return to the collection. Tapping one there changes the choice everywhere.

On CD and cassette, search looks up that format's releases, the page and edit screen say "edition" where a record's say "pressing", and there is no vinyl color.

A cassette shows in its case, a tall box with a hinge down the side. The album's cover is the card inside, with the title and artist on a band below it in the cover's color. On its page the tape slides out of the case and its reels turn. On Random the tape drops into a pocket player that fills the lower half of the screen, with its title and artist on the label in the window. The player is shaped like the first pocket ones of 1979, with a blue door, an orange button and two headphone jacks, in the site's own colors, so it changes with light and dark. The app draws it and the tape itself, so there are no photos of real ones. If your device is set to reduce motion, nothing slides or turns.

CDs show in a clear jewel case. On a CD's page the case opens, the disc slides out and keeps turning, and the case closes behind it, in 1.7 seconds. On Random, a small case opens in the box as the big disc lands, its own disc drops out of it, and it closes, in about a second and a half. You can pick another before it's done. If your device is set to reduce motion, the case goes straight to that last picture and the disc stays still.

The disc is a photo of the real one when the Cover Art Archive has one, and plain silver when it doesn't. Your edition's photo comes first. Without one, the app uses another CD edition of the album, since they nearly always share a design: the one closest in year and country, trying at most five. It cuts the disc out of the photo, and stays with silver when it can't tell where the disc is. The disc starts silver and the photo fades in. The app looks for a photo only when a CD is on Random or on its page, and keeps the answer on the device for four weeks, along with the page's details. It doesn't sync.

The colors are electric blue on cool white, or near-black in dark mode. The app follows the phone's light or dark setting. The name and headings use Unbounded and text uses Inter, both from Google Fonts. Without a connection, they fall back to the system font.

The logo is the Temple: half a vinyl record as the roof of a library front with four columns. The header draws it with the page's colors, so it follows dark mode. The building is a soft blue and the record stays dark, with a faint blue rim along its top edge and no white anywhere. The tab icon is the same drawing with its own light and dark colors, and the home-screen icon is the temple on the app's dark background. `node icons/brand-icons.js` draws the tab icon, the home-screen and install icons and the link preview image again from the logo.

## Running it

Open `index.html` in a browser, or serve the folder:

```sh
npm start   # python3 -m http.server 8080, then open http://localhost:8080
```

Any static host, such as GitHub Pages or Netlify, works too.

To put the app on a phone's home screen, open it in Safari on iPhone and tap **Share**, then **Add to Home Screen**, or in Chrome on Android tap the menu, then **Add to home screen** or **Install app**. It opens as Alexandria with the Temple icon and no address bar. The app has no service worker, so it still needs a connection to open, as it does in the browser. Its records stay on the phone either way. On iPhone, the home-screen app keeps its own records, apart from Safari's, so use sync or a backup to bring them across.

Browsers allow the camera only on HTTPS pages and on `localhost`. A phone that opens `npm start` at your computer's address on Wi-Fi gets plain HTTP, so **Scan barcode** doesn't show. To try scanning on a phone, use a host with HTTPS. On Android, you can instead forward the port from `chrome://inspect` on your computer so the phone opens the app at `localhost:8080`.

## Tests

```sh
npm test             # unit tests, no install needed (Node 18+)
npm run test:e2e     # browser tests with Playwright
npm run test:rules   # the access rules, in Firebase's emulator
```

GitHub runs all three on every pull request, from `.github/workflows/tests.yml`, and shows the results at the bottom of the pull request.

The browser tests need Playwright (`npm install`, then `npx playwright install chromium`). They block Google Fonts, so install the Inter font on your computer too (`fonts-inter` on Ubuntu), or a few layout checks can fail with a wider system font. They answer MusicBrainz and Discogs calls with fixed sample data, so they run offline and give the same result every time. Chromium on Linux has no barcode reader of its own, so the scanning tests stand in for one, and a barcode drawn on a canvas stands in for the camera. The fallback reader tests answer jsDelivr from the `barcode-detector` package that `npm install` puts in `node_modules`, and are skipped without it. Set `SCREENSHOT_DIR=some/folder` to save screenshots of each view.

The rules tests need Java and `npm install`. They start Firebase's Auth and Firestore emulators on your computer, which download on the first run, and never reach a real Firebase project. They check `firestore.rules` as it is in the repository, with a test account standing in for your id. They also run the app's own Firebase calls through a request, an approval, a removal, a share link, and pausing and resuming sync.

The Excel files in `tests/fixtures` come from xlsxwriter, openpyxl and LibreOffice. To make them again, run `python3 tests/fixtures/make-xlsx-fixtures.py`.

## Where the data lives

The app saves records in the browser's `localStorage`, so each browser and device has its own copy. **Export backup** in the [menu](#the-menu) saves a JSON file of everything in your collection and wishlist, whichever format is showing. To load it somewhere else, tap **Import** and choose the file. Importing a backup merges it with what's there and skips albums you already have.

## Versions and the change log

Each version has a number, like 1.9.0, and a list of what changed in it. People see the list on **What's new**, in the [menu](#the-menu) beside the version number. Its address is `#news`, so you can send someone a link to it when you want to hear what they think. The first time the app opens after an update with a feature or a big change, a small window names what's new and asks if they'd like to look. **Yes, show me** opens the list, and **No thanks** closes the window until the next one. Small fixes are only in the list. Each device remembers the version seen last. Someone new to the app isn't asked, and someone who used the app before it kept track is asked about version 1.8.0 on.

`js/changelog.js` is the change log. A change people can notice adds to it in the same pull request:

1. Put a new release first in `RELEASES`, with the day it goes live.
   - **A feature or a big change** raises the middle number, like 1.9.0 to 1.10.0. Say in plain words what it does and where to find it.
   - **A small fix or touch-up** raises the last number, like 1.10.0 to 1.10.1. A few words are enough, like "Small bug fix".
2. Set the same version in `package.json`. `npm test` checks that they match.

A change nobody would notice, like a tidied file or a new test, needs no version.

## New versions

An open page moves to a new version of the app by itself. It looks for one a few seconds after it opens, when you come back to it, when it comes back online, every half hour, and when another device syncs something it doesn't know. To look, it asks for its own files again and compares them with the ones it runs, so it doesn't depend on the version number.

It reloads only when nothing would be lost: no window is open, nothing is half typed, no **Undo** is showing, sync isn't running, and you haven't touched the page for 10 seconds. A pick on Random, an open discography and **Find colored pressings** count as something to lose too. Then it shows "A new version is ready" with **Reload** and waits until you're done. It comes back to the same screen and the same spot on it. Without storage, a reload would lose your records, so the page never reloads itself.

Until a page has reloaded, it keeps whatever a newer version saved with a record that it doesn't know, also when you edit the record there. That covers new fields, not new values inside a field that exists. So when you add something to records, give it a field of its own at the end of `cleanRecord` in `js/store.js`, and add it to `FIELDS` when it's left out while empty.

## Sync between devices

To keep the same collection on your phone and your computer, set up a Firebase project. [Set up sync with Firebase](docs/firebase-setup.md) walks through it in about 20 minutes. Then open the [menu](#the-menu), tap **Sync** and sign in with Google.

After that, each device syncs on its own: when the app opens, a few seconds after you change something, and when it comes back online with changes waiting. While the app is open, a record added on another device shows up within a second or two, with no tap. **Sync now** syncs at once. The dot on the menu button shows how sync is doing without opening it, including changes that are waiting and a device that is offline.

A sync first reads one small document that counts the changes to each part of the collection, then reads only the parts that changed. A sync with nothing new costs one read on Firebase's free plan, and adding a record costs three. While the app is open, it listens to that small document, which costs one read when it starts and one each time the counts change. The app stops listening a minute after you switch away, and when you sign out. A friend's syncs and listener cost a few more. [What it costs](docs/firebase-setup.md#what-it-costs) and [Live updates](docs/firebase-setup.md#live-updates) have the details. Live updates need no new access rules.

**If the rules you published in the Firebase console don't mention `versions`, publish the new ones from `firestore.rules` once this version of the app is live.** Until you do, syncs fail with "Firebase didn't allow that." [Update the rules after an app update](docs/firebase-setup.md#update-the-rules-after-an-app-update) has the steps.

**If your published rules don't mention `settings`, publish the new ones too.** Sync keeps working until you do, but the pause switch can't save, and nobody's app can read it. [Publish the rules for the pause switch](docs/firebase-setup.md#publish-the-rules-for-the-pause-switch) has the steps.

Friends and family can sync their own collections through your Firebase project too. They sign in and tap **Request access**, and you approve or deny each request from the same window. You can remove someone's access later. You can also pause sync for everyone, yourself included, with **Pause sync for everyone** in the same window. Records stay on each device and sync when you resume. Each person syncs a separate collection, and nobody can read anyone else's unless that person [shares it](#sharing). The access rules you publish in the Firebase console enforce this, and they're the only place your account id goes.

Versions of the app from before CDs keep one copy of an album whatever its format, and a tab can keep running one for weeks. Left alone, it would drop the CD of an album you also have on vinyl. So CDs are saved and synced with a mark on their title and album link that those versions read as a different album. On a device that hasn't reloaded yet, such a CD shows as "Aja (CD)" with no cover, and nothing is lost. Reload the page there to see it as a CD. Cassettes have a mark of their own, so versions from before them show one as "Aja (Cassette)" in the same way.

Until `js/sync-config.js` is filled in, the app hides sync and loads nothing from Firebase. Setting `enabled: false` in that file turns sync off, so the app runs only on each device.

To measure what each kind of sync reads, run `docs/investigations/sync-reads/measure.js` in the emulator. Its first lines show the command.

## Sharing

Tap **Share my lists** in the [menu](#the-menu) to make a private link to your wishlist, your collection or both. Send it to family and friends, and they can look up what you want and what you have before buying a gift. They need no account. On the wishlist, **Find it** searches Discogs for the record. When your lists have more than one format, the page has the same chips, and each visitor's choice is their own.

The page shows each record's cover, title, artist, year and format, and the vinyl color or pressing you picked or typed. A [cover you added yourself](#your-own-covers-and-pressing-details) isn't shared, so that record shows the Cover Art Archive's cover or a plain sleeve. It also shows the name you typed, which you can leave empty. Your notes, your email and the dates you added things never leave your own copy. Anyone the link is passed on to can open it too.

The link follows your lists. After a sync that changed something it shows, the shared page has the change. While the owner has paused sync, the page stays as it was.

To stop, open **Share my lists** again:

- Turn off **Wishlist** or **Collection** to take one of them off the page.
- **New link** makes a new address and ends the old one for everyone who has it.
- **Stop sharing** deletes the shared copy, and the link stops working.

You need to be signed in with sync access to share. Signing out leaves the link on. When the site's owner removes someone's access, that person's link stops working.

Sharing runs on the same Firebase project as sync, and needs the access rules from this version of `firestore.rules`. Until the owner publishes them, everything else works as before and **Share my lists** says it isn't turned on. [Turn on sharing](docs/firebase-setup.md#turn-on-sharing) has the steps.

## Adding records

The search box on the Add page takes part of an album or artist name, like "ok comp" or "radiohead kid", or the barcode from the sleeve. Matches show as you type. Records that match every word come first, a small typo still matches, and a well-known album ranks above an obscure one with the same name. When what you type starts or ends with an artist's name, a line above the results, like "Radiohead · Artist · See all albums", opens that artist's discography.

Search lists vinyl, CDs or cassettes, whichever chip is on. Each album or single that came out that way gets one line, however many pressings it has. Studio albums show even when MusicBrainz lists no pressing for them, marked "Vinyl not confirmed", "CD not confirmed" or "Cassette not confirmed".

On CD, soundtracks, EPs and mixtapes that MusicBrainz has no CD of show too, with the same "CD not confirmed" mark, since many only came out as downloads and people burn those to CD. They come after CDs that match equally well. A game's soundtrack comes up whether you type just the game's name or add "soundtrack", "ost" or "original soundtrack". Singles, live albums, compilations and remixes still need a CD on MusicBrainz, and bootlegs never show. The page of a CD added this way takes its tracklist from the album's earliest release, says MusicBrainz lists no CDs of it, and shows the plain silver disc.

When a barcode turns out to be another format, the app says so and offers **Add as CD**, **Add as vinyl** or **Add as cassette**. MusicBrainz is missing many vinyl pressings, so for a barcode it has no release for, the app asks [Discogs](https://www.discogs.com) what the record is and searches for that artist and album instead. When MusicBrainz has nothing under that name either, the app fills in **Add it by hand** with what Discogs says. See [Barcodes MusicBrainz doesn't know](#barcodes-musicbrainz-doesnt-know). Search includes LPs and 12" records, and leaves out 45s (7") and 10" records unless you tick **Include 45s and 10" records** on the Add page. The **45s and 10"** chip in the discography is the same setting.

One tap adds a record, and the app fills in its year and cover art. You can add anything that isn't in the database by hand, with its year, genre, notes, [cover and pressing details](#your-own-covers-and-pressing-details). You keep one copy per album on each format, so one you already have shows "In collection" instead of an Add button. A deluxe edition counts as its own album.

**Wishlist**, beside **Add** on each result, puts the album on your wishlist instead. It then says **Wishlisted**, and another tap takes it off. A wish made from a barcode keeps that exact pressing or edition, also when **Got it** moves it into your collection. **Add it by hand** has **Add to wishlist** beside its Add button.

To scan a barcode on a phone, tap **Scan barcode** on the Add page and point the camera at the barcode on the sleeve. The app searches for it as if you had typed the numbers. The button shows in any browser that lets the page use the camera. If you block the camera, the app says how to allow it. If it reads nothing for 8 seconds, it suggests how to hold the record.

Chrome on Android reads barcodes itself. Other browsers, such as Safari on iPhone and Firefox, can't, so the first scan in them loads the [barcode-detector](https://github.com/Sec-ant/barcode-detector) library from jsDelivr. That is a script and a WebAssembly file of about 15 KB and 410 KB compressed. The app asks for exact versions and gives the browser a SHA-384 hash for each file, so the browser refuses a file that has changed. The app fetches the WebAssembly file itself, rather than letting the library fetch it, so that the browser checks that hash too. If the library can't load, the app says so and tries again on the next scan.

When a search on the Collection tab finds nothing in your collection or on your wishlist, **Add record**, **Add CD**, **Add cassette** or **Add album**, whichever fits the list, opens the Add page with the same search done.

MusicBrainz allows about one request per second. The search box waits for a short pause in typing and cancels searches you've typed past.

## Barcodes MusicBrainz doesn't know

MusicBrainz has the barcode for only some vinyl pressings. In a sample of 100 vinyl barcodes from Discogs, it had 15. When it has no release at all for a scanned or typed barcode, the app asks Discogs' database search. That search needs no account or key. The request carries the barcode's digits and nothing else: no cookies, no referrer and no record of yours. Discogs still sees the request come from your browser, as any website does. The app waits at most 5 seconds for an answer, asks at most 25 times a minute, and asks only once per barcode MusicBrainz didn't know. What happens next depends on the answer:

- Discogs names a vinyl record, and MusicBrainz has the album: the album shows in the results, and the message says the name came from Discogs.
- Discogs names a vinyl record, and MusicBrainz has nothing by that name: **Add it by hand** opens with the artist, title and year filled in.
- Discogs lists the barcode only on another of the three formats, like a CD while you're adding vinyl: the message says so, and one tap adds it as that.
- Discogs lists it only on something the app doesn't keep, like a DVD: the message says so.
- Discogs doesn't know it either: the message says neither does, and suggests checking the numbers or typing the artist and album.
- Discogs is slow, busy or can't be reached: the message just says MusicBrainz doesn't know the barcode.

Whenever the app shows something it got from Discogs, the message ends with "Data from Discogs".

## Importing records

**Import** opens one screen for everything. Paste text into the box, or tap **Choose a file**. A chosen file shows by name in place of the box, and **Paste instead** brings the box back. The app works out what the text or file is, and before you add anything it says what it found:

- A backup from **Export backup** shows how many records and wishlist records it holds. **Import backup** merges it, as described in [Where the data lives](#where-the-data-lives).
- A spreadsheet, as an Excel .xlsx file or saved as CSV or TSV, needs column names in its first row, with one for the artist and one for the title. The app knows names such as Artist, Band or Album Artist for the artist, and Title, Album or Release for the title. It also reads a year, format or notes column, with names such as Year, Released, Format, Media, Notes or Comments. A label, catalog number or condition column goes into the notes, like "Label: Mercury". Commas, tabs and semicolons all work between columns. The import screen names the columns it read and the ones it left out.
- Anything else is a typed list, one record per line, like `Steely Dan - Aja`.

Excel on Windows saves CSV in its own text encoding, and the app reads that too, so names like "Motörhead" keep their accents. From an Excel file, the app reads the first sheet whose first row names the columns, so a summary sheet in front is passed over. A date in the year column gives its year. It reads .xlsx files without an add-on, in browsers from 2023 on: Safari 16.4, Chrome 103 and Firefox 113. An older browser says to save the sheet as CSV. The app can't read Numbers or old Excel .xls files, so save those as .xlsx or CSV first.

A collection export from Discogs works as it is. The app drops the number Discogs adds to tell artists with the same name apart, so "Nirvana (2)" becomes "Nirvana", and keeps your collection notes. The label, the catalog number, the year of that pressing, and the media and sleeve condition go into the notes, like "Pressing year: 2015; Media condition: VG+". The record's year comes from MusicBrainz instead, as the year the album first came out.

In a typed list, each line is an artist, a dash with a space on each side, then the title. A tab between artist and title also works, so you can paste two columns from a spreadsheet without their names. The import ignores numbering and bullets at the start of a line.

Text in brackets at the end of a title becomes a note, like `(Signed)` or `(Test Press)`. This works in a spreadsheet's title column too. The words "Deluxe" and "Expanded" stay in the title instead, so the deluxe edition counts as its own album. `(45)` or `(Single)` makes the record a 45. The app leaves that text out of the notes, since the format already says it. A spreadsheet's format column, like `2xLP`, `7"` or `Vinyl`, sets the format. A CD's format, like `CD, Album` or `2xCD`, makes it a CD. A vinyl record that comes with a CD, like `2xLP + CD`, is vinyl. A cassette's format, like `Cassette` or `2xCass, Album`, makes it a cassette. Every other record gets the format chosen under **Add as**, and so does a typed list. Before you import, the screen says how many records, CDs and cassettes it will add. The import screen also lists any lines or rows it can't read.

You keep one copy per album on each format, so the import skips the ones already in your collection. Lines or rows that name the same album twice, on the same format, become one with a note like "2 copies".

The app adds the records all at once, then looks up each one on MusicBrainz for its cover, year and spelling, about one a second, and shows its progress above the collection. You can keep using the app while it works. If you close the app or it loses its connection, the lookups continue the next time it's open, or when you tap **Try again**. The app only takes a match when it's clear:

- Small typos in the artist or title still match, like "Metalica" or "Random Access Memory", and the record takes MusicBrainz's spelling. Numbers have to agree, so "Toto I" never matches "Toto IV".
- An artist name that's part of a longer credit, like "Prince" for "Prince and The Revolution", keeps your spelling, so it stays grouped with your other records.
- The app finds artists that MusicBrainz lists under another name by their alias. Masayoshi Takanaka, for example, is 高中正義 on MusicBrainz.
- When a studio album shares its name with a single or a live album, the studio album is the match. A record marked as a 45 matches the single.
- When two different albums fit about equally well, like Weezer's several albums called "Weezer", the app leaves the record unmatched.

The panel above the collection lists the records the app couldn't match. They have no cover or year. Tap one to fix its artist or title, and the app looks it up again. **Dismiss** hides the list.

## The Random page

The chips choose the format. The box under them has the artist filter, the pick's cover, **Pick another** and **Details**. Under it, the top half of a big record fills the rest of the screen and turns once every 10 seconds, with the title, artist, year and format on it. The record has its pressing's vinyl color, or the one you chose, and its label shows the album's cover. A CD is a big silver disc, with a photo of the real one when there is one, and a cassette is a tape in a player, with turning reels. Before the first pick the record is plain and still.

A record has a needle beside it, on an S-shaped arm like a direct-drive turntable's. The arm comes down on the record once it has landed, lifts off to the side while you swipe or pick another, and goes away for a CD or a cassette.

There are three ways to pick another:

- Tap **Pick another**. The old record rolls off to the left, and the new one rolls in from the right.
- Swipe the record left, or drag it with a mouse. It follows your finger, with the next one coming in behind it. Let go past about a quarter of the screen's width, or flick it, and the next one is picked. Let go sooner and it rolls back. Swiping up and down still scrolls the page, and swipes that start at the very edge of the screen are left to the phone.
- Press the left arrow key.

A cassette does the same with its player. The old tape comes up out of the slot as it goes aside, and the new one falls in from above, then the play key goes down and the reels start. The player stays where it is from one cassette to the next, and rolls in or off with the tape when the other pick is a record or a CD.

To go back to the record before, swipe right or press the right arrow key. You can go back through the last three. From there, swiping left or the left arrow key goes forward through the same records again, and then picks a new one. **Pick another** always picks a new one. So does swiping left once you change the artist. Going back passes over records you've deleted and ones the chips leave out, but not ones the artist filter leaves out. With nothing to go back to, the record moves a little and rolls back. The app forgets the last three when you close or reload it.

The app chooses the next record ahead of time and loads its cover, its pressing's colors and a CD's photo, so it's there when you swipe. It chooses again if you change the artist or the format, or edit or delete that record, and a record you never saw doesn't count among the last five picks. When only one record matches, it moves a little and rolls back.

If your device is set to reduce motion, nothing turns or rolls, the needle is just there, and one pick fades into the next.

## Record pages

Tap a record in the collection to open its own page. So does tapping one on the wishlist, and **Details** beside **Pick another** on the Random page. The page shows the sleeve with the record pulled out, in its vinyl's color and with its label. Tap the artwork to put the record back in the sleeve, again to show the record on its own, and again to show both. Below come the title, the artist (a link to the discography), year, format, sides, running time and genres, then your pressing's facts (release date and country, label, catalog number, barcode, format and vinyl color), the tracklist with two sides to a row, the credits, your notes, photos of the sleeve and labels, and links to Discogs, Wikipedia and MusicBrainz. **Edit**, at the top, opens the edit screen, for a wrong artist, title or year, the format, notes, genre, pressing and vinyl color. Lists of records that need fixing open it straight away: no genre or year yet in Stats, not matched after an import, and not matched in Discography. **Discography** is beside **Edit**, and **Move to wishlist** and **Delete** sit at the bottom; Delete takes you back with Undo. The page is its own address, `#record/<id>`, so Back, Android's back gesture and the browser's back button return to the same spot in the list, and Random keeps its pick. When you haven't said which pressing you have, the tracklist comes from the album's earliest vinyl pressing, or its earliest CD or cassette for one of those. A CD's or a cassette's page works the same way, with its case in place of the sleeve.

A record's page asks MusicBrainz for one release lookup, plus one browse of the album's releases when no pressing is chosen, and the Cover Art Archive for its list of photos. It keeps a trimmed copy of about 2 KB on the device, under `alexandria.details.v1`, following the same rules as discographies (see [How the missing list works](#how-the-missing-list-works)): shown at once, reloaded behind the page once it's a week old, and dropped after four weeks. That copy doesn't sync and isn't in backups. While the lookup runs, the page shows what's saved on the record, with grey placeholders for the rest. If it fails, the page says so with **Try again**.

## Vinyl colors and pressings

The record on the Random page is drawn in its vinyl's color, and so is the one on a record's page, with its center label. In a record's edit screen, **Which pressing do I have?** lists the album's vinyl pressings from MusicBrainz with their date, country, label and catalog number, the color MusicBrainz notes for each, like "Blue marbled", anything else its note says, like "Dirty Hit alternative cover" or "mono", and a photo of the disc where the Cover Art Archive has one. Photos load only as you scroll to them, and the list takes a filter, which looks in those notes too. Picking your pressing colors the vinyl from that note and shows the pressing's own label: the photo cropped to the label where the app can find it in the photo, or else the label's color read from it. A record added by barcode already names its pressing, so the app looks up its colors after adding it. You can also pick the color yourself: black, a row of common colors or any other, as solid, splatter, marbled or clear. Your choice always wins over the pressing's, and **Auto** goes back to the pressing. Without a pressing or a color of your own, the vinyl is black and the label takes the cover's main color. In dark mode, black vinyl beside a dark cover has a faint light edge, so its outline shows. MusicBrainz notes the color for about a third of vinyl pressings from 2010 on, and almost never before 2000, when nearly all records were black.

The app looks up a pressing's colors and label once, keeps them with the record, and syncs them. A lookup doesn't count as a change you made, so a color you picked on another device always wins.

### Pressing covers

Some pressings have a cover of their own, like the Dirty Hit alternative cover of Bleachers' 2024 album. When your pressing has its own front cover in the Cover Art Archive, the record shows that cover everywhere: the collection, Random, its page, the edit screen, and search and discography lines for the album. The picker shows each pressing's own cover beside its disc photo, and the colored pressing finder shows it on the choice, so you can tell alternate covers apart. In the edit screen, **Use this pressing's cover** and **Use the album cover** choose between the two once your pressing has one. The pressing's cover is the default. The background color and label color follow the cover shown.

The app finds the front cover in the same Cover Art Archive list of the release's images it reads for the label photo, so it costs no extra request, and keeps the image id with the pressing like the rest of the lookup. A pressing chosen before this version gets its front cover the next time the record shows on Random or its page, or is saved from its edit screen: one Cover Art Archive request. The app doesn't check whether a pressing's front is the same image as the album's, so it shows the pressing's front whenever there is one.

## Your own covers and pressing details

For a record MusicBrainz and Discogs don't have, or have wrong, you can fill in the rest yourself, in **Add it by hand** or in a record's edit screen.

**Add a cover**, or **Use my own cover** in the edit screen, takes a picture from your device. On a phone that can be a photo you take on the spot. The app keeps the square in the middle of the picture, so crop a photo to the sleeve first. Your cover shows everywhere in place of any other, and the background color follows it. **Remove** goes back to the cover from the Cover Art Archive, if there is one.

The app saves the picture with the record as a JPEG of up to 600px and about 30 KB, so it syncs and goes into backups with no setup. All of them together can take 1.2 MB, which is room for at least 30, so they never crowd out the records themselves. Past that, the app asks you to remove one first.

**Pressing details**, or **Edition details** for a CD or a cassette, has boxes for the vinyl color, year, country, label, catalog number and barcode. All are optional. The record is drawn in the color you type, like "Blue marbled", unless you pick one from the swatches. When you also chose a pressing from MusicBrainz, what you typed shows in place of what it says. A record with details of its own is left out of **Find colored pressings**.

A page left open from before these existed drops them from a record you edit there, so reload it once. Later versions reload themselves. See [New versions](#new-versions).

## Finding colored pressings

Most records are black, so after an import the job is finding the few that aren't. **Find colored pressings**, in the [menu](#the-menu), checks the vinyl pressings MusicBrainz lists for each album you haven't given a pressing or a color, and reads the color noted for each one. It shows "Checked 120 of 340" as it goes, at about a second per album, after any search or lookup you start. It checks only while the page is open. If you leave, it stops, and picks up where it left off when you come back. It waits while the device is offline. Each album is checked once: the app keeps what it found with the record and syncs it, and like a genre lookup it doesn't count as a change you made, so a choice made on another device wins.

The page lists only the albums with at least one pressing in color, the latest checked first. Each one has a choice for each look among its pressings, like "Red · 2024 US" or "Clear · 2023", and **Black**. A color sets your pressing to one of the album's pressings in that color, preferring one with photos of the disc, so the record shows that color and its pressing's label. **Black** saves black as your own color, so the album isn't asked about again. **Mine's different** opens the pressing picker for that record, and **Skip** hides it until the app opens again. Each choice has **Undo**. Albums whose pressings are all black, or have no color noted, don't show at all.

Checking an album costs one MusicBrainz request per 100 of its releases. In a sample of 20 albums, from Bleachers to Kind of Blue, 18 needed one request and two needed two, so a collection of 300 albums takes about 330 requests, six or seven minutes.

## Scan my shelf

**Scan my shelf**, in the [menu](#the-menu), opens the camera and keeps it open while you scan the barcodes on your sleeves one after another. It works in the same browsers as **Scan barcode**. Each barcode is looked up as on the Add page: MusicBrainz first, then Discogs for a barcode MusicBrainz doesn't know. Then:

- A record you have of that album, by its MusicBrainz album, or for a record typed in by hand by its artist and title, takes that exact pressing, with its color and label: "2020 US pressing, red vinyl". With Discogs' answer alone, the record takes the vinyl color Discogs names, like "Pink Marble", or stays as it is.
- When more than one of your records fits, you pick which.
- When none does, **Add to collection** adds it.

Holding the same sleeve up for a few seconds counts once. The list shows each scan of this visit with what happened, and **Undo** where something changed. **Done** turns the camera off. A scan costs two MusicBrainz requests when MusicBrainz knows the barcode, or one MusicBrainz request, one Discogs request and one more MusicBrainz search when it doesn't.

## Genres

Each record's genre comes from [MusicBrainz](https://musicbrainz.org/doc/Genre), where listeners vote on the genres of albums and artists. The app takes the album's genre with the most votes, when it has at least 3 votes. Fewer votes are often one listener's guess, and many albums have none, so then it takes the artist's top genre instead. A tie between the album's top genres goes to the one the artist has more votes for. Records with neither, and records you typed in by hand without a genre, show under "Genre unknown". The app keeps the top three genres and when it looked them up, so it asks only once. When MusicBrainz had no genres, it asks again after 90 days.

The app looks up genres in the background, one record a second or so, a moment after you add a record. Records added before this version get theirs a few seconds after the app opens. Searches, discographies and import lookups go first. A record costs one request, or two when the album's genres don't settle it. Records by the same artist share the artist's request.

To choose a record's genre yourself, open the record, tap **Edit** and type it in **Genre**, or tap one of the genres MusicBrainz has for it. Your choice wins over MusicBrainz's. Leave the field empty to use MusicBrainz's top genre again. Your choice syncs like any other change. Genres looked up in the background sync too, but never count as a change, so they never undo an edit you made on another device. Backups include both.

## Stats

The Stats tab shows your collection as a record, with one colored wedge per group from the label to the rim. The buttons under the chips group records by genre, artist or decade. The biggest group comes first. The six biggest get their own colors, and the rest share one grey wedge. When two decades have the same number of records, the newer one comes first. The list under the record, or beside it on a wider screen, gives each group's name, count and share, so no group is told apart by color alone. The label in the middle shows how many records are counted.

Tap a wedge or its row to select it: the wedge moves out, the others dim, and the label shows its share. Tap it again to clear it. With a mouse, pointing at a wedge or a row shows the same. Wedges and rows can be reached with the keyboard too.

Genres are the ones the collection sorts by. Records with no genre yet are left out of the genre chart, and records with no year are left out of the decade chart. A line under the list says how many, and tapping it lists them, so a tap on one opens it to fill in what's missing. On All, the chart counts everything and a line under it says how many of each, like "14 records, 13 CDs and 5 cassettes". On CD, the chart is a silver disc. Only the collection is counted, not the wishlist. The chart updates as soon as the collection changes, including changes that arrive through sync.

## How the missing list works

1. The app finds the artist's studio albums on MusicBrainz with one search and lists them straight away.
2. Then it reads the artist's official and promotional albums, EPs and singles, 100 at a time, and fills in the list as they arrive. It checks which ones came out on CD or cassette, and which have at least one vinyl pressing: an LP or 12" record, or a 45 or 10" record when you've turned those on. Flexi-discs, VinylDisc hybrids, bootlegs and pressings with no status on MusicBrainz don't count. At one request a second, big catalogs take longer to check, about 20 seconds for David Bowie and 28 for the Beatles. Until the check ends, no album says "Vinyl not confirmed". One check covers all three, so changing between Vinyl, CD and Cassette asks MusicBrainz for nothing more.
3. Deluxe and expanded editions get their own line right after the original, since they add songs. MusicBrainz usually files them under the original album, so the app finds them by releases whose title or note says "deluxe" or "expanded". All of an album's deluxe releases share one line. Owning the original doesn't count as owning the deluxe edition, and owning the deluxe edition doesn't count as owning the original.
4. A record you added through search or barcode matches by its MusicBrainz release group id.
5. A record you typed in by hand matches by title, ignoring case, accents, punctuation and notes like "(2009 Remaster)". If its title says "Deluxe" or "Expanded", it goes on the deluxe line.
6. Records by that artist that match nothing appear under "Yours, but not matched", so you can fix the title.

**Vinyl only** is on by default, so the missing list shows only releases that came out on vinyl, one line per album however many pressings exist. Studio albums are the exception. MusicBrainz often lacks the vinyl pressings of albums that have them, so studio albums show anyway, marked "Vinyl not confirmed". Singles, EPs, live albums, compilations and deluxe editions still need a vinyl pressing in MusicBrainz. Albums, EPs and singles with no official release at all, mostly bootlegs, only show with Vinyl only off. The app loads them the first time you turn it off.

If you know a release came out on vinyl, tap **Confirm** under "Vinyl not confirmed" in the discography or in search results. The app then counts it as vinyl. **Undo** takes the confirmation back. Owning a record in a vinyl format also confirms it. On CD and cassette, **CD only** and **Cassette only** and their "not confirmed" marks work the same way, and a confirmation for one says nothing about the other. The app saves confirmations on the device and includes them in backups. Records you already own always show. Turn **Vinyl only** off to see everything.

The discography shows studio albums by default. The toggles at the top switch on EPs, singles, live albums, compilations and other types. The choice applies to every artist.

The app saves each discography you open and shows the saved copy at once next time. Once it's a week old, the app also loads a new copy behind it and swaps it in when it's complete. After four weeks it loads from scratch. **Refresh** on an artist loads a new copy the same way. When MusicBrainz is busy or the connection drops, the app tries the request again after 2, 4, 8 and 16 seconds, then shows an error. On a device that's offline, the app shows the error after the first wait of 2 seconds.

## Covers

Covers load at 500px in lists and the cover grid, and at 1200px for the random pick and a record's page. Those sizes keep them sharp on phone screens. When the collection has already loaded a cover, or its color is already saved, those two show the 500px cover first and fade the 1200px one in over it. A cover the collection has loaded shows straight away. While Random is open, the next pick's cover loads ahead.

A record whose pressing has its own front cover shows that one instead. See [Pressing covers](#pressing-covers). A cover you added yourself wins over both. See [Your own covers and pressing details](#your-own-covers-and-pressing-details).

To read a cover's main color, the app needs the image server to allow cross-origin reads. If it doesn't, the app uses the record's placeholder color. The app reads each cover's color once and saves it with the record, and backups include it. Like a pressing or genre lookup, saving the color doesn't count as a change you made.

## Project layout

```
index.html            page markup for every view
css/styles.css        styles, light and dark
js/vinyl.js           a disc's look: vinyl color from pressing notes, the label from a disc photo
js/cd.js              a CD's case, and how it opens
js/cassette.js        a cassette's case and its tape
js/players.js         the pocket player and the needle on Random
js/random.js          choosing the next random pick, going back, and how records roll and follow a finger
js/store.js           records, backups, caching, and the matching logic
js/stats.js           groups the collection by genre, artist or decade for the Stats tab
js/xlsx.js            reads the sheets of an Excel file
js/musicbrainz.js     MusicBrainz and Cover Art Archive client, and the Discogs barcode lookup
js/scanner.js         camera barcode reading, with a fallback reader from jsDelivr
js/sync.js            sync between devices through Firebase
js/share.js           share links to your wishlist and collection
js/sync-config.js     your Firebase project's web config
js/changelog.js       the versions of the app and what changed in each, for What's new
js/update.js          reloads an open page when a new version is live
js/app.js             the UI
firestore.rules       the access rules to publish in the Firebase console
apple-touch-icon.png  the icon for a phone's home screen
manifest.webmanifest  the name, icons and colors for installing the app
icons/                the tab, install and link preview icons, and brand-icons.js, which draws them
icons/cd/             the drawings of a CD's case, and draw-closed.js, which draws the one in the cover grid
docs/                 the sync setup guide and the notes on choosing a sync service
docs/investigations/  measurements behind the design, each report next to the scripts that took them
tests/                unit tests, browser tests, and tests of the access rules
```
