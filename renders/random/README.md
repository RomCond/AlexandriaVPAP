# New Random page, mockups

Two versions of the Random page with a big half record under the box. Nothing in the app has changed. The collection is made up, with real covers from the Cover Art Archive. This branch is only for looking at and never gets merged.

- **A**: the title is on the record and stays still. The label is the album's cover and turns with the record.
- **B**: the title is in the box, beside the cover. The record keeps its own label and nothing covers it.

Start with `comparison.png`. Phone pictures are 390x844, small phone 320x568 and PC 1280x860, all at 2x except `comparison.png` and `a-cd-opening-phone-dark.png`, which shows a CD's 1.7 seconds at 0, 0.6, 0.85, 1.05, 1.35 and 1.7.

To see it move, run `npm start` in the repo and open `/renders/random/mockup.html?v=a&pick=okc`. `v` is `a` or `b`. `pick` is `rumours`, `dsotm`, `billie`, `ziggy`, `okc` or `discovery`; leave it out for the page before the first pick. Pick another goes to the next one. The filters and Details do nothing. The covers load from the Cover Art Archive.

The splatter picture uses a made-up color, to test the words on a busy record.

## Changing from one pick to the next

`a-changes.mp4` shows three changes for version A side by side, with the same picks: the first pick, a red record, a CD, then a black record. `a-changes-middle.png` shows the middle of each one. In all three the cover stays in its place in the box, and the box and buttons never move.

1. **Sink and rise**: the old record drops behind the tab bar and the new one comes up. The cover crossfades.
2. **Spin change**: the record speeds up, changes color and label, and slows down again. The cover flips over.
3. **Slide across**: the old record rolls off to the left and the new one rolls in from the right. The cover slides the same way.

To try one, open `/renders/random/mockup.html?v=a&change=1` (or 2 or 3) and tap the button. `&from=rumours&pick=okc&t=0.5` stops half a second into the change from one to the other; leave out `from` for the first pick. `&lid=0` keeps a CD's small case shut. Without `change`, the mockup still shows the earlier opening, where the cover starts in the middle.

## Built

`built/` shows the real app from `claude/random-page`. `random-swipe.mp4` is the page on a phone with a dot for the finger: the button, a slow swipe left, a swipe let go early, a flick right to a CD, and the button again. The order of the picks is fixed for the video. The stills are 390x844, 320x568 and 1280x860, at 2x. `phone-dark-hint.png` has the line that says you can swipe, which goes after the first swipe. `phone-split.png` and `phone-splatter.png` use made-up vinyl colors.
