/**
 * Which links to show for an artifact version: the publisher's and the
 * Internet Archive's copy. The site keeps no copies of its own. Once
 * link-health checks find the publisher's link broken, the archive copy takes
 * its place. A link that redirects is still followed from the publisher's own
 * address: where it ends up may be temporary.
 */

import { formatName, recordLinkKind, type RecordLinkKind } from "./labels";

/** The parts of a version the links depend on. */
export interface LinkedVersion {
  sourceUrl: string;
  mediaType: string | null;
  link: {
    status: "unchecked" | "ok" | "moved" | "broken";
    archiveUrl: string | null;
  } | null;
}

/** The links to show, first the one to follow. */
export interface DocumentLinks {
  kind: RecordLinkKind;
  format: string | undefined;
  /** The link to follow. */
  href: string;
  /** Shown when the publisher's link is broken, such as "Link broken". */
  problem: string | null;
  /** The Internet Archive's copy, when it isn't `href`. */
  archiveHref: string | null;
  /** The publisher's broken link, when `href` is something else. */
  originalHref: string | null;
}

/**
 * The site a link goes to.
 * @param href The link.
 * @returns Its host name without `www.`, or null when it has none.
 */
export function linkSite(href: string): string | null {
  try {
    return new URL(href).hostname.replace(/^www\./u, "") || null;
  } catch {
    return null;
  }
}

/**
 * The one site that all of a list's documents are on, so the list can name it
 * once instead of beside each link.
 * @param links The links to follow.
 * @returns The site, or null for a single link or for several sites.
 */
export function sharedSite(links: readonly string[]): string | null {
  if (links.length < 2) return null;
  const sites = new Set(links.map((href) => linkSite(href)));
  return sites.size === 1 ? [...sites][0]! : null;
}

/**
 * Works out a version's links.
 * @param type The artifact's type; recordings are "taken down", not broken.
 * @param version The version.
 * @returns The links.
 */
export function documentLinks(
  type: string,
  version: LinkedVersion,
): DocumentLinks {
  const { link, mediaType, sourceUrl } = version;
  const record = {
    kind: recordLinkKind(type, mediaType, sourceUrl),
    format: formatName(mediaType),
  };
  const archive = link?.archiveUrl ?? null;
  if (link?.status !== "broken") {
    return {
      ...record,
      href: sourceUrl,
      problem: null,
      archiveHref: archive,
      originalHref: null,
    };
  }
  const href = archive ?? sourceUrl;
  return {
    ...record,
    href,
    problem:
      type === "video" || type === "audio" ? "Taken down" : "Link broken",
    archiveHref: null,
    originalHref: href === sourceUrl ? null : sourceUrl,
  };
}
