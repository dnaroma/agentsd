import { describe, it, expect } from "vitest";
import { escapeXml, svgDataUri, iconButton, fitText, wrapText, fitWrapped, textWidth, textBlock, KEY_TEXT_WIDTH } from "../../src/util/svg";

describe("svg.escapeXml", () => {
  it("escapes all five XML entities", () => {
    expect(escapeXml(`& < > " '`)).toBe("&amp; &lt; &gt; &quot; &apos;");
  });

  it("leaves plain text alone", () => {
    expect(escapeXml("hello world 123")).toBe("hello world 123");
  });
});

describe("svg.svgDataUri", () => {
  it("returns a data: URI with URL-encoded content", () => {
    const uri = svgDataUri("<svg/>");
    expect(uri).toBe("data:image/svg+xml,%3Csvg%2F%3E");
  });
});

describe("svg.iconButton", () => {
  it("composes a 144×144 SVG with the given color and icon path", () => {
    const uri = iconButton("#ff0000", `<circle cx="72" cy="72" r="32" fill="white"/>`);
    expect(uri.startsWith("data:image/svg+xml,")).toBe(true);
    const decoded = decodeURIComponent(uri.slice("data:image/svg+xml,".length));
    expect(decoded).toContain('width="144"');
    expect(decoded).toContain('height="144"');
    expect(decoded).toContain('fill="#ff0000"');
    expect(decoded).toContain(`<circle cx="72" cy="72" r="32" fill="white"/>`);
  });

  it("escapes the color string to avoid SVG injection", () => {
    const uri = iconButton(`"/><script>x</script><foo color="`, `<g/>`);
    const decoded = decodeURIComponent(uri.slice("data:image/svg+xml,".length));
    expect(decoded).not.toContain("<script>");
    expect(decoded).toContain("&quot;");
  });
});

describe("svg.fitText", () => {
  it("keeps short text at the max size", () => {
    expect(fitText("Idle", KEY_TEXT_WIDTH, 24, 15)).toEqual({ text: "Idle", size: 24 });
  });

  it("shrinks the font before truncating", () => {
    const r = fitText("Permission?", KEY_TEXT_WIDTH, 24, 15);
    expect(r.text).toBe("Permission?");
    expect(r.size).toBeLessThan(24);
    expect(textWidth(r.text, r.size)).toBeLessThanOrEqual(KEY_TEXT_WIDTH);
  });

  it("truncates at the end when it cannot fit at the min size", () => {
    const r = fitText("streamdeck__list_actions_with_a_very_long_name", KEY_TEXT_WIDTH, 20, 13);
    expect(r.size).toBe(13);
    expect(r.text.endsWith("…")).toBe(true);
    expect(r.text.startsWith("streamdeck")).toBe(true);
    expect(textWidth(r.text, r.size)).toBeLessThanOrEqual(KEY_TEXT_WIDTH);
  });

  it("keeps both ends when truncating in the middle", () => {
    const r = fitText("scratch-2026-12-05-fbed51-extra-long-suffix", KEY_TEXT_WIDTH, 22, 13, "middle");
    expect(r.text).toContain("…");
    expect(r.text.startsWith("scr")).toBe(true);
    expect(r.text.endsWith("ffix")).toBe(true);
    expect(textWidth(r.text, r.size)).toBeLessThanOrEqual(KEY_TEXT_WIDTH);
  });

  it("counts CJK characters as full-width", () => {
    const r = fitText("这是一个很长的项目目录名称", KEY_TEXT_WIDTH, 22, 13);
    expect(textWidth(r.text, r.size)).toBeLessThanOrEqual(KEY_TEXT_WIDTH);
  });

  it("handles empty text", () => {
    expect(fitText("", KEY_TEXT_WIDTH, 22, 13)).toEqual({ text: "", size: 22 });
  });
});

