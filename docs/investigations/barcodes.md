# Barcode scans that find nothing

Investigation, November 2026. The scripts and the small result files are in [barcodes/](barcodes/). Raw replies were cached under `barcodes/cache/` while working, and are not committed.

## The short answer

- **Unreal Unearth failed because MusicBrainz has no vinyl pressing of it.** MusicBrainz lists 14 releases of the album and its deluxe versions, all CD or digital. Discogs lists 17 vinyl pressings with 16 different barcodes. None of the 16 is in MusicBrainz, in its 12, 13 or 14 digit form. The app read the barcode, asked correctly, got no release back, and said "No vinyl records found".
- **The app's query is not the problem.** MusicBrainz's barcode search ignores leading zeros, so a UPC-A read as 12 digits finds a release stored as 13 or 14 digits, and the other way round. On a sample of 100 vinyl barcodes that MusicBrainz has, the app's query missed **0 of 100** in the form a scanner returns, and **0 of 67** in the other 12/13 digit form. No change to the query or the normalization is needed.
- **Missing data is the problem, and it is common.** Of 100 vinyl barcodes taken from Discogs, MusicBrainz has **15**. That is 7 of 50 from 2015 on, and 8 of 50 from 1980 to 2014. A separate small sample at random Discogs ids gave 3 of 15. Popular pressings fare better: MusicBrainz has 2 of 36 pressings with fewer than 50 owners on Discogs, and 6 of 18 with 200 to 999 owners. The owner's records working most of the time fits that: well-known records are the most likely to be in MusicBrainz.
- **Discogs is the secondary lookup to use.** Its barcode search answered without a token, allows browsers (CORS), and found **100 of 100** of the Discogs-sampled barcodes, **95 of 100** of the MusicBrainz-sampled ones and all 16 Unreal Unearth vinyl barcodes. Searching MusicBrainz by the artist and title Discogs returns put the right album in the top 3 for **16 of 16** Unreal Unearth barcodes and **77 of 97** other MusicBrainz misses.
- A patch that adds this fallback and better messages is in [barcodes/discogs-fallback.patch](barcodes/discogs-fallback.patch). It is not applied to the app. With it applied, `npm test` passes all 150 tests.

## 1. Why Unreal Unearth failed

### What MusicBrainz has

`unreal-unearth.js` reads every release in Hozier's "Unreal Unearth" release group on MusicBrainz:

| Released | Country | Format | Barcode |
|---|---|---|---|
| 2023-08-18 | Europe | CD | 602455237989 |
| 2023-08-18 | US | CD | 196588162428 |
| 2024-12-06 | Europe | 2 x CD (Unending) | 0602465619287 |
| 2023 and 2024 | various | Digital Media (10 releases) | 9 different barcodes, and one with none |

There is no vinyl release, so no vinyl barcode either.

### What the vinyl barcodes are

Discogs lists these vinyl pressings (from its master releases 3208095 and 3681891):

| Discogs id | Where, year | Pressing | Barcode |
|---|---|---|---|
| 28053432 | Europe 2023 | LP | 602455238054 |
| 28006518 | UK & Europe 2023 | LP, limited | 602455238146 |
| 28003947, 28352659 | Europe 2023 | LP, limited (and a mispress) | 602455238115 |
| 28028973 | Europe 2023 | LP, limited | 602455441621 |
| 28016454 | Germany 2023 | LP, limited | 0602458415902 |
| 28019751 | US 2023 | LP | 196588055812 |
| 28020819 | US 2023 | LP | 196588278419 |
| 28044522 | US 2023 | LP, limited | 196588150715 |
| 28017789 | US 2023 | LP | 196588150616 |
| 28003845 | US 2023 | LP | 196588150814 |
| 32489220 | Worldwide 2024 | LP, deluxe (Unending) | 602465619263 |
| 32492064 | UK & Europe 2024 | 12", limited (Unending) | 602465619256 |
| 32555979 | Worldwide 2024 | LP, limited (Unending) | 198028439312 |
| 32513688 | USA & Canada 2024 | LP (Unending) | 198028755115 |
| 32520408 | US 2024 | LP, deluxe (Unending) | 198028439213 |
| 32728368 | Germany 2024 | LP (Unending) | 602475424529 |

