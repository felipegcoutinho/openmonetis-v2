/**
 * Generates the two dither masks behind the top of the dashboard (`.dashboard-atmosphere`):
 *
 *   node scripts/generate-dashboard-atmosphere.mjs
 *
 * Each image pixel is one dither cell, drawn at 2 CSS px. The wave repeats every 1920 CSS px, so
 * the masks tile sideways without a seam on wide screens. Only alpha matters: the colour is CSS.
 */
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const outputDirectory = new URL("../apps/web/src/assets/images/", import.meta.url);
const cellSize = 2;
const waveWidth = 1920;
const maskHeight = 336;
const columns = waveWidth / cellSize;
const rows = maskHeight / cellSize;

/** Ordered 8x8 thresholds. The finest step fills whole rows first, which draws the scanlines. */
function buildThresholds(size) {
  if (size === 1) return [[0]];
  const half = size / 2;
  const smaller = buildThresholds(half);
  const step =
    size === 2
      ? [
          [0, 1],
          [2, 3],
        ]
      : [
          [0, 2],
          [3, 1],
        ];
  return Array.from({ length: size }, (_, y) =>
    Array.from(
      { length: size },
      (_, x) => 4 * smaller[y % half][x % half] + step[Math.floor(y / half)][Math.floor(x / half)],
    ),
  );
}

const thresholds = buildThresholds(8);

function wave(x, cycles, phase) {
  return Math.cos((2 * Math.PI * cycles * x) / waveWidth - phase);
}

/** Depth below the navbar, in CSS px, where each band ends; `fade` is the height of its dither. */
const bands = {
  core: { depth: (x) => 33 + 30 * wave(x, 1, 3.5) + 10 * wave(x, 2, 0.6), fade: 28 },
  middle: { depth: (x) => 128 + 44 * wave(x, 1, 2.6) + 16 * wave(x, 2, 1.4), fade: 64 },
  pale: { depth: (x) => 232 + 52 * wave(x, 1, 1.9) + 18 * wave(x, 2, 2.4), fade: 84 },
};

function covers({ depth, fade }, column, row) {
  const density = (depth(column * cellSize) - row * cellSize) / fade + 0.5;
  return density > (thresholds[row % 8][column % 8] + 0.5) / 64;
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(data.length, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(body), body.length + 4);
  return chunk;
}

/** Writes a 2-bit indexed PNG whose palette only varies in alpha. */
function writeMask(name, alphas, levelAt) {
  const bitDepth = 2;
  const stride = Math.ceil((columns * bitDepth) / 8) + 1;
  const pixels = Buffer.alloc(stride * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const bit = column * bitDepth;
      pixels[row * stride + 1 + (bit >> 3)] |= levelAt(column, row) << (8 - bitDepth - (bit & 7));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(columns, 0);
  header.writeUInt32BE(rows, 4);
  header[8] = bitDepth;
  header[9] = 3;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("PLTE", Buffer.alloc(alphas.length * 3)),
    pngChunk("tRNS", Buffer.from(alphas.map((alpha) => Math.round(alpha * 255)))),
    pngChunk("IDAT", deflateSync(pixels, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(new URL(name, outputDirectory), png);
  console.log(`${name}: ${png.length} bytes`);
}

writeMask("dashboard-atmosphere-core.png", [0, 1], (column, row) =>
  covers(bands.core, column, row) ? 1 : 0,
);
writeMask("dashboard-atmosphere-outer.png", [0, 0.24, 0.62], (column, row) => {
  if (covers(bands.middle, column, row)) return 2;
  return covers(bands.pale, column, row) ? 1 : 0;
});
