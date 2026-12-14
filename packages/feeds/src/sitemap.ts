/**
 * Sitemaps (sitemaps.org protocol 0.9): the URLs search engines should crawl,
 * and an index pointing at each sitemap.
 */
import { escapeXml } from "./rss.ts";

/** One page in a sitemap. */
export interface SitemapUrl {
  /** Absolute URL. */
  loc: string;
  /** When the page's record last changed, UTC ISO 8601. */
  lastmod?: string;
}

/**
 * Builds a `<urlset>` sitemap.
 * @param urls The pages, at most 50,000.
 * @returns The XML document.
 */
export function buildSitemap(urls: SitemapUrl[]): string {
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls.map((url) => entry("url", url)),
    `</urlset>`,
    "",
  ].join("\n");
}

/**
 * Builds a `<sitemapindex>` that points at sitemaps.
 * @param sitemaps Absolute URLs of each sitemap.
 * @returns The XML document.
 */
export function buildSitemapIndex(sitemaps: SitemapUrl[]): string {
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...sitemaps.map((sitemap) => entry("sitemap", sitemap)),
    `</sitemapindex>`,
    "",
  ].join("\n");
}

/**
 * One `<url>` or `<sitemap>` element.
 * @param tag The element's name.
 * @param url Its location and last change.
 * @returns The element on one line.
 */
function entry(tag: "url" | "sitemap", url: SitemapUrl): string {
  const lastmod = url.lastmod
    ? `<lastmod>${escapeXml(url.lastmod)}</lastmod>`
    : "";
  return `<${tag}><loc>${escapeXml(url.loc)}</loc>${lastmod}</${tag}>`;
}
