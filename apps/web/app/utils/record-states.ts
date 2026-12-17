/**
 * What a meeting's records say about what's available, in words that stay
 * true to the data: a record missing from the database means only that the
 * tracked sources haven't given us one, never that the body didn't publish
 * it.
 */

/** The parts of an artifact these helpers need. */
export interface StatedArtifact {
  id: string;
  type: string;
  agendaItemId: string | null;
  versions: { stage: string | null }[];
}

/** What's known about a meeting's agenda. */
export type AgendaState =
  /** Structured items are on the page. */
  | { kind: "items"; count: number }
  /** An agenda or packet document is linked, but its items weren't read. */
  | { kind: "unextracted"; artifactId: string; type: "agenda" | "packet" }
  /** No agenda document was found among the tracked sources. */
  | { kind: "not_found" };

/**
 * The meeting's current, meeting-level document of a type, if any.
 * @param artifacts The meeting's artifacts.
 * @param type Such as `agenda`.
 * @returns The first one with a version.
 */
function documentOf(
  artifacts: readonly StatedArtifact[],
  type: string,
): StatedArtifact | undefined {
  return artifacts.find(
    (a) => a.type === type && !a.agendaItemId && a.versions.length > 0,
  );
}

/**
 * Works out the agenda's state. An agenda document is preferred; a packet,
 * which usually opens with the agenda, stands in for one.
 * @param itemCount How many agenda items were extracted.
 * @param artifacts The meeting's artifacts.
 * @returns The state.
 */
export function agendaState(
  itemCount: number,
  artifacts: readonly StatedArtifact[],
): AgendaState {
  if (itemCount > 0) return { kind: "items", count: itemCount };
  for (const type of ["agenda", "packet"] as const) {
    const doc = documentOf(artifacts, type);
    if (doc) return { kind: "unextracted", artifactId: doc.id, type };
  }
  return { kind: "not_found" };
}

/**
 * One sentence on the agenda's state, for the overview and the agenda
 * section.
 * @param state The agenda's state.
 * @returns Such as "The agenda document is available, but its items haven't
 *   been extracted yet."
 */
export function agendaStateText(state: AgendaState): string {
  switch (state.kind) {
    case "items": {
      return state.count === 1 ? "1 item" : `${state.count} items`;
    }
    case "unextracted": {
      return state.type === "agenda"
        ? "The agenda document is available, but its items haven't been extracted yet."
        : "The agenda packet is available, but its agenda items haven't been extracted yet.";
    }
    case "not_found": {
      return "No agenda document has been found in the sources we track yet.";
    }
  }
}

/** A meeting-level record type the overview reports on. */
export interface RecordState {
  /** Such as "Minutes". */
  label: string;
  /** The artifact to link, when there is one. */
  artifactId: string | null;
  /** Such as "Approved" or "Not found in the sources we track yet". */
  text: string;
}

const NOT_FOUND = "Not found in the sources we track yet";

/**
 * The minutes and recording states. Both are only expected once a meeting
 * has happened, so an upcoming or cancelled meeting doesn't list them as
 * missing.
 * @param artifacts The meeting's artifacts.
 * @param expected Whether the meeting has been held (or its time has passed).
 * @returns One state per record type that's present or expected.
 */
export function afterMeetingStates(
  artifacts: readonly StatedArtifact[],
  expected: boolean,
): RecordState[] {
  const out: RecordState[] = [];
  const minutes = documentOf(artifacts, "minutes");
  if (minutes) {
    const stage = minutes.versions[0]?.stage;
    out.push({
      label: "Minutes",
      artifactId: minutes.id,
      text:
        stage === "approved"
          ? "Approved"
          : stage === "draft"
            ? "Draft, not yet approved"
            : "Available",
    });
  } else if (expected) {
    out.push({ label: "Minutes", artifactId: null, text: NOT_FOUND });
  }
  const recording =
    documentOf(artifacts, "video") ?? documentOf(artifacts, "audio");
  if (recording) {
    out.push({
      label: "Recording",
      artifactId: recording.id,
      text: recording.type === "video" ? "Video available" : "Audio available",
    });
  } else if (expected) {
    out.push({ label: "Recording", artifactId: null, text: NOT_FOUND });
  }
  return out;
}
