// cspell:ignore counsell Savis Avalos Cannell Kanal Koyama aeiouyhw
/**
 * Finds the names of people a body knows in what was said, such as
 * "Commissioner Savas", allowing for speech recognition's spelling.
 */

/** Someone who may be speaking. */
export interface SpeakerCandidate {
  /** The person record, when there is one. */
  personId: string | null;
  name: string;
  /** Their title, such as "Commissioner". */
  role: string | null;
  /** Whether this meeting's documents name them. */
  listed?: boolean;
  /** Whether this meeting's documents say they ran it. */
  presided?: boolean;
}

/** A person's name said with a title, and where. */
export interface Mention {
  person: number;
  start: number;
  end: number;
}

// Not "Mr." or "Ms.", which members of the public are called too.
const TITLES =
  "(?:vice[- ]chair|co-?chair|chair(?:man|woman|person)?|commissioner|council(?:l?or|member|man|woman| member)|counsell?or|board member|director|mayor|president|superintendent|supervisor|trustee|administrator)";

/** A title and the capitalized words after it. */
const titled = new RegExp(
  `\\b${TITLES}[,\\s]+(?:(?:uh|um),?\\s+)?((?:\\p{Lu}[\\p{L}'’-]*)(?:\\s+\\p{Lu}[\\p{L}'’-]*){0,2})`,
  "giu",
);

/**
 * Makes a name comparable.
 * @param name A name or part of one.
 * @returns It in lowercase, without accents or punctuation.
 */
function plain(name: string): string {
  return name
    .normalize("NFD")
    .replaceAll(/[^\p{L}\s]/gu, "")
    .toLowerCase()
    .trim();
}

/**
 * Whether two surnames are the same or a letter apart, as speech recognition
 * often writes them ("Savis" for "Savas"). Short names must match exactly.
 * @param heard The name in the transcript.
 * @param known The person's surname.
 * @returns True when they match.
 */
function soundsLike(heard: string, known: string): boolean {
  if (heard === known) return true;
  if (known.length < 5 || Math.abs(heard.length - known.length) > 1) {
    return heard === `${known}s`;
  }
  let head = 0;
  while (head < heard.length && heard[head] === known[head]) head += 1;
  let tail = 0;
  while (
    tail < Math.min(heard.length, known.length) - head &&
    heard.at(-1 - tail) === known.at(-1 - tail)
  ) {
    tail += 1;
  }
  return Math.max(heard.length, known.length) - head - tail <= 1;
}

/**
 * How a name sounds, roughly: its consonants, with spellings of one sound
 * written the same way. Speech recognition guesses at names it doesn't know,
 * so "Canal", "Cannell" and "Knoll" are all "Kanal".
 * @param name A name in plain form, without spaces.
 * @returns The sounds.
 */
function sounds(name: string): string {
  return name
    .replaceAll("ph", "f")
    .replaceAll("gh", "")
    .replaceAll("ck", "k")
    .replaceAll(/c(?=[eiy])/gu, "s")
    .replaceAll(/[cq]/gu, "k")
    .replaceAll("z", "s")
    .replaceAll(/(?!^)[aeiouyhw]/gu, "")
    .replaceAll(/(.)\1+/gu, "$1");
}

/** The fewest sounds that tell two names apart. */
const ENOUGH_SOUNDS = 3;

// Ways a name heard can match one that's known, best first.
const MATCHES: ((heard: string, known: string) => boolean)[] = [
  (heard, known) => heard === known,
  soundsLike,
  (heard, known) =>
    sounds(known).length >= ENOUGH_SOUNDS && sounds(heard) === sounds(known),
];

/** A known name: the first name, and what may be the surname. */
export interface KnownName {
  first: string | undefined;
  /** Each possible surname, joined: "Koyama Lane" is both or "lane". */
  last: string[];
}

/**
 * Splits a name for matching.
 * @param name A full name, or a surname alone.
 * @returns Its parts, in plain form.
 */
export function nameParts(name: string): KnownName {
  const words = plain(name).split(/\s+/u);
  if (words.length === 1) return { first: undefined, last: words };
  const last = words.slice(1).map((_, i) => words.slice(i + 1).join(""));
  return { first: words[0], last };
}

/**
 * Whether two people's surnames are one name, allowing for spelling.
 * @param a A full name, or a surname alone.
 * @param b Another.
 * @returns True when the longest surname of one is any surname of the other.
 */
export function sameSurname(a: string, b: string): boolean {
  const [one, two] = [nameParts(a).last, nameParts(b).last];
  return (
    one.some((l) => MATCHES.some((matches) => matches(two[0]!, l))) ||
    two.some((l) => MATCHES.some((matches) => matches(one[0]!, l)))
  );
}

/**
 * Finds whose name some words start with, by the closest kind of match that
 * fits only one person.
 * @param words The words after a title, in plain form.
 * @param names Everyone's names.
 * @returns The person and how many words are theirs, or null.
 */
function whoIs(
  words: string[],
  names: KnownName[],
): { person: number; used: number } | null {
  for (const matches of MATCHES) {
    // The most words first: "Tiffany Koyama Lane", "Koyama Lane", "Lane".
    for (let used = words.length; used > 0; used -= 1) {
      const surname = words.slice(0, used).join("");
      const rest = words.slice(1, used).join("");
      const fits = names.flatMap(({ first, last }, i) =>
        last.some(
          (l) =>
            matches(surname, l) ||
            (rest !== "" && words[0] === first && matches(rest, l)),
        )
          ? [i]
          : [],
      );
      if (fits.length === 1) return { person: fits[0]!, used };
      // A surname two people share fits nobody.
      if (fits.length > 1) return null;
    }
  }
  return null;
}

/**
 * Builds a finder of people's names in text.
 * @param people Who to look for.
 * @returns A function listing the people named with a title, or in full.
 */
export function nameFinder(
  people: SpeakerCandidate[],
): (text: string) => Mention[] {
  const names = people.map((p) => nameParts(p.name));
  const full = people.map((p) => p.name);
  return (text: string): Mention[] => {
    const out: Mention[] = [];
    for (const m of text.matchAll(titled)) {
      const said = m[1]!;
      const found = whoIs(plain(said).split(/\s+/u), names);
      // "Councilor Avalos's part" is about someone, not to them.
      if (!found || /['’]s$/u.test(said.split(/\s+/u)[found.used - 1]!)) {
        continue;
      }
      const from = m.index + m[0].length - said.length;
      const spoken = said.split(/\s+/u).slice(0, found.used).join(" ");
      out.push({
        person: found.person,
        start: m.index,
        end: from + spoken.length,
      });
    }
    for (const [person, name] of full.entries()) {
      for (
        let at = text.indexOf(name);
        at !== -1;
        at = text.indexOf(name, at + 1)
      ) {
        if (!out.some((o) => o.start <= at && o.end >= at + name.length)) {
          out.push({ person, start: at, end: at + name.length });
        }
      }
    }
    return out.toSorted((a, b) => a.start - b.start);
  };
}
