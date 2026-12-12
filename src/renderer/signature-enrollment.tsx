import React, { useEffect, useRef, useState } from 'react';
import type { Signer, SignatureInfo } from '../shared/documents';
import {
  inspectSignatureImage,
  pngPixelsOnly,
} from '../shared/signature-image';
import { Fields, message } from './personnel-form';

type Method = 'Upload' | 'Draw' | 'Scan';
type Point = [number, number];
type Stroke = Point[];
const pass = {
  key: 'password',
  label: 'Administrator password',
  required: true,
  type: 'password',
};
function Enrollment({
  signer,
  current,
  close,
  done,
}: {
  signer: Signer;
  current?: SignatureInfo;
  close: () => void;
  done: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    drawing = useRef(false),
    mounted = useRef(true),
    generation = useRef(0);
  const [method, setMethod] = useState<Method>('Upload'),
    [source, setSource] = useState<ImageBitmap>(),
    [strokes, setStrokes] = useState<Stroke[]>([]),
    [crop, setCrop] = useState([0, 0, 0, 0]),
    [contrast, setContrast] = useState(100),
    [remove, setRemove] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    mounted.current = true;
    dialog.current?.showModal();
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, []);
  useEffect(() => () => source?.close(), [source]);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    if (method === 'Draw') {
      c.width = 900;
      c.height = 280;
      ctx.strokeStyle = '#202237';
      ctx.fillStyle = '#202237';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const stroke of strokes) {
        const [p, ...rest] = stroke;
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p[0], p[1], 2, 0, 2 * Math.PI);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(...p);
        for (const point of rest) ctx.lineTo(...point);
        ctx.stroke();
      }
    } else {
      c.width = 800;
      c.height = 250;
      if (!source) return;
      const [left, top, right, bottom] =
        method === 'Scan' ? crop : [0, 0, 0, 0];
      const x = Math.floor((source.width * left) / 100),
        y = Math.floor((source.height * top) / 100);
      const w = Math.max(
          1,
          Math.floor((source.width * (100 - left - right)) / 100),
        ),
        h = Math.max(
          1,
          Math.floor((source.height * (100 - top - bottom)) / 100),
        );
      c.width = w;
      c.height = h;
      ctx.drawImage(source, x, y, w, h, 0, 0, w, h);
      if (method === 'Scan') {
        const pixels = ctx.getImageData(0, 0, w, h),
          d = pixels.data;
        for (let i = 0; i < d.length; i += 4) {
          for (let k = 0; k < 3; k++)
            d[i + k] = ((d[i + k] - 128) * contrast) / 100 + 128;
          if (remove && Math.min(d[i], d[i + 1], d[i + 2]) >= 225) d[i + 3] = 0;
        }
        ctx.putImageData(pixels, 0, 0);
      }
    }
  }, [source, method, crop, strokes, remove, contrast]);
  function point(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const c = e.currentTarget,
      r = c.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * c.width) / r.width,
      ((e.clientY - r.top) * c.height) / r.height,
    ];
  }
  async function read(file?: File) {
    const ticket = ++generation.current;
    setSource(undefined);
    setError('');
    if (!file) return;
    setLoading(true);
    try {
      if (file.size > 2097152) throw Error('Choose an image up to 2 MiB.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const header = inspectSignatureImage(bytes);
      const bitmap = await createImageBitmap(
        new Blob([header.mime === 'image/png' ? pngPixelsOnly(bytes) : bytes], {
          type: header.mime,
        }),
      );
      if (ticket !== generation.current || !mounted.current) {
        bitmap.close();
        return;
      }
      setSource(bitmap);
      setCrop([0, 0, 0, 0]);
    } catch (e) {
      if (ticket === generation.current) setError(message(e));
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="confirm-dialog signature-dialog"
      aria-label="Signature enrollment"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else close();
      }}
    >
      <h2>{current ? 'Replace signature' : 'Add signature'}</h2>
      <p>
        {signer.name} · {signer.title}
      </p>
      <label>
        Enrollment method
        <select
          value={method}
          onChange={(e) => {
            generation.current++;
            setLoading(false);
            setSource(undefined);
            setStrokes([]);
            setError('');
            setMethod(e.target.value as Method);
          }}
        >
          {['Upload', 'Draw', 'Scan'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      {method !== 'Draw' && (
        <label>
          Local PNG or baseline JPEG
          <input
            key={method}
            type="file"
            accept="image/png,image/jpeg"
            onChange={(e) => void read(e.target.files?.[0])}
          />
        </label>
      )}
      {method === 'Scan' && source && (
        <fieldset>
          <legend>Crop and adjust scan</legend>
          {['Left', 'Top', 'Right', 'Bottom'].map((s, i) => (
            <label key={s}>
              {s} crop (%)
              <input
                type="range"
                min="0"
                max={99 - crop[(i + 2) % 4]}
                value={crop[i]}
                onChange={(e) =>
                  setCrop(
                    crop.map((v, n) => (n === i ? Number(e.target.value) : v)),
                  )
                }
              />
            </label>
          ))}
          <label>
            Contrast (%)
            <input
              type="range"
              min="50"
              max="200"
              value={contrast}
              onChange={(e) => setContrast(+e.target.value)}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={remove}
              onChange={(e) => setRemove(e.target.checked)}
            />
            Remove light background
          </label>
        </fieldset>
      )}
      <p>
        {method === 'Draw'
          ? 'Draw with a mouse, pen or touch.'
          : 'Transparency preview'}
      </p>
      <canvas
        className="signature-pad"
        aria-label={
          method === 'Draw'
            ? 'Signature drawing canvas'
            : 'Signature image preview'
        }
        ref={canvas}
        onPointerDown={(e) => {
          if (method !== 'Draw' || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          const p = point(e);
          setStrokes((v) => [...v, [p]]);
        }}
        onPointerMove={(e) => {
          if (!drawing.current || !e.isPrimary) return;
          const p = point(e);
          setStrokes((v) =>
            v.length ? [...v.slice(0, -1), [...v[v.length - 1], p]] : v,
          );
        }}
        onPointerUp={() => {
          drawing.current = false;
        }}
        onPointerCancel={() => {
          drawing.current = false;
        }}
      />
      {method === 'Draw' && (
        <div className="actions">
          <button onClick={() => setStrokes((v) => v.slice(0, -1))}>
            Undo stroke
          </button>
          <button onClick={() => setStrokes([])}>Clear drawing</button>
        </div>
      )}
      {loading && <p role="status">Opening image…</p>}
      {error && <p role="alert">{error}</p>}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || loading || !canvas.current) return;
          const f = new FormData(e.currentTarget);
          setBusy(true);
          setError('');
          try {
            if (f.get('consent') !== 'on')
              throw Error('Confirm the signatory authorisation.');
            if (method !== 'Draw' && !source) throw Error('Select an image.');
            await window.hr.documents.enrollSignature({
              signer: signer.id,
              previous: current?.id ?? null,
              method,
              image: canvas.current.toDataURL('image/png').split(',')[1],
              confirmed: true,
              evidence: String(f.get('evidence')),
              password: String(f.get('password')),
            });
            await done();
            close();
          } catch (err) {
            if (mounted.current) setError(message(err));
          } finally {
            if (mounted.current) setBusy(false);
          }
        }}
      >
        <label>
          <input name="consent" required type="checkbox" />
          The signatory authorised storage and use of this signature for the
          listed document types.
        </label>
        <label>
          Authorisation reference or record
          <input name="evidence" required maxLength={180} />
        </label>
        <label>
          Administrator password
          <input name="password" type="password" required />
        </label>
        <button disabled={busy || loading}>
          {busy ? 'Saving…' : 'Save authorised signature'}
        </button>
        <button type="button" disabled={busy} onClick={close}>
          Cancel
        </button>
      </form>
    </dialog>
  );
}
export function SignaturePanel({
  signer,
  versions,
  reload,
}: {
  signer: Signer;
  versions: SignatureInfo[];
  reload: () => Promise<void>;
}) {
  const [enrolling, setEnrolling] = useState(false),
    [image, setImage] = useState('');
  const current = versions.find((s) => s.active);
  return (
    <section className="signature-panel">
      <h3>Electronic signature</h3>
      <p>
        {current
          ? 'Active · version ' +
            current.version +
            ' · enrolled ' +
            current.created
          : 'No active signature'}
      </p>
      <p>
        Changing the signatory record retires its current signature and requires
        renewed enrollment.
      </p>
      <button
        disabled={!signer.active || !signer.authorised}
        onClick={() => {
          setImage('');
          setEnrolling(true);
        }}
      >
        {current ? 'Replace signature' : 'Add signature'}
      </button>
      {enrolling && (
        <Enrollment
          signer={signer}
          current={current}
          done={reload}
          close={() => setEnrolling(false)}
        />
      )}
      {versions.length > 0 && <h4>Signature history</h4>}
      {versions.map((v) => (
        <details key={v.id}>
          <summary>
            Version {v.version} · {v.active ? 'Active' : 'Inactive'} ·{' '}
            {v.created.slice(0, 10)}
          </summary>
          <p>
            {v.method} · {v.width} × {v.height} PNG · Authorisation {v.evidence}
          </p>
          <p className="signature-hash">SHA-256 {v.hash}</p>
          <Fields
            fields={[pass]}
            label="Preview signature securely"
            save={async (f) =>
              setImage(
                (
                  await window.hr.documents.previewSignature({
                    id: v.id,
                    password: f.password,
                  })
                ).image ?? '',
              )
            }
          />
          {!!v.active && (
            <Fields
              fields={[pass]}
              label="Deactivate signature"
              confirm="Deactivate this version for future correspondence?"
              save={async (f) => {
                await window.hr.documents.deactivateSignature({
                  id: v.id,
                  password: f.password,
                });
                setImage('');
                await reload();
              }}
            />
          )}
        </details>
      ))}
      {image && (
        <div>
          <button onClick={() => setImage('')}>Close secure preview</button>
          <img
            className="archive-paper"
            alt="Controlled signature preview"
            src={image}
          />
        </div>
      )}
    </section>
  );
}
