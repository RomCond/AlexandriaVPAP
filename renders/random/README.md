# New Random page, mockups

Two versions of the Random page with a big half record under the box. Nothing in the app has changed. The collection is made up, with real covers from the Cover Art Archive. This branch is only for looking at and never gets merged.

- **A**: the title is on the record and stays still. The label is the album's cover and turns with the record.
- **B**: the title is in the box, beside the cover. The record keeps its own label and nothing covers it.

Start with `comparison.png`. Phone pictures are 390x844, small phone 320x568 and PC 1280x860, all at 2x except `comparison.png` and `a-cd-opening-phone-dark.png`, which shows a CD's 1.7 seconds at 0, 0.6, 0.85, 1.05, 1.35 and 1.7.

To see it move, run `npm start` in the repo and open `/renders/random/mockup.html?v=a&pick=okc`. `v` is `a` or `b`. `pick` is `rumours`, `dsotm`, `billie`, `ziggy`, `okc` or `discovery`; leave it out for the page before the first pick. Pick another goes to the next one. The filters and Details do nothing. The covers load from the Cover Art Archive.

The splatter picture uses a made-up color, to test the words on a busy record.
