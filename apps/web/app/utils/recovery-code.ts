/** Showing and checking a recovery code in the browser (ADR 0026). */

/**
 * Tidies part of a code as someone typed it, the way the server reads one.
 * @param typed The text.
 * @returns Capitals and digits, with look-alike letters as digits.
 */
function tidy(typed: string): string {
  return typed
    .replaceAll(/[\s\p{Pd}]/gu, "")
    .toUpperCase()
    .replaceAll("O", "0")
    .replaceAll(/[IL]/gu, "1");
}

/**
 * Whether someone retyped the end of their code.
 * @param code The code, in groups joined by hyphens.
 * @param typed What they typed: the last group, or all of it.
 * @returns `true` when it matches.
 */
export function endsCode(code: string, typed: string): boolean {
  const entered = tidy(typed);
  return entered === tidy(code.slice(-5)) || entered === tidy(code);
}

/**
 * The file "Download" saves.
 * @param code The code.
 * @param origin The site it's for.
 * @returns Plain text.
 */
export function recoveryCodeFile(code: string, origin: string): string {
  return [
    "Open Minutes Project recovery code",
    "",
    code,
    "",
    `To use it, go to ${origin}/sign-in/recovery`,
    "Anyone who has this code can sign in to your account.",
    "",
  ].join("\n");
}
