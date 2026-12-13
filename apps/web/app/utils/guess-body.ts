/** Body classifications, as the schema has them. */
export type BodyKind =
  | "council"
  | "board"
  | "commission"
  | "committee"
  | "subcommittee";

/**
 * Guesses a body's classification from its name, for the admin to correct.
 * @param name Such as "Planning Commission".
 * @returns The likeliest classification.
 */
export function guessBodyKind(name: string): BodyKind {
  const lower = name.toLowerCase();
  if (lower.includes("subcommittee")) return "subcommittee";
  if (lower.includes("committee")) return "committee";
  if (lower.includes("commission")) return "commission";
  if (lower.includes("council")) return "council";
  return "board";
}
