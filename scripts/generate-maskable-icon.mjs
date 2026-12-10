// One-off: builds public/icons/icon-512-maskable.png from icon-512.png.
// The source is a rounded tile on black; the black corners are masked off,
// the tile is scaled to 60% (~20% padding per side, inside the maskable
// safe zone) and centred on the app background colour.
//
// Usage: node scripts/generate-maskable-icon.mjs [output-path]
// sharp is not a project dependency; it is resolved from Next's install.
import sharp from "sharp";

const SIZE = 512;
const BACKGROUND = "#0b0c0e";
const SCALE = 0.6;

// Tile bounds and corner radius measured from icon-512.png.
const TILE = { x: 12, y: 12, size: 488, radius: 104 };

const input = "public/icons/icon-512.png";
const output = process.argv[2] ?? "public/icons/icon-512-maskable.png";

const mask = Buffer.from(
  `<svg width="${TILE.size}" height="${TILE.size}">` +
    `<rect width="${TILE.size}" height="${TILE.size}" ` +
    `rx="${TILE.radius}" ry="${TILE.radius}" fill="#fff"/></svg>`
);

const tileSize = Math.round(SIZE * SCALE);

const tile = await sharp(input)
  .extract({
    left: TILE.x,
    top: TILE.y,
    width: TILE.size,
    height: TILE.size,
  })
  .ensureAlpha()
  .composite([{ input: mask, blend: "dest-in" }])
  .png()
  .toBuffer();

const scaled = await sharp(tile)
  .resize(tileSize, tileSize)
  .toBuffer();

await sharp({
  create: {
    width: SIZE,
    height: SIZE,
    channels: 4,
    background: BACKGROUND,
  },
})
  .composite([{ input: scaled, gravity: "centre" }])
  .flatten({ background: BACKGROUND })
  .png({ compressionLevel: 9 })
  .toFile(output);

console.log(`Wrote ${output}`);
