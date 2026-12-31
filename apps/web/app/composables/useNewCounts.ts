/** How many records a saved search found this week. */
export interface NewCount {
  count: number;
  /** Whether counting stopped before the end. */
  more: boolean;
}

/** How many searches are counted at once. */
const atOnce = 3;

/**
 * Counts what each saved search found this week, a few at a time, once the
 * page is showing. A slow or failed count holds up nothing else.
 * @param ids The saved searches.
 * @returns The counts that have arrived, by ID.
 */
export function useNewCounts(ids: () => string[]) {
  const counts = ref<Partial<Record<string, NewCount>>>({});
  onMounted(() => {
    const waiting = [...ids()];
    const work = async (): Promise<void> => {
      const id = waiting.shift();
      if (id === undefined) return;
      try {
        counts.value[id] = await $fetch<NewCount>(`/api/searches/${id}/new`);
      } catch {
        // Its row keeps a plain link to the new records.
      }
      await work();
    };
    for (let i = 0; i < atOnce; i++) void work();
  });
  return counts;
}
