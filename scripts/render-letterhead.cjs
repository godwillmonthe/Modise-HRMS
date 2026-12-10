// Rebuild only when the reviewed corporate SVG changes.
const { app, BrowserWindow } = require('electron');
const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { mkdtempSync } = require('node:fs');
app.setPath(
  'userData',
  mkdtempSync(
    require('node:path').join(require('node:os').tmpdir(), 'baroju-brand-'),
  ),
);
app
  .whenReady()
  .then(async () => {
    const source = readFileSync(
      resolve('resources/branding/letterhead.svg'),
    ).toString('base64');
    const w = new BrowserWindow({
      show: false,
      webPreferences: {
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
      },
    });
    await w.loadURL(
      'data:text/html,' +
        encodeURIComponent(
          '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:"><img src="data:image/svg+xml;base64,' +
            source +
            '">',
        ),
    );
    const result = await w.webContents.executeJavaScript(`(async()=>{
 const img=document.images[0];await img.decode();
 const c=document.createElement('canvas');c.width=2400;c.height=Math.round(2400*102.71057/595.28);
 const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/png');
 })()`);
    writeFileSync(
      resolve('resources/branding/letterhead-print.png'),
      Buffer.from(result.split(',')[1], 'base64'),
    );
    w.destroy();
    app.quit();
  })
  .catch(() => app.exit(1));
