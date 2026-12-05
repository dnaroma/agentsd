import { readFile } from "node:fs/promises";

/**
 * Claude Code tags locally generated assistant messages (API errors, interrupts, ...) with a
 * placeholder model such as "<synthetic>". That is not a model worth showing.
 */
export function isRealModel(model: unknown): model is string {
  return typeof model === "string" && model !== "" && !model.startsWith("<");
}

/**
 * Extract the model identifier from a Claude Code transcript JSONL file.
 * Scans from the end to find the most recent assistant message with a real model field.
 */
export async function extractModel(transcriptPath: string): Promise<string | null> {
  // TODO: for large transcripts, use a reverse/streaming reader instead of loading the whole file
  let data: string;
  try {
    data = await readFile(transcriptPath, "utf-8");
  } catch {
    return null;
  }

  const lines = data.trimEnd().split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const record = JSON.parse(lines[i]);
      if (record.type === "assistant" && isRealModel(record.message?.model)) {
        return record.message.model;
      }
    } catch {
      // skip malformed lines
    }
  }
  return null;
}

export interface UsageSummary {
  /** Tokens in the prompt of the latest real request: input + cache read + cache creation. */
  contextTokens: number;
  /** Output tokens summed over every distinct assistant message. */
  outputTokens: number;
}

/**
 * Summarise token usage from a Claude Code transcript JSONL file.
 * A message with several content blocks is written as several lines sharing one id and one
 * usage object, so records are de-duplicated by message id. Locally generated messages
 * (zero usage / placeholder model) are ignored.
 */
export async function extractUsage(transcriptPath: string): Promise<UsageSummary | null> {
  let data: string;
  try {
    data = await readFile(transcriptPath, "utf-8");
  } catch {
    return null;
  }

  const seen = new Set<string>();
  let contextTokens = 0;
  let outputTokens = 0;
  let found = false;
  for (const line of data.split("\n")) {
    if (!line) continue;
    try {
      const record = JSON.parse(line);
      const msg = record.message;
      if (record.type !== "assistant" || !isRealModel(msg?.model) || !msg.usage) continue;
      if (typeof msg.id === "string") {
        if (seen.has(msg.id)) continue;
        seen.add(msg.id);
      }
      const u = msg.usage;
      const context = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
      const output = u.output_tokens ?? 0;
      if (context === 0 && output === 0) continue;
      contextTokens = context;
      outputTokens += output;
      found = true;
    } catch {
      // skip malformed lines
    }
  }
  return found ? { contextTokens, outputTokens } : null;
}

/** 1234 → "1.2k", 1_250_000 → "1.3M". */
export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${n >= 100_000 ? Math.round(n / 1_000) : (n / 1_000).toFixed(1)}k`;
  return String(n);
}
