// Simplified Temple variants, drawn on a 16 x 16 grid so a unit is one pixel at 16px.
// Every rect edge is on a whole unit, so the tab icon stays sharp at 16 and 32px.
const DARK = { record: '#323b56', label: '#9cb5ff', blue: '#9cb5ff', groove: '#47516e', hole: '#07090f' };
const LIGHT = { record: '#1a1f2c', label: '#5b85ff', blue: '#5b85ff', groove: '#2c3244', hole: '#f3f5fb' };

const roof = (cx, base, r) => `M${cx - r} ${base}A${r} ${r} 0 0 1 ${cx + r} ${base}Z`;
const rect = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;

const VARIANTS = {
  A: { name: 'Four plain columns', note: 'Closest to the approved Temple: record, beam, four thin shafts, floor. No grooves, capitals, bases, step or shine.',
    r: 6, base: 7, labelR: 2.2, beam: [1, 8, 14, 1], cols: [3, 6, 9, 12].map((x) => [x, 9, 1, 5]), floor: [1, 14, 14, 1] },
  B: { name: 'Three thick columns', note: 'Same outline as A with three columns two units wide, so the colonnade reads at 16px.',
    r: 6, base: 7, labelR: 2.2, beam: [1, 8, 14, 1], cols: [3, 7, 11].map((x) => [x, 9, 2, 5]), floor: [1, 14, 14, 1] },
  C: { name: 'Tall and narrow', note: 'Smaller record and columns six units tall, so the mark is taller than wide (12 x 14).',
    r: 5, base: 6, labelR: 1.9, beam: [2, 7, 12, 1], cols: [3, 6, 9, 12].map((x) => [x, 8, 1, 6]), floor: [2, 14, 12, 1] },
  D: { name: 'No beam', note: 'Three parts only: record, three thick columns, floor. The record rests on the columns.',
    r: 6, base: 7, labelR: 2.2, beam: null, cols: [3, 7, 11].map((x) => [x, 8, 2, 6]), floor: [2, 14, 12, 1] },
  E: { name: 'Two grooves', note: 'A with two faint grooves on the record and a spindle hole, the most detail kept.',
    r: 6, base: 7, labelR: 2.2, grooves: [3.6, 4.8], beam: [1, 8, 14, 1], cols: [3, 6, 9, 12].map((x) => [x, 9, 1, 5]), floor: [1, 14, 14, 1] },
  F: { name: 'Three thick columns, tall', note: 'B with the proportions of C: smaller record, columns six units tall, 12 wide by 14 tall.',
    r: 5, base: 6, labelR: 1.9, beam: [2, 7, 12, 1], cols: [3, 7, 11].map((x) => [x, 8, 2, 6]), floor: [2, 14, 12, 1] },
};

// Inner SVG markup in a 0 0 16 16 viewBox. `c` holds the colors.
function mark(v, c, id = 'm') {
  let s = `<path d="${roof(8, v.base, v.r)}" fill="${c.record}"/>`;
  if (v.grooves) s += `<clipPath id="${id}"><path d="${roof(8, v.base, v.r)}"/></clipPath><g clip-path="url(#${id})" fill="none" stroke="${c.groove}" stroke-width=".25">${v.grooves.map((r) => `<circle cx="8" cy="${v.base}" r="${r}"/>`).join('')}</g>`;
  s += `<path d="${roof(8, v.base, v.labelR)}" fill="${c.label}"/>`;
  if (v.grooves) s += `<circle cx="8" cy="${v.base - 0.3}" r=".3" fill="${c.record}"/>`;
  s += `<g fill="${c.blue}">${v.beam ? rect(...v.beam) : ''}${v.cols.map((col) => rect(...col)).join('')}${rect(...v.floor)}</g>`;
  return s;
}

// The tab icon: one file with its own light and dark colors.
function favicon(v) {
  const cls = (c) => mark(v, c, 'f');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><style>.d{display:none}@media (prefers-color-scheme:dark){.l{display:none}.d{display:inline}}</style><g class="l">${cls(LIGHT)}</g><g class="d">${cls(DARK)}</g></svg>`;
}

// A home-screen tile: the mark on the app's dark surface.
function tile(v, bg = '#10131c') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2.5 -2.5 21 21"><rect x="-2.5" y="-2.5" width="21" height="21" fill="${bg}"/>${mark(v, DARK, 't')}</svg>`;
}

module.exports = { VARIANTS, DARK, LIGHT, mark, favicon, tile };
