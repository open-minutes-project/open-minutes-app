import { describe, expect, it } from "vitest";

import { tarOf } from "./tar.test-helpers.ts";
import { gunzipText, readTar } from "./tar.ts";

/**
 * Streams bytes in small, uneven chunks, as a network body would.
 * @param bytes The bytes.
 * @returns The stream.
 */
function chunked(bytes: Uint8Array): ReadableStream<Uint8Array> {
  let at = 0;
  return new ReadableStream({
    pull(controller) {
      if (at >= bytes.length) return controller.close();
      const size = 300 + (at % 700);
      controller.enqueue(bytes.slice(at, at + size));
      at += size;
    },
  });
}

describe("readTar", () => {
  it("keeps only the wanted files, across chunk boundaries", async () => {
    const big = new Uint8Array(3 * 1024 * 1024).fill(7);
    const archive = await tarOf([
      { name: "skip.bin", bytes: big },
      { name: "keep.txt", bytes: new TextEncoder().encode("hello") },
      { name: "skip2.txt", bytes: new Uint8Array(10) },
    ]);
    const kept = [];
    for await (const file of readTar(chunked(archive), (n) =>
      n.startsWith("keep"),
    )) {
      kept.push({
        name: file.name,
        text: new TextDecoder().decode(file.bytes),
      });
    }
    expect(kept).toEqual([{ name: "keep.txt", text: "hello" }]);
  });

  it("fails on a cut-off archive", async () => {
    const archive = await tarOf([
      { name: "keep.txt", bytes: new Uint8Array(5000) },
    ]);
    const cut = archive.slice(0, 2048);
    await expect(async () => {
      for await (const _ of readTar(chunked(cut), () => true)) {
        // Reading is enough.
      }
    }).rejects.toThrow(/ended inside keep.txt/u);
  });
});

describe("gunzipText", () => {
  it("decompresses gzip", async () => {
    const gz = await new Response(
      new Blob(["caption text"])
        .stream()
        .pipeThrough(new CompressionStream("gzip")),
    ).arrayBuffer();
    expect(await gunzipText(new Uint8Array(gz))).toBe("caption text");
  });
});
