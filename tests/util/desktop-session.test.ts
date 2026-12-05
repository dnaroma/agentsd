import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desktopSessionUrl, findDesktopSessionId } from "../../src/util/desktop-session";

let root: string | null = null;

async function setup(files: Record<string, unknown>): Promise<string> {
  root = await mkdtemp(join(tmpdir(), "desktop-sessions-"));
  for (const [rel, data] of Object.entries(files)) {
    const path = join(root, rel);
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, typeof data === "string" ? data : JSON.stringify(data));
  }
  return root;
}

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = null;
});

describe("findDesktopSessionId", () => {
  it("maps a CLI session id to the desktop local id", async () => {
    const r = await setup({
      "acct/org/local_aaa.json": { sessionId: "local_aaa", cliSessionId: "cli-find-1", isArchived: false },
      "acct/org/local_bbb.json": { sessionId: "local_bbb", cliSessionId: "cli-other", isArchived: false },
    });
    expect(await findDesktopSessionId("cli-find-1", r)).toBe("local_aaa");
  });

  it("also matches lastAssistantCliSessionId", async () => {
    const r = await setup({
      "acct/org/local_ccc.json": { sessionId: "local_ccc", cliSessionId: "old", lastAssistantCliSessionId: "cli-find-2" },
    });
    expect(await findDesktopSessionId("cli-find-2", r)).toBe("local_ccc");
  });

  it("returns null for unknown, archived, or deleted sessions", async () => {
    const r = await setup({
      "acct/org/local_ddd.json": { sessionId: "local_ddd", cliSessionId: "cli-archived", isArchived: true },
      "acct/org/deleted_eee/local_eee.json": { sessionId: "local_eee", cliSessionId: "cli-deleted" },
    });
    expect(await findDesktopSessionId("cli-unknown", r)).toBeNull();
    expect(await findDesktopSessionId("cli-archived", r)).toBeNull();
    expect(await findDesktopSessionId("cli-deleted", r)).toBeNull();
  });

  it("rejects ids that are not a plain local_ id", async () => {
    const r = await setup({
      "acct/org/local_fff.json": { sessionId: "local_x&evil=1", cliSessionId: "cli-evil" },
    });
    expect(await findDesktopSessionId("cli-evil", r)).toBeNull();
  });

  it("skips malformed files and a missing root", async () => {
    const r = await setup({ "acct/org/local_ggg.json": "{not json cli-bad" });
    expect(await findDesktopSessionId("cli-bad", r)).toBeNull();
    expect(await findDesktopSessionId("cli-bad", join(r, "does-not-exist"))).toBeNull();
  });
});

describe("desktopSessionUrl", () => {
  it("builds the continue deep link", () => {
    expect(desktopSessionUrl("local_abc-123")).toBe("claude://code/continue?session=local_abc-123");
  });

  it("refuses ids that could alter the URL", () => {
    expect(() => desktopSessionUrl("local_x&session=last")).toThrow();
    expect(() => desktopSessionUrl("last")).toThrow();
  });
});
