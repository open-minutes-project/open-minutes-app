/** Where the browser keeps when "What's new" was last opened. */
const storageKey = "whats-new-visit";

/**
 * Marks what was found since this browser's last visit to "What's new". The
 * time stays in the browser, so the site never records when someone reads.
 * @param asOf When the page's news was read, UTC ISO 8601.
 * @returns Whether something found at a time is new. Nothing is, until the
 *   page has started in the browser.
 */
export function useLastVisit(asOf: string): (foundAt: string) => boolean {
  const since = ref<string | null>(null);
  onMounted(() => {
    try {
      const visit = nextVisit(localStorage.getItem(storageKey), asOf);
      localStorage.setItem(storageKey, JSON.stringify(visit));
      since.value = visit.since;
    } catch {
      // Storage is turned off, so there's no last visit to compare with.
    }
  });
  return (foundAt) => since.value !== null && foundAt > since.value;
}
