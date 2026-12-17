import { describe, expect, it } from "vitest";

import {
  afterMeetingStates,
  agendaState,
  agendaStateText,
  type StatedArtifact,
} from "./record-states.ts";

/**
 * A meeting-level artifact with one version.
 * @param type Its type.
 * @param stage The version's minutes stage.
 * @returns The artifact.
 */
function doc(type: string, stage: string | null = null): StatedArtifact {
  return { id: `id-${type}`, type, agendaItemId: null, versions: [{ stage }] };
}

describe("agendaState", () => {
  it("counts extracted items", () => {
    const state = agendaState(3, [doc("agenda")]);
    expect(state).toEqual({ kind: "items", count: 3 });
    expect(agendaStateText(state)).toBe("3 items");
    expect(agendaStateText({ kind: "items", count: 1 })).toBe("1 item");
  });

  it("says an agenda document exists when its items weren't extracted", () => {
    const state = agendaState(0, [doc("video"), doc("agenda")]);
    expect(state).toEqual({
      kind: "unextracted",
      artifactId: "id-agenda",
      type: "agenda",
    });
    expect(agendaStateText(state)).toMatch(
      /agenda document is available, but its items haven't been extracted/u,
    );
  });

  it("falls back to a packet, which holds the agenda", () => {
    const state = agendaState(0, [doc("packet")]);
    expect(state).toMatchObject({ kind: "unextracted", type: "packet" });
    expect(agendaStateText(state)).toMatch(/agenda packet is available/u);
  });

  it("never claims no agenda exists, only that none was found", () => {
    const text = agendaStateText(agendaState(0, [doc("minutes")]));
    expect(text).toBe(
      "No agenda document has been found in the sources we track yet.",
    );
  });

  it("ignores documents attached to agenda items or without versions", () => {
    const attached = { ...doc("agenda"), agendaItemId: "agenda_item_x" };
    const empty = { ...doc("packet"), versions: [] };
    expect(agendaState(0, [attached, empty])).toEqual({ kind: "not_found" });
  });
});

describe("afterMeetingStates", () => {
  it("describes minutes by stage and the recording by kind", () => {
    expect(
      afterMeetingStates([doc("minutes", "draft"), doc("audio")], true),
    ).toEqual([
      {
        label: "Minutes",
        artifactId: "id-minutes",
        text: "Draft, not yet approved",
      },
      { label: "Recording", artifactId: "id-audio", text: "Audio available" },
    ]);
  });

  it("says what wasn't found once the meeting has happened", () => {
    expect(afterMeetingStates([], true).map((s) => s.text)).toEqual([
      "Not found in the sources we track yet",
      "Not found in the sources we track yet",
    ]);
  });

  it("expects nothing of a meeting that hasn't happened", () => {
    expect(afterMeetingStates([], false)).toEqual([]);
    expect(afterMeetingStates([doc("video")], false)).toEqual([
      { label: "Recording", artifactId: "id-video", text: "Video available" },
    ]);
  });
});
