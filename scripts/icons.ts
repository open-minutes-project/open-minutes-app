/**
 * Draws the site's icons from one mark, a bold black M on the highlighter
 * yellow, and writes them to `apps/web/public/`:
 *
 *     pnpm icons
 *
 * - `favicon.svg`: the tab icon modern browsers use.
 * - `favicon.ico`: 16, 32 and 48 px, for browsers and tools that ask for it.
 * - `apple-touch-icon.png`: 180 px, full-bleed (iOS rounds the corners).
 * - `icon-192.png`, `icon-512.png`: the web app manifest's icons.
 * - `icon-maskable-512.png`: the manifest's maskable icon, with the mark
 *   inside the safe zone so any launcher shape keeps it whole.
 * - `og-image.png`: 1200 by 630, the picture in link previews (`og:image` in
 *   `app.vue`): the mark and the site's name on the highlighter yellow.
 *
 * The yellow tile reads on light and dark tab bars alike, so the icon needs no
 * dark variant. PNGs are rendered by Playwright's Chromium (`pnpm exec
 * playwright install chromium`, or set `CHROMIUM_PATH`).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { chromium } from "@playwright/test";

const publicDir = join(import.meta.dirname, "..", "apps", "web", "public");

/** `--color-highlight` and `--color-on-highlight` in `main.css`. */
const highlight = "#ffd52e";
const ink = "#111111";

/** The M, drawn on a 32-unit grid so its strokes land on whole pixels at 32. */
const mark = "M6 25V7h5l5 8 5-8h5v18h-4.5V14.5l-4 6.5h-3l-4-6.5V25Z";

/**
 * Builds one icon's SVG.
 * @param options How to draw it.
 * @param options.radius Corner radius of the tile, in grid units.
 * @param options.scale Size of the mark relative to the favicon's.
 * @returns The SVG document.
 */
function iconSvg({ radius, scale }: { radius: number; scale: number }) {
  const offset = 16 * (1 - scale);
  const transform =
    scale === 1
      ? ""
      : ` transform="translate(${offset} ${offset}) scale(${scale})"`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">`,
    `<rect width="32" height="32" rx="${radius}" fill="${highlight}"/>`,
    `<path${transform} fill="${ink}" d="${mark}"/>`,
    `</svg>`,
    "",
  ].join("\n");
}

const favicon = iconSvg({ radius: 4, scale: 1 });
const fullBleed = iconSvg({ radius: 0, scale: 0.85 });
// The maskable safe zone is a circle of 40% of the icon's width.
const maskable = iconSvg({ radius: 0, scale: 0.7 });

const pngFiles: { file: string; svg: string; size: number }[] = [
  { file: "apple-touch-icon.png", svg: fullBleed, size: 180 },
  { file: "icon-192.png", svg: favicon, size: 192 },
  { file: "icon-512.png", svg: favicon, size: 512 },
  { file: "icon-maskable-512.png", svg: maskable, size: 512 },
];
const icoSizes = [16, 32, 48];

/**
 * Packs PNG images into one `.ico` file, which may hold PNGs since Windows
 * Vista.
 * @param images Square PNGs and their sizes.
 * @returns The `.ico` file's bytes.
 */
function ico(images: { size: number; png: Buffer }[]) {
  const header = Buffer.alloc(6 + 16 * images.length);
  // Type 1 is an icon (2 would be a cursor).
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  for (const [i, { size, png }] of images.entries()) {
    const entry = 6 + 16 * i;
    // Width and height, where 0 means 256; then color planes, bits per pixel.
    header.writeUInt8(size % 256, entry);
    header.writeUInt8(size % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  }
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

// CHROMIUM_PATH picks a Chromium other than Playwright's own download.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});

/**
 * Renders an SVG to a square PNG with a transparent background.
 * @param svg The SVG document.
 * @param size Width and height in pixels.
 * @returns The PNG's bytes.
 */
async function render(svg: string, size: number) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
  });
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  await page.setContent(
    `<style>*{margin:0}</style><img src="${src}" width="${size}" height="${size}" style="display:block">`,
  );
  const png = await page.screenshot({ omitBackground: true });
  await page.close();
  return png;
}

/**
 * Renders the link-preview card in the site's own type (Public Sans, from
 * `public/fonts/`).
 * @returns The PNG's bytes.
 */
async function renderOgImage() {
  const font = readFileSync(
    join(publicDir, "fonts", "public-sans-latin.woff2"),
  );
  // The mark in reverse, black on yellow, so it stands out from the card.
  const reversed = favicon
    .replace(`fill="${highlight}"`, `fill="${ink}"`)
    .replace(`fill="${ink}" d=`, `fill="${highlight}" d=`);
  const icon = `data:image/svg+xml;base64,${Buffer.from(reversed).toString("base64")}`;
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  });
  await page.setContent(`<!doctype html>
<style>
  @font-face {
    font-family: "Public Sans";
    font-weight: 100 900;
    src: url(data:font/woff2;base64,${font.toString("base64")}) format("woff2");
  }
  * { margin: 0; box-sizing: border-box; }
  body {
    width: 1200px; height: 630px; padding: 88px 96px;
    display: flex; flex-direction: column; justify-content: space-between;
    background: ${highlight}; color: ${ink};
    font-family: "Public Sans", sans-serif;
    border-bottom: 24px solid ${ink};
  }
  img { width: 128px; height: 128px; display: block; }
  h1 { font-size: 104px; font-weight: 900; letter-spacing: -0.04em; line-height: 0.95; }
  p { margin-top: 28px; font-size: 40px; font-weight: 700; letter-spacing: -0.01em; }
</style>
<img src="${icon}" alt="">
<div>
  <h1>Open Minutes Project</h1>
  <p>Agendas, minutes and transcripts of public meetings.</p>
</div>`);
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot();
  await page.close();
  return png;
}

try {
  writeFileSync(join(publicDir, "favicon.svg"), favicon);
  writeFileSync(join(publicDir, "og-image.png"), await renderOgImage());
  await Promise.all(
    pngFiles.map(async ({ file, svg, size }) => {
      writeFileSync(join(publicDir, file), await render(svg, size));
    }),
  );
  const images = await Promise.all(
    icoSizes.map(async (size) => ({ size, png: await render(favicon, size) })),
  );
  writeFileSync(join(publicDir, "favicon.ico"), ico(images));
} finally {
  await browser.close();
}
