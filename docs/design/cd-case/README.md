# CD case design

The drawing behind the CD case mockups, kept here until CD support is built from it. The app doesn't load these files. Delete this folder when the real case is in the app.

- `case.js` draws the closed case, the open one and the disc, and `CaseKit.set(stage, seconds)` puts the opening at any moment. The opening takes 2.4 seconds, and the disc keeps turning after that.
- `case.css` holds the three trays: `case-clear`, `case-black` and `case-color`. The colored one, and the back of the booklet, read the cover's main color from `--album`.

A case is drawn to real measurements, 142 by 125 mm, with a 120 mm disc. The disc has the album art printed on silver, a mirror band inside it, and clear plastic around the hole.
