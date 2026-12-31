import type { FavoritesApi } from "~/utils/favorites";

/**
 * Reads something about the visitor's favorites, and asks only when they're
 * signed in. A page that shows it is theirs alone, so nothing may keep a copy.
 * @param path The API route.
 * @returns The answer; `null` for anyone who can't have favorites.
 */
export function useFavorites<P extends keyof FavoritesApi>(path: P) {
  const cacheControl = useResponseHeader("cache-control");
  // Forwards the browser's cookies when rendering on the server.
  const fetchWithCookies = useRequestFetch();
  const { can, loaded } = useViewer();
  return useAsyncData(path, async (): Promise<FavoritesApi[P] | null> => {
    await loaded;
    if (!can("favorites:manage")) return null;
    cacheControl.value = "private, no-store";
    return (await fetchWithCookies(path)) as FavoritesApi[P];
  });
}
