// Bound decoded image allocation before handing local bytes to a codec.
export function inspectSignatureImage(bytes: Uint8Array) {
  const invalid = () => {
    throw new Error(
      'Choose a valid PNG or baseline JPEG up to 2 MiB, 2048 pixels per side and two million pixels.',
    );
  };
  if (bytes.length < 24 || bytes.length > 2097152) return invalid();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  function size(width: number, height: number, mime: string) {
    if (
      !width ||
      !height ||
      width > 2048 ||
      height > 2048 ||
      width * height > 2000000
    )
      return invalid();
    return { width, height, mime };
  }
  if (
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 &&
    view.getUint32(12) === 0x49484452
  ) {
    const dimensions = size(
      view.getUint32(16),
      view.getUint32(20),
      'image/png',
    );
    let data = false;
    for (let at = 8; at + 12 <= bytes.length; ) {
      const length = view.getUint32(at),
        type = view.getUint32(at + 4);
      at += length + 12;
      if (
        at > bytes.length ||
        type === 0x6163544c ||
        (type === 0x49484452 && at !== 33)
      )
        return invalid();
      if (type === 0x49444154) data = true;
      if (type === 0x49454e44)
        return data && length === 0 && at === bytes.length
          ? dimensions
          : invalid();
    }
  } else if (
    view.getUint16(0) === 0xffd8 &&
    view.getUint16(bytes.length - 2) === 0xffd9
  ) {
    let dimensions: ReturnType<typeof size> | undefined;
    for (let at = 2; at + 4 < bytes.length; ) {
      if (bytes[at++] !== 255) return invalid();
      while (bytes[at] === 255) at++;
      const marker = bytes[at++],
        length = view.getUint16(at);
      if (length < 2 || at + length > bytes.length) return invalid();
      if (marker === 0xda) return dimensions ?? invalid();
      if (marker === 0xc0 && length >= 8 && !dimensions)
        dimensions = size(
          view.getUint16(at + 5),
          view.getUint16(at + 3),
          'image/jpeg',
        );
      else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4)
        return invalid();
      at += length;
    }
  }
  return invalid();
}

export function hasSignatureInk(pixels: Uint8Array) {
  let low = 255,
    high = 0,
    marked = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    const tone =
      255 - alpha * (255 - (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3);
    low = Math.min(low, tone);
    high = Math.max(high, tone);
    if (tone < 230) marked++;
  }
  return marked >= 12 && high - low >= 18;
}
export function pngPixelsOnly(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const chunks = [bytes.slice(0, 8)];
  for (let at = 8; at < bytes.length; ) {
    const end = at + 12 + view.getUint32(at),
      type = view.getUint32(at + 4);
    if (
      [0x49484452, 0x504c5445, 0x74524e53, 0x49444154, 0x49454e44].includes(
        type,
      )
    )
      chunks.push(bytes.slice(at, end));
    at = end;
  }
  const result = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let pos = 0;
  for (const chunk of chunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  return result;
}
