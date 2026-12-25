// cspell:ignore RFPD
import { states } from "@pma/legal";

export const stateNames = new Map(
  states.map((state) => [state.code, state.name]),
);

/**
 * Set all-capital Census labels in mixed case for easier reading. Keep
 * local spellings and common acronyms, and retain the original in the API.
 * @param label Published label.
 * @returns Display name.
 */
export function directoryLabel(label: string): string {
  if (label !== label.toUpperCase()) return label;
  return label.replaceAll(/\p{L}+/gu, (word, index: number) => {
    if (
      /^(?:ISD|USD|CSD|EMS|ESD|RFPD|TDD|DC|II|III|IV|VI|VII|VIII|IX)$/u.test(
        word,
      )
    )
      return word;
    if (index && /^(?:OF|THE|AND|IN|FOR|AT)$/u.test(word))
      return word.toLowerCase();
    return word.charAt(0) + word.slice(1).toLowerCase();
  });
}
