/**
 * Keeps an agenda from saying the same thing twice. Publishers often name an
 * item's document, topic or description after the item itself. Stored text
 * never changes; the page only leaves the repeat out.
 */

/** One part of an outline number: "12", "XIV" or "B". */
const PART = String.raw`(?:\d+|(?=[iv]|[lx])(?:xl|l?x{0,3})(?:ix|iv|v?i{0,3})|[a-z])`;
const OUTLINE_NUMBER = new RegExp(String.raw`^${PART}(?:\.${PART})*\.\s+`, "u");

/** Longer descriptions fold: about two lines on a wide screen. */
const FOLD_AFTER = 240;

/**
 * Text as compared: without case, spacing, an outline number ("IX.C."), a
 * leading mark ("*"), a file extension or closing punctuation.
 * @param text A title, label or description.
 * @returns The text to compare.
 */
function comparable(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll(/\s+/gu, " ")
    .trim()
    .replace(/^[*•\s]+/u, "")
    .replace(OUTLINE_NUMBER, "")
    .replace(/\.(?:pdf|docx?|xlsx?|pptx?)$/u, "")
    .replace(/[\s.,;:]+$/u, "");
}

/**
 * Whether text only repeats an agenda item's title: all of it, or its opening
 * sentence.
 * @param title The item's title.
 * @param text A topic, description or document label.
 * @returns True when showing it would add nothing.
 */
export function repeatsTitle(title: string, text: string): boolean {
  const whole = comparable(title);
  const part = comparable(text);
  if (part === "" || part === whole) return true;
  return whole.startsWith(`${part}. `);
}

/**
 * Whether a description is long enough to fold.
 * @param text The description.
 * @returns True when it should start folded.
 */
export function foldsDescription(text: string): boolean {
  return text.length > FOLD_AFTER;
}
