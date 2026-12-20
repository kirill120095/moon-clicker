// Optional asset build: node tools/pack-portraits.cjs (requires sharp, never loaded by the game).
// Reproduce Eclipse's 160% auto / 45% 2% CSS framing. Horizontal anchors account for different poses.
const sharp = require('sharp');
const path = require('node:path');
const root = path.resolve(__dirname, '../assets/moons');
const columns = 5;
const anchors = {
  normal: 50, blood: 55, ice: 49, shadow: 55, electric: 61,
  fire: 60, gold: 56, cosmic: 54, clone: 48, eclipse: 45
};

async function pack(order, swim, size, name) {
  const tiles = await Promise.all(order.map(async (id, index) => {
    const source = sharp(path.join(root, swim ? 'swim-small' : '', id + '.webp'));
    const { width, height } = await source.metadata();
    const side = Math.round(width / 1.6);
    const input = await source.extract({
      left: Math.round((width - side) * anchors[id] / 100),
      top: Math.round((height - side) * .02),
      width: side, height: side
    }).resize(size, size).png().toBuffer();
    return { input, left: index % columns * size, top: Math.floor(index / columns) * size };
  }));
  const create = {width:columns*size, height:Math.ceil(order.length/columns)*size, channels:4, background:'#0000'};
  await sharp({create}).composite(tiles).webp({quality:size > 144 ? 90 : 82, effort:5})
    .toFile(path.join(root, swim ? 'swim' : '', name));
}

async function build() {
  const { COLLECTION_ORDER } = await import('../src/modules/ui/moon-portraits.js');
  for (const swim of [false,true]) {
    await pack(COLLECTION_ORDER, swim, 288, 'portraits-hd.webp');
    await pack(COLLECTION_ORDER, swim, 144, 'thumbs.webp');
  }
}
build().catch(error => { console.error(error); process.exitCode = 1; });
