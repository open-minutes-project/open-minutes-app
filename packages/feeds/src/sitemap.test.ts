import { XMLParser } from "fast-xml-parser";
import { describe, expect, test } from "vitest";

import { buildSitemap, buildSitemapIndex } from "./sitemap.ts";

const parser = new XMLParser({
  isArray: (name) => ["url", "sitemap"].includes(name),
});

describe("buildSitemap", () => {
  test("lists each URL, escaped, with its last change", () => {
    const xml = buildSitemap([
      { loc: "https://example.org/", lastmod: "2026-12-01T00:00:00.000Z" },
      { loc: "https://example.org/search?q=a&b" },
    ]);
    expect(xml).toContain("q=a&amp;b");
    expect(parser.parse(xml).urlset.url).toEqual([
      { loc: "https://example.org/", lastmod: "2026-12-01T00:00:00.000Z" },
      { loc: "https://example.org/search?q=a&b" },
    ]);
  });
});

describe("buildSitemapIndex", () => {
  test("points at each sitemap", () => {
    const xml = buildSitemapIndex([
      { loc: "https://example.org/sitemaps/directory.xml" },
      { loc: "https://example.org/sitemaps/meetings-1.xml" },
    ]);
    expect(parser.parse(xml).sitemapindex.sitemap).toEqual([
      { loc: "https://example.org/sitemaps/directory.xml" },
      { loc: "https://example.org/sitemaps/meetings-1.xml" },
    ]);
  });
});
