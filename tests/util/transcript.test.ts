import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extractModel, extractUsage, formatTokens, isRealModel } from "../../src/util/transcript";

let workDir: string | null = null;

async function writeJsonl(lines: unknown[]): Promise<string> {
  workDir = await mkdtemp(join(tmpdir(), "transcript-"));
  const path = join(workDir, "transcript.jsonl");
  await writeFile(path, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  return path;
}

afterEach(async () => {
  if (workDir) {
    await rm(workDir, { recursive: true, force: true });
    workDir = null;
  }
});

describe("extractModel", () => {
  it("returns the model from the most recent assistant message", async () => {
    const path = await writeJsonl([
      { type: "user", message: { role: "user", content: "hi" } },
      { type: "assistant", message: { role: "assistant", model: "claude-sonnet-4-6", content: "hi back" } },
      { type: "user", message: { role: "user", content: "follow up" } },
      { type: "assistant", message: { role: "assistant", model: "claude-opus-4-7", content: "ok" } },
    ]);
    expect(await extractModel(path)).toBe("claude-opus-4-7");
  });

  it("returns null when the file does not exist", async () => {
    expect(await extractModel("/nonexistent/path/transcript.jsonl")).toBeNull();
  });

  it("skips malformed lines and returns the first valid assistant model from the end", async () => {
    workDir = await mkdtemp(join(tmpdir(), "transcript-"));
    const path = join(workDir, "transcript.jsonl");
    await writeFile(
      path,
      [
        JSON.stringify({ type: "assistant", message: { model: "claude-sonnet-4-6" } }),
        "this is not json",
        JSON.stringify({ type: "user", message: { content: "hi" } }),
        "{broken",
      ].join("\n"),
    );
    expect(await extractModel(path)).toBe("claude-sonnet-4-6");
  });

  it("returns null when there are no assistant messages", async () => {
    const path = await writeJsonl([
      { type: "user", message: { content: "hi" } },
      { type: "user", message: { content: "anyone there?" } },
    ]);
    expect(await extractModel(path)).toBeNull();
  });

  it("returns null when assistant messages lack a model field", async () => {
    const path = await writeJsonl([
      { type: "assistant", message: { role: "assistant", content: "no model here" } },
    ]);
    expect(await extractModel(path)).toBeNull();
  });
});

describe("extractModel with synthetic messages", () => {
  it("skips <synthetic> assistant messages and returns the previous real model", async () => {
    const path = await writeJsonl([
      { type: "assistant", message: { role: "assistant", model: "claude-opus-5-5", content: "ok" } },
      { type: "assistant", isApiErrorMessage: true, message: { role: "assistant", model: "<synthetic>", content: "API Error: ECONNRESET" } },
    ]);
    expect(await extractModel(path)).toBe("claude-opus-5-5");
  });

  it("returns null when every assistant message is synthetic", async () => {
    const path = await writeJsonl([
      { type: "assistant", message: { role: "assistant", model: "<synthetic>", content: "x" } },
    ]);
    expect(await extractModel(path)).toBeNull();
  });
});

describe("isRealModel", () => {
  it("rejects placeholders and non-strings", () => {
    expect(isRealModel("<synthetic>")).toBe(false);
    expect(isRealModel("")).toBe(false);
    expect(isRealModel(undefined)).toBe(false);
    expect(isRealModel(null)).toBe(false);
    expect(isRealModel(42)).toBe(false);
  });

  it("accepts real model ids", () => {
    expect(isRealModel("claude-sonnet-5-5")).toBe(true);
  });
});

describe("extractUsage", () => {
  const assistant = (id: string, model: string, usage: Record<string, number>) => ({
    type: "assistant",
    message: { id, role: "assistant", model, usage },
  });

  it("de-duplicates by message id and reports the latest prompt size", async () => {
    const path = await writeJsonl([
      assistant("m1", "claude-opus-5-5", { input_tokens: 2, cache_read_input_tokens: 1000, cache_creation_input_tokens: 500, output_tokens: 100 }),
      assistant("m1", "claude-opus-5-5", { input_tokens: 2, cache_read_input_tokens: 1000, cache_creation_input_tokens: 500, output_tokens: 100 }),
      assistant("m2", "claude-opus-5-5", { input_tokens: 4, cache_read_input_tokens: 2000, cache_creation_input_tokens: 10, output_tokens: 50 }),
    ]);
    expect(await extractUsage(path)).toEqual({ contextTokens: 2014, outputTokens: 150 });
  });

  it("ignores synthetic and all-zero messages", async () => {
    const path = await writeJsonl([
      assistant("m1", "claude-opus-5-5", { input_tokens: 5, cache_read_input_tokens: 95, output_tokens: 20 }),
      assistant("m2", "<synthetic>", { input_tokens: 9999, output_tokens: 9999 }),
      assistant("m3", "claude-opus-5-5", { input_tokens: 0, output_tokens: 0 }),
    ]);
    expect(await extractUsage(path)).toEqual({ contextTokens: 100, outputTokens: 20 });
  });

  it("returns null for a missing file or a transcript without usage", async () => {
    expect(await extractUsage("/nonexistent/transcript.jsonl")).toBeNull();
    const path = await writeJsonl([{ type: "user", message: { role: "user", content: "hi" } }]);
    expect(await extractUsage(path)).toBeNull();
  });
});

describe("formatTokens", () => {
  it("abbreviates thousands and millions", () => {
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(12_345)).toBe("12.3k");
    expect(formatTokens(283_512)).toBe("284k");
    expect(formatTokens(1_250_000)).toBe("1.3M");
  });
});
