/**
 * Reads selected files from a tar stream without holding the archive in
 * memory: headers are parsed as bytes arrive, and unwanted files are skipped.
 * Used to pull one channel's transcripts out of a DistrictView part (#55).
 */

const BLOCK = 512;
const SKIP = 1024 * 1024;

/** A file read from the archive. */
export interface TarFile {
  name: string;
  bytes: Uint8Array;
}

/** Bytes waiting to be read, kept as the chunks they arrived in. */
class ByteQueue {
  #chunks: Uint8Array[] = [];
  #length = 0;

  get length(): number {
    return this.#length;
  }

  /**
   * Adds a chunk.
   * @param chunk The bytes.
   */
  push(chunk: Uint8Array): void {
    this.#chunks.push(chunk);
    this.#length += chunk.length;
  }

  /**
   * Removes bytes from the front.
   * @param n How many.
   * @param keep Whether to return them; skipped bytes aren't copied.
   * @returns The bytes, if kept.
   */
  take(n: number, keep: boolean): Uint8Array | null {
    const out = keep ? new Uint8Array(n) : null;
    let done = 0;
    while (done < n) {
      const head = this.#chunks[0]!;
      const size = Math.min(head.length, n - done);
      out?.set(head.subarray(0, size), done);
      done += size;
      if (size === head.length) this.#chunks.shift();
      else this.#chunks[0] = head.subarray(size);
    }
    this.#length -= n;
    return out;
  }
}

/**
 * Reads a NUL-terminated ASCII field.
 * @param block The header.
 * @param from Offset.
 * @param length Field length.
 * @returns The text.
 */
function field(block: Uint8Array, from: number, length: number): string {
  const bytes = block.subarray(from, from + length);
  const end = bytes.indexOf(0);
  return new TextDecoder().decode(end === -1 ? bytes : bytes.subarray(0, end));
}

/**
 * Reads from a stream until at least `n` bytes are queued.
 * @param reader The stream's reader.
 * @param queue Where bytes are queued.
 * @param n How many are needed.
 * @returns False if the stream ended first.
 */
async function fill(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  queue: ByteQueue,
  n: number,
): Promise<boolean> {
  while (queue.length < n) {
    // oxlint-disable-next-line no-await-in-loop -- a stream is read in order
    const { done, value } = await reader.read();
    if (done) return false;
    queue.push(value);
  }
  return true;
}

/**
 * Skips bytes a megabyte at a time, so a large unwanted file is never held.
 * @param reader The stream's reader.
 * @param queue Where bytes are queued.
 * @param n How many to skip.
 * @param name The file being skipped, for the error.
 * @returns Nothing.
 */
async function skip(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  queue: ByteQueue,
  n: number,
  name: string,
): Promise<void> {
  for (let left = n; left > 0;) {
    const step = Math.min(left, SKIP);
    // oxlint-disable-next-line no-await-in-loop -- a stream is read in order
    if (!(await fill(reader, queue, step))) {
      throw new Error(`tar ended inside ${name}`);
    }
    queue.take(step, false);
    left -= step;
  }
}

/** The type flag of a directory entry ("5"). */
const DIRECTORY = 53;

/**
 * Reads the files whose names pass a test.
 * @param stream The archive's bytes.
 * @param wanted Which files to keep.
 * @yields {TarFile} Each kept file, in archive order.
 */
export async function* readTar(
  stream: ReadableStream<Uint8Array>,
  wanted: (name: string) => boolean,
): AsyncGenerator<TarFile> {
  const queue = new ByteQueue();
  const reader = stream.getReader();
  // oxlint-disable-next-line no-await-in-loop -- a stream is read in order
  while (await fill(reader, queue, BLOCK)) {
    const header = queue.take(BLOCK, true)!;
    const name = field(header, 0, 100);
    if (name === "") break;
    const size = Number.parseInt(field(header, 124, 12).trim() || "0", 8);
    const padded = Math.ceil(size / BLOCK) * BLOCK;
    if (header[156] === DIRECTORY || !wanted(name)) {
      // oxlint-disable-next-line no-await-in-loop -- a stream is read in order
      await skip(reader, queue, padded, name);
      continue;
    }
    // oxlint-disable-next-line no-await-in-loop -- a stream is read in order
    if (!(await fill(reader, queue, padded))) {
      throw new Error(`tar ended inside ${name}`);
    }
    const bytes = queue.take(size, true)!;
    queue.take(padded - size, false);
    yield { name, bytes };
  }
  await reader.cancel();
}

/**
 * Gunzips bytes.
 * @param bytes A gzip file.
 * @returns Its contents as UTF-8 text.
 */
export async function gunzipText(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes.slice().buffer])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return await new Response(stream).text();
}
