# Record detail page, round 2

Round 2 after the owner's feedback on [round 1](../README.md). The owner leans toward Concept A, the full record page, and wants to see all the options before deciding. Changes from round 1:

- Spin it is gone. The page has two buttons: Edit and Discography.
- The page no longer opens when you tap a record. A tap keeps its quick action (the edit dialog in the Collection), and a Details button opens the page.
- Dark mode is the main look, with the soft pastel blue from the app's dark theme for accents (`#9cb5ff`, with `#7a9cff` and `#5b85ff` from the same palette). Light mode is shown once, for comparison.

These are design mockups only. Nothing in the app has changed. The data is the same real MusicBrainz and Cover Art Archive data as round 1: *Rumours*, *Random Access Memories* and *In Rainbows*.

## Recommendation

- **Entry points:** add three Details buttons, one per screen.
  - **Collection:** a Details button at the top of the edit dialog. Tap a cover, then Details: 2 taps.
  - **Random:** a Details button under the pick, beside Pick another: 1 tap once a record is picked.
  - **Wishlist:** a Details link beside Remove on each row: 1 tap.

  From anywhere in the app, each is at most 3 taps. A long-press menu (option 3) can come later as a shortcut.
- **The page:** Concept A, with these options:
  - Sleeve with the disc out at the top
  - Pressing card with a small disc
  - Sides stacked on a phone and side by side on a PC
  - Photos in a row
  - Short credits with "Show all"
  - The notes card
  - Link buttons
  - Quiet Move to wishlist and Delete links at the bottom, also in the More menu
- **Leaving:** the page is a real entry in the browser's history. The back button, Android back and browser back all return you to the same scroll spot. The header tabs work as on every other page.

## 1. Entry points

The new way in is ringed in pink on each render. The ring only marks it for review and is not part of the design.

| Entry point | From Collection | From Wishlist | From Random | From anywhere |
|---|---|---|---|---|
| 1. Details in the edit dialog | 2 | none (no dialog) | none | 3 |
| 2. Info button on each cover and row | 1 | 1 | 1 | 2 |
| 3. Long-press (phone) or ⋯ menu (PC) | 2 | 2 | 2 | 3 |
| 4. Details under the pick on Random | none | none | 1 once picked | 3 |
| 5. Details link on wishlist rows | none | 1 | none | 3 |

Why 1, 4 and 5 together:

- **Clear:** each screen gets one plain Details button where you already look at one record.
- **Quiet:** the cover grid stays as it is, and a tap keeps its quick edit.
- **Discoverable:** option 3 is hidden until someone thinks to long-press.
- **Not option 2:** it is fastest, but it puts a button on every cover. On a three-across phone grid those buttons crowd the covers, sit on top of placeholder titles and are easy to hit by mistake (see `entry-2-info-phone.png`).

## 2. The page, top to bottom

`page-phone-dark-rumours.png` and `page-pc-dark-rumours.png` show the whole page with the recommended options. `page-phone-dark-ram.png` shows a four-sided double LP. `page-phone-light-rumours.png` is the light mode comparison.

From top to bottom:

- The back button (it names where it goes) and More
- The sleeve with the disc out, on the cover's color fade
- Title, artist (a link to their discography), year, format, sides, running time and genres
- Edit and Discography
- Your pressing, with Change
- The tracklist
- Sleeve and label photos
- Credits
- Notes, with the date added
- Links
- Move to wishlist and Delete

On a PC the sleeve, title and buttons stay in a left column while the rest scrolls.

### Options for each section

Each board shows two or three labeled options at phone width. The recommended one is marked.

| Section | A | B | C | Recommended |
|---|---|---|---|---|
| Top of the page | Sleeve with the disc out | Cover only | Disc only | A |
| Your pressing | Card with a small disc | Facts list | Label photo | A |
| Tracklist | Sides stacked | Side by side | Collapsible sides | A on a phone, B on a PC |
| Photos | Row | Grid | Viewer | A |
| Credits | Full list | Short, with more | One paragraph | B |
| Notes | Card, edit in the dialog | Type right here | Part of "Your copy" | A |
| Links | Buttons | List | One line | A |
| Bottom actions | Quiet links | Buttons | More menu only | A |

Notes on the closer calls:

