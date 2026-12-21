#!/usr/bin/env node
// Generates synthetic mangas for Suwayomi's local source, so the reader and the library
// can be tested without third-party extensions. No dependencies: writes PNGs by hand.
//
//   node scripts/seed-test-manga.mjs [outputDir]
//
// Default output: infra/data/local (bind-mounted into the dev Suwayomi container).
// Each page has its own colour, a varying height and a "C<chapter> P<page>" label at
// the top and bottom, so ordering, gaps and scroll position are easy to verify.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = resolve(process.argv[2] ?? join(repoRoot, 'infra', 'data', 'local'));

/** The first one is the reader test webtoon; the rest only populate the library. */
const MANGAS = [
  {
    title: 'Webtoon de prueba',
    chapterPageCounts: [12, 8, 10],
    description: 'Webtoon sintético para probar el lector (orden, huecos y progreso).',
  },
  { title: 'Aventura de prueba', chapterPageCounts: [3, 3], description: 'Manga sintético para la biblioteca.' },
  { title: 'Comedia de prueba', chapterPageCounts: [3], description: 'Manga sintético para la biblioteca.' },
  { title: 'Drama de prueba', chapterPageCounts: [3, 3, 3], description: 'Manga sintético para la biblioteca.' },
  { title: 'Misterio de prueba', chapterPageCounts: [3], description: 'Manga sintético para la biblioteca.' },
];
const COVER_SIZE = { width: 360, height: 540 };
const PAGE_WIDTH = 720;
const PAGE_HEIGHTS = [1600, 2200, 1100, 2800, 1800, 1400, 2500, 1200];
/** Landscape pages (a two-page spread in the scan), as "chapter-page": tests spread detection. */
const WIDE_PAGES = new Set(['3-5']);
const WIDE_PAGE_SIZE = { width: 1440, height: 1000 };

// 5x7 bitmap glyphs, one string per row ('#' = pixel on).
const GLYPHS = {
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}

function encodePng(width, height, rgb) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: RGB
  const rowLength = width * 3;
  const raw = Buffer.alloc((rowLength + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (rowLength + 1)] = 0; // filter: none
    rgb.copy(raw, y * (rowLength + 1) + 1, y * rowLength, (y + 1) * rowLength);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function hslToRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

function drawText(rgb, width, text, originX, originY, scale) {
  [...text].forEach((char, index) => {
    const glyph = GLYPHS[char];
    glyph.forEach((row, gy) => {
      [...row].forEach((cell, gx) => {
        if (cell !== '#') return;
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const x = originX + (index * 6 + gx) * scale + dx;
            const y = originY + gy * scale + dy;
            rgb.fill(255, (y * width + x) * 3, (y * width + x) * 3 + 3);
          }
        }
      });
    });
  });
}

function renderPage(chapter, page, globalIndex, allowWide) {
  const wide = allowWide && WIDE_PAGES.has(`${chapter}-${page}`);
  const width = wide ? WIDE_PAGE_SIZE.width : PAGE_WIDTH;
  const height = wide ? WIDE_PAGE_SIZE.height : PAGE_HEIGHTS[globalIndex % PAGE_HEIGHTS.length];
  const hue = (globalIndex * 47) % 360;
  const rgb = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    // Vertical gradient (lighter top, darker bottom) so page boundaries are visible.
    const [r, g, b] = hslToRgb(hue, 0.55, 0.55 - 0.25 * (y / height));
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 3;
      rgb[offset] = r;
      rgb[offset + 1] = g;
      rgb[offset + 2] = b;
    }
  }
  const label = `C${chapter} P${String(page).padStart(2, '0')}`;
  const scale = 10;
  const textWidth = label.length * 6 * scale;
  const x = Math.floor((width - textWidth) / 2);
  drawText(rgb, width, label, x, 40, scale);
  drawText(rgb, width, label, x, height - 40 - 7 * scale, scale);
  return encodePng(width, height, rgb);
}

function renderCover(hue) {
  const { width, height } = COVER_SIZE;
  const rgb = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    // Diagonal-ish gradient with a dark band, so covers are told apart at a glance.
    const band = y > height * 0.62 && y < height * 0.78;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = hslToRgb((hue + (x / width) * 40) % 360, 0.6, band ? 0.15 : 0.6 - 0.3 * (y / height));
      const offset = (y * width + x) * 3;
      rgb[offset] = r;
      rgb[offset + 1] = g;
      rgb[offset + 2] = b;
    }
  }
  return encodePng(width, height, rgb);
}

let globalIndex = 0;
MANGAS.forEach((manga, mangaIndex) => {
  const mangaDir = join(outputDir, manga.title);
  rmSync(mangaDir, { recursive: true, force: true });
  manga.chapterPageCounts.forEach((pageCount, chapterIndex) => {
    const chapter = chapterIndex + 1;
    const chapterDir = join(mangaDir, `Capitulo ${chapter}`);
    mkdirSync(chapterDir, { recursive: true });
    for (let page = 1; page <= pageCount; page++) {
      const fileName = `${String(page).padStart(3, '0')}.png`;
      // Only the reader webtoon gets the landscape test page.
      writeFileSync(join(chapterDir, fileName), renderPage(chapter, page, globalIndex, mangaIndex === 0));
      globalIndex++;
    }
  });
  writeFileSync(join(mangaDir, 'cover.png'), renderCover((mangaIndex * 71) % 360));
  writeFileSync(
    join(mangaDir, 'details.json'),
    JSON.stringify(
      { title: manga.title, author: 'lector-manga', description: manga.description, genre: ['Test'], status: '2' },
      null,
      2,
    ),
  );
  const pages = manga.chapterPageCounts.reduce((sum, count) => sum + count, 0);
  console.log(`Wrote "${manga.title}" (${pages} pages, ${manga.chapterPageCounts.length} chapters)`);
});
console.log(`Output: ${outputDir}`);
