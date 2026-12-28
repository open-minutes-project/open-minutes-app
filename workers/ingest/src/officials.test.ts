// cspell:ignore Okoye msword
import { describe, expect, test } from "vitest";

import { documentText } from "./document-text.ts";
import { officialsIn } from "./officials.ts";

/**
 * Lists who a document names.
 * @param text The document.
 * @returns Titles by name.
 */
function titles(text: string): Record<string, string> {
  return Object.fromEntries(officialsIn(text).map((o) => [o.name, o.title]));
}

describe("officialsIn", () => {
  test("reads titles before names, one to a line", () => {
    const text =
      "Members in attendance\nCouncil Vice President Rosa Delgado\nCouncilor Tiffany Okoye Lane\nCouncilor Omar Reyes-Whitlock\nOfficers in attendance: Wendy Bell, Acting Council Clerk\nCouncilor Reyes-Whitlock arrived at 9:40 am";
    expect(titles(text)).toEqual({
      "Rosa Delgado": "Council Vice President",
      "Tiffany Okoye Lane": "Councilor",
      "Omar Reyes-Whitlock": "Councilor",
      "Wendy Bell": "Acting Council Clerk",
    });
  });

  test("reads titles after names", () => {
    expect(
      titles(
        "Rosa Delgado - Chair\nOmar Haddad - Director (joined at 6:08 p.m.)\nStaff Present: June Whitlock (City Manager)",
      ),
    ).toEqual({
      "Rosa Delgado": "Chair",
      "Omar Haddad": "Director",
      "June Whitlock": "City Manager",
    });
  });
});

describe("officialsIn, in minutes", () => {
  test("reads a list of surnames after one title", () => {
    expect(
      titles(
        "Council Present: Mayor Delgado, and Councilors Haddad, Whitlock and\nBell.",
      ),
    ).toEqual({
      Delgado: "Mayor",
      Haddad: "Councilor",
      Whitlock: "Councilor",
      Bell: "Councilor",
    });
  });

  test("leaves out members of the public", () => {
    expect(
      officialsIn(
        [
          "Community Comments - Priya Raman, Milwaukie, spoke about safety.",
          "Request of Priya Raman to address Council (Communication)",
          "Lena Ortiz, Executive Director, spoke for the shelter.",
          "Ana Bell, Chair of the Hilltop Neighborhood Association",
          "Sam Reyes, Program Manager, Harbor Alliance",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  test("notes who ran the meeting", () => {
    const [chair, other] = officialsIn(
      "Councilor Rosa Delgado\nCouncilor Omar Haddad\nCouncilor Delgado presided.",
    );
    expect(chair).toMatchObject({ name: "Rosa Delgado", presided: true });
    expect(other).toMatchObject({ name: "Omar Haddad", presided: false });
  });
});

describe("documentText", () => {
  test("reads a web page a line for each element", async () => {
    const { buffer } = new TextEncoder().encode(
      "<script>let a = 'Mayor Nobody Here';</script><ul><li>Mayor Rosa&nbsp;O&#39;Neil</li><li>Councilor Omar Haddad</li></ul>",
    );
    const text = await documentText(buffer, "text/html");
    expect(titles(text!)).toEqual({
      "Rosa O'Neil": "Mayor",
      "Omar Haddad": "Councilor",
    });
  });

  test("leaves other kinds of file alone", async () => {
    expect(
      await documentText(new ArrayBuffer(4), "application/msword"),
    ).toBeNull();
  });
});
