/**
 * Draws the site's icons and link-preview image from the header's mark, three
 * dark lines on the highlighter yellow, and writes them to `apps/web/public/`:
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
 *   `app.vue`): the mark and name, the home page's headline, and its town.
 *
 * Colors come from `main.css`, the mark from `SiteHeader.vue` and the town from
 * `CivicIllustration.vue`, so run this again after changing any of them. The
 * image's type sizes, layout and words are set here.
 *
 * The yellow tile reads on light and dark tab bars alike, so the icon needs no
 * dark variant. PNGs are rendered by Playwright's Chromium (`pnpm exec
 * playwright install chromium`, or set `CHROMIUM_PATH`).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { chromium } from "@playwright/test";

const publicDir = join(import.meta.dirname, "..", "apps", "web", "public");

const appDir = join(import.meta.dirname, "..", "apps", "web", "app");

/**
 * Reads one part of an app source file.
 * @param file Its path under `apps/web/app/`.
 * @param pattern What to find, with the wanted part as its first group.
 * @returns That part.
 */
function readPart(file: string, pattern: RegExp): string {
  const part = pattern.exec(readFileSync(join(appDir, file), "utf8"))?.[1];
  if (!part) throw new Error(`${file} has nothing matching ${pattern}`);
  return part;
}

/**
 * Reads a color token's light value.
 * @param name The token, without its leading dashes.
 * @returns The hex color.
 */
function color(name: string): string {
  return readPart(
    "assets/css/main.css",
    new RegExp(`--${name}:\\s*(?:light-dark\\(\\s*)?(#[0-9a-f]{6})`, "u"),
  );
}

const highlight = color("color-highlight");
const onHighlight = color("color-on-highlight");

/** The header mark's three lines, on its 24-unit grid. */
const mark = readPart(
  "components/SiteHeader.vue",
  /d="([^"]+)"\s+class="site-header__mark-lines"/u,
);

/**
 * Builds one icon's SVG.
 * @param options How to draw it.
 * @param options.radius Corner radius of the tile, in grid units.
 * @param options.scale Size of the lines relative to the header's.
 * @returns The SVG document.
 */
function iconSvg({ radius, scale }: { radius: number; scale: number }) {
  const offset = 12 * (1 - scale);
  const transform =
    scale === 1
      ? ""
      : ` transform="translate(${offset} ${offset}) scale(${scale})"`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">`,
    `<rect width="24" height="24" rx="${radius}" fill="${highlight}"/>`,
    `<path${transform} fill="none" stroke="${onHighlight}" stroke-width="2" stroke-linecap="round" d="${mark}"/>`,
    `</svg>`,
    "",
  ].join("\n");
}

/** As the header draws it. */
const headerMark = iconSvg({ radius: 5, scale: 1 });
// Icons draw the lines larger, so they still read at 16 px.
const favicon = iconSvg({ radius: 5, scale: 1.3 });
const fullBleed = iconSvg({ radius: 0, scale: 1.3 });
// The maskable safe zone is a circle of 40% of the icon's width.
const maskable = iconSvg({ radius: 0, scale: 1.15 });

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
 * Builds the link-preview card in the site's own type (Public Sans, from
 * `public/fonts/`).
 * @returns The page's HTML.
 */
function ogImageHtml(): string {
  const font = readFileSync(
    join(publicDir, "fonts", "public-sans-latin.woff2"),
  );
  const town = readPart(
    "components/CivicIllustration.vue",
    /<template>\s*(<svg[\s\S]+<\/svg>)/u,
  );
  return `<!doctype html>
<style>
  @font-face {
    font-family: "Public Sans";
    font-weight: 100 900;
    src: url(data:font/woff2;base64,${font.toString("base64")}) format("woff2");
  }
  :root {
    --color-highlight: ${highlight};
    --color-canvas: ${color("color-canvas")};
  }
  * { margin: 0; box-sizing: border-box; }
  body {
    position: relative; width: 1200px; height: 630px;
    background: var(--color-canvas); color: ${color("color-ink")};
    font-family: "Public Sans", sans-serif;
  }
  .name {
    position: absolute; top: 72px; left: 80px;
    display: flex; gap: 22px; align-items: center;
    font-size: 42px; font-weight: 600; letter-spacing: -0.01em;
  }
  .name svg { width: 64px; height: 64px; }
  h1 {
    position: absolute; top: 212px; left: 80px; width: 560px;
    font-size: 100px; font-weight: 650; letter-spacing: -0.045em; line-height: 1.04;
  }
  p {
    position: absolute; bottom: 72px; left: 80px; width: 600px;
    color: ${color("color-ink-muted")}; font-size: 32px; line-height: 1.35;
  }
  .town { position: absolute; right: 56px; bottom: 64px; width: 510px; }
</style>
<div class="name">${headerMark}Open Minutes Project</div>
<h1>What did they decide?</h1>
<p>Agendas, minutes, recordings and transcripts of public meetings.</p>
${town}`;
}

/**
 * Renders the link-preview card.
 * @returns The PNG's bytes.
 */
async function renderOgImage() {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  });
  await page.setContent(ogImageHtml());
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
