// Rebuild the desktop identity from the same geometry as ProxlyteMark.
const fs = require('node:fs');
const sharp = require('sharp');

const mark = (background, outer, accent) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
${background ? `<rect width="24" height="24" rx="5" fill="${background}"/>` : ''}
<path d="M5 17.5V9.5C5 6.46243 7.46243 4 10.5 4H13.5C16.5376 4 19 6.46243 19 9.5V17.5" fill="none" stroke="${outer}" stroke-width="2" stroke-linecap="round"/>
<path d="M9 17.5V10.5C9 9.11929 10.1193 8 11.5 8H12.5C13.8807 8 15 9.11929 15 10.5V17.5" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
<circle cx="12" cy="15.5" r="2" fill="${accent}"/></svg>`;

async function png(svg, size) {
  return sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
}

async function main() {
  const dark = mark('#121518', '#edf0f3', '#2dd4bf');
  const light = mark('#f7f8fa', '#11161c', '#0f766e');
  const transparent = mark(null, '#edf0f3', '#2dd4bf');
  fs.writeFileSync('renderer/public/images/logo.png', await png(transparent, 512));
  fs.writeFileSync('renderer/public/images/logo-with-bg.png', await png(dark, 512));
  fs.writeFileSync('renderer/public/images/logo-with-bg-light.png', await png(light, 512));

  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const images = await Promise.all(sizes.map(size => png(dark, size)));
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((size, i) => {
    const p = 6 + i * 16;
    header[p] = size === 256 ? 0 : size; header[p + 1] = header[p];
    header.writeUInt16LE(1, p + 4); header.writeUInt16LE(32, p + 6);
    header.writeUInt32LE(images[i].length, p + 8); header.writeUInt32LE(offset, p + 12);
    offset += images[i].length;
  });
  fs.writeFileSync('resources/icon.ico', Buffer.concat([header, ...images]));

  const types = [['icp4',16],['icp5',32],['icp6',64],['ic07',128],['ic08',256],['ic09',512],['ic10',1024]];
  const chunks = await Promise.all(types.map(async ([type,size]) => {
    const data = await png(dark, size); const h = Buffer.alloc(8);
    h.write(type); h.writeUInt32BE(data.length + 8, 4); return Buffer.concat([h, data]);
  }));
  const icns = Buffer.alloc(8); icns.write('icns');
  icns.writeUInt32BE(8 + chunks.reduce((n, c) => n + c.length, 0), 4);
  fs.writeFileSync('resources/icon.icns', Buffer.concat([icns, ...chunks]));

  // NSIS expects an uncompressed, bottom-up 24-bit BMP at 164 × 314.
  const width = 164, height = 314, stride = Math.ceil(width * 3 / 4) * 4;
  const { data } = await sharp('resources/installer-art-source.png').resize(width, height, { fit: 'cover' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const bmp = Buffer.alloc(54 + stride * height); bmp.write('BM');
  bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(width, 18); bmp.writeInt32LE(height, 22); bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28); bmp.writeUInt32LE(stride * height, 34);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const src = (y * width + x) * 3, dst = 54 + (height - y - 1) * stride + x * 3;
    bmp[dst] = data[src + 2]; bmp[dst + 1] = data[src + 1]; bmp[dst + 2] = data[src];
  }
  fs.writeFileSync('resources/installerSidebar.bmp', bmp);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
