// Gera build/icon.ico (o "P" de pontos) para o instalador.
const fs = require('fs');
const zlib = require('zlib');
const size = 256;
const raw = Buffer.alloc((size * 4 + 1) * size);
const paint = (x0, y0, w, h, rgb) => {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) raw.set([...rgb, 255], y * (size * 4 + 1) + 1 + x * 4);
};
paint(8, 8, 240, 240, [23, 24, 27]);
['111', '101', '111', '100', '100'].forEach((line, row) => [...line].forEach((dot, col) => {
  if (dot === '1') paint(67 + col * 43, 24 + row * 43, 36, 36, [236, 236, 238]);
}));
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body) >>> 0, body.length + 4);
  return out;
};
const header = Buffer.alloc(13);
header.writeUInt32BE(size, 0);
header.writeUInt32BE(size, 4);
header.set([8, 6], 8);
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
const ico = Buffer.alloc(22);
ico.writeUInt16LE(1, 2);
ico.writeUInt16LE(1, 4);
ico.writeUInt16LE(1, 10);
ico.writeUInt16LE(32, 12);
ico.writeUInt32LE(png.length, 14);
ico.writeUInt32LE(22, 18);
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/icon.ico', Buffer.concat([ico, png]));
