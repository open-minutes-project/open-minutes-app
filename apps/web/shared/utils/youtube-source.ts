/**
 * The YouTube page a recording channel's ID names.
 * @param id A channel's ID (`UC…`) or a playlist's (`PL…`).
 * @returns The page's address.
 */
export function youtubeSourceUrl(id: string): string {
  return id.startsWith("PL")
    ? `https://www.youtube.com/playlist?list=${id}`
    : `https://www.youtube.com/channel/${id}`;
}
