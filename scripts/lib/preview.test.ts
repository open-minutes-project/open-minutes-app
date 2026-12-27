import { describe, expect, it } from "vitest";

import { previewConfig } from "./preview.ts";

describe("previewConfig", () => {
  it("replaces production's database everywhere and keeps the Preview's vars", () => {
    const config = previewConfig(
      {
        name: "web",
        d1_databases: [{ binding: "DB", database_name: "production" }],
        previews: { vars: { A: "1" } },
      },
      { name: "web-pr-7", id: "id-7" },
    );
    const databases = [
      { binding: "DB", database_name: "web-pr-7", database_id: "id-7" },
    ];
    expect(config).toEqual({
      name: "web",
      d1_databases: databases,
      previews: { vars: { A: "1" }, d1_databases: databases },
    });
  });
});
