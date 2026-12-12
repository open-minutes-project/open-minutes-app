/**
 * Ingest Worker: runs source plugins on a schedule and from queues. A stub in
 * the walking skeleton; the import pipeline lands with issue #18, which also
 * adds its cron trigger, queue bindings, and deploy step.
 */
export interface Env {
  DB: D1Database;
}

export default {
  fetch(): Response {
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
