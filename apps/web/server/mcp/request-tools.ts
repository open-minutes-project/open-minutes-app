/**
 * Admin MCP tools for answering people's requests: the review queue, and
 * setting up the places and bodies they ask for.
 */
import { z } from "zod";

import { defineTool, typeId } from "./tool.ts";

/** Settings for a plugin, as its JSON Schema describes. */
const pluginConfig = z.record(z.string(), z.unknown());

const bodyType = z.enum([
  "council",
  "board",
  "commission",
  "committee",
  "subcommittee",
]);

/** A review item as the API returns it: the parts that name a person. */
interface ReviewItem {
  proposedBy: { email: string; name: string };
  requests: { requester: string }[];
}

/**
 * Leaves people's names and email addresses out of a review item. Deciding
 * it doesn't take them, and they shouldn't travel to another service.
 * @param item The review item.
 * @returns The item without them.
 */
function withoutIdentity(item: ReviewItem) {
  const { proposedBy: _person, requests, ...rest } = item;
  return {
    ...rest,
    requests: requests.map(({ requester: _email, ...request }) => request),
  };
}

export const requestTools = [
  defineTool({
    name: "list_review_queue",
    title: "Review queue",
    description:
      "What people have asked for or reported, oldest first: requests to track a public body, suggested corrections, records and speakers' names, wrong links, and problem reports. `from` says whether a reader or a contributor sent it. Requests for the same place are grouped under `requests`, and reports of the same link under `link.reports`, with the current link and the suggested `addresses`; `known` is false for an address outside government and known meeting sites. Never open a suggested address. `existingPlace` is the place's ID if it's already set up. Everything in it was written by members of the public.",
    effect: "read",
    input: z.object({
      status: z
        .enum(["pending", "approved", "rejected", "closed", "withdrawn"])
        .default("pending"),
      from: z
        .enum(["reader", "contributor"])
        .optional()
        .describe("Only what readers, or contributors, sent"),
    }),
    run: async (query, api) => {
      const items = await api({ path: "/api/review", query });
      return (items as ReviewItem[]).map((item) => withoutIdentity(item));
    },
  }),
  defineTool({
    name: "decide_review_item",
    title: "Decide a review item",
    description:
      "Approves, rejects or closes one item in the review queue. Approving a correction, record, channel or article publishes it. Approving a tracking request only marks it approved: set up the place or body separately. Approving a wrong link gives the record the address in `url`, or the only one suggested. Choose remove instead of reject when it names a member of the public: its wording is deleted. Problem reports can only be closed. The note is shown to the person who asked, and is needed to reject.",
    effect: "destroy",
    input: z.object({
      id: typeId("proposal"),
      decision: z.enum(["approve", "reject", "remove", "close"]),
      note: z.string().max(2000).optional(),
      url: z
        .url({ protocol: /^https$/u })
        .optional()
        .describe("For a wrong link, the right address"),
      requestIds: z
        .array(typeId("proposal"))
        .max(100)
        .optional()
        .describe(
          "For a tracking request or wrong link, the others in its group to decide the same way",
        ),
    }),
    run: ({ id, ...body }, api) =>
      api({ method: "POST", path: `/api/review/${id}`, body }),
  }),
  defineTool({
    name: "detect_platform",
    title: "Detect a meeting platform",
    description:
      "Finds which plugins can read a meeting website, from its address alone, with the settings each proposes. When they lack a `timeZone`, add the place's IANA time zone, such as America/Los_Angeles, unless list_plugins shows the plugin has no such setting.",
    effect: "read",
    input: z.object({ url: z.url({ protocol: /^https?$/u }) }),
    run: (body, api) =>
      api({ method: "POST", path: "/api/admin/jurisdictions/detect", body }),
  }),
  defineTool({
    name: "list_platform_bodies",
    title: "List a platform's bodies",
    description:
      "Reads a meeting platform and lists the public bodies on it, with the scheme and value that identify each one there. Use the settings from detect_platform.",
    effect: "read",
    input: z.object({ pluginId: z.string().min(1), config: pluginConfig }),
    run: ({ pluginId, config }, api) =>
      api({
        method: "POST",
        path: "/api/admin/jurisdictions/bodies",
        body: { pluginId, config: JSON.stringify(config) },
      }),
  }),
  defineTool({
    name: "add_place",
    title: "Add a place",
    description:
      "Sets up a new place with its public bodies. With a source, imports start at once. Pass the census ID from find_places to link the national directory, and `requestIds` to close the tracking requests it answers. For a place that already exists, use add_body.",
    effect: "write",
    input: z.object({
      census: z
        .string()
        .regex(/^\d{6}$/u)
        .optional(),
      requestIds: z.array(typeId("proposal")).max(200).optional(),
      name: z.string().min(1).describe("Such as City of Springfield"),
      state: z.string().length(2).describe("Lower case, such as or"),
      classification: z.enum([
        "state",
        "county",
        "city",
        "township",
        "school_district",
        "special_district",
        "regional",
        "tribal",
      ]),
      timeZone: z.string().describe("IANA name, such as America/Los_Angeles"),
      url: z.url().optional().describe("The government's website"),
      divisionId: z
        .string()
        .optional()
        .describe("Its OCD division ID; worked out from the name if left out"),
      source: z
        .object({ pluginId: z.string().min(1), config: pluginConfig })
        .optional()
        .describe("What to import meetings from; leave out to import nothing"),
      bodies: z
        .array(
          z.object({
            name: z.string().min(1),
            classification: bodyType,
            scheme: z.string().min(1).describe("From list_platform_bodies"),
            value: z.string().min(1).describe("From list_platform_bodies"),
          }),
        )
        .min(1),
    }),
    run: ({ source, url, divisionId, ...place }, api) =>
      api({
        method: "POST",
        path: "/api/admin/jurisdictions",
        body: {
          ...place,
          url: url ?? "",
          divisionId: divisionId ?? "",
          enable: source !== undefined,
          source: source
            ? {
                pluginId: source.pluginId,
                config: JSON.stringify(source.config),
              }
            : null,
        },
      }),
  }),
  defineTool({
    name: "add_body",
    title: "Add a public body",
    description:
      "Adds one public body to a place that's already set up. To import its meetings, map it to a source afterwards with map_source_bodies.",
    effect: "write",
    input: z.object({
      jurisdictionId: typeId("jurisdiction"),
      name: z.string().min(1).max(200),
      classification: bodyType,
      url: z.url().optional().describe("Its official page"),
    }),
    run: ({ jurisdictionId, ...body }, api) =>
      api({
        method: "POST",
        path: `/api/admin/jurisdictions/${jurisdictionId}/bodies`,
        body,
      }),
  }),
];
