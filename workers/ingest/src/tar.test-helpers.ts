/**
 * Builds small tar archives for tests.
 */

/**
 * Writes a ustar archive.
 * @param files Names and contents.
 * @returns The archive's bytes.
 */
export function tarOf(
  files: { name: string; bytes: Uint8Array }[],
): Promise<Uint8Array> {
  const blocks: Uint8Array[] = [];
  const encoder = new TextEncoder();
  for (const file of files) {
    const header = new Uint8Array(512);
    header.set(encoder.encode(file.name), 0);
    header.set(
      encoder.encode(`${file.bytes.length.toString(8).padStart(11, "0")}\0`),
      124,
    );
    header[156] = 48;
    blocks.push(
      header,
      file.bytes,
      new Uint8Array((512 - (file.bytes.length % 512)) % 512),
    );
  }
  blocks.push(new Uint8Array(1024));
  const out = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of blocks) {
    out.set(b, at);
    at += b.length;
  }
  return Promise.resolve(out);
}
