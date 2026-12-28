import { createTestDatabase } from "@pma/db/testing";
import { getMigrations } from "better-auth/db/migration";
import { expect, test } from "vitest";

import { mcpAuthOptions } from "./mcp.ts";

test("the migrations create every table and column MCP sign-in expects", async () => {
  const { db, dispose } = await createTestDatabase();
  const plan = await getMigrations(
    mcpAuthOptions({
      db,
      secret: "test-secret-that-is-at-least-32-characters",
      mfaStage: "enroll",
      baseURL: "http://localhost:3000",
    }),
  );
  await dispose();
  expect({
    create: plan.toBeCreated.map((t) => t.table),
    add: plan.toBeAdded.map((t) => [t.table, Object.keys(t.fields)]),
    indexes: plan.toBeAddedIndexes.map((i) => i.name),
    problems: plan.schemaProblems,
  }).toEqual({ create: [], add: [], indexes: [], problems: [] });
});
