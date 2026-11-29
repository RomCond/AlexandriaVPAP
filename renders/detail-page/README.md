# Record detail page: concepts

The owner wants a page "so we can actually look at what we have". Today, tapping a record opens the edit dialog. These are three concepts for a detail page, with phone (390px) and PC (1280px) renders in dark and light. They use real MusicBrainz and Cover Art Archive data for three albums: Fleetwood Mac, *Rumours* (US 1977, Warner Bros. BSK 3010), Daft Punk, *Random Access Memories* (Germany 2013, Columbia 88883716861, 2xLP) and Radiohead, *In Rainbows* (UK 2007, XL Recordings XLLP324).

These are design concepts only. Nothing in the app has changed.

**Recommendation: Concept A, the full record page.** Concept B's side panel is worth adding later for wide screens. Details are in [Recommendation](#recommendation).

## The three concepts

### A. Record page

Tapping a record opens a full page at `#record/<id>`. The header and tabs stay, so Random, Add and Discography are one tap away, and Android's back button returns to the collection at the same scroll spot. At the top, the sleeve sits with the disc pulled half out, the way the Random page shows it. The background fades down from the cover's main color, the same fade as the Random card. Under the sleeve come the title in Unbounded, the artist as a link to their discography, year, format, sides and running time, and genre chips. Three buttons follow: Edit, Discography and Spin it. Then cards for your pressing (with Change), the tracklist by side with side lengths, sleeve and label photos, credits, notes with the date added, and links to Discogs, Wikipedia and MusicBrainz. Move to wishlist and Delete sit at the bottom as quiet links, and are also in the More menu. On a PC the sleeve, title and buttons stay put in a left column while the rest scrolls on the right, and the tracklist shows two sides side by side.

### B. Record sheet

The record opens over the collection without leaving it. On a phone a bottom sheet rises to about two thirds of the screen, showing the cover, title, artist, your pressing in one line, the buttons and the start of side A. Dragging up opens everything else, laid out like Concept A. On a PC it is a panel on the right, and the collection stays usable on the left: tapping another cover swaps the panel. This is quick for browsing, since you never lose your place. On a phone, though, the sheet covers the tabs, Move to wishlist and Delete sit behind More, and a sheet that holds a long tracklist and credits gets cramped.

### C. Turntable dialog

A large dialog built around the disc. On a phone it fills the screen. The disc, in its real vinyl color and with its own label photo, spins at the top with the sleeve tucked in front. Tabs below split the content into Tracks, Pressing, Credits, Photos and Notes, and Tracks shows one side at a time with A and B buttons, like flipping the record. Edit, Artist and Spin it sit in a dock at the bottom. On a PC it is a 1040 by 690 dialog with the disc on the left and the tabs on the right. It is the most striking of the three, but it covers the header, hides most content behind tabs, and puts Delete and Move to wishlist four taps from anywhere.

## Tap paths

Every concept has the same ways in: tap a cover or list row in the Collection or Wishlist, the picked sleeve on Random, an album marked In collection in a discography, or a search result marked In collection on Add. From another tab, opening a record is 2 taps (tab, then record).

| From anywhere in the app, worst case | A: Page | B: Sheet | C: Dialog |
|---|---|---|---|
| Open a record | 2 | 2 | 2 |
| Edit a record | 3 | 3 | 3 |
| Open the pressing picker | 3 | 3, plus a drag | 3 |
| Delete a record | 3 | **4** | **4** |
| Move a record to the wishlist | 3 | **4** | **4** |
| The artist's discography | 3 | 3 | 3 |
| Random, from a record | 1 | 2 (PC: 1) | 2 |

Scrolling and dragging are not counted as taps. Only Concept A keeps everything within 3 taps. Edit moves from 2 taps today to 3, since the record page now sits between the collection and the edit dialog. The diagrams in `png/tap-paths-a.png`, `-b.png` and `-c.png` show every way in and out.

Concept A, in detail:

- Collection, tap a cover: the record page (1 tap).
- From the record page: Edit (1), artist name or Discography for the artist's discography (1), Random, Add or Collection from the header (1), Change for the pressing picker (1, then pick and confirm), Move to wishlist or Delete at the bottom (1, Delete with an Undo toast), Discogs or Wikipedia (1), back (1).

## Loading

**Saved on the record now:** artist, title, year, format, notes, artist id, release group id, release id (for most records added by search or barcode), cover color and the date added. The `claude/record-colors` branch adds `vinyl` (the color and pattern you chose) and `pressing` (the release id, its vinyl colors and pattern, a note like "Blue marbled", and the label photo id, crop and color). The cover is already in the browser's cache from the collection grid.

**Fetched when the page first opens:**

1. MusicBrainz: one release lookup, `/ws/2/release/<id>?inc=recordings+artist-credits+labels+artist-rels+place-rels+url-rels+release-groups+genres+release-group-level-rels+recording-level-rels`. This one request returns the tracklist with lengths and side positions, the label and catalog number, producers, engineers and studios, the Discogs and Wikidata links, and the genres. The responses for these three albums were 80 to 210 KB.
2. Cover Art Archive: one listing, `coverartarchive.org/release/<id>`, for the back cover and disc photos. Then the 500px thumbnails themselves, which are images, not API calls.

