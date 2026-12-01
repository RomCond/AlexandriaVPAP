/*
 * Draws the Temple logo and writes the app's icon files from it:
 *
 *   icons/favicon.svg            the browser tab icon, with its own light and dark colors
 *   apple-touch-icon.png         180px, for the iPhone home screen
 *   icons/icon-192.png           192px and 512px, for the web app manifest
 *   icons/icon-512.png
 *   icons/icon-maskable-512.png  512px with the logo inside the safe circle, for Android
 *   icons/og-image.png           1200 x 630 link preview
 *
 * Run it from the project folder with `node icons/brand-icons.js`. It renders each image in
 * Chromium with Playwright and needs a connection to load Unbounded from Google Fonts for the
 * link preview. `node icons/brand-icons.js --header` prints the header logo markup for
 * index.html, which takes its colors from the --logo-* variables in css/styles.css.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

// The logo's colors. The building is a soft blue; the record stays dark. There is no white.
const DARK = { record: '#141927', groove: '#262e45', blue: '#6e92ff' };
const LIGHT = { record: '#1a1f2c', groove: '#2c3244', blue: '#5b85ff' };
// The tab icon's record is lighter in dark mode so it shows on a dark tab bar at 16px.
const FAVICON_DARK = { record: '#3b4560', groove: '#55607e', blue: '#6e92ff' };
const BACKGROUND = '#07090f'; // the app's dark background
const TILE = '#10131c'; // the app's dark surface, behind the home-screen icon

/*
 * The Temple in a 32 x 32 viewBox: half a record with two grooves, a label and a spindle, over a
 * beam, four columns with slim capitals and bases, and a floor. A faint blue rim traces the top
 * edge of the record so it keeps its shape on a dark background. It spans x 2 to 30 and y 2 to 30.
 * Straight edges fall on whole units, so the tab icon is sharp at 32px and close to it at 16px.
 * `c` maps record, groove and blue to colors, either values or var(...) references.
 */
function temple(c, { id = 'temple-roof', groupId } = {}) {
  const roof = 'M5 13A11 11 0 0 1 27 13Z';
  const fill = (v) => (v.startsWith('var(') ? `style="fill:${v}"` : `fill="${v}"`);
  const stroke = (v) => (v.startsWith('var(') ? `style="stroke:${v}"` : `stroke="${v}"`);
  const columns = [6, 11, 19, 24].map((x) =>
    `<rect x="${x - 1}" y="16" width="4" height="1" rx=".3"/>` +
    `<rect x="${x}" y="17" width="2" height="10"/>` +
    `<rect x="${x - 1}" y="27" width="4" height="1" rx=".3"/>`).join('');
  return `<clipPath id="${id}"><path d="${roof}"/></clipPath>` +
    `<g${groupId ? ` id="${groupId}"` : ''}>` +
    `<path d="${roof}" ${fill(c.record)}/>` +
    `<g clip-path="url(#${id})" fill="none" ${stroke(c.groove)} stroke-width=".5"><circle cx="16" cy="13" r="6.6"/><circle cx="16" cy="13" r="8.8"/></g>` +
    `<g ${fill(c.blue)}><path d="M12 13A4 4 0 0 1 20 13Z"/>` +
    `<rect x="3" y="14" width="26" height="2" rx=".4"/>${columns}<rect x="2" y="28" width="28" height="2" rx=".4"/></g>` +
    `<circle cx="16" cy="12.4" r=".6" ${fill(c.record)}/>` +
    `<path d="M5.3 13A10.7 10.7 0 0 1 26.7 13" fill="none" ${stroke(c.blue)} stroke-width=".6" stroke-opacity=".45" stroke-linecap="round"/></g>`;
}

// A square icon: the Temple centred on the dark tile. `side` is the square's width in logo units;
// the drawing is 28 wide and 28 tall, centred on (16, 16).
function iconSvg(side) {
  const o = 16 - side / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${o} ${o} ${side} ${side}">` +
    `<rect x="${o}" y="${o}" width="${side}" height="${side}" fill="${TILE}"/>${temple(DARK)}</svg>`;
}

function faviconSvg() {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
    '<style>.d{display:none}@media (prefers-color-scheme:dark){.l{display:none}.d{display:inline}}</style>' +
    `<g class="l">${temple(LIGHT, { id: 'roof-l' })}</g><g class="d">${temple(FAVICON_DARK, { id: 'roof-d' })}</g></svg>\n`;
}

function headerSvg() {
  return '<svg viewBox="0 0 32 32" class="logo" aria-hidden="true" focusable="false"><defs>' +
    temple({ record: 'var(--logo-record)', groove: 'var(--logo-groove)', blue: 'var(--logo-blue)' }, { id: 'logo-roof', groupId: 'logo-record' })
      .replace('</clipPath>', '</clipPath></defs>') +
    '</svg>';
}

function ogHtml() {
  const logo = `<svg viewBox="0 0 32 32" width="280" height="280">${temple(DARK)}</svg>`;
  return `<!doctype html><html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Unbounded:wght@600&family=Inter:wght@400&display=block">
<style>
  body { margin: 0; width: 1200px; height: 630px; background: ${BACKGROUND}; display: flex; align-items: center; justify-content: center; gap: 52px; }
  .name { font: 600 76px/1 Unbounded, sans-serif; letter-spacing: 0.12em; color: #eef1f8; }
  .line { font: 400 32px/1.35 Inter, sans-serif; margin-top: 26px; color: #9aa3b8; }
</style></head><body>${logo}<div><div class="name">ALEXANDRIA</div><div class="line">Your vinyl collection, wishlist<br>and what's missing</div></div></body></html>`;
}

async function renderSvg(browser, svg, size, file) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
}

async function main() {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    fs.mkdirSync(path.join(ROOT, 'icons'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'icons/favicon.svg'), faviconSvg());
    // Home-screen icons fill the square; iOS and Android round the corners themselves.
    const tile = iconSvg(40);
    await renderSvg(browser, tile, 180, path.join(ROOT, 'apple-touch-icon.png'));
    await renderSvg(browser, tile, 192, path.join(ROOT, 'icons/icon-192.png'));
    await renderSvg(browser, tile, 512, path.join(ROOT, 'icons/icon-512.png'));
    // Android may crop a maskable icon to a circle of 80% of its width, so the whole drawing,
    // corner to corner (a half diagonal of about 20 units), fits inside that circle.
    await renderSvg(browser, iconSvg(52), 512, path.join(ROOT, 'icons/icon-maskable-512.png'));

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

module.exports = { temple, iconSvg, faviconSvg, headerSvg, DARK, LIGHT, BACKGROUND, TILE };

if (require.main === module) {
  if (process.argv[2] === '--header') {
    process.stdout.write(`${headerSvg()}\n`);
  } else {
    main().catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
  }
}
