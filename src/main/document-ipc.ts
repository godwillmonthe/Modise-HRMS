import {
  BrowserWindow,
  dialog,
  ipcMain,
  nativeImage,
  type IpcMainInvokeEvent,
} from 'electron';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import * as m from '../shared/documents';
import { Personnel, PersonnelError, reject } from './personnel';
import { sanitiseSignature } from './signature-image';
import { Documents, digest } from './documents';
import { DocumentOutput } from './document-output';
import { readSelected, writeSelected } from './personnel-files';

export function documentsIPC(
  people: Personnel,
  window: () => BrowserWindow,
  authorize: (e: IpcMainInvokeEvent) => void,
  busy: () => boolean,
  roots: string[],
  brand: Buffer,
) {
  const db = new Documents(people, digest(brand)),
    output = new DocumentOutput(),
    auth = people.auth;
  const write = <T>(fn: () => T) => db.raw.transaction(fn).immediate();
  function bind<K extends keyof m.API>(
    key: K,
    work: (
      v: z.output<(typeof m.ops)[K]>,
      guard: () => void,
    ) => Promise<m.Result | void> | m.Result | void,
  ) {
    ipcMain.handle('docs:' + key, async (event, ...args) => {
      authorize(event);
      const epoch = auth.active();
      const guard = () => {
        auth.same(epoch);
        if (busy()) reject('Wait for the backup operation.');
      };
      guard();
      const values = z.tuple([m.ops[key]]).safeParse(args);
      if (!values.success) throw new Error('Check the document form fields.');
      try {
        return (
          (await work(values.data[0] as z.output<(typeof m.ops)[K]>, guard)) ??
          {}
        );
      } catch (err) {
        throw new Error(
          err instanceof PersonnelError
            ? err.message
            : 'Document operation failed. Check credentials, configuration and local output.',
        );
      }
    });
  }
  const recheck = async (pass: string, guard: () => void) => {
    await auth.reauthenticate(pass);
    guard();
  };
  // This one-window application has one final issuance review per session.
  let review: { handle: string; digest: string; epoch: number; expires: number; claimed: boolean } | undefined;
  bind('catalog', () => db.catalog());
  bind('cancelReview', ({ token }) => {
    if (review?.handle === token) review = undefined;
  });
  bind('reconcileAuthority', async (v, g) => {
    await recheck(v.password, g);
    write(() => db.reconcileAuthority(v));
  });
  bind('list', (v) => db.list(v));
  bind('saveVersion', async (v, g) => {
    await recheck(v.password, g);
    return write(() => db.saveVersion(v));
  });
  bind('templateState', async (v, g) => {
    await recheck(v.password, g);
    write(() => db.templateState(v.id, v.action));
  });
  bind('saveSigner', async (v, g) => {
    await recheck(v.password, g);
    return write(() => db.saveSigner(v.value));
  });
  bind('sequence', async (v, g) => {
    await recheck(v.password, g);
    write(() => db.sequence(v));
  });
  bind('enrollSignature', async (v, g) => {
    await recheck(v.password, g);
    const asset = sanitiseSignature(v.image);
    g();
    return db.enrollSignature(v, asset.png, asset.width, asset.height);
  });
  bind('deactivateSignature', async (v, g) => {
    await recheck(v.password, g);
    write(() => db.deactivateSignature(v.id));
  });
  bind('previewSignature', async (v, g) => {
    await recheck(v.password, g);
    const s = db.signatureImage(v.id);
    const pdf = await output.pdf(
      {
        draft: false,
        name: 'Controlled preview',
        title: 'Signature version ' + s.version,
        date: '',
        reference: 'PREVIEW',
        subject: 'Signature enrollment review',
        recipient: '',
        body: 'Preview only',
        signatureSpace: true,
      },
      brand,
      undefined,
      g,
      s.content,
    );
    const result = await output.raster(pdf, 0, 850);
    g();
    db.audit('signature.preview', v.id);
    return { image: result.images[0] };
  });
  bind('importStamp', async (v, g) => {
    await recheck(v.password, g);
    const choice = await dialog.showOpenDialog(window(), {
      title: 'Import authorised transparent stamp',
      properties: ['openFile'],
      filters: [{ name: 'PNG stamp', extensions: ['png'] }],
    });
    g();
    if (choice.canceled) return {};
    const source = readSelected(choice.filePaths[0], 1024 * 1024);
    if (
      source.length < 33 ||
      source.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      source.toString('ascii', 12, 16) !== 'IHDR' ||
      source.readUInt32BE(16) > 1600 ||
      source.readUInt32BE(20) > 1600
    )
      reject('Choose a PNG up to 1600 pixels per side and 1 MiB.');
    const image = nativeImage.createFromBuffer(source);
    if (image.isEmpty()) reject('Invalid PNG.');
    const pixels = image.toBitmap();
    let visible = false,
      transparent = false;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] > 0) visible = true;
      if (pixels[i] < 255) transparent = true;
    }
    if (!visible || !transparent)
      reject('Stamp must have visible marks and transparency.');
    return write(() => db.saveStamp(v.name, image.toPNG()));
  });
  bind('retireStamp', async (v, g) => {
    await recheck(v.password, g);
    write(() => {
      if (
        !db.run('UPDATE doc_stamps SET active=0 WHERE id=? AND active=1', v.id)
          .changes
      )
        reject('Unknown active stamp.');
      db.audit('stamp.retire', v.id);
    });
  });
  bind('saveDraft', (v) => write(() => db.saveDraft(v)));
  bind('readDraft', (id) => ({ draft: db.read(id) }));
  bind('deleteDraft', (id) =>
    write(() => {
      db.read(id);
      db.run('DELETE FROM doc_drafts WHERE id=?', id);
      db.audit('draft.delete', id);
    }),
  );
  bind('preview', (id) => ({
    paper: db.prepare(id).paper,
    message: db.read(id).sourceChanged
      ? 'Employee source data changed. Review the refreshed information and save the draft again before issuance.'
      : '',
  }));
  bind('review', (v) => {
    review = undefined;
    const p = db.prepare(v.draft, v);
    review = { handle: randomBytes(32).toString('hex'), digest: p.token, epoch: auth.active(),
      expires: performance.now() + 60_000, claimed: false };
    return {
      token: review.handle,
      paper: { ...p.paper, draft: true },
      message: p.signature
        ? 'Electronic signature selected for issuance. Review its placement below.'
        : p.stamp
          ? 'A stamp will be applied only on issuance.'
          : 'Conventional signature line.',
    };
  });
  bind('issue', async (v, g) => {
    const pending = review?.handle === v.token && !review.claimed ? review : undefined;
    if (pending) pending.claimed = true;
    try {
      await recheck(v.password, g);
      if (!pending) reject('Review this document again before issuing.');
      const guard = () => {
        g();
        if (pending !== review || auth.active() !== pending.epoch || performance.now() >= pending.expires)
          reject('Issuance review expired or was cancelled. Review the document again.');
      };
      guard();
      const { draft, signer, stamp, officer, signature } = v;
      const choice = { draft, signer, stamp, officer, signature };
      const p = db.prepare(draft, choice);
      if (p.token !== pending.digest) reject('Preview again before issuing.');
      const pdf = await output.pdf(p.paper, brand, p.stamp, guard, p.signature);
      guard();
      if (pdf.length > 5 * 1024 * 1024) reject('Issued PDF exceeds the storage limit.');
      await output.raster(pdf, 0, 200);
      guard();
      return db.commit(choice, pending.digest, pdf);
    } finally {
      if (pending === review) review = undefined;
    }
  });
  bind('void', async (v, g) => {
    await recheck(v.password, g);
    write(() => db.void(v.id, v.reason));
  });
  bind('history', (id) => ({
    authorisation: db.one(
      "SELECT json_extract(snapshot,'$.signer.name') name,json_extract(snapshot,'$.officer') officer,json_extract(snapshot,'$.signature.version') signature,stamp FROM doc_issued WHERE id=?",
      id,
    ),
    history: db.all(
      'SELECT action,created,reason FROM doc_history WHERE document=? ORDER BY id',
      id,
    ),
  }));
  bind('draftPage', async (v, g) => {
    if (v.choice && v.choice.draft !== v.id) reject('Draft selection changed.');
    const p = db.prepare(v.id, v.choice);
    const pdf = await output.pdf(
      { ...p.paper, draft: true },
      brand,
      undefined,
      g,
    );
    g();
    const result = await output.raster(pdf, v.page);
    g();
    return { image: result.images[0], pages: result.pages };
  });
  bind('archivePage', async (v, g) => {
    const value = await output.raster(db.bytes(v.id).pdf, v.page);
    g();
    return { image: value.images[0], pages: value.pages };
  });
  bind('exportPDF', async (v, g) => {
    let pdf: Buffer, name: string;
    if (v.draft) {
      const p = db.prepare(v.id);
      pdf = await output.pdf(p.paper, brand, undefined, g);
      name = 'DRAFT-' + v.id;
    } else {
      const record = db.bytes(v.id);
      pdf = record.pdf;
      name = record.reference.replace(/[^A-Za-z0-9-]/g, '-');
    }
    g();
    const choice = await dialog.showSaveDialog(window(), {
      defaultPath: name + '.pdf',
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    g();
    if (choice.canceled || !choice.filePath) return {};
    writeSelected(choice.filePath, pdf, '.pdf', roots);
    db.audit(v.draft ? 'draft.export' : 'issued.export', v.id);
    return { message: 'PDF exported.' };
  });
  bind('print', async (id, g) => {
    await output.print(db.bytes(id).pdf, g);
    g();
    db.audit('issued.print', id);
    return { message: 'Print job submitted.' };
  });
  return () => { review = undefined; output.clear(); };
}