That is **2 requests per open** when the record has a release id. A record with only a release group id needs one more first: browse its releases (`/ws/2/release?release-group=<id>&inc=labels+media`), which also feeds the pressing picker. That makes 3. The pressing picker always needs that browse (1 request, up to 100 pressings). Wikipedia needs no request: the link goes to `wikidata.org/wiki/Special:GoToLinkedPage/enwiki/<Q id>`, which sends you on to the English article.

**Saving it:** the useful part (tracks, credits, genres, links and photo URLs) comes to about 1.6 KB per record after trimming, so 500 records would take under 1 MB. Saving it like discographies (fresh for a week, reloaded behind the page after that, from scratch after four weeks) makes every later open 0 requests and lets the page work offline.

**While loading** (`png/a-phone-light-loading.png`): the sleeve, disc, title, artist, year, format, notes and buttons show at once from the saved record. The pressing line and the tracklist show grey placeholder rows with "Loading tracks and credits from MusicBrainz". Genres, photos, credits and links appear when the answer arrives, usually within a second or two at MusicBrainz's one request a second. If the lookup fails, the cards say so with a Try again button, and Edit, Delete and the rest keep working.

## Recommendation

Build **Concept A**.

- It is the only concept that keeps every action within 3 taps from anywhere.
- It keeps the header, so the rest of the app is always one tap away, and Android's back button behaves as expected.
- It has room for everything MusicBrainz offers without tabs or a cramped sheet, and it reads well on a phone, where the owner uses it most.
- It reuses what the app already has: the sleeve and disc from the Random page, the album color fade, cards, and the discography's cache rules.
- It fits the `claude/record-colors` work directly: the disc in the hero and the pressing card are where the vinyl color, pattern and label photo show.

Worth keeping from the others: on a PC, Concept B's side panel is a good later step, since the collection stays in view and you can step from record to record. From Concept C, the spinning disc fits Spin it on Concept A: tapping it spins the disc in the hero.

Open questions for the owner:

- What should Spin it do? The renders treat it as "I'm playing this now": the disc spins and the page records when you last played it. It could also be left out.
- Should the record page open from Random and Discography too, or only from the Collection and Wishlist?

## Renders

All PNGs are at 2x. Phone renders of Concept A are full page; the others are one screen.

| File | What it shows |
|---|---|
| `png/a-phone-dark-rumours.png` | A, phone, dark: the whole record page for *Rumours* |
| `png/a-phone-light-ram.png` | A, phone, light: the whole page for a double LP with four sides |
| `png/a-pc-dark-ram.png` | A, PC, dark: two columns, sleeve and buttons on the left |
| `png/a-pc-light-rumours.png` | A, PC, light: two columns, sides A and B side by side |
| `png/a-phone-light-loading.png` | A, phone, light: what shows while MusicBrainz answers |
| `png/a-phone-dark-pressing-picker.png` | A, phone, dark: picking your pressing from 24 *Rumours* pressings |
| `png/a-pc-light-pressing-picker.png` | A, PC, light: the pressing picker as a dialog |
| `png/b-phone-dark-half-ram.png` | B, phone, dark: the sheet at half height over the collection |
| `png/b-phone-light-half-rumours.png` | B, phone, light: the sheet at half height |
| `png/b-phone-light-full-ram.png` | B, phone, light: the sheet dragged up to full height |
| `png/b-phone-dark-full-rumours.png` | B, phone, dark: the sheet at full height |
| `png/b-pc-dark-ram.png` | B, PC, dark: the side panel next to the collection |
| `png/b-pc-light-rumours.png` | B, PC, light: the side panel |
| `png/c-phone-dark-tracks-inrainbows.png` | C, phone, dark: the Tracks tab, side A |
| `png/c-phone-light-pressing-inrainbows.png` | C, phone, light: the Pressing tab, including the 2026 clear vinyl pressing |
| `png/c-pc-dark-inrainbows.png` | C, PC, dark: the large dialog |
| `png/c-pc-light-rumours.png` | C, PC, light: the large dialog |
| `png/tap-paths-a.png` | Tap paths for A, with the comparison table |
| `png/tap-paths-b.png` | Tap paths for B |
| `png/tap-paths-c.png` | Tap paths for C |

## The mockups

`mockups/` holds the HTML. Open a file in a browser; covers load from the Cover Art Archive.

- `concept-a-page.html?album=rumours` (also `ram` or `inr`; add `&state=loading` or `&state=pressing`)
- `concept-b-sheet.html?album=ram` (add `&state=full` for the dragged-up sheet; a PC-wide window shows the side panel)
- `concept-c-dialog.html?album=inr` (add `&tab=pressing`)
- `tap-paths.html?concept=a` (or `b`, `c`)

They load the app's own `css/styles.css`, then `mockup.css` for the rebrand (Unbounded headings, the uppercase wordmark and a drawing of the Temple logo: half a record as the roof over four columns) and the new parts. `data.js` holds the album data as fetched from MusicBrainz. The logo in the renders is a stand-in drawn for these mockups, not the final artwork.

Data was fetched one request at a time, at least 1.2 seconds apart, with the User-Agent `alexandria-design/0.1`.