The owner's exact barcode is unknown, so each of the 16 went through the app's own code path: `search()` in `js/musicbrainz.js`, loaded in Node with fetch going through the polite client. Each was tried as 12, 13 and 14 digits, 48 lookups in all. Every one has a valid check digit. **MusicBrainz returned 0 releases for all 48.** Whichever pressing the owner has, the app could not have found it.

### The other suspects, ruled out

- **12 vs 13 digits and leading zeros.** `leading-zeros.js` takes four barcodes MusicBrainz does store for this album, written with 12, 13 and 14 digits. It sends each one in all three forms. All 12 lookups found the release. MusicBrainz's barcode search ignores leading zeros, so the app's `barcode:${digits}` query needs no padding or trimming.
- **The query.** The app sends `barcode:602455238054`, digits only, after stripping spaces and dashes. That is the right query. The unit test `a barcode in the search box looks up vinyl pressings only` already pins it.
- **Add-on digits.** Some sleeves have a small 2 or 5 digit add-on next to the main barcode. `js/scanner.js` asks only for `ean_13` and `upc_a`. Chrome's BarcodeDetector reports the main number only, and the barcode-detector/ZXing fallback ignores add-ons unless asked to read them. So an add-on cannot end up in the query. This comes from how the libraries work and was not tested on a phone.
- **A different symbology.** UPC-A and an EAN-13 that starts with 0 are the same bars. With `upc_a` turned on, both detectors report them as 12-digit UPC-A, and with the leading-zero result above, that doesn't matter. A record with only an EAN-8 or UPC-E code would not be read at all. The owner would then see the "Nothing read yet" hint, not a failed lookup. So that isn't what happened here.
- **Vinyl filtering.** The filter removes CD and cassette matches, and with the setting off, 45s and 10" records. For Unreal Unearth there was nothing to filter: MusicBrainz returned no release at all. The owner saw the generic message "No vinyl records found. Try fewer words, check the spelling, or add it by hand below." That message is written for typed searches, which is part of question 5.

## 2. How common this is

### Does the app miss barcodes MusicBrainz has?

`sample.js` takes every vinyl release in 8 random slices of MusicBrainz release ids per era. MBIDs are random UUIDs, so `reid:3fa*` is an unbiased 1/4096 slice. Search paging stops at 500 results, so random offsets don't work. From the releases with a barcode, it takes 50 from 2015 on and 50 from before 2015 (49 from 1980 to 2014 and 1 from before 1980). It runs each barcode through the app three ways: as stored, as a scanner returns it, and in the other 12/13 digit form.

| Group | Barcodes | Stored as 12 / 13 / other digits | Query misses, as stored | Query misses, scanned form | Query misses, other form |
|---|---:|---|---:|---:|---:|
| 2015 or later | 50 | 37 / 13 / 0 | 0 of 50 | 0 of 50 | 0 of 39 |
| Before 2015 | 50 | 24 / 25 / 1 | 0 of 50 | 0 of 50 | 0 of 28 |

"Other form" applies only when the number can be written both ways. A 13-digit EAN that doesn't start with 0 has no 12-digit form.

The app showed no result for 4 of the 50 recent barcodes and 11 of the 50 older ones. All 15 are 7" or 10" records, which the app hides unless **Include 45s and 10" records** is on. For those it says so in its own message. That is intended, not a miss. No barcode had more than 2 releases, so the app's `limit: 10` never cut anything off.

**Measured miss rate of the app's query: 0 of 100 (0 of 167 lookups counting both forms).**

