// Rasterize the checked-in vector master for Chromium's manifest icon slots.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright-core');
const dir = path.resolve(__dirname, '../extension/assets/icons');
const vector = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(dir, 'mark.svg')).toString('base64');
(async () => {
  const browser = await chromium.launch({ channel: process.argv[2] || 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 476, height: 316 } });
    for (const size of [16, 32, 48, 128]) {
      const png = await page.evaluate(
        async ({ size, vector }) => {
          const img = new Image();
          img.src = vector;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = size;
          canvas.getContext('2d').drawImage(img, 0, 0, size, size);
          return canvas.toDataURL().split(',')[1];
        },
        { size, vector }
      );
      fs.writeFileSync(path.join(dir, size + '.png'), Buffer.from(png, 'base64'));
    }
    const rows = ['#f5f6fa', '#15181e'].map(
      (bg) =>
        '<div style="background:' +
        bg +
        ';height:158px;display:flex;align-items:center;justify-content:space-evenly">' +
        [128, 48, 32, 16]
          .map(
            (size) =>
              '<img src="data:image/png;base64,' +
              fs.readFileSync(path.join(dir, size + '.png')).toString('base64') +
              '">'
          )
          .join('') +
        '</div>'
    );
    await page.setContent('<body style="margin:0">' + rows.join('') + '</body>');
    const work = path.resolve(__dirname, '../.work');
    fs.mkdirSync(work, { recursive: true });
    await page.screenshot({ path: path.join(work, 'icons.png') });
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
