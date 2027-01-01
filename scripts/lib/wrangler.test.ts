import { expect, it } from "vitest";

import { wranglerConfig } from "./wrangler.ts";

it("gives nuxt dev the web app's bindings", () => {
  expect(wranglerConfig("an-id")).toMatchObject({
    name: "public-meetings",
    d1_databases: [
      {
        binding: "DB",
        database_name: "public-meetings",
        database_id: "an-id",
      },
    ],
    queues: {
      producers: [
        { binding: "IMPORT_QUEUE", queue: "public-meetings-imports" },
        { binding: "PUSH_QUEUE", queue: "public-meetings-notifications" },
      ],
    },
    send_email: [{ name: "EMAIL" }],
    services: [
      {
        binding: "INGEST",
        service: "public-meetings-ingest",
        entrypoint: "PluginService",
      },
    ],
    vars: { ADMIN_MFA: "required" },
  });
});
