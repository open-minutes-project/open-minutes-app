import { describe, expect, it } from "vitest";

import {
  checkTitleRules,
  matchTitleRule,
  parseTitleRules,
} from "./title-rules.ts";

describe("title rules", () => {
  it("checks rules, trimming text", () => {
    expect(
      checkTitleRules([
        { titleIncludes: " Budget Committee ", bodyId: null },
        { titleIncludes: "Joint", bodyId: "body_x" },
      ]),
    ).toEqual({
      ok: true,
      rules: [
        { titleIncludes: "Budget Committee", bodyId: null },
        { titleIncludes: "Joint", bodyId: "body_x" },
      ],
    });
    expect(checkTitleRules({})).toEqual({
      ok: false,
      issues: ["Title rules: not a list"],
    });
    expect(checkTitleRules([{ titleIncludes: "", bodyId: 3 }])).toEqual({
      ok: false,
      issues: ["Title rule 1: enter the text titles contain"],
    });
  });

  it("matches the first rule, ignoring case", () => {
    const rules = parseTitleRules(
      '[{"titleIncludes":"budget","bodyId":null},{"titleIncludes":"Budget Committee","bodyId":"body_x"}]',
    );
    expect(matchTitleRule(rules, "NCSD Budget Committee")?.bodyId).toBeNull();
    expect(matchTitleRule(rules, "Board Meeting")).toBeUndefined();
  });
});
