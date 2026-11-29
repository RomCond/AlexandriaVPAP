// Real screenshots of the record page, opened via file:// with live MusicBrainz and Cover Art Archive data.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const APP = pathToFileURL('/home/user/AlexandriaVPAP/index.html').href;
const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });
const RECORDS = [
  { id: 'rumours', artist: 'Fleetwood Mac', artistId: 'bd13909f-1c29-4c27-a874-d4aaf27c5b1a', title: 'Rumours', year: 1977, format: 'LP',
    releaseGroupId: '416bb5e5-c7d1-3977-8fd7-7c9daf6c2be6', releaseId: '081ea37e-db59-4332-8cd2-ad020cb93af6',
    notes: 'Original US pressing with the textured sleeve. Small seam split at the top.', addedAt: '2026-03-02T10:00:00.000Z' },
  { id: 'ram', artist: 'Daft Punk', artistId: '056e4f3e-d505-4dad-8ec1-d04f521cbb56', title: 'Random Access Memories', year: 2013, format: 'Double LP',
    releaseGroupId: 'aa997ea0-2936-40bd-884d-3af8a0e064dc', releaseId: '4867ceba-ffe7-40c0-a093-45be6c03c655', notes: '', addedAt: '2026-04-11T10:00:00.000Z' },
];
const WISHES = [
  { id: 'inr', artist: 'Radiohead', artistId: 'a74b1b7f-71a5-4011-9441-d0b5e4122711', title: 'In Rainbows', year: 2007, format: 'LP',
    releaseGroupId: '6e335887-60ba-38f0-95af-fae7774336bf', notes: '', addedAt: '2026-05-01T10:00:00.000Z' },
];
const ready = (page) => page.waitForFunction(() => document.querySelector('#record-page').getAttribute('aria-busy') === 'false' && !document.querySelector('#view-record').hidden, null, { timeout: 180000 });
const settle = (page, ms = 2500) => page.waitForTimeout(ms);

async function open(browser, width, height, colorScheme) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(APP);
  await page.evaluate(([r, w]) => {
    localStorage.clear();
    localStorage.setItem('alexandria.records.v1', JSON.stringify(r));
    localStorage.setItem('alexandria.wishlist.v1', JSON.stringify(w));
  }, [RECORDS, WISHES]);
  await page.reload();
  return { context, page };
}

(async () => {
  const browser = await chromium.launch();
  const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });

  // Phone, dark: entry points, loading, the page, the artwork states
  {
    const { context, page } = await open(browser, 390, 844, 'dark');
    await settle(page, 3000);
    await page.locator('#collection-list .tile', { hasText: 'Rumours' }).click();
    await page.locator('#edit-dialog[open]').waitFor();
    await settle(page, 1500);
    await shot(page, 'entry-edit-dialog-phone-dark');
    await page.click('#edit-details');
    await page.locator('#record-page[aria-busy="true"]').waitFor();
    await settle(page, 400);
    await shot(page, 'loading-phone-dark');
    await ready(page);
    await settle(page, 4000);
    await page.locator('.art-disc[data-label-source="photo"] .disc-label img.shown').waitFor({ timeout: 120000 });
    await settle(page, 1000);
    await shot(page, 'rumours-phone-dark', { fullPage: true });
    const art = page.locator('.record-hero');
    for (const name of ['out', 'cover', 'disc']) {
      if (name !== 'out') {
        await page.click('#record-art');
        await settle(page, 1000);
      }
      await art.screenshot({ path: path.join(OUT, `art-${name}-phone-dark.png`) });
    }
    await page.click('#record-art');
    await page.goto(`${APP}#record/ram`);
    await ready(page);
    await settle(page, 4000);
    await shot(page, 'ram-phone-dark', { fullPage: true });
    await page.goto(`${APP}#random`);
    await page.selectOption('#random-artist', { label: 'Fleetwood Mac' });
    await page.click('#spin-btn');
    await settle(page, 3500);
    await shot(page, 'entry-random-phone-dark');
    await page.goto(`${APP}#wishlist`);
    await settle(page, 2500);
    await shot(page, 'entry-wishlist-phone-dark');
    await page.locator('#collection-list .result', { hasText: 'In Rainbows' }).getByRole('button', { name: 'Details' }).click();
    await ready(page);
    await settle(page, 4000);
    await shot(page, 'inrainbows-wishlist-phone-dark', { fullPage: true });
    await context.close();
  }
  // PC, dark
  {
    const { context, page } = await open(browser, 1280, 900, 'dark');
    for (const id of ['rumours', 'ram']) {
      await page.goto(`${APP}#record/${id}`);
      await ready(page);
      await settle(page, 4000);
      await shot(page, `${id}-pc-dark`, { fullPage: true });
    }
    await page.goto(`${APP}#random`);
    await page.selectOption('#random-artist', { label: 'Daft Punk' });
    await page.click('#spin-btn');
    await settle(page, 3500);
    await shot(page, 'entry-random-pc-dark');
    await context.close();
  }
  // Phone, light
  {
    const { context, page } = await open(browser, 390, 844, 'light');
    await page.goto(`${APP}#record/rumours`);
    await ready(page);
    await settle(page, 4000);
    await shot(page, 'rumours-phone-light', { fullPage: true });
    await context.close();
  }
  await browser.close();
})();
