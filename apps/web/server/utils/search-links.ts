import type { SearchResult } from "@pma/db";

import { passageHref } from "../../app/utils/transcript-anchors";
/**
 * Where a result opens on its meeting's page.
 * @param result The result.
 * @param meeting The meeting page's path.
 * @param query The words to find in the transcript.
 * @returns The target path, an optional transcript filter and a recording link.
 */
export function resultLinks(
  result: SearchResult,
  meeting: string,
  query: string,
) {
  const { passage } = result;
  if (result.artifactType === "transcript") {
    const transcript = result.id;
    const section = `${meeting}?transcript=${encodeURIComponent(transcript)}#transcript`;
    return {
      path: passage ? passageHref(meeting, transcript, passage.start) : section,
      allMatchesPath: result.excerpt
        ? `${meeting}?${new URLSearchParams({ transcript, find: query })}#transcript`
        : null,
      recordingUrl: passage
        ? recordingHref(passage.youtubeId, passage.start)
        : null,
    };
  }
  const item = result.kind === "agenda_item" ? result.id : result.agendaItemId;
  return {
    path: item ? `${meeting}#${item}` : meeting,
    allMatchesPath: null,
    recordingUrl: null,
  };
}
