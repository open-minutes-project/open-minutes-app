import { expect, test } from "vitest";

import { findPlaces } from "./directory.ts";
import { createTestDatabase } from "./testing.ts";

const sizes: {
  name: string;
  population?: number;
  enrollment?: number;
  active?: number;
}[] = [
  { name: "WATER DISTRICT B" },
  { name: "AURORA", population: 100 },
  { name: "DENVER", population: 700 },
  { name: "DENVER SCHOOLS", enrollment: 300 },
  { name: "WATER DISTRICT A" },
  { name: "DORMANT TOWN", population: 900, active: 0 },
];

test("lists larger places first, then those with no listed size by name", async () => {
  const { db, dispose } = await createTestDatabase();
  await db
    .insertInto("jurisdiction_directory")
    .values(
      sizes.map(({ name, active = 1, population, enrollment }, index) => ({
        census_id: String(800_000 + index),
        name,
        state: "co",
        kind: "city" as const,
        active,
        population,
        enrollment,
        release: 2026,
        words: name.toLowerCase(),
      })),
    )
    .execute();
  const { rows } = await findPlaces(db, { state: "co" });
  expect(rows.map((r) => r.name)).toEqual([
    "DENVER",
    "DENVER SCHOOLS",
    "AURORA",
    "WATER DISTRICT A",
    "WATER DISTRICT B",
    "DORMANT TOWN",
  ]);
  expect(rows[0]).toMatchObject({ population: 700, enrollment: null });
  await dispose();
});
