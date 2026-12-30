/** Words shorter than this fit on a phone's line, so they stay whole. */
const longWord = 24;

/**
 * Splits text where a long address may wrap: before the punctuation inside a
 * long word, such as "clerk" and "@example.gov".
 * @param text Any text.
 * @returns The pieces in order; joined, they are the text again.
 */
export function breakablePieces(text: string): string[] {
  const pieces = [""];
  for (const word of text.split(/(\s+)/u)) {
    const [first = "", ...rest] =
      word.length < longWord ? [word] : word.split(/(?<=\w)(?=[@./?&=]\w)/u);
    pieces[pieces.length - 1] += first;
    pieces.push(...rest);
  }
  return pieces;
}
