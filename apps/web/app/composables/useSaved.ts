import type { Moment, SavedInMeeting } from "@pma/db";

/** What became of a change, or `failed` when it couldn't be sent. */
export type SaveResult = "done" | "full" | "limit" | "missing" | "failed";

/** Why something wasn't saved, for the page to say. */
export const saveProblems: Record<Exclude<SaveResult, "done">, string> = {
  full: "Your saved list is full. Remove something from it to make room.",
  limit: "Too many changes at once. Wait an hour and try again.",
  missing:
    "This has changed since you opened the page. Reload it and try again.",
  failed: "That didn't work. Try again.",
};

/**
 * Saves or removes a meeting, or a moment in it.
 * @param meetingId The meeting.
 * @param add Whether to save it.
 * @param moment The moment; leave it out for the meeting itself.
 * @returns What became of it.
 */
async function sendChange(
  meetingId: string,
  add: boolean,
  moment?: Moment,
): Promise<SaveResult> {
  const about = moment && {
    transcript: moment.artifactId,
    start: moment.start,
  };
  try {
    const { outcome } = await $fetch("/api/saved", {
      method: "POST",
      body: { meeting: meetingId, saved: add ? "1" : "0", ...about },
    });
    return outcome;
  } catch {
    return "failed";
  }
}

/**
 * What the visitor saved from one meeting, asked for only when they're signed
 * in. A page that shows it is theirs alone, so nothing may keep a copy.
 * Components sharing a meeting share one answer.
 * @param meetingId The meeting, if there is one to save from.
 * @returns `saved`, null for anyone who can't save; `isSaved` for a moment;
 *   and `change`, which saves or removes something in place.
 */
export function useSaved(meetingId: string | undefined) {
  const cacheControl = useResponseHeader("cache-control");
  // Forwards the browser's cookies when rendering on the server.
  const fetchWithCookies = useRequestFetch();
  const { can, loaded } = useViewer();
  const { data: saved, refresh } = useAsyncData(
    `saved-${meetingId}`,
    async (): Promise<SavedInMeeting | null> => {
      await loaded;
      if (!meetingId || !can("saved:manage")) return null;
      cacheControl.value = "private, no-store";
      return (await fetchWithCookies(
        `/api/saved/meetings/${meetingId}`,
      )) as SavedInMeeting;
    },
  );

  const moments = computed(
    () =>
      new Set(saved.value?.moments.map((m) => `${m.artifactId}-${m.start}`)),
  );

  return {
    saved,
    isSaved: (artifactId: string, start: number | null) =>
      start !== null && moments.value.has(`${artifactId}-${start}`),
    change: async (add: boolean, moment?: Moment): Promise<SaveResult> => {
      const result = await sendChange(meetingId ?? "", add, moment);
      if (result === "done") await refresh();
      return result;
    },
  };
}
