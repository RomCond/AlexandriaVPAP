/*
 * Draws the Temple logo and writes the app's icon files from it:
 *
 *   icons/favicon.svg            the browser tab icon
 *   apple-touch-icon.png         180px, for the iPhone home screen
 *   icons/icon-192.png           192px and 512px, for the web app manifest
 *   icons/icon-512.png
 *   icons/icon-maskable-512.png  512px with the logo inside the safe circle, for Android
 *   icons/og-image.png           1200 x 630 link preview
 *
 * Run it from the project folder with `node scripts/brand-icons.js`. It renders each image in
 * Chromium with Playwright and needs a connection to load Unbounded from Google Fonts for the
 * link preview. The header logo in index.html is the same drawing with CSS colors, kept in step
 * by hand.
 *
 * Pass --preview <dir> to write the two home-screen backgrounds that were compared, side by side,
 * without changing the icon files.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');

const LIGHT = { record: '#11141c', edge: null, groove: '#2c3244', blue: '#1f4dff' };
const BLUE = '#1f4dff';
const OFF_WHITE = '#f3f5fb';

// The Temple in a 64 x 64 viewBox. The drawing spans x 4.5 to 59.5 and y 7 to 59.
function temple(colors, { id = 'temple-roof', label, beam } = {}) {
  const c = { ...colors, label: label || colors.blue, beam: beam || colors.blue };
  const roof = 'M7 32A25 25 0 0 1 57 32Z';
  const grooves = [10.5, 12.6, 14.7, 16.8, 18.9, 21, 23.1].map((r) => `<circle cx="32" cy="32" r="${r}"/>`).join('');
  const columns = [11, 21.5, 37.5, 48].map((x) =>
    `<rect x="${x - 0.8}" y="37.8" width="6.6" height="1.6" rx=".4"/>` +
    `<rect x="${x}" y="39.4" width="5" height="11"/>` +
    `<rect x="${x - 0.8}" y="50.4" width="6.6" height="1.4" rx=".4"/>`).join('');
  return `<clipPath id="${id}"><path d="${roof}"/></clipPath>` +
    `<path d="${roof}" fill="${c.record}"${c.edge ? ` stroke="${c.edge}" stroke-width=".9"` : ''}/>` +
    `<g clip-path="url(#${id})" fill="none" stroke="${c.groove}" stroke-width=".5">${grooves}</g>` +
    '<path d="M14 22A20 20 0 0 1 24 13.5" stroke="#fff" stroke-opacity=".28" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
    `<path d="M23.5 32A8.5 8.5 0 0 1 40.5 32Z" fill="${c.label}"/>` +
    `<circle cx="32" cy="31.2" r=".9" fill="${c.record}"/>` +
    `<g fill="${c.beam}"><rect x="6" y="33" width="52" height="3.6" rx=".8"/>${columns}` +
    '<rect x="4.5" y="53" width="55" height="3.4" rx=".8"/>' +
    '<rect x="7.5" y="56.4" width="49" height="2.6" rx=".6" fill-opacity=".6"/></g>';
}

// A square icon: the Temple centred on a background. `side` is the width of the square in logo
// units; the drawing is 55 wide, so a larger side leaves more room around it.
function iconSvg({ side, background, colors, beam }) {
  const x = 32 - side / 2;
  const y = 33 - side / 2; // the drawing's middle is at (32, 33)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${side} ${side}">` +
    `<rect x="${x}" y="${y}" width="${side}" height="${side}" fill="${background}"/>` +
    `${temple(colors, { beam, label: beam })}</svg>`;
}

// The two home-screen backgrounds that were compared. The chosen one is BLUE_TILE: a white temple
// under a dark record on Alexandria blue.
const BLUE_TILE = { background: BLUE, colors: { ...LIGHT, record: '#11141c' }, beam: '#ffffff' };
const LIGHT_TILE = { background: OFF_WHITE, colors: LIGHT };

/*
 * The tab icon, redrawn on a 16 x 16 pixel grid so it stays sharp at 16px and 32px. The viewBox is
 * 4 4 56 56, so a pixel at 16px is 3.5 units and every edge falls on a whole pixel. Grooves, shine,
 * spindle and the lower step are left out, since they would blur into grey at this size, and the
 * columns are one pixel wide. The record stays one pixel clear of the beam as in the full logo,
 * which makes it a little narrower than the beam. In dark mode a lighter rim keeps the record
 * visible on a dark tab bar.
 */
