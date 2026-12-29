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
  /\bExecutive Director\b|\b(?:Alliance|Association|Chamber|Church|Club|Coalition|Company|Corporation|Federation|Foundation|Inc|Institute|LLC|Neighborhood|Nonprofit|Organization|Partnership|Society|Union)\b/u;

/** How much around a title may say which group it's from. */
const GROUP_LENGTH = 60;

/** A run of capitalized words, as in "Hilltop Education Foundation (HEF) Board". */
const GROUP = String.raw`(?:(?:\p{Lu}[\p{L}'’.-]*|\(\p{Lu}+\)|&|of|and|for|the)\s+)`;
const groupBefore = new RegExp(String.raw`(?<![\p{L}-])${GROUP}+$`, "u");
const groupAfter = new RegExp(
  String.raw`^(?:,|[ \t]*\(|\s+(?:of|from|with)\s)\s*${GROUP}*\p{Lu}[\p{L}'’]*`,
  "u",
);

/** A president whose group is given by its initials, as in "BEA President". */
const plainPresident = /^(?:Vice[- ])?President$/u;
const INITIALS = /(?<![\p{L}-])\p{Lu}{2,}(?![\p{L}-])/u;

/** Seats only a government has, so words before one aren't its group. */
const publicSeat =
  /^(?:Alder|Commissioner|Council|Mayor|Select|Superintendent|Vice Mayor)/u;

/** What follows a commenter's name: ", Milwaukie, spoke about safety". */
const spokeFrom = new RegExp(
  String.raw`^,\s+${WORD}(?:\s+${WORD}){0,2},\s+(?:spoke|testified|commented)\b`,
  "u",
);
const spoke =
  /^[^.;\n]{0,60}\b(?:addressed|asked|commented|expressed|read|shared|spoke|testified|urged)\b/u;
const commentsHeading =
  /\b(?:Audience|Citizen|Community|Public) (?:Comments?|Communications?|Input|Testimony)\b/iu;

/** How far back the heading of a list of comments may be. */
const COMMENTS_LENGTH = 2000;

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
 * Whether a title before a name is from an outside group, as in "Hilltop
 * Education Foundation Chair Ana Bell" or "President Ana Bell of the Harbor
 * Alliance".
 * @param text The document.
 * @param title The title.
 * @param start Where the title starts.
 * @param end Where the name ends.
 * @returns True when they aren't there as an official.
 */
function isOutsider(
  text: string,
  title: string,
  start: number,
  end: number,
): boolean {
  const before = text.slice(Math.max(0, start - GROUP_LENGTH), start);
  const after = text.slice(end, end + GROUP_LENGTH);
  return (
    before.endsWith("Executive ") ||
    (!publicSeat.test(title) &&
      OUTSIDE.test(groupBefore.exec(before)?.[0] ?? "")) ||
    (plainPresident.test(title) &&
      /(?<![\p{L}-])\p{Lu}{2,}\s+$/u.test(before)) ||
    OUTSIDE.test(groupAfter.exec(after)?.[0] ?? "")
  );
}

/**
 * Whether a title after a name is from an outside group, as in "Ana Bell,
 * Chair of the Hilltop Neighborhood Association".
 * @param text The document.
 * @param title The title.
 * @param end Where the title ends.
 * @returns True when they aren't there as an official.
 */
function leadsGroup(text: string, title: string, end: number): boolean {
  // "President of the" may break before the group's name.
  const [group] = text
    .slice(end, end + GROUP_LENGTH)
    .replace(/^(\s+(?:of|for)(?:\s+the)?)\s*\n/u, "$1 ")
    .split(/[\n;]/u);
  return (
    OUTSIDE.test(`${title}${group!}`) ||
    (plainPresident.test(title) && INITIALS.test(group!))
  );
}

/**
 * Whether someone is named as speaking in public comments, which even an
 * official of another place does as a member of the public.
 * @param text The document.
 * @param start Where their name or title starts.
 * @param end Where it ends.
 * @returns True for "Mayor Ana Bell, Milwaukie, spoke about a creek", or an
 *   item in a list of comments.
 */
function isCommenter(text: string, start: number, end: number): boolean {
  const after = text.slice(end, end + 100);
  if (spokeFrom.test(after)) return true;
  const before = text.slice(Math.max(0, start - COMMENTS_LENGTH), start);
  return (
    /(?:^|\n)[ \t]*[-–•*][ \t]*$/u.test(before) &&
    spoke.test(after) &&
    commentsHeading.test(before)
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
  /** People named as members of the public. */
  const others: string[] = [];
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
    const end = m.index + m[0].length;
    if (
      isOutsider(text, m[1]!, m.index, end) ||
      isCommenter(text, m.index, end)
    ) {
      others.push(cleanName(m[2]!));
    } else {
      add(m[2]!, m[1]!);
    }
  }
  for (const m of text.matchAll(titled)) {
    for (const name of m[2]!.split(/,\s*(?:and\s+)?|\s+and\s+/u)) {
      add(name, m[1]!);
    }
  }
  for (const m of text.matchAll(titleLast)) {
    if (m[1]!.split(/\s+/u).some((w) => NOT_NAMES.test(w))) continue;
    const end = m.index + m[0].length;
    if (leadsGroup(text, m[2]!, end) || isCommenter(text, m.index, end)) {
      others.push(cleanName(m[1]!));
    } else {
      add(m[1]!, m[2]!);
    }
  }
  const all = [...found.values()];
  const kept = all.filter(
    (o) =>
      !all.some((full) => isPartOf(o.name, full.name)) &&
      !others.some((full) => isPartOf(o.name, full)),
  );
  notePresiding(text, kept);
  return kept;
}

/**
 * Marks who the document says ran the meeting, if that's clear.
 * @param text The document.
 * @param officials Who it names; changed in place.
 */
function notePresiding(text: string, officials: Official[]): void {
  // "Councilor Haddad presided", or "Chair Ana Bell convened".
  for (const m of text.matchAll(ranMeeting)) {
    const said = m[1]!.replaceAll(/\s+/gu, " ");
    const who = officials.filter(
      (o) => said.endsWith(o.name) || isPartOf(said, o.name),
    );
    if (who.length === 1) who[0]!.presided = true;
  }
}
