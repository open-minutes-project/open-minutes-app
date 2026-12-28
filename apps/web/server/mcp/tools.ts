import { contentTools } from "./content-tools.ts";
import { readTools } from "./read-tools.ts";
import { recordTools } from "./record-tools.ts";
import { requestTools } from "./request-tools.ts";
import { sourceTools } from "./source-tools.ts";
import type { AdminTool } from "./tool.ts";
import { transcriptionTools } from "./transcription-tools.ts";

/** Every tool, look-ups first. */
export const adminTools: readonly AdminTool[] = [
  ...readTools,
  ...recordTools,
  ...requestTools,
  ...sourceTools,
  ...transcriptionTools,
  ...contentTools,
];
