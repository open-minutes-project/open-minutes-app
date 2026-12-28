// cspell:ignore lsquo ndash rsquo
/** The words of a downloaded document, read once and never kept. */
import { extractText, getDocumentProxy } from "unpdf";

/** Larger files are packets or scans, not a list of who came. */
const MAX_TEXT_BYTES = 20 * 1024 * 1024;

const ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  lsquo: "‘",
  mdash: "—",
  nbsp: " ",
  ndash: "–",
  quot: '"',
  rsquo: "’",
};

/**
 * Decodes the character references that turn up in names and titles.
 * @param text Text from a web page.
 * @returns The text, with any reference it doesn't know left as it was.
 */
function decode(text: string): string {
  return text.replaceAll(
    /&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z]+));/giu,
    (all, hex?: string, decimal?: string, name?: string) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? all;
      const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
      return code > 0 && code <= 0x10_ff_ff ? String.fromCodePoint(code) : all;
    },
  );
}

/**
 * The text of a web page, a line for each piece of markup.
 * @param html The page.
 * @returns Its words.
 */
export function htmlText(html: string): string {
  return decode(
    html
      .replaceAll(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/giu, "")
      .replaceAll(/<!--[\s\S]*?-->/gu, "")
      .replaceAll(/<[^>]*>/gu, "\n"),
  ).replaceAll(/\s*\n\s*/gu, "\n");
}

/**
 * Reads a document's text.
 * @param bytes The document.
 * @param mediaType Its type.
 * @returns The text, or null for a kind that isn't read.
 */
export async function documentText(
  bytes: ArrayBuffer,
  mediaType: string | null,
): Promise<string | null> {
  if (bytes.byteLength > MAX_TEXT_BYTES) return null;
  if (mediaType === "application/pdf") {
    // The reader takes the buffer over, so it gets its own.
    const pdf = await getDocumentProxy(new Uint8Array(bytes.slice(0)));
    try {
      const { text } = await extractText(pdf, { mergePages: false });
      return text.join("\n");
    } finally {
      await pdf.cleanup();
    }
  }
  const text = new TextDecoder().decode(bytes);
  if (mediaType === "text/html" || mediaType === "application/xhtml+xml") {
    return htmlText(text);
  }
  return mediaType === "text/plain" ? text : null;
}
