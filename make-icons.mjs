// Draws the app icon (a pawn over a rising chance line) as PNG, without dependencies.
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length); b.copy(o, 4); o.writeUInt32BE(crc32(b), b.length + 4); return o; };
const color = (x, y) => {
  const pawn = Math.hypot(x - 50, y - 36) < 12 || (y > 44 && y < 68 && Math.abs(x - 50) < 5 + ((y - 44) / 24) * 8) || (y >= 66 && y < 74 && Math.abs(x - 50) < 20);
  if (pawn) return [255, 255, 255];
  const line = 72 - 0.44 * x + 6 * Math.sin(x / 9);
  return Math.abs(y - line) < 2.4 ? [240, 106, 74] : y > line ? [23, 98, 117] : [15, 76, 92];
};
for (const n of [192, 512]) {
  const raw = Buffer.alloc(n * (n * 3 + 1)); let i = 0;
  for (let y = 0; y < n; y++) { raw[i++] = 0; for (let x = 0; x < n; x++) {
    const s = [0.25, 0.75].flatMap((a) => [0.25, 0.75].map((b) => color(((x + a) * 100) / n, ((y + b) * 100) / n)));
    for (let k = 0; k < 3; k++) raw[i++] = s.reduce((t, c) => t + c[k], 0) / 4;
  } }
  const h = Buffer.alloc(13); h.writeUInt32BE(n); h.writeUInt32BE(n, 4); h[8] = 8; h[9] = 2;
  writeFileSync(new URL(`./public/icons/${n}.png`, import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
