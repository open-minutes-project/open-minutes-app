import { expect, test } from "vitest";

import { randomAccountName } from "./account-names.ts";
import {
  newRecoveryCode,
  normalizeRecoveryCode,
  recoveryCodeHash,
} from "./recovery-code.ts";

test("a code is read however it's typed", async () => {
  const code = newRecoveryCode();
  const plain = code.replaceAll("-", "");
  expect(plain).toHaveLength(25);
  expect(normalizeRecoveryCode(code)).toBe(plain);
  expect(normalizeRecoveryCode(` ${code.toLowerCase()}\n`)).toBe(plain);
  expect(normalizeRecoveryCode(code.replaceAll("-", " – "))).toBe(plain);
  expect(await recoveryCodeHash(plain)).toBe(await recoveryCodeHash(code));
});

test("letters that look like digits count as them", () => {
  expect(normalizeRecoveryCode("OILoi".repeat(5))).toBe("01101".repeat(5));
});

test.each(["", "ABCDE", "U".repeat(25), "0".repeat(26)])(
  "%j can't be a code",
  async (typed) => {
    expect(await recoveryCodeHash(typed)).toBeNull();
  },
);

test("codes and names differ each time", () => {
  const codes = Array.from({ length: 50 }, newRecoveryCode);
  expect(new Set(codes).size).toBe(50);
  const names = Array.from({ length: 50 }, randomAccountName);
  expect(new Set(names).size).toBeGreaterThan(45);
});
