/*
 * Draws closed.webp, the case over each CD in the cover grid, from closed.svg. The grid uses the
 * bitmap because Chromium draws an SVG background again for every tile: with 500 CDs, fewer frames
 * ran late while scrolling. Run it with `node icons/cd/draw-closed.js` after changing the drawing.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

// Four tenths of the drawing: enough for a tile about 190px wide on a phone with 3 pixels to each.
const [WIDTH, HEIGHT] = [568, 500];

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const svg = fs.readFileSync(path.join(__dirname, 'closed.svg'), 'utf8');
    const webp = await page.evaluate(async ([source, width, height]) => {
      const img = new Image(width, height);
      img.src = `data:image/svg+xml,${encodeURIComponent(source)}`;
      await img.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      return canvas.toDataURL('image/webp', 0.9).split(',')[1];
    }, [svg, WIDTH, HEIGHT]);
    fs.writeFileSync(path.join(__dirname, 'closed.webp'), Buffer.from(webp, 'base64'));
  } finally {
    await browser.close();
  }
})();