describe("svg.textBlock", () => {
  it("centers a single line vertically and horizontally", () => {
    const out = textBlock([{ text: "Hi", maxSize: 20, minSize: 20 }]);
    expect(out).toContain(`x="72"`);
    expect(out).toContain(`y="72.0"`);
  });

  it("escapes text content", () => {
    expect(textBlock([{ text: "<b>", maxSize: 20, minSize: 20 }])).toContain("&lt;b&gt;");
  });

  it("emits one element per line", () => {
    const out = textBlock([
      { text: "Working", maxSize: 24, minSize: 15, bold: true },
      { text: "Bash", maxSize: 20, minSize: 13 },
      { text: "2 agents", maxSize: 18, minSize: 13, gapBefore: 10 },
    ]);
    expect(out.match(/<text /g)).toHaveLength(3);
    expect(out.match(/font-weight="bold"/g)).toHaveLength(1);
  });
});

describe("svg.wrapText", () => {
  it("wraps at separators, keeping the separator on the earlier line", () => {
    expect(wrapText("scratch-2026-12-05-fbed51", 22, KEY_TEXT_WIDTH, 3)).toEqual(["scratch-", "2026-12-", "05-fbed51"]);
  });

  it("returns a single line when it fits", () => {
    expect(wrapText("agentsd", 24, KEY_TEXT_WIDTH, 3)).toEqual(["agentsd"]);
  });

  it("hard-splits tokens wider than the key", () => {
    const lines = wrapText("abcdefghijklmnopqrstuvwxyz0123456789", 22, KEY_TEXT_WIDTH, 5);
    expect(lines && lines.length).toBeGreaterThan(1);
    for (const l of lines ?? []) expect(textWidth(l, 22)).toBeLessThanOrEqual(KEY_TEXT_WIDTH);
    expect((lines ?? []).join("")).toBe("abcdefghijklmnopqrstuvwxyz0123456789");
  });

  it("returns null when more lines are needed than allowed", () => {
    expect(wrapText("scratch-2026-12-05-fbed51", 22, KEY_TEXT_WIDTH, 2)).toBeNull();
  });
});

describe("svg.fitWrapped", () => {
  it("prefers wrapping at a large size over shrinking", () => {
    const r = fitWrapped("scratch-2026-12-05-fbed51", KEY_TEXT_WIDTH, 26, 20, 3, "middle");
    expect(r.size).toBeGreaterThanOrEqual(20);
    expect(r.lines.length).toBeGreaterThan(1);
    expect(r.lines.join("")).toBe("scratch-2026-12-05-fbed51");
  });

  it("ellipsizes in the middle at the min size when it cannot fit", () => {
    const text = "very-long-workspace-name-with-many-parts-and-a-distinct-tail-xyz789";
    const r = fitWrapped(text, KEY_TEXT_WIDTH, 26, 20, 3, "middle");
    expect(r.size).toBe(20);
    expect(r.lines.length).toBeLessThanOrEqual(3);
    const joined = r.lines.join("");
    expect(joined).toContain("…");
    expect(joined.startsWith("very")).toBe(true);
    expect(joined.endsWith("xyz789")).toBe(true);
    for (const l of r.lines) expect(textWidth(l, 20)).toBeLessThanOrEqual(KEY_TEXT_WIDTH);
  });

  it("handles CJK without separators", () => {
    const r = fitWrapped("中文项目目录名称很长很长很长", KEY_TEXT_WIDTH, 26, 20, 3, "middle");
    expect(r.lines.length).toBeLessThanOrEqual(3);
    for (const l of r.lines) expect(textWidth(l, r.size)).toBeLessThanOrEqual(KEY_TEXT_WIDTH);
  });
});

describe("svg.textBlock wrapping", () => {
  it("emits one element per wrapped line", () => {
    const out = textBlock([{ text: "scratch-2026-12-05-fbed51", maxSize: 26, minSize: 20, maxLines: 3 }]);
    expect(out.match(/<text /g)).toHaveLength(3);
  });
});
