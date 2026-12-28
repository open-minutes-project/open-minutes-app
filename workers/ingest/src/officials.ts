// cspell:ignore Councill Councilmember
/**
 * Reads the officials and staff a meeting's agenda or minutes name with a
 * title, such as "Commissioner Paul Savas" or "Ben Bryant (City Manager)".
 * Nobody without an official title is returned, so members of the public who
 * are only named are left out (ADR 0021).
 */

/** Someone a document names with an official title. */
export interface Official {
  /** Their full name, or only the surname when that's all it gives. */
  name: string;
  title: string;
  /** Whether it says they ran the meeting. */
  presided: boolean;
}

const WORD = String.raw`\p{Lu}\p{Ll}[\p{L}'’]*(?:-\p{Lu}[\p{L}'’]*)?`;
const SURNAME = String.raw`(?:(?:Mc|Mac|De|Di|Van|Von|La|Le|O['’])\s?)?\p{Lu}[\p{L}'’]+(?:-\p{Lu}[\p{L}'’]*)?`;
/** Elected and appointed seats. */
const SEAT = String.raw`(?:(?:Council |Board )?(?:Vice[- ]?Chair(?:man|woman|person)?|Vice[- ]President|Chair(?:man|woman|person)?|President)|Commissioner|Council(?:l?or|man|woman|person|[- ]?[Mm]ember)|Board [Mm]ember|Mayor(?: Pro Tem(?:pore)?)?|Vice Mayor|Alder(?:man|woman|person)|Select(?:man|woman|person)|Supervisor|Trustee|Director)`;
/** Staff jobs that name a person with authority or duty at a meeting. */
const JOB = String.raw`(?:Administrator|Manager|Superintendent|Attorney|Counsel|Clerk|Recorder|Secretary|Treasurer|Auditor|Assessor|Sheriff|Chief|Director|Engineer|Planner|Officer|Coordinator|Supervisor)`;

/** "Commissioner Paul Savas", and "Mayor Ellis" when only that is given. */
const titleFirst = new RegExp(
  String.raw`(?<![\p{L}-])(${SEAT}|(?:(?:County|City|Town|Deputy|Assistant|Police|Fire) )*${JOB})[ \t]+((?:${WORD}|\p{Lu}\.)(?:[ \t]+(?:${WORD}|${SURNAME}|\p{Lu}\.)){0,3})(?![\p{L}-])`,
  "gu",
);
/** "Councilors Haddad, Bell and Reyes". */
const titled = new RegExp(
  String.raw`(?<![\p{L}-])(Commissioner|Councill?or|Council [Mm]ember|Councilmember|Director|Trustee|Supervisor|Board [Mm]ember|Alderman)s:?\s+((?:${WORD}(?:\s+${WORD})?(?:,\s+(?:and\s+)?|\s+and\s+)){1,12}${WORD}(?:[ \t]+${WORD})?)`,
  "gu",
);
/** "Ben Bryant (City Manager)", "Ana Bell - Chair", "Shay James, Superintendent". */
const titleLast = new RegExp(
  String.raw`(?<![\p{L}-])(${WORD}(?:[ \t]+(?:${WORD}|\p{Lu}\.)){0,1}[ \t]+${SURNAME})(?:[ \t]*\(|[ \t]+[-–—][ \t]+|,[ \t]+)((?:(?:${WORD}|&|of)[ \t]+){0,4}(?:${SEAT}|${JOB}))(?![\p{L}-])`,
  "gu",
);

/** Who the minutes say ran the meeting. */
const ranMeeting = new RegExp(
  String.raw`(?<![\p{L}-])${SEAT}\s+((?:${WORD}\s+){0,2}${WORD})\s+(?:presided|called\s+(?:the|this)\b[^.]{0,60}\bto\s+order|convened\s+open)`,
  "gu",
);

