import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/** Claude desktop only accepts ids of this shape in `claude://code/continue?session=`. */
const LOCAL_ID = /^local_[A-Za-z0-9-]{1,64}$/;

/** Where Claude desktop keeps one `local_<id>.json` per Code-tab session (under <account>/<org>/). */
export const DESKTOP_SESSIONS_ROOT = join(homedir(), "Library", "Application Support", "Claude", "claude-code-sessions");

const cache = new Map<string, string>();

async function listSessionFiles(dir: string, depth = 0): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const e of entries) {
    const path = join(dir, e.name);
    if (e.isFile() && /^local_.+\.json$/.test(e.name)) files.push(path);
    else if (e.isDirectory() && depth < 2 && !e.name.startsWith("deleted_")) files.push(...(await listSessionFiles(path, depth + 1)));
  }
  return files;
}

/**
 * Map a Claude Code session id (what hooks report) to the desktop app's own session id (`local_…`).
 * Returns null for sessions the desktop app doesn't know (e.g. started from a terminal) or archived ones.
 */
export async function findDesktopSessionId(
  cliSessionId: string,
  root: string = DESKTOP_SESSIONS_ROOT,
): Promise<string | null> {
  const cached = cache.get(cliSessionId);
  if (cached) return cached;

  for (const file of await listSessionFiles(root)) {
    let text: string;
    try {
      text = await readFile(file, "utf-8");
    } catch {
      continue;
    }
    if (!text.includes(cliSessionId)) continue; // cheap pre-filter before parsing a large JSON file
    try {
      const d = JSON.parse(text);
      const matches = d.cliSessionId === cliSessionId || d.lastAssistantCliSessionId === cliSessionId;
      if (matches && !d.isArchived && typeof d.sessionId === "string" && LOCAL_ID.test(d.sessionId)) {
        cache.set(cliSessionId, d.sessionId);
        return d.sessionId;
      }
    } catch {
      // unreadable or partially written file: skip
    }
  }
  return null;
}

/** Deep link that makes Claude desktop open that session. Only call with an id from findDesktopSessionId. */
export function desktopSessionUrl(localId: string): string {
  if (!LOCAL_ID.test(localId)) throw new Error(`Invalid desktop session id: ${localId}`);
  return `claude://code/continue?session=${localId}`;
}
