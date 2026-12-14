/** Display labels for coded values from the database. */

export const jurisdictionKindLabels: Record<string, string> = {
  state: "State",
  county: "County",
  city: "City or town",
  township: "Township",
  school_district: "School district",
  special_district: "Special district",
  regional: "Regional government",
  tribal: "Tribal nation",
};

export const bodyKindLabels: Record<string, string> = {
  council: "Council",
  board: "Board",
  commission: "Commission",
  committee: "Committee",
  subcommittee: "Subcommittee",
};

export const subjectKindLabels: Record<string, string> = {
  governing_body: "It governs a local government",
  advisory_body: "It advises a local government",
  subcommittee: "It is a subcommittee of a public body",
  acting_body: "Another public body's members meet as it",
  declared: "It chose to follow the law in its own rules",
};

export const artifactTypeLabels: Record<string, string> = {
  agenda: "Agenda",
  packet: "Agenda packet",
  minutes: "Minutes",
  attachment: "Attachment",
  video: "Video",
  audio: "Audio",
  transcript: "Transcript",
};

/** Plural record names, for "show only" filters. */
export const artifactTypePlurals: Record<string, string> = {
  agenda: "Agendas",
  packet: "Agenda packets",
  minutes: "Minutes",
  attachment: "Attachments",
  video: "Videos",
  audio: "Audio",
  transcript: "Transcripts",
};

/**
 * Where a transcript's text came from (ADR 0004). None of them is an official
 * record unless it says so.
 */
export const transcriptOriginLabels: Record<string, string> = {
  official: "Official transcript",
  platform_captions: "Automatic captions",
  machine: "Computer transcript",
};

/**
 * Names the model that made a machine transcript, for people.
 * @param model The model ID, such as `@cf/openai/whisper-large-v3-turbo` or
 *   `mlx-community/cohere-transcribe-2.0-8bit`.
 * @returns Such as "Whisper large v3 turbo" or "Cohere Transcribe 2".
 */
export function transcriptModelLabel(model: string): string {
  const name = model.split("/").at(-1) ?? model;
  if (name.startsWith("cohere-transcribe-2.0-nano")) {
    return "Cohere Transcribe 2 Nano";
  }
  if (name.startsWith("cohere-transcribe-2.0")) return "Cohere Transcribe 2";
  if (name.startsWith("cohere-transcribe")) return "Cohere Transcribe";
  const whisper = /^whisper-(.+?)(?:-asr)?(?:-(?:fp16|\d+bit))?$/u.exec(name);
  if (whisper) return `Whisper ${whisper[1]?.replaceAll("-", " ")}`;
  return name;
}

/**
 * Formats an offset into a recording.
 * @param ms Milliseconds from the start.
 * @returns Such as "1:02:03" or "4:05".
 */
export function formatOffset(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/**
 * Names an artifact by type, saying whether minutes are draft or approved.
 * @param type The artifact type.
 * @param stage The current version's minutes stage, if any.
 * @returns Such as "Agenda" or "Draft minutes".
 */
export function artifactLabel(type: string, stage?: string | null): string {
  if (type === "minutes" && stage === "draft") return "Draft minutes";
  if (type === "minutes" && stage === "approved") return "Approved minutes";
  return artifactTypeLabels[type] ?? type;
}

/**
 * Short file format name for a media type, shown next to document links.
 * @param mediaType Such as `application/pdf`.
 * @returns Such as "PDF", or `undefined` for web pages and unknown types.
 */
export function formatName(mediaType: string | null): string | undefined {
  if (!mediaType) return undefined;
  if (mediaType === "application/pdf") return "PDF";
  if (mediaType.startsWith("audio/")) return "Audio";
  if (mediaType.startsWith("video/")) return "Video";
  return undefined;
}