### How often vinyl has no barcode in MusicBrainz

These numbers come from the same slices. MusicBrainz distinguishes a barcode, an explicit "this release has no barcode", and a field nobody filled in.

| Era | Vinyl releases sampled | With a barcode | Marked as having none | Not filled in |
|---|---:|---:|---:|---:|
| Before 1980 | 365 | 1 (0.3%) | 170 (47%) | 194 (53%) |
| 1980-1999 | 388 | 85 (22%) | 94 (24%) | 209 (54%) |
| 2000-2014 | 260 | 90 (35%) | 20 (8%) | 150 (58%) |
| 2015 or later | 160 | 73 (46%) | 15 (9%) | 72 (45%) |

Records from before about 1980 rarely had barcodes, so most of the "marked as none" there is true. For records from 2000 on, few are marked as having none, so most of the "not filled in" ones probably have a barcode that nobody entered. That is an estimate, not a measurement.

### How often a barcode on a real record is in MusicBrainz

This is the number that matters for scanning, and it is measured from the other side. `discogs.js` takes vinyl releases with a barcode from Discogs. It reads search pages for a random year, genre and page, up to 4 releases a page, 50 from 2015 on and 50 from 1980 to 2014. It also checks releases at random Discogs ids. Each barcode then goes through the app's MusicBrainz lookup in its scanned form.

| Sample | Barcodes | In MusicBrainz | Not in MusicBrainz |
|---|---:|---:|---:|
| Discogs search pages, 2015 or later | 50 | 7 (14%) | 43 |
| Discogs search pages, 1980-2014 | 50 | 8 (16%) | 42 |
| Discogs random ids, any year | 15 | 3 (20%) | 12 |

The random-id sample is unbiased but small: only about 3% of ids are a vinyl release with a barcode, and it stopped after 500 tries. The search-page sample is larger, but Discogs' order within a page is its own.

By how many Discogs users own the pressing (search-page sample, `popularity.js`):

| Owners on Discogs | Barcodes | In MusicBrainz |
|---|---:|---:|
| 0-49 | 36 | 2 |
| 50-199 | 43 | 5 |
| 200-999 | 18 | 6 |
| 1000 or more | 3 | 2 |

So for a typical vinyl pressing, a scan finds nothing on MusicBrainz about 85% of the time. For popular pressings, the kind most people own, it is more like half to two thirds found. The owner's collection is probably weighted toward those, which is why most of their scans work. That last point is an estimate, since the top band has only 3 records.

## 3. Fixes inside MusicBrainz

The app's lookup needs no fix. The query is right, normalization doesn't matter, and the filter works as designed. There is nothing to patch in `searchBarcode`.

Two things can still help on the MusicBrainz side:

- **Adding the missing pressing to MusicBrainz.** Anyone with a free MusicBrainz account can add a release. The owner could add the Unreal Unearth vinyl pressing they have, and then every app that uses MusicBrainz finds it. The app could offer a link to MusicBrainz's "add release" page with the barcode filled in when nothing is found. That page needs a login on musicbrainz.org, not in the app. This is optional and is not in the patch.
- **Searching by name when the barcode is unknown.** MusicBrainz often has the album, just not the pressing. Unreal Unearth's album is there, shown as "Vinyl not confirmed". So once something supplies the artist and title, the app's normal text search finds the album. Section 4 covers where that name comes from.

## 4. A secondary lookup when MusicBrainz has nothing

### What was tested

Each service was called from this environment without signing up or using any credentials. Several hosts are blocked by this environment's network policy, so those could not be called: `api.upcitemdb.com`, `www.upcitemdb.com`, `api.deezer.com`, `itunes.apple.com`, `api.spotify.com`, `world.openfoodfacts.org`, `api.barcodelookup.com`, `www.ean-search.org`, `api.upcdatabase.org`, `go-upc.com` and `support.discogs.com`. `www.discogs.com` (the website, not the API) returned 403. For those, the table gives what their documentation says, marked as not measured.