function faviconSvg() {
  const columns = [11, 21.5, 39, 49.5].map((x) => `<rect x="${x}" y="39" width="3.5" height="14"/>`).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 56 56">' +
    '<style>.e,.r{fill:#11141c}.b{fill:#1f4dff}@media (prefers-color-scheme:dark){.r{fill:#1a1f2c}.e{fill:#59617a}.b{fill:#5b82ff}}</style>' +
    '<path class="e" d="M9.25 32a22.75 22.75 0 0 1 45.5 0z"/>' +
    '<path class="r" d="M11 32a21 21 0 0 1 42 0z"/>' +
    `<g class="b"><path d="M25 32a7 7 0 0 1 14 0z"/><rect x="7.5" y="35.5" width="49" height="3.5"/>${columns}` +
    '<rect x="4" y="53" width="56" height="3.5"/></g></svg>\n';
}

function ogHtml() {
  const logo = `<svg viewBox="0 0 64 64" width="270" height="270">${temple({ ...LIGHT, record: '#11141c' }, { beam: '#ffffff', label: '#ffffff' })}</svg>`;
  return `<!doctype html><html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@600&family=Inter:wght@400&display=block">
<style>
  body { margin: 0; width: 1200px; height: 630px; background: ${BLUE}; display: flex; align-items: center; justify-content: center; gap: 48px; color: #fff; }
  .name { font: 600 76px/1 Unbounded, sans-serif; letter-spacing: 0.12em; }
  .line { font: 400 32px/1.35 Inter, sans-serif; margin-top: 26px; opacity: .88; letter-spacing: 0; }
</style></head><body>${logo}<div><div class="name">ALEXANDRIA</div><div class="line">Your vinyl collection, wishlist<br>and what's missing</div></div></body></html>`;
}

async function renderSvg(browser, svg, size, file) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
}

async function main() {
  const browser = await chromium.launch();
  try {
    const previewDir = process.argv[2] === '--preview' ? process.argv[3] : null;
    if (previewDir) {
      fs.mkdirSync(previewDir, { recursive: true });
      await renderSvg(browser, iconSvg({ side: 76, ...BLUE_TILE }), 180, path.join(previewDir, 'tile-blue.png'));
      await renderSvg(browser, iconSvg({ side: 76, ...LIGHT_TILE }), 180, path.join(previewDir, 'tile-light.png'));
      return;
    }
    fs.mkdirSync(path.join(ROOT, 'icons'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'icons/favicon.svg'), faviconSvg());
    // Home-screen icons fill the square; iOS and Android round the corners themselves.
    const tile = iconSvg({ side: 76, ...BLUE_TILE });
    await renderSvg(browser, tile, 180, path.join(ROOT, 'apple-touch-icon.png'));
    await renderSvg(browser, tile, 192, path.join(ROOT, 'icons/icon-192.png'));
    await renderSvg(browser, tile, 512, path.join(ROOT, 'icons/icon-512.png'));
    // Android may crop a maskable icon to a circle of 80% of its width, so the whole drawing,
    // corner to corner, fits inside that circle.
    await renderSvg(browser, iconSvg({ side: 100, ...BLUE_TILE }), 512, path.join(ROOT, 'icons/icon-maskable-512.png'));

    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    await page.setContent(ogHtml(), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const loaded = await page.evaluate(() => document.fonts.check('600 76px Unbounded'));
    if (!loaded) throw new Error('Unbounded did not load from Google Fonts');
    await page.screenshot({ path: path.join(ROOT, 'icons/og-image.png') });
  } finally {
    await browser.close();
  }
}

module.exports = { temple, iconSvg, faviconSvg, BLUE_TILE, LIGHT_TILE };

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
