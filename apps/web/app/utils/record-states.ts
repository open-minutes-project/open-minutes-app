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
 * One sentence on the agenda's state, for the agenda section.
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

/** A meeting-level record type that's present or expected. */
export interface RecordState {
  /** Such as "Minutes". */
  label: string;
  /** The artifact to link, when there is one. */
  artifactId: string | null;
}

const NOT_FOUND = "not found in the sources we track yet";

/**
 * One sentence naming every record that's expected but wasn't found.
 * @param states From `afterMeetingStates`.
 * @returns Such as "Minutes and recording not found in the sources we track
 *   yet", or null when nothing expected is missing.
 */
export function missingRecordsText(
  states: readonly RecordState[],
): string | null {
  const missing = states
    .filter((s) => s.artifactId === null)
    .map((s, i) => (i === 0 ? s.label : s.label.toLowerCase()));
  if (missing.length === 0) return null;
  const last = missing.pop()!;
  const names = missing.length > 0 ? `${missing.join(", ")} and ${last}` : last;
  return `${names} ${NOT_FOUND}`;
}

/**
 * The meeting's agenda document, or the packet that stands in for one.
 * @param artifacts The meeting's artifacts.
 * @returns The document's ID, or null when there's none.
 */
export function agendaDocument(
  artifacts: readonly StatedArtifact[],
): string | null {
  const state = agendaState(0, artifacts);
  return state.kind === "unextracted" ? state.artifactId : null;
}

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
  if (minutes || expected) {
    out.push({ label: "Minutes", artifactId: minutes?.id ?? null });
  }
  const recording =
    documentOf(artifacts, "video") ?? documentOf(artifacts, "audio");
  if (recording || expected) {
    out.push({ label: "Recording", artifactId: recording?.id ?? null });
  }
  return out;
}

/**
 * What a meeting's page says is missing.
 * @param artifacts The meeting's artifacts.
 * @param expected Whether minutes and a recording are expected by now.
 * @param agendaExpected Whether an agenda is: not once a meeting is called off.
 * @returns One sentence, or null when nothing expected is missing.
 */
export function missingMeetingRecords(
  artifacts: readonly StatedArtifact[],
  expected: boolean,
  agendaExpected: boolean,
): string | null {
  const agenda = {
    label: "Agenda",
    artifactId:
      agendaDocument(artifacts) ??
      artifacts.find((a) => a.agendaItemId)?.id ??
      null,
  };
  const after = afterMeetingStates(artifacts, expected);
  return missingRecordsText(agendaExpected ? [agenda, ...after] : after);
}
