/**
 * Which links to show for an artifact version: the publisher's, the saved
 * copy (#21), and, once link-health checks (#31) find the publisher's link
 * broken, the saved copy or an Internet Archive snapshot in its place.
 */

/** The parts of a version the links depend on. */
export interface LinkedVersion {
  id: string;
  sourceUrl: string;
  cached: boolean;
  link: {
    status: "unchecked" | "ok" | "moved" | "broken";
    finalUrl: string | null;
    archiveUrl: string | null;
  } | null;
}

/** The links to show, first the one to follow. */
export interface DocumentLinks {
  /** The link to follow. */
  href: string;
  /** False when `href` is the saved copy on this site. */
  external: boolean;
  /** The saved copy, when it isn't `href`. */
  copyHref: string | null;
  /** Shown when the publisher's link is broken, such as "Link broken". */
  problem: string | null;
  /** An Internet Archive snapshot, when it isn't `href`. */
  archiveHref: string | null;
  /** The publisher's broken link, when `href` is something else. */
  originalHref: string | null;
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
  const copy = version.cached ? `/documents/${version.id}` : null;
  const { link } = version;
  if (link?.status !== "broken") {
    const href =
      link?.status === "moved" && link.finalUrl
        ? link.finalUrl
        : version.sourceUrl;
    return {
      href,
      external: true,
      copyHref: copy,
      problem: null,
      archiveHref: null,
      originalHref: null,
    };
  }
  const href = copy ?? link.archiveUrl ?? version.sourceUrl;
  return {
    href,
    external: href !== copy,
    copyHref: null,
    problem:
      type === "video" || type === "audio" ? "Taken down" : "Link broken",
    archiveHref: href === link.archiveUrl ? null : link.archiveUrl,
    originalHref: href === version.sourceUrl ? null : version.sourceUrl,
  };
}
