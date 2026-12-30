export type SafeMarkdownBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] };

const HTML_OR_IMAGE = /<[^>]*>|!\[[^\]]*]\([^)]*\)|!\[[^\]]*]/g;

export function parseSafeMarkdown(source: string): SafeMarkdownBlock[] {
  const cleaned = source
    .replace(HTML_OR_IMAGE, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`+/g, "")
    .replace(/\r\n/g, "\n");
  const blocks: SafeMarkdownBlock[] = [];
  let list: string[] = [];
  let paragraph: string[] = [];

  function flushList() {
    if (list.length === 0) return;
    blocks.push({ type: "list", items: list });
    list = [];
  }

  function flushParagraph() {
    if (paragraph.length === 0) return;
    blocks.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  }

  for (const rawLine of cleaned.split("\n")) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      flushParagraph();
      continue;
    }
    if (/^#{1,6}\s+/.test(line)) {
      flushList();
      flushParagraph();
      blocks.push({ type: "heading", text: line.replace(/^#{1,6}\s+/, "") });
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      flushParagraph();
      list.push(line.replace(/^[-*]\s+/, ""));
      continue;
    }
    flushList();
    paragraph.push(line);
  }

  flushList();
  flushParagraph();
  return blocks;
}

export function renderInlineMarkdown(text: string): Array<{ bold: boolean; text: string }> {
  const parts: Array<{ bold: boolean; text: string }> = [];
  const pattern = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push({ bold: false, text: text.slice(last, match.index) });
    parts.push({ bold: true, text: match[1] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ bold: false, text: text.slice(last) });
  return parts.length > 0 ? parts : [{ bold: false, text }];
}
