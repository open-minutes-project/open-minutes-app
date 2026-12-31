/**
 * Random names for accounts without an email address (ADR 0026), such as
 * "Quiet Heron 4821". They help a person tell accounts apart in a passkey
 * prompt, and nobody can put a real name in one.
 */
import { createPlaceholderEmail } from "@better-auth/core/utils/email";
import { contactEmail } from "@pma/db";

const FIRST = [
  "Amber",
  "Brave",
  "Bright",
  "Calm",
  "Clever",
  "Copper",
  "Early",
  "Gentle",
  "Golden",
  "Green",
  "Happy",
  "Kind",
  "Lively",
  "Misty",
  "Patient",
  "Quick",
  "Quiet",
  "Silver",
  "Steady",
  "Sunny",
  "Swift",
  "Warm",
  "Wild",
  "Windy",
] as const;

const SECOND = [
  "Alder",
  "Aspen",
  "Badger",
  "Beaver",
  "Cedar",
  "Clover",
  "Egret",
  "Falcon",
  "Fern",
  "Finch",
  "Heron",
  "Juniper",
  "Lark",
  "Maple",
  "Meadow",
  "Otter",
  "Owl",
  "Pine",
  "Plover",
  "River",
  "Robin",
  "Salmon",
  "Sparrow",
  "Willow",
] as const;

/**
 * Picks a random whole number.
 * @param below One more than the largest result.
 * @returns A number from 0.
 */
function randomBelow(below: number): number {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return value % below;
}

/**
 * Makes a random account name. Two accounts may share one; nothing looks an
 * account up by name.
 * @returns Two words and four digits.
 */
export function randomAccountName(): string {
  const first = FIRST[randomBelow(FIRST.length)];
  const second = SECOND[randomBelow(SECOND.length)];
  return `${first} ${second} ${1000 + randomBelow(9000)}`;
}

/**
 * Makes the address Better Auth stores for an account that has none.
 * @returns A unique address that can't receive mail.
 */
export function newPlaceholderEmail(): string {
  return createPlaceholderEmail({
    identifier: crypto.randomUUID(),
    namespace: "account",
  });
}

/**
 * What a passkey prompt calls an account.
 * @param user The account.
 * @param user.name Its name, which older accounts may lack.
 * @param user.email Its stored address.
 * @returns A name that is never a placeholder address.
 */
export function passkeyLabel(user: { name: string; email: string }): string {
  return user.name || contactEmail(user.email) || "Your account";
}