/** Words that are capitalized near names but aren't part of one. */
const NOT_NAMES =
  /^(?:Absent|Agenda|Also|And|Approved?|Aye|Board|Business|Chair|City|Commission(?:er)?s?|Committee|Communications?|Council(?:l?ors?)?|County|Deputy|Discussion|Evaluation|Excused|For|Items?|Jr|Late|Meeting|Minutes|Motion|Moved|Nay|No|Office|Others?|Present|Public|Reports?|Roll|Seconded|Staff|State|Swearing|The|To|Update|Updates|Virtual|Vote|Votes|Was|Yea|Yes|Zoom)$/u;

/** Someone from an outside group, who is there as a member of the public. */
const OUTSIDE =
  /\bExecutive Director\b|\b(?:Alliance|Association|Chamber|Church|Club|Coalition|Company|Corporation|Foundation|Inc|LLC|Neighborhood|Nonprofit|Society|Union)\b/u;

/** How much after a title may say which group it's from. */
const GROUP_LENGTH = 60;

/** A title at the start of a name, as in "Council President Mayor Ellis". */
const leadingTitle = new RegExp(
  String.raw`^(?:(?:${SEAT}|${JOB})s?[ \t]+)+`,
  "u",
);

/**
 * Trims a run of capitalized words to a name.
 * @param words The words after or before a title.
 * @returns The name, or an empty string if it isn't one.
 */
function cleanName(words: string): string {
  const out: string[] = [];
  for (const word of words.trim().replace(leadingTitle, "").split(/\s+/u)) {
    if (NOT_NAMES.test(word)) break;
    out.push(word.replace(/['’]s$/u, ""));
  }
  if (out.every((w) => w.length <= 2)) return "";
  return out.join(" ");
}

/**
 * Whether a name is only part of another, or runs on past one ("Schrader
 * Discussed").
 * @param name The name.
 * @param full Another name.
 * @returns True when the other is the one to keep.
 */
function isPartOf(name: string, full: string): boolean {
  if (name === full || !full.includes(" ")) return false;
  return (
    full.endsWith(` ${name}`) ||
    full.startsWith(`${name} `) ||
    full.endsWith(` ${name.split(" ")[0]!}`)
  );
}

/**
 * Lists the officials and staff a document names with a title.
 * @param text The document's text, with its line breaks.
 * @returns Each person once, with the first title given; part of a name
 *   is left out when the full name is there too.
 */
export function officialsIn(text: string): Official[] {
  const found = new Map<string, Official>();
  const add = (words: string, title: string) => {
    const name = cleanName(words);
    const key = name.toLowerCase();
    if (!name || found.has(key)) return;
    found.set(key, {
      name,
      title: title.replaceAll(/\s+/gu, " ").trim(),
      presided: false,
    });
  };
  for (const m of text.matchAll(titleFirst)) {
    if (!text.slice(Math.max(0, m.index - 10), m.index).endsWith("Executive "))
      add(m[2]!, m[1]!);
  }
  for (const m of text.matchAll(titled)) {
    for (const name of m[2]!.split(/,\s*(?:and\s+)?|\s+and\s+/u)) {
      add(name, m[1]!);
    }
  }
  for (const m of text.matchAll(titleLast)) {
    if (m[1]!.split(/\s+/u).some((w) => NOT_NAMES.test(w))) continue;
    const end = m.index + m[0].length;
    const [group] = text.slice(end, end + GROUP_LENGTH).split(/[\n;]/u);
    if (OUTSIDE.test(`${m[2]!}${group!}`)) continue;
    add(m[1]!, m[2]!);
  }
  const all = [...found.values()];
  const kept = all.filter(
    (o) => !all.some((full) => isPartOf(o.name, full.name)),
  );
  // "Councilor Haddad presided", or "Chair Ana Bell convened".
  for (const m of text.matchAll(ranMeeting)) {
    const said = m[1]!.replaceAll(/\s+/gu, " ");
    const who = kept.filter(
      (o) => said.endsWith(o.name) || isPartOf(said, o.name),
    );
    if (who.length === 1) who[0]!.presided = true;
  }
  return kept;
}
