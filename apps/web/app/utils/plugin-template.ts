/**
 * Starting code for a plugin written in the admin editor: one ES module whose
 * default export is the plugin. It may import "@pma/source-sdk" (the SDK and
 * Zod as `z`), and nothing else. See packages/source-sdk/README.md.
 */
export const pluginTemplate = `import {
  definePlugin,
  fetchJson,
  httpUrl,
  recordScheme,
  z,
  zonedToUtc,
} from "@pma/source-sdk";

const PLUGIN_ID = "my-town";

export default definePlugin({
  id: PLUGIN_ID,
  version: "0.1.0",
  configSchema: z.strictObject({
    baseUrl: httpUrl,
    timeZone: z.string().default("America/Chicago"),
  }),
  tenant: (config) => new URL(config.baseUrl).host,

  async listMeetings(ctx, range) {
    const url = \`\${ctx.config.baseUrl}/meetings.json?from=\${range.from}&to=\${range.to}\`;
    const { data, raw } = await fetchJson(ctx, url);
    const meetings = data.map((m) => ({ ref: String(m.id) }));
    return { meetings, raw: [raw] };
  },

  async getMeeting(ctx, ref) {
    const { data: m, raw } = await fetchJson(
      ctx,
      \`\${ctx.config.baseUrl}/meetings/\${ref}.json\`,
    );
    const scheme = (kind) =>
      recordScheme(PLUGIN_ID, new URL(ctx.config.baseUrl).host, kind);
    return {
      meeting: {
        ref,
        identifiers: [{ scheme: scheme("meeting"), value: ref }],
        bodies: [{ scheme: \`\${PLUGIN_ID}:body\`, value: m.body }],
        title: m.title,
        status: "scheduled",
        start: zonedToUtc(\`\${m.date}T\${m.time}\`, ctx.config.timeZone),
        timeZone: ctx.config.timeZone,
        closed: false,
        sourceUrl: m.url,
        agendaItems: [],
        artifacts: [],
      },
      raw: [raw],
    };
  },
});
`;
