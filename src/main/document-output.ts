import { BrowserWindow, app, session } from 'electron';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import type { Paper } from '../shared/documents';

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
const policy =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">";
export function paperHTML(p: Paper, brand: Buffer, stamp?: Buffer) {
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    policy +
    `<style>@page{size:A4;margin:18mm 18mm 20mm}*{box-sizing:border-box}body{margin:0;color:#1c1923;font:11pt/1.55 "Segoe UI",sans-serif}header img{width:100%;height:auto}article{white-space:pre-wrap;overflow-wrap:anywhere}h1{font-size:14pt;color:#432d73;break-after:avoid}p{orphans:3;widows:3}aside{margin:7mm 0;color:#473b54}footer{break-inside:avoid;margin-top:14mm}footer img{width:32mm;height:21mm;object-fit:contain}hr{width:62mm;margin:10mm 0 2mm;border:0;border-top:1px solid #555}.water{position:fixed;top:39%;left:17%;font:bold 75pt sans-serif;transform:rotate(-30deg);color:#432d7328}small{color:#594b65}</style></head><body>` +
    (p.draft ? '<div class="water">DRAFT</div>' : '') +
    '<header><img alt="Baroju Investments" src="data:image/png;base64,' +
    brand.toString('base64') +
    '"></header><aside>' +
    escape(p.date) +
    '<br>' +
    escape(p.reference) +
    '</aside><article>' +
    escape(p.recipient) +
    '<h1>' +
    escape(p.subject) +
    '</h1>' +
    p.body
      .split(/\n\s*\n/)
      .map((text) => '<p>' + escape(text) + '</p>')
      .join('') +
    '</article><footer>' +
    (!p.draft && stamp
      ? '<img alt="Company stamp" src="data:image/png;base64,' +
        stamp.toString('base64') +
        '">'
      : '') +
    '<hr>' +
    escape(p.name || 'Authorised signatory') +
    '<br>' +
    escape(p.title) +
    '</footer></body></html>'
  );
}
export class DocumentOutput {
  private windows = new Set<BrowserWindow>();
  clear() {
    for (const w of this.windows) if (!w.isDestroyed()) w.destroy();
    this.windows.clear();
  }
  private async page<T>(
    html: string,
    guard: () => void,
    work: (w: BrowserWindow) => Promise<T>,
  ) {
    guard();
    const isolated = session.fromPartition('baroju-doc-output');
    isolated.setPermissionCheckHandler(() => false);
    isolated.setPermissionRequestHandler((_w, _p, cb) => cb(false));
    isolated.webRequest.onBeforeRequest((req, cb) =>
      cb({ cancel: !req.url.startsWith('data:') && req.url !== 'about:blank' }),
    );
    const w = new BrowserWindow({
      show: false,
      webPreferences: {
        session: isolated,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: false,
        devTools: false,
        webSecurity: true,
        plugins: false,
      },
    });
    this.windows.add(w);
    try {
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      w.webContents.on('will-navigate', (e) => e.preventDefault());
      w.webContents.on('will-redirect', (e) => e.preventDefault());
      await w.loadURL(
        'data:text/html;charset=utf-8;base64,' +
          Buffer.from(html).toString('base64'),
      );
      guard();
      const result = await work(w);
      guard();
      return result;
    } finally {
      this.windows.delete(w);
      if (!w.isDestroyed()) w.destroy();
    }
  }
  pdf(p: Paper, brand: Buffer, stamp: Buffer | undefined, guard: () => void) {
    return this.page(paperHTML(p, brand, stamp), guard, (w) =>
      w.webContents.printToPDF({
        pageSize: 'A4',
        preferCSSPageSize: true,
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate:
          '<div style="width:100%;text-align:center;font:9px sans-serif;color:#555">' +
          escape(p.reference) +
          ' &nbsp; | &nbsp; <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      }),
    );
  }
  async print(pdf: Buffer, guard: () => void) {
    const result = await raster(pdf, -1, 2000);
    guard();
    const html =
      policy +
      '<style>@page{size:A4;margin:0}body{margin:0}img{width:210mm;height:296.8mm;display:block;break-after:page;object-fit:contain}img:last-child{break-after:auto}</style>' +
      result.images.map((src) => '<img src="' + src + '">').join('');
    await this.page(
      html,
      guard,
      (w) =>
        new Promise<void>((ok, fail) =>
          w.webContents.print(
            {
              silent: false,
              printBackground: true,
              pageSize: 'A4',
              margins: { marginType: 'none' },
            },
            (success) =>
              success ? ok() : fail(new Error('Print cancelled or failed.')),
          ),
        ),
    );
  }
}
export function raster(
  pdf: Buffer,
  page: number,
  width = 1100,
): Promise<{ images: string[]; pages: number }> {
  const exe = join(
    app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'out'),
    'printing',
    'PdfPages.exe',
  );
  return new Promise((resolve, reject) => {
    const child = spawn(exe, [String(page), String(width)], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const chunks: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(() => child.kill(), 60000);
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 34000000) child.kill();
      else chunks.push(chunk);
    });
    child.on('error', () => {
      clearTimeout(timer);
      reject(new Error('Windows PDF rendering unavailable.'));
    });
    child.stdin.on('error', () => {});
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        if (code !== 0) throw Error();
        const value = JSON.parse(Buffer.concat(chunks).toString()) as {
          pages: number;
          images: string[];
        };
        if (!value.images.length) throw Error();
        resolve({
          pages: value.pages,
          images: value.images.map(
            (data) =>
              'data:image/' +
              (data.startsWith('iVBOR') ? 'png' : 'jpeg') +
              ';base64,' +
              data,
          ),
        });
      } catch {
        reject(new Error('Windows PDF rendering unavailable.'));
      }
    });
    child.stdin.end(pdf.toString('base64'));
  });
}
