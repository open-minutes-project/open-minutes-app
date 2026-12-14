// cspell:ignore msword officedocument openxmlformats presentationml spreadsheetml wordprocessingml

/** Display labels for coded values from the database. */

/** How a record link's target is represented visually. */
export type RecordLinkKind = "pdf" | "document" | "video" | "audio" | "link";

const documentArtifactTypes = new Set([
  "agenda",
  "packet",
  "minutes",
  "attachment",
  "transcript",
]);

const documentMediaTypes = new Set([
  "application/msword",
  "application/rtf",
  "application/vnd.ms-excel",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/csv",
  "text/plain",
]);

const extensionKinds = new Map<string, Exclude<RecordLinkKind, "link">>([
  ["aac", "audio"],
  ["aif", "audio"],
  ["aiff", "audio"],
  ["avi", "video"],
  ["csv", "document"],
  ["doc", "document"],
  ["docx", "document"],
  ["flac", "audio"],
  ["m4a", "audio"],
  ["m4v", "video"],
  ["mkv", "video"],
  ["mov", "video"],
  ["mp3", "audio"],
  ["mp4", "video"],
  ["mpeg", "video"],
  ["mpg", "video"],
  ["oga", "audio"],
  ["ogg", "audio"],
  ["ogv", "video"],
  ["odp", "document"],
  ["ods", "document"],
  ["odt", "document"],
  ["opus", "audio"],
  ["pdf", "pdf"],
  ["ppt", "document"],
  ["pptx", "document"],
  ["rtf", "document"],
  ["txt", "document"],
  ["wav", "audio"],
  ["webm", "video"],
  ["wma", "audio"],
  ["wmv", "video"],
  ["xls", "document"],
  ["xlsx", "document"],
]);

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
 * Strips MIME parameters and normalizes a media type for comparisons.
 * @param mediaType Such as `audio/mpeg; codecs=mp3`.
 * @returns The lowercase type/subtype, or `null` when missing.
 */
function mediaTypeEssence(mediaType: string | null | undefined): string | null {
  if (!mediaType) return null;
  const essence = mediaType.split(";")[0]?.trim().toLowerCase();
  return essence || null;
}

/**
 * Classifies a stored media type into a record-link kind.
 * @param mediaType Such as `application/pdf` or `video/mp4; codecs=avc1`.
 * @returns The kind, or `null` when the media type doesn't identify one.
 */
function mediaTypeKind(
  mediaType: string | null | undefined,
): RecordLinkKind | null {
  const essence = mediaTypeEssence(mediaType);
  if (!essence) return null;
  if (essence === "application/pdf") return "pdf";
  if (essence.startsWith("audio/")) return "audio";
  if (essence.startsWith("video/")) return "video";
  if (documentMediaTypes.has(essence)) return "document";
  return null;
}

/**
 * Reads a file extension from a URL's path, ignoring query and fragment.
 * @param url The URL to inspect.
 * @returns The lowercase extension, or `null`.
 */
function pathExtension(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const { pathname } = new URL(url);
    const filename = pathname.slice(pathname.lastIndexOf("/") + 1);
    const dot = filename.lastIndexOf(".");
    return dot > 0 && dot < filename.length - 1
      ? filename.slice(dot + 1).toLowerCase()
      : null;
  } catch {
    return null;
  }
}

/**
 * Classifies a record's artifact type when it isn't audio or video.
 * @param artifactType Such as `agenda` or `attachment`.
 * @returns `document`, `audio`, `video`, or `null`.
 */
function artifactKind(
  artifactType: string | null | undefined,
): RecordLinkKind | null {
  const type = artifactType?.trim().toLowerCase();
  if (type === "audio" || type === "video") return type;
  if (type && documentArtifactTypes.has(type)) return "document";
  return null;
}

/**
 * Short file format name for a media type, shown next to document links.
 * @param mediaType Such as `application/pdf`.
 * @returns Such as "PDF", or `undefined` for web pages and unknown types.
 */
export function formatName(mediaType: string | null): string | undefined {
  switch (mediaTypeKind(mediaType)) {
    case "pdf":
      return "PDF";
    case "audio":
      return "Audio";
    case "video":
      return "Video";
    default:
      return undefined;
  }
}

/**
 * Picks the icon kind for a public record link.
 *
 * Audio and video artifact types win because the record's purpose is clearer
 * than its transport; otherwise stored media types win, then a URL extension
 * when no media type is stored, then a document-like artifact type. Anything
 * uncertain stays a generic link.
 * @param artifactType The artifact's type, if the link has one.
 * @param mediaType The version's stored media type, if any.
 * @param url The link's URL.
 * @returns The kind of target to represent.
 */
export function recordLinkKind(
  artifactType: string | null | undefined,
  mediaType: string | null | undefined,
  url: string | null | undefined,
): RecordLinkKind {
  const kindFromArtifact = artifactKind(artifactType);
  if (kindFromArtifact === "audio" || kindFromArtifact === "video") {
    return kindFromArtifact;
  }

  const kindFromMediaType = mediaTypeKind(mediaType);
  if (kindFromMediaType) return kindFromMediaType;

  if (!mediaTypeEssence(mediaType)) {
    const extension = pathExtension(url);
    const kindFromExtension = extension ? extensionKinds.get(extension) : null;
    if (kindFromExtension) return kindFromExtension;
  }

  return kindFromArtifact ?? "link";
}