| Service | Key or account | Rate limit | Browser (CORS) | Terms for an app like this | Coverage on our samples |
|---|---|---|---|---|---|
| **Discogs database search** (`api.discogs.com/database/search?barcode=`) | None needed, as measured on 29 Nov 2026. The reply's rate-limit header said 25, the limit for requests without a token. Discogs' documentation says most endpoints need authentication, so this could change. A token would raise the limit to 60 a minute and add cover images. | 25 a minute per IP address without a token, 60 with one. That is per person using the app, so plenty for scanning. | Yes, measured: `access-control-allow-origin: *`. | Discogs asks for a credit ("Data provided by Discogs") and a link back, and limits caching and the use of images. I couldn't read the current terms page because the host is blocked here, so check it before shipping. | **100/100** Discogs-sampled, **95/100** MusicBrainz-sampled, **16/16** Unreal Unearth vinyl. Found 12 and 13 digit forms alike. |
| UPCitemdb trial (`api.upcitemdb.com/prod/trial/lookup`) | None for the trial (documented) | 100 requests a day, 6 a minute (documented). The daily cap is per IP address. | Not measured | General retail product data. Coverage of vinyl pressings is unknown. | Not measured (host blocked) |
| Deezer (`api.deezer.com/album/upc:`) | None (documented) | About 50 requests per 5 seconds (documented) | No CORS headers (documented). Browsers need JSONP. | Allowed for non-commercial use with a credit | Not measured (host blocked). Looks up digital-album UPCs. Vinyl pressings usually have their own barcode, so expect poor vinyl coverage. Unreal Unearth's digital and vinyl barcodes differ. |
| Apple iTunes lookup (`itunes.apple.com/lookup?upc=`) | None | About 20 a minute (documented) | Not measured | Meant for linking to Apple's stores | Not measured (host blocked). Same digital-UPC problem as Deezer. |
| Spotify search (`upc:`) | OAuth app credentials | Not checked | Yes, with a token | A token in a static page is public | Not measured. Needs credentials. Same digital-UPC problem. |
| Barcode Lookup, Go-UPC, UPC Database, EAN-Search | Paid key or account | Varies | Varies | Commercial | Not measured. They need keys. |
| Open Food Facts | None | Not checked | Yes | Open data | Food only, not useful here |

### How well the fallback finds the album

`check-patch.js` applies the patch to a copy of `js/musicbrainz.js` and runs the patched `search()` on every barcode MusicBrainz didn't have. With the patch, a barcode with no MusicBrainz release goes to Discogs. If Discogs names a vinyl record, the app runs its normal text search for "artist title".

| Failures | Barcodes | Discogs named it | Results shown | Right album in top 3 |
|---|---:|---:|---:|---:|
| Unreal Unearth vinyl | 16 | 16 | 16 | 16 |
| Discogs search sample, 2015 or later | 43 | 43 | 43 | 39 |
| Discogs search sample, 1980-2014 | 42 | 42 | 42 | 29 |
| Discogs random ids | 12 | 12 | 12 | 9 |

For Unreal Unearth the top result is "Hozier - Unreal Unearth (vinyl not confirmed)", which adds with one tap. Most of the misses in the older group are classical records and compilations: their Discogs titles list composers and performers, like "Mozart - Lucia Popp, Münchner Rundfunkorchester, ...", and their MusicBrainz titles don't match those words. The rest are obscure singles that MusicBrainz doesn't have at all. For both, the patch fills in "Add it by hand" with Discogs' artist, title and year.

### Recommendation

Use Discogs' barcode search as the fallback, called from the browser with no token, only when MusicBrainz returns no release for a barcode. That is one extra request per failed scan. Credit Discogs in the message, as the patch does.

