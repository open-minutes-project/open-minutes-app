/**
 * A Kysely dialect for D1 that sends concurrent reads as one round trip.
 *
 * D1 runs one Worker's queries one after another, even when the code awaits
 * them together with `Promise.all`, and each costs a round trip to the
 * database (about 13 ms from a Worker placed beside it). A page that reads
 * seven tables paid seven trips. Here, `SELECT`s issued in the same turn of
 * the event loop are queued and sent together with `D1Database.batch()`, so
 * `Promise.all` over reads costs one trip. Writes and anything else go
 * straight through, one at a time, as before.
 *
 * A batch runs as one transaction, so one failing read would fail the
 * others. When a batch fails, each of its reads is retried on its own and
 * only the failing one rejects.
 */
import type { D1Database, D1Result } from "@cloudflare/workers-types";
import {
  type CompiledQuery,
  type DatabaseConnection,
  type DatabaseIntrospector,
  type Dialect,
  type Driver,
  type Kysely,
  type QueryCompiler,
  type QueryResult,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
} from "kysely";

/** A read waiting for the next batch. */
interface Pending {
  query: CompiledQuery;
  resolve: (result: D1Result) => void;
  reject: (error: unknown) => void;
}

/** Statements that only read: a `SELECT`, or a `WITH` that ends in one. */
const readOnly =
  /^\s*(?:select\b|with\b(?![\s\S]*\b(?:insert|update|delete|replace)\b))/iu;

/**
 * Whether a statement may join a batch of reads.
 * @param sql The compiled SQL.
 * @returns `true` for a read-only statement.
 */
export function isReadOnly(sql: string): boolean {
  return readOnly.test(sql);
}

/**
 * Queues reads and flushes them as one `batch()` call per turn of the event
 * loop. One per Kysely instance, never shared between requests: a Worker may
 * not settle one request's promise from another's I/O.
 */
class ReadBatcher {
  readonly #database: D1Database;
  #pending: Pending[] = [];

  /** @param database The D1 binding. */
  constructor(database: D1Database) {
    this.#database = database;
  }

  /**
   * Runs a read with the others queued this turn.
   * @param query The compiled read.
   * @returns D1's result for it.
   */
  read(query: CompiledQuery): Promise<D1Result> {
    return new Promise((resolve, reject) => {
      this.#pending.push({ query, resolve, reject });
      if (this.#pending.length === 1) setTimeout(() => void this.#flush(), 0);
    });
  }

  /** Sends every queued read. */
  async #flush(): Promise<void> {
    const batch = this.#pending;
    this.#pending = [];
    if (batch.length === 1) {
      const [only] = batch as [Pending];
      await run(this.#database, only.query).then(only.resolve, only.reject);
      return;
    }
    let results: D1Result[];
    try {
      results = await this.#database.batch(
        batch.map(({ query }) => prepare(this.#database, query)),
      );
    } catch {
      // One read failed the whole batch; find which by running each alone.
      await Promise.all(
        batch.map(({ query, resolve, reject }) =>
          run(this.#database, query).then(resolve, reject),
        ),
      );
      return;
    }
    batch.forEach(({ resolve }, i) => resolve(results[i] as D1Result));
  }
}

/**
 * Prepares a compiled query on D1.
 * @param database The D1 binding.
 * @param query The compiled query.
 * @returns The bound statement.
 */
function prepare(database: D1Database, query: CompiledQuery) {
  return database.prepare(query.sql).bind(...(query.parameters as unknown[]));
}

/**
 * Runs one statement on its own.
 * @param database The D1 binding.
 * @param query The compiled query.
 * @returns D1's result.
 */
async function run(
  database: D1Database,
  query: CompiledQuery,
): Promise<D1Result> {
  const result = await prepare(database, query).all();
  if (result.error) throw new Error(String(result.error));
  return result;
}

/**
 * Turns D1's result into Kysely's.
 * @param result D1's result.
 * @returns The rows and counts Kysely expects.
 */
function toQueryResult<R>(result: D1Result): QueryResult<R> {
  const changes = result.meta.changes;
  const lastRowId = result.meta.last_row_id;
  return {
    rows: (result.results ?? []) as R[],
    ...(changes > 0 && { numAffectedRows: BigInt(changes) }),
    ...(lastRowId !== undefined &&
      lastRowId !== null && { insertId: BigInt(lastRowId) }),
  };
}

/**
 * D1 has no interactive transactions; writes that must land together use
 * `batch()`.
 * @returns A rejection saying so.
 */
function noTransactions(): Promise<never> {
  return Promise.reject(
    new Error("D1 has no interactive transactions; use batch()"),
  );
}

/**
 * A connection over the binding: reads join this turn's batch, the rest run
 * alone.
 * @param database The D1 binding.
 * @param batcher The Kysely instance's batcher.
 * @returns The connection.
 */
function connection(
  database: D1Database,
  batcher: ReadBatcher,
): DatabaseConnection {
  return {
    async executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
      const result = isReadOnly(query.sql)
        ? await batcher.read(query)
        : await run(database, query);
      return toQueryResult<R>(result);
    },
    streamQuery() {
      throw new Error("D1 can't stream query results");
    },
  };
}

/**
 * A driver over the binding; D1 has no pool, so every connection is the same.
 * @param database The D1 binding.
 * @returns The driver.
 */
function driver(database: D1Database): Driver {
  const shared = connection(database, new ReadBatcher(database));
  return {
    init: () => Promise.resolve(),
    acquireConnection: () => Promise.resolve(shared),
    releaseConnection: () => Promise.resolve(),
    beginTransaction: noTransactions,
    commitTransaction: noTransactions,
    rollbackTransaction: noTransactions,
    destroy: () => Promise.resolve(),
  };
}

/**
 * SQLite's adapter, but allowing concurrent queries. Kysely's SQLite adapter
 * says it supports one connection, so Kysely holds a lock around every query
 * and `Promise.all` over queries ran them one by one. A D1 binding takes
 * concurrent queries, and without the lock reads can meet in one batch.
 * @returns The adapter.
 */
function adapter(): SqliteAdapter {
  return Object.defineProperty(
    new SqliteAdapter(),
    "supportsMultipleConnections",
    { value: true },
  );
}

/**
 * The dialect for a D1 binding: SQLite's compiler over the batching driver.
 * @param database The D1 binding, such as `env.DB`.
 * @returns The dialect.
 */
export function d1Dialect(database: D1Database): Dialect {
  return {
    createDriver: () => driver(database),
    createQueryCompiler: (): QueryCompiler => new SqliteQueryCompiler(),
    createAdapter: adapter,
    createIntrospector: (db: Kysely<unknown>): DatabaseIntrospector =>
      new SqliteIntrospector(db),
  };
}
