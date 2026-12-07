/** Solid-color QR modules on a pure white plate, shared by page and Node check. */
export function flatQrPixels(matrix, px, quiet = 6, color = '#000000') {
  const plot = matrix.size + quiet * 2;
  const scale = Math.max(1, Math.floor(px / plot));
  const pad = Math.floor((px - scale * plot) / 2);
  const data = new Uint8ClampedArray(px * px * 4);
  data.fill(255);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const dark = [1, 3, 5].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16));
  for (let y = 0; y < matrix.size; y += 1) for (let x = 0; x < matrix.size; x += 1) {
    if (!matrix.dark[y * matrix.size + x]) continue;
    const left = pad + (x + quiet) * scale;
    const top = pad + (y + quiet) * scale;
    for (let py = top; py < top + scale; py += 1) for (let px2 = left; px2 < left + scale; px2 += 1) {
      const at = (py * px + px2) * 4;
      data[at] = dark[0];
      data[at + 1] = dark[1];
      data[at + 2] = dark[2];
    }
  }
  return { width: px, height: px, data };
}
