// cspell:ignore counsell Savis Avalos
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
}

/** A person's name said with a title, and where. */
export interface Mention {
  person: number;
  start: number;
  end: number;
}

const TITLES =
  "(?:vice[- ]chair|co-?chair|chair(?:man|woman|person)?|commissioner|council(?:l?or|member|man|woman| member)|counsell?or|board member|director|mayor|member|president|supervisor|trustee|administrator|mr\\.?|ms\\.?|mrs\\.?|dr\\.?)";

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
 * Finds whose name some words start with.
 * @param words The words after a title, in plain form.
 * @param names Everyone's names, in plain form.
 * @returns The person and how many words are theirs, or null.
 */
function whoIs(
  words: string[],
  names: string[][],
): { person: number; used: number } | null {
  // "Paul Savas" or "Savas"; a surname two people share fits nobody.
  for (const [first, used] of [
    [words[0], 2],
    [undefined, 1],
  ] as const) {
    const said = words[used - 1];
    if (!said) continue;
    const fits = names.flatMap((name, i) =>
      soundsLike(said, name.at(-1)!) && (used === 1 || first === name[0])
        ? [i]
        : [],
    );
    if (fits.length === 1) return { person: fits[0]!, used };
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
  const names = people.map((p) => plain(p.name).split(/\s+/u));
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
