# Barcode fallback: live test

Screenshots and results of the Discogs fallback on branch `claude/barcode-fallback` (commit a4be6bb), tested on 29 November 2026. The app was opened from `index.html` over `file://` in Playwright's Chromium, with no web server, talking to the real MusicBrainz and Discogs. Each barcode was typed into the Add search, at least 2.6 seconds apart to stay inside Discogs' 25 requests a minute. `live-test.js` is the script, and `live-results.json` holds what the app showed for each barcode.

The barcodes are the 16 Unreal Unearth vinyl barcodes, 11 vinyl barcodes from the investigation's sample that MusicBrainz doesn't have, one CD-only barcode Discogs knows, and one made-up barcode.

## Screenshots

All four are 390 px wide in dark mode, at 2x.

- `unreal-unearth-found.png`: 602455238054, the European Unreal Unearth LP. Discogs names it, and MusicBrainz has the album, shown as "Vinyl not confirmed".
- `prefilled.png`: 4029759144113, a 2019 compilation MusicBrainz doesn't have by name either. Add it by hand opens with Discogs' artist, title and year.
- `not-vinyl.png`: 194398697420, a CD that Discogs lists and MusicBrainz doesn't.
- `nobody-knows.png`: 4099999999996, a made-up barcode with a valid check digit. Neither service knows it.

## Results

All 27 vinyl barcodes ended at the right album. For 22, the album was the result shown. For the other 5, MusicBrainz has no album by that name, and Add it by hand was filled in with the right record. The 29 Discogs requests carried only `barcode=<digits>`, with no referrer and no cookies. Lookups took 1 to 39 seconds, and the slow ones were MusicBrainz answering 503 (busy), which the app retries.

The six "Unending" barcodes are a deluxe edition. MusicBrainz has no vinyl of it, so the app offers the base album "Unreal Unearth", which is the closest match it has.

| Barcode | Record | What the app showed | Right album |
|---|---|---|---|
| 602455238054 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 196588055812 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 196588278419 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 602455238146 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 602455238115 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 602458415902 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 196588150715 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 196588150616 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 602455441621 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 196588150814 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 198028755115 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth Unending by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 602465619263 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth Unending by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 602465619256 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth Unending Companion Edition by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 198028439312 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth Unending by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 602475424529 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth Unending (Companion Version) by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 198028439213 | Hozier - Unreal Unearth | MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth Unending by Hozier, so here are matches for that. Data from Discogs. Result: Unreal Unearth, Hozier · 2023 · Album | yes |
| 191404143612 | Fontaines D.C. - Romance | MusicBrainz doesn't list this pressing. Discogs says it's Romance by Fontaines D.C., so here are matches for that. Data from Discogs. Result: Romance, Fontaines D.C. · 2024 · Album | yes |
| 045778807819 | Mavis Staples - Sad And Beautiful World | MusicBrainz doesn't list this pressing. Discogs says it's Sad And Beautiful World by Mavis Staples, so here are matches for that. Data from Discogs. Result: Sad and Beautiful World, Mavis Staples · 2025 · Album | yes |
| 075678600180 | Burna Boy - No Sign Of Weakness | MusicBrainz doesn't list this pressing. Discogs says it's No Sign Of Weakness by Burna Boy, so here are matches for that. Data from Discogs. Result: No Sign of Weakness, Burna Boy · 2025 · Album | yes |
| 196588928710 | Sarah McLachlan - Wintersong | MusicBrainz doesn't list this pressing. Discogs says it's Wintersong by Sarah McLachlan, so here are matches for that. Data from Discogs. Result: Wintersong, Sarah McLachlan · 2006 · Album | yes |
| 4988005479839 | Bob Marley & The Wailers - Exodus | MusicBrainz doesn't list this pressing. Discogs says it's Exodus by Bob Marley & The Wailers, so here are matches for that. Data from Discogs. Result: Exodus, Bob Marley & The Wailers · 1977 · Album | yes |
| 077771631313 | Juice Newton - Juice | MusicBrainz doesn't list this pressing. Discogs says it's Juice by Juice Newton, so here are matches for that. Data from Discogs. Result: Juice, Juice Newton · 1981 · Album | yes |
| 4029759144113 | Various - 2009-2019 // Ten Years Of Rock & Roll | MusicBrainz doesn't list this pressing. Discogs says it's 2009-2019 // Ten Years Of Rock & Roll by Various, so it's filled in below to add by hand. Data from Discogs. Add it by hand filled in: Various, 2009-2019 // Ten Years Of Rock & Roll, 2019 | yes |
| 028943021012 | Pavarotti - The Essential Pavarotti | MusicBrainz doesn't list this pressing. Discogs says it's The Essential Pavarotti by Pavarotti, so it's filled in below to add by hand. Data from Discogs. Add it by hand filled in: Pavarotti, The Essential Pavarotti, 1991 | yes |
| 8011712001515 | Fabio Cascioli - Fabio Cascioli | MusicBrainz doesn't list this pressing. Discogs says it's Fabio Cascioli by Fabio Cascioli, so it's filled in below to add by hand. Data from Discogs. Add it by hand filled in: Fabio Cascioli, Fabio Cascioli, 1991 | yes |
| 722056177221 | Tambour - Chapitres | MusicBrainz doesn't list this pressing. Discogs says it's Chapitres by Tambour, so it's filled in below to add by hand. Data from Discogs. Add it by hand filled in: Tambour, Chapitres, 2017 | yes |
| 5060247389813 | Art Department - Sun Comes Up | MusicBrainz doesn't list this pressing. Discogs says it's Sun Comes Up by Art Department, so it's filled in below to add by hand. Data from Discogs. Add it by hand filled in: Art Department, Sun Comes Up, 2013 | yes |
| 194398697420 | Arde Bogotá - La Noche (CD only on Discogs) | Discogs lists that barcode as La Noche by Arde Bogotá, but not on vinyl. Check the numbers, or search by name. Data from Discogs. No results | n/a (CD only, says so) |
| 4099999999996 | (made up; neither MusicBrainz nor Discogs has it) | Neither MusicBrainz nor Discogs knows this barcode. Check the numbers under the bars, or type the artist and album instead. No results | n/a (says nobody knows it) |
