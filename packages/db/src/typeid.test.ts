import { describe, expect, test } from "vitest";

import { encodeTypeId, newTypeId, parseTypeId } from "./typeid.ts";

/**
 * Parses a UUID string into bytes.
 * @param uuid Hex with dashes.
 * @returns 16 bytes.
 */
function uuidBytes(uuid: string): Uint8Array {
  const hex = uuid.replaceAll("-", "");
  return Uint8Array.from({ length: 16 }, (_, i) =>
    Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  );
}

// From the TypeID spec's valid.yml.
const vectors = [
  ["00000000000000000000000000", "", "00000000-0000-0000-0000-000000000000"],
  ["0000000000000000000000000g", "", "00000000-0000-0000-0000-000000000010"],
  ["7zzzzzzzzzzzzzzzzzzzzzzzzz", "", "ffffffff-ffff-ffff-ffff-ffffffffffff"],
  [
    "prefix_01h455vb4pex5vsknk084sn02q",
    "prefix",
    "01890a5d-ac96-774b-bcce-b302099a8057",
  ],
  [
    "pre_fix_00000000000000000000000000",
    "pre_fix",
    "00000000-0000-0000-0000-000000000000",
  ],
] as const;

describe("TypeIDs", () => {
  test.each(vectors)("%s encodes and decodes", (typeid, prefix, uuid) => {
    expect(encodeTypeId(prefix, uuidBytes(uuid))).toBe(typeid);
    expect(parseTypeId(typeid)).toEqual({ prefix, uuid: uuidBytes(uuid) });
  });

  test.each([
    // Overflows 128 bits; "i" isn't in the alphabet; uppercase; too short.
    // cspell:disable
    "body_8zzzzzzzzzzzzzzzzzzzzzzzzz",
    "body_01m9nvzyrnf25txmsjrdjbreci",
    "body_01M9NVZYRNF25TXMSJRDJBREC4",
    "body_01m9nvzyrnf25txmsjrdjbrec",
    "Body_01m9nvzyrnf25txmsjrdjbrec4",
    "_01m9nvzyrnf25txmsjrdjbrec4",
    "body__01m9nvzyrnf25txmsjrdjbrec4",
    "",
    // cspell:enable
  ])("rejects %j", (id) => {
    expect(parseTypeId(id)).toBeUndefined();
  });

  test("checks the expected prefix", () => {
    const id = "body_01m9nvzyrnf25txmsjrdjbrec4";
    expect(parseTypeId(id, "body")).toBeDefined();
    expect(parseTypeId(id, "jurisdiction")).toBeUndefined();
  });

  test("mints UUIDv7s that sort by time and round-trip", () => {
    const earlier = newTypeId("meeting", Date.UTC(2026, 0, 1));
    const later = newTypeId("meeting", Date.UTC(2026, 0, 2));
    expect(earlier < later).toBe(true);
    const parsed = parseTypeId(later, "meeting");
    expect(parsed).toBeDefined();
    expect(parsed!.uuid[6]! >> 4).toBe(7);
    expect(parsed!.uuid[8]! >> 6).toBe(2);
    expect(encodeTypeId("meeting", parsed!.uuid)).toBe(later);
  });
});
