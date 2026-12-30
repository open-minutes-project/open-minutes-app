/** Some words, linked when they have an address. */
export interface MarkdownSpan {
  text: string;
  href?: string;
}

/** One block of a document. */
export type MarkdownBlock =
  | { kind: "heading" | "paragraph"; spans: MarkdownSpan[] }
  | { kind: "list"; items: MarkdownSpan[][] }
  | { kind: "code"; text: string };

/**
 * Splits a line into plain words and links.
 * @param line One line of Markdown.
 * @returns Its spans in order.
 */
function spansIn(line: string): MarkdownSpan[] {
  const spans: MarkdownSpan[] = [];
  let at = 0;
  for (const link of line.matchAll(/\[([^\]]+)\]\(([^)]+)\)/gu)) {
    if (link.index > at) spans.push({ text: line.slice(at, link.index) });
    spans.push({ text: link[1]!, href: link[2]! });
    at = link.index + link[0].length;
  }
  if (at < line.length) spans.push({ text: line.slice(at) });
  return spans;
}

/**
 * Reads the site's own Markdown documents: `##` headings, paragraphs, `-`
 * lists, code indented by four spaces, and links. Leaves out the `#` title,
 * which the page shows as its own.
 * @param markdown The document.
 * @returns Its blocks in order.
 */
export function markdownBlocks(markdown: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let open = false;
  for (const line of markdown.split("\n")) {
    const last = open ? blocks.at(-1) : undefined;
    open = line !== "";
    if (!open || line.startsWith("# ")) continue;
    if (line.startsWith("## ")) {
      blocks.push({ kind: "heading", spans: spansIn(line.slice(3)) });
    } else if (line.startsWith("- ")) {
      const item = spansIn(line.slice(2));
      if (last?.kind === "list") last.items.push(item);
      else blocks.push({ kind: "list", items: [item] });
    } else if (line.startsWith("    ")) {
      blocks.push({ kind: "code", text: line.slice(4) });
    } else {
      blocks.push({ kind: "paragraph", spans: spansIn(line) });
    }
  }
  return blocks;
}
