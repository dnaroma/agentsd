export function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

export function svgDataUri(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Usable text width on a 144px key image (8px padding each side). */
export const KEY_TEXT_WIDTH = 128;

/** Approximate rendered width of `text` at `size` px in a bold sans-serif font. Errs on the wide side. */
export function textWidth(text: string, size: number): number {
  let em = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0x2e80) em += 1; // CJK, full-width forms, emoji
    else if ("il.,:;'|!()[]".includes(ch)) em += 0.32;
    else if ("mwMW".includes(ch)) em += 0.9;
    else if (ch >= "A" && ch <= "Z") em += 0.72;
    else em += 0.6;
  }
  return em * size;
}

/** Shorten `text` (inserting "…") until `fits` accepts it; "middle" keeps both ends. */
function truncate(text: string, ellipsis: "end" | "middle", fits: (s: string) => boolean): string {
  const chars = [...text];
  let head = ellipsis === "middle" ? Math.ceil(chars.length / 2) : chars.length;
  let tail = chars.length - head;
  const build = () => chars.slice(0, head).join("") + "…" + chars.slice(chars.length - tail).join("");
  while (head + tail > 1 && !fits(build())) {
    if (ellipsis === "middle" && tail > 0 && tail >= head) tail--;
    else if (head > 0 && (ellipsis === "end" || head > tail)) head--;
    else tail--;
  }
  return build();
}

/**
 * Fit `text` into `maxWidth`: shrink the font from `maxSize` down to `minSize`,
 * then truncate with an ellipsis ("end" keeps the start, "middle" keeps both ends).
 */
export function fitText(
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  ellipsis: "end" | "middle" = "end",
): { text: string; size: number } {
  for (let size = maxSize; size >= minSize; size--) {
    if (textWidth(text, size) <= maxWidth) return { text, size };
  }
  return { text: truncate(text, ellipsis, (s) => textWidth(s, minSize) <= maxWidth), size: minSize };
}

/**
 * Greedy word-wrap at separators (`- _ . / space`), hard-splitting tokens wider than `maxWidth`.
 * Returns null when the text needs more than `maxLines` lines.
 */
export function wrapText(text: string, size: number, maxWidth: number, maxLines: number): string[] | null {
  const lines: string[] = [];
  let cur = "";
  for (let token of text.split(/(?<=[-_./ ])/)) {
    while (textWidth(token, size) > maxWidth) {
      const chars = [...token];
      let k = chars.length - 1;
      while (k > 1 && textWidth(chars.slice(0, k).join(""), size) > maxWidth) k--;
      if (cur) lines.push(cur.trimEnd());
      cur = "";
      lines.push(chars.slice(0, k).join(""));
      token = chars.slice(k).join("");
    }
    if (cur && textWidth(cur + token, size) > maxWidth) {
      lines.push(cur.trimEnd());
      cur = token;
    } else {
      cur += token;
    }
  }
  if (cur) lines.push(cur.trimEnd());
  return lines.length <= maxLines ? lines : null;
}

/** Like fitText, but may use up to `maxLines` wrapped lines before shrinking the font further. */
export function fitWrapped(
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  maxLines: number,
  ellipsis: "end" | "middle" = "end",
): { lines: string[]; size: number } {
  for (let size = maxSize; size >= minSize; size--) {
    const lines = wrapText(text, size, maxWidth, maxLines);
    if (lines) return { lines, size };
  }
  const cut = truncate(text, ellipsis, (s) => wrapText(s, minSize, maxWidth, maxLines) !== null);
  return { lines: wrapText(cut, minSize, maxWidth, maxLines) ?? [cut], size: minSize };
}

export interface TextLine {
  text: string;
  maxSize: number;
  minSize: number;
  bold?: boolean;
  ellipsis?: "end" | "middle";
  /** Wrap onto up to this many lines (default 1) before shrinking the font. */
  maxLines?: number;
  /** Extra vertical space (px) before this block. */
  gapBefore?: number;
}

const LINE_HEIGHT = 1.2;

/** Lay out fitted, centered text on a 144×144 key. Returns SVG `<text>` elements. */
export function textBlock(blocks: TextLine[]): string {
  const fitted = blocks.map((b) => {
    const f =
      (b.maxLines ?? 1) > 1
        ? fitWrapped(b.text, KEY_TEXT_WIDTH, b.maxSize, b.minSize, b.maxLines ?? 1, b.ellipsis)
        : (({ text, size }) => ({ lines: [text], size }))(fitText(b.text, KEY_TEXT_WIDTH, b.maxSize, b.minSize, b.ellipsis));
    return { ...f, bold: b.bold ?? false, gap: b.gapBefore ?? 0 };
  });
  const heights = fitted.map((b) => b.lines.length * b.size * LINE_HEIGHT + b.gap);
  let y = (144 - heights.reduce((a, c) => a + c, 0)) / 2;
  const out: string[] = [];
  fitted.forEach((b, i) => {
    let top = y + b.gap;
    y += heights[i];
    for (const line of b.lines) {
      out.push(
        `<text x="72" y="${(top + (b.size * LINE_HEIGHT) / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" ` +
        `font-family="sans-serif" font-size="${b.size}"${b.bold ? ` font-weight="bold"` : ""} fill="white">` +
        `${escapeXml(line)}</text>`,
      );
      top += b.size * LINE_HEIGHT;
    }
  });
  return out.join("");
}

/** Render a 144×144 button icon with a colored background and an SVG icon path. */
export function iconButton(color: string, iconPath: string): string {
  return svgDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">` +
    `<rect width="144" height="144" rx="16" fill="${escapeXml(color)}"/>` +
    `${iconPath}</svg>`,
  );
}
