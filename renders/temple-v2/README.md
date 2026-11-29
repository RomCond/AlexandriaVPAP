# Temple logo, simplified variants

Concept renders after the owner's feedback on the first Temple: fewer parts, taller, soft pastel blue on dark, and no white. Nothing in the app has changed yet.

All variants are drawn on a 16 x 16 grid, so one unit is one pixel in the browser tab and every straight edge falls on a whole pixel at 16 and 32px. `marks.js` holds the geometry and colors.

Colors on dark: record `#323b56`, label and building `#9cb5ff`, on the app background `#07090f` (header and link preview) or `#10131c` (app icon). The first record tone tried, `#252c40`, nearly vanished on `#07090f`, so the record is a lighter slate. In light mode the pastel is too faint on the off-white page, so the light header and light tab icon use `#5b85ff` (the dark theme's accent) with a `#1a1f2c` record.

## Variants

| Variant | What differs |
| --- | --- |
| A, Four plain columns | Closest to the first Temple: record, beam, four thin shafts, floor. No grooves, capitals, bases, step or shine. 14 x 14. |
| B, Three thick columns | Same outline as A with three columns twice as wide. 14 x 14. |
| C, Tall and narrow | Smaller record, four thin columns six units tall. 12 wide by 14 tall. |
| D, No beam | Three parts: record, three thick columns, floor. The record rests on the columns. |
| E, Two grooves | A with two faint grooves and a spindle hole, the most detail kept. |
| F, Three thick columns, tall | B with C's proportions: smaller record, columns six units tall. 12 wide by 14 tall. |

## Files

- `comparison.png`, `comparison-2x.png`: every variant next to the current Temple, on dark and light, at 16 and 32px, and as the app icon. The 2x sheet shows the small sizes as on a high-density screen.
- `variant-<x>/mark-256.png`: the mark at 256px on the dark background.
- `variant-<x>/header-phone-dark.png`, `header-phone-light.png`: the app header at 390px.
- `variant-<x>/favicon-tabs-16.png`: the tab icon at 16 pixels on light and dark tab bars, enlarged 2x with hard pixels.
- `variant-<x>/favicon-tabs-32.png`: the same at 32 pixels.
- `variant-<x>/home-screen.png`: the app icon, the mark on `#10131c`, on a dark and a light phone home screen.
- `variant-<x>/link-preview.png`: the 1200 x 630 link preview on dark.
