import { nativeImage } from 'electron';
import {
  inspectSignatureImage,
  pngPixelsOnly,
  hasSignatureInk,
} from '../shared/signature-image';
import { reject } from './personnel';

export function sanitiseSignature(encoded: string) {
  if (encoded.length > 2800000 || !/^([a-zA-Z0-9+/]+={0,2})$/.test(encoded))
    reject('Invalid signature image.');
  const bytes = Buffer.from(encoded, 'base64');
  let header;
  try {
    header = inspectSignatureImage(bytes);
  } catch {
    reject('Invalid signature size or format.');
  }
  if (header.mime !== 'image/png')
    reject('Enrollment requires a sanitised PNG.');
  const image = nativeImage.createFromBuffer(Buffer.from(pngPixelsOnly(bytes)));
  const { width, height } = image.getSize();
  if (image.isEmpty() || width !== header.width || height !== header.height)
    reject('Cannot decode this signature.');
  // Electron bitmaps use premultiplied channels. Convert to straight colour for the ink check.
  const pixels = image.toBitmap();
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3];
    if (a && a !== 255)
      for (let c = 0; c < 3; c++)
        pixels[i + c] = Math.min(255, Math.round((pixels[i + c] * 255) / a));
  }
  if (!hasSignatureInk(pixels))
    reject(
      'The signature needs visible marks and a distinguishable background.',
    );
  const png = image.toPNG();
  if (png.length > 2097152) reject('Crop the signature to reduce its size.');
  return { png, width, height };
}
