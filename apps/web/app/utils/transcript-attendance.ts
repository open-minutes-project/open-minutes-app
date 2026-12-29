/**
 * Finds attendance roll calls in a transcript's words: "Smith?" "Here." The
 * answers are as short as votes, so software mixes up their voices too.
 */

import { callForVote, isName, readAnswer } from "./transcript-sentences.ts";
import type { Sentence } from "./transcript-sentences.ts";

/** An answer to an attendance roll call: "Here.", "Rivera present online." */
export const attendanceAnswer =
  /^(?:(?!(?:I(?:[’']?m| am)|is|are) )(.*[^\s,]),?\s+)?((?:I(?:[’']?m| am) )?(?:here|present|absent)(?: (?:online|virtually|remotely))?)[.?!,]*$/iu;

/** What comes with such an answer: "Here, good morning." */
const attendanceAside =
  /^(?:uh|um|online|virtually|thanks|thank you|good (?:morning|afternoon|evening))$/iu;

/**
 * Sentences without an answer that end the roll call. A clerk may go back to
 * names not answered.
 */
const ROLL_CALL_GAP_SENTENCES = 12;

/** Sentences before the first name, such as who is away or staffing. */
const ROLL_CALL_LEAD_SENTENCES = 20;

/**
 * Reads attendance from a sentence, which can hold several answers: "Smith,
 * here, Canal, here."
 * @param text The sentence.
 * @returns Its answers; none if anything longer is said too.
 */
function attendanceAnswers(text: string): string[] {
  const answers: string[] = [];
  for (const part of text.replace(/[.?!,]+$/u, "").split(/,\s*/u)) {
    const said = readAnswer(part, attendanceAnswer);
    if (said && (!said.name || isName(said.name))) answers.push(said.answer);
    else if (!isName(part) && !attendanceAside.test(part)) return [];
  }
  return answers;
}

/**
 * Whether a sentence calls a name, with or without a greeting before it.
 * @param text The sentence.
 * @returns True for "Smith?" and "Good morning, Smith."
 */
function isCalled(text: string): boolean {
  return isName(
    text.replace(
      /^.{0,12}\bgood (?:morning|afternoon|evening),? (?=\p{Lu})/iu,
      "",
    ),
  );
}

/**
 * Follows an attendance roll call from the first name to the last answer. The
 * request to call the roll, and anything said before the names, keep their
 * speakers.
 * @param all Every sentence.
 * @param call Which sentence asks for the roll to be called.
 * @returns Its first and last sentences, or null when it's a vote or no
 * attendance follows.
 */
export function attendance(
  all: Sentence[],
  call: number,
): { first: number; last: number } | null {
  let here = 0;
  let answers = 0;
  let votes = 0;
  let first = call;
  let last = call;
  for (let i = call + 1; i < all.length; i += 1) {
    const { text } = all[i]!;
    const gap =
      answers > 0 ? ROLL_CALL_GAP_SENTENCES : ROLL_CALL_LEAD_SENTENCES;
    // The next one, for a vote.
    if (i - last > gap || (answers > 1 && callForVote.test(text))) break;
    const said = attendanceAnswers(text);
    if (said.length > 0) {
      if (answers === 0) first = i;
      answers += said.length;
      here += said.filter((answer) => !/absent/iu.test(answer)).length;
      last = i;
    } else if (/aye|nay|yea|abstain/iu.test(readAnswer(text)?.answer ?? "")) {
      votes += 1;
    }
  }
  // Absences are read out in votes too, and someone may answer "Aye" here.
  if (answers < 2 || here <= votes) return null;
  while (first - 1 > call && isCalled(all[first - 1]!.text)) first -= 1;
  return { first, last };
}
