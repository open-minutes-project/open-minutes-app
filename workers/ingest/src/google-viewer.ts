/**
 * Google's document viewer (`docs.google.com/gview?url=…`), which some
 * platforms redirect a document's link to (Granicus minutes). The viewer's
 * page isn't the document, so the import reads the file it shows.
 */

/**
 * The file a Google viewer page shows.
 * @param pageUrl Where a response came from, after redirects.
 * @returns The file's address, or undefined when it isn't a viewer page.
 */
export function viewedFile(pageUrl: string): string | undefined {
  if (!URL.canParse(pageUrl)) return undefined;
  const { hostname, pathname, searchParams } = new URL(pageUrl);
  if (
    hostname !== "docs.google.com" ||
    !/^\/(?:gview|viewer|viewerng\/viewer)$/u.test(pathname)
  ) {
    return undefined;
  }
  const file = searchParams.get("url") ?? "";
  return /^https?:\/\//iu.test(file) && URL.canParse(file) ? file : undefined;
}
