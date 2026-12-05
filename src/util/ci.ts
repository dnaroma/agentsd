import { execFile } from "node:child_process";

export type CiState = "pass" | "fail" | "pending" | "none";

export interface CiStatus {
  /** Open PR for the checked-out branch, or null when there is none. */
  prNumber: number | null;
  prUrl: string | null;
  merged: boolean;
  checks: CiState;
}

const FAILED_CONCLUSIONS = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "STARTUP_FAILURE", "ACTION_REQUIRED"]);
const FAILED_STATES = new Set(["FAILURE", "ERROR"]);
const PENDING_STATES = new Set(["PENDING", "EXPECTED"]);

/**
 * Reduce `gh pr view --json statusCheckRollup` to one state. The rollup mixes CheckRun entries
 * (status + conclusion) and legacy StatusContext entries (state). Skipped and neutral runs pass.
 */
export function summarizeChecks(rollup: unknown): CiState {
  if (!Array.isArray(rollup) || rollup.length === 0) return "none";
  let pending = false;
  for (const item of rollup) {
    if (typeof item !== "object" || item === null) continue;
    const { status, conclusion, state } = item as Record<string, unknown>;
    if (typeof conclusion === "string" && FAILED_CONCLUSIONS.has(conclusion)) return "fail";
    if (typeof state === "string" && FAILED_STATES.has(state)) return "fail";
    if (typeof status === "string" && status !== "COMPLETED") pending = true;
    if (typeof state === "string" && PENDING_STATES.has(state)) pending = true;
  }
  return pending ? "pending" : "pass";
}

/** Only ever open GitHub pull-request pages, whatever `gh` returned. */
export function isGithubUrl(url: unknown): url is string {
  return typeof url === "string" && /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+$/.test(url);
}

/** Parse `gh pr view --json number,url,state,statusCheckRollup` output. */
export function parsePrView(stdout: string): CiStatus | null {
  try {
    const pr = JSON.parse(stdout);
    if (typeof pr?.number !== "number") return null;
    return {
      prNumber: pr.number,
      prUrl: isGithubUrl(pr.url) ? pr.url : null,
      merged: pr.state === "MERGED",
      checks: summarizeChecks(pr.statusCheckRollup),
    };
  } catch {
    return null;
  }
}

const NO_PR: CiStatus = { prNumber: null, prUrl: null, merged: false, checks: "none" };

/**
 * Read-only: asks `gh` about the PR for the branch checked out in `cwd`.
 * Resolves null when the status cannot be determined (no `gh`, offline, not a repo, ...).
 */
export function fetchCiStatus(cwd: string): Promise<CiStatus | null> {
  return new Promise((resolve) => {
    execFile(
      "gh",
      ["pr", "view", "--json", "number,url,state,statusCheckRollup"],
      {
        cwd,
        timeout: 15_000,
        // A Stream Deck plugin does not inherit the login shell's PATH, so add Homebrew's.
        env: { ...process.env, PATH: `${process.env.PATH ?? ""}:/opt/homebrew/bin:/usr/local/bin`, GH_PROMPT_DISABLED: "1" },
      },
      (err, stdout, stderr) => {
        if (err) {
          resolve(/no pull requests found/i.test(String(stderr)) ? NO_PR : null);
          return;
        }
        resolve(parsePrView(stdout));
      },
    );
  });
}