The risk is that Discogs starts requiring a token for search. A personal token can't go into this app's code, because the code is public and anyone could copy the token. If that happens, the options are:

1. a small server function, such as a Firebase Cloud Function in the project the app already uses for sync, that holds the token and forwards barcode searches, or
2. dropping the fallback and keeping only the better message and text search.

If Discogs starts refusing, the patch falls back to the plain "not found" message, so nothing breaks.

## 5. What the user sees

Today, a scan MusicBrainz doesn't know shows "No vinyl records found. Try fewer words, check the spelling, or add it by hand below." That is wrong for a barcode, since there were no words to spell.

The patch changes the barcode case only:

- **MusicBrainz has nothing, Discogs names a vinyl record, and MusicBrainz has the album:** the results show the album. The message says "MusicBrainz doesn't list this pressing. Discogs says it's Unreal Unearth by Hozier, so here are matches for that. Data from Discogs."
- **Discogs names a vinyl record, and MusicBrainz has nothing for that name either:** the message says "MusicBrainz doesn't list this pressing. Discogs says it's ... Add it by hand below. Data from Discogs." It opens "Add it by hand" with the artist, title and year filled in, so adding is one tap on **Add record**.
- **Discogs names it, but not as vinyl:** "Discogs lists that barcode as ..., but not on vinyl. Check the numbers, or search by name."
- **Neither knows it:** "Neither MusicBrainz nor Discogs knows this barcode. Check the numbers under the bars, or type the artist and album instead."
- The existing messages for a CD or cassette, and for a 45 or 10" record with the setting off, stay as they are, since those come from MusicBrainz having the barcode.

Not in the patch, but worth deciding:

- **Leave the barcode in the search box, selected,** so typing an artist name replaces it in one go. Today the scanned digits stay in the box unselected.
- **Offer "Add this pressing to MusicBrainz"** as a small link after a successful fallback, for owners who want to fix the data at the source.

## What the owner needs to decide or provide

1. **Whether to use Discogs at all,** knowing that each failed scan sends that barcode to Discogs from the owner's browser. It needs no account today.
2. **The credit wording.** The patch says "Data from Discogs" in the message. A permanent line under the search box next to the MusicBrainz credit is another option.
3. **Only if Discogs starts requiring a token later:** whether to run a small server function that holds a Discogs token. The owner would create a Discogs account and a personal access token. The parent session would collect the token securely and store it as a server secret, never in chat and never in the app's code.
4. Optionally, a MusicBrainz account to add pressings like Unreal Unearth's vinyl at the source.

## How it was run

- `client.js` is the polite client: one request at a time per host, at least 1.1 s apart for MusicBrainz and 2.5 s for Discogs (25 a minute), User-Agent `alexandria-investigation/0.1`, and retries of 503 and 429 after 2, 4, 8, 16 and 32 s. Raw replies are cached on disk under `cache/`, which is not committed. MusicBrainz returned 503 often: 117 to 194 retries per run, all of which then succeeded.
- `appmb.js` loads the app's own `js/musicbrainz.js` in a Node sandbox with fetch going through the client, so every lookup runs the app's real code.
- `forms.js` has the check-digit test and the 12/13/14 digit forms.
- Scripts and outputs:

| Script | Question | Output |
|---|---|---|
| `unreal-unearth.js` | 1 | `unreal-unearth.json` |
| `leading-zeros.js` | 1 | `leading-zeros.json` |
| `sample.js` | 2 | `sample.json` |
| `discogs.js` | 2 and 4 | `discogs.json` |
| `popularity.js` | 2 | `popularity.json`, offline from the cache |
| `check-patch.js` | 3 to 5 | `check-patch.json` |

- To check the patch against the app: `git apply docs/investigations/barcodes/discogs-fallback.patch && npm test`. It passes 150 of 150. It has no new unit or browser tests yet. If the owner wants it, the next step is a test with fetch mocked for Discogs, and a browser test of the messages.