- **Top:** A shows your cover, your vinyl and your label together, and matches the Random page. B gives the biggest cover. C puts your copy first, and suits records with colored vinyl once the `claude/record-colors` work lands.
- **Pressing:** B is the easiest to check against a sleeve, since every field has its own line. It could be what Change shows before the full list of pressings.
- **Tracklist:** for a double LP on a phone, C keeps the page short. A could switch to C automatically past two sides.
- **Notes:** B saves a trip to the dialog but makes it easy to change a note by accident while scrolling.

## 3. Leaving the page and coming back

`leave-and-return.png` shows two round trips:

- Collection, edit dialog, Details, record page, Back, and the Collection again at the same scroll spot, with the dialog closed and the record outlined for a moment.
- Random, Details, record page, Back, and Random again with the same pick, not a new one.

The table under the round trips says what each way out does:

- **Header tabs:** go to that tab. Back returns to the page.
- **Artist name:** opens the discography. Back returns to the page.
- **Edit:** opens the dialog over the page.
- **Delete:** returns you to where you came from and shows Undo.
- **Opened from a saved link:** Back goes to the Collection.

## Renders

All PNGs are dark mode at 2x unless the name says light.

| File | What it shows |
|---|---|
| `png/entry-1-dialog-phone.png` | Entry 1, phone: the edit dialog with a Details button under the heading |
| `png/entry-1-dialog-pc.png` | Entry 1, PC: the same dialog over the collection |
| `png/entry-2-info-phone.png` | Entry 2, phone: an info button on every cover |
| `png/entry-2-info-pc.png` | Entry 2, PC: info buttons on the cover grid |
| `png/entry-3-menu-phone.png` | Entry 3, phone: long-press lifts the cover and opens a menu with Details first |
| `png/entry-3-menu-pc.png` | Entry 3, PC: a ⋯ button on the cover opens the same menu |
| `png/entry-4-random-phone.png` | Entry 4, phone: Details beside Pick another on the Random page |
| `png/entry-4-random-pc.png` | Entry 4, PC: the same on the Random page |
| `png/entry-5-wishlist-phone.png` | Entry 5, phone: a Details link beside Remove on wishlist rows |
| `png/entry-5-wishlist-pc.png` | Entry 5, PC: the same on the wishlist |
| `png/entry-tap-counts.png` | Tap counts for every entry point from the Collection, Wishlist, Random and anywhere |
| `png/page-phone-dark-rumours.png` | The whole page on a phone, recommended options |
| `png/page-phone-dark-ram.png` | The whole page for a double LP with four sides |
| `png/page-pc-dark-rumours.png` | The whole page on a PC, two columns |
| `png/page-phone-light-rumours.png` | The whole page in light mode, for comparison |
| `png/section-top.png` | Top of the page: sleeve with disc out, cover only, disc only |
| `png/section-pressing.png` | Your pressing: small disc card, facts list, label photo |
| `png/section-tracklist.png` | Tracklist: stacked, side by side, collapsible |
| `png/section-photos.png` | Photos: row, grid, viewer |
| `png/section-credits.png` | Credits: full list, short with more, one paragraph |
| `png/section-notes.png` | Notes: card, type right here, part of "Your copy" |
| `png/section-links.png` | Links: buttons, list, one line |
| `png/section-bottom.png` | Bottom actions: quiet links, buttons, More menu only |
| `png/leave-and-return.png` | The two round trips, with a table of every way out |

## The mockups

`mockups/` holds the HTML. It loads the app's `css/styles.css`, round 1's `mockup.css`, `data.js` and `shared.js`, then `v2.css` and `sections.js`. Open a file in a browser; covers load from the Cover Art Archive.

- `page.html?album=rumours` (or `ram`, `inr`). Any section can be switched with its name and option letter, for example `&tracklist=C&credits=A`. `&from=Random` changes the back button.
- `board.html?s=top` (or `pressing`, `tracklist`, `photos`, `credits`, `notes`, `links`, `bottom`), with `&album=`.
- `entry.html?e=dialog` (or `info`, `menu`, `random`, `wishlist`, `back`).
- `flow.html?v=leave` and `flow.html?v=taps`.

The Temple logo is still the stand-in drawn in round 1, not the final artwork.
