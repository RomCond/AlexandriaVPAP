// Temple v3: between v1 and v2. Drawn on a 32 x 32 grid, so a unit is one pixel at 32px and
// edges on even units are whole pixels at 16px.
const BLUES = { '5b85ff': '#5b85ff', '6e92ff': '#6e92ff', '7f9dff': '#7f9dff' };
const dark = (blue) => ({ record: '#2c3449', groove: '#414b66', blue, bg: '#07090f' });
const light = (blue) => ({ record: '#1a1f2c', groove: '#2c3244', blue, bg: '#f3f5fb' });

const roof = (cx, base, r) => `M${cx - r} ${base}A${r} ${r} 0 0 1 ${cx + r} ${base}Z`;
const rect = (x, y, w, h, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ''}/>`;

// Column: shaft x..x+w from top to bottom, with a capital and a base one unit tall and one unit wider each side.
const column = (x, w, top, bottom, capitals) => capitals
  ? rect(x - 1, top, w + 2, 1, 0.3) + rect(x, top + 1, w, bottom - top - 2) + rect(x - 1, bottom - 1, w + 2, 1, 0.3)
  : rect(x, top, w, bottom - top);

const VARIANTS = {
  1: { name: 'Four columns', note: 'v1 simplified: four columns with slim capitals and bases on v1 spacing, two grooves, spindle, beam, floor, no step. 28 x 28.',
    r: 11, base: 13, labelR: 4, grooves: [6.6, 8.8], beam: [3, 14, 26, 2], cols: [6, 11, 19, 24], colW: 2, colTop: 16, colBottom: 28, capitals: true, floor: [2, 28, 28, 2] },
  2: { name: 'Four columns and a step', note: 'As 1 with a smaller record, taller columns and one step under the floor, so it is taller than wide. 26 x 28.',
    r: 10, base: 12, labelR: 3.6, grooves: [6, 8], beam: [4, 13, 24, 2], cols: [7, 12, 18, 23], colW: 2, colTop: 15, colBottom: 27, capitals: true, floor: [3, 27, 26, 2], step: [5, 29, 22, 1.5] },
  3: { name: 'Three columns', note: 'Three wider columns with capitals and bases, two grooves, spindle, beam, floor. 28 x 28.',
    r: 11, base: 13, labelR: 4, grooves: [6.6, 8.8], beam: [3, 14, 26, 2], cols: [6, 14, 22], colW: 4, colTop: 16, colBottom: 28, capitals: true, floor: [2, 28, 28, 2] },
  4: { name: 'Three columns and a step', note: 'As 3 with the taller proportions of 2 and one step. 26 x 28.',
    r: 10, base: 12, labelR: 3.6, grooves: [6, 8], beam: [4, 13, 24, 2], cols: [7, 14, 21], colW: 4, colTop: 15, colBottom: 27, capitals: true, floor: [3, 27, 26, 2], step: [5, 29, 22, 1.5] },
};

function mark(v, c, id = 'm') {
  let s = `<clipPath id="${id}"><path d="${roof(16, v.base, v.r)}"/></clipPath>`;
  s += `<path d="${roof(16, v.base, v.r)}" fill="${c.record}"/>`;
  s += `<g clip-path="url(#${id})" fill="none" stroke="${c.groove}" stroke-width=".5">${v.grooves.map((r) => `<circle cx="16" cy="${v.base}" r="${r}"/>`).join('')}</g>`;
  s += `<path d="${roof(16, v.base, v.labelR)}" fill="${c.blue}"/>`;
  s += `<circle cx="16" cy="${v.base - 0.6}" r=".6" fill="${c.record}"/>`;
  s += `<g fill="${c.blue}">${rect(...v.beam, 0.4)}${v.cols.map((x) => column(x, v.colW, v.colTop, v.colBottom, v.capitals)).join('')}${rect(...v.floor, 0.4)}</g>`;
  if (v.step) s += `<g fill="${c.blue}" fill-opacity=".6">${rect(...v.step, 0.4)}</g>`;
  return s;
}

function favicon(v, blueDark, blueLight) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><style>.d{display:none}@media (prefers-color-scheme:dark){.l{display:none}.d{display:inline}}</style><g class="l">${mark(v, light(blueLight), 'fl')}</g><g class="d">${mark(v, dark(blueDark), 'fd')}</g></svg>`;
}

function tile(v, blue, bg = '#10131c') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 42 42"><rect x="-5" y="-5" width="42" height="42" fill="${bg}"/>${mark(v, dark(blue), 't')}</svg>`;
}

module.exports = { VARIANTS, BLUES, dark, light, mark, favicon, tile };
