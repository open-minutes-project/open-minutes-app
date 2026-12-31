import { expect, test } from "vitest";

import { endsCode, recoveryCodeFile } from "./recovery-code.ts";

const code = "AAAAA-BBBBB-CCCCC-DDDDD-E01F7";

test.each(["E01F7", "e01f7", " e oi f7 ", "e-01-f7", code])(
  "%j ends the code",
  (typed) => {
    expect(endsCode(code, typed)).toBe(true);
  },
);

test.each(["", "AAAAA", "E01F", "DDDDD-E01F7"])("%j doesn't", (typed) => {
  expect(endsCode(code, typed)).toBe(false);
});

test("the downloaded file has the code and where to use it", () => {
  const file = recoveryCodeFile(code, "https://example.org");
  expect(file).toContain(code);
  expect(file).toContain("https://example.org/sign-in/recovery");
});
