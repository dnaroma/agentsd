import streamDeck, { type KeyDownEvent, type WillAppearEvent, type WillDisappearEvent, action } from "@elgato/streamdeck";
import { execFile } from "node:child_process";
import { ManagedAction } from "./base";
import { fetchCiStatus, type CiStatus } from "../util/ci";
import { escapeXml, svgDataUri, textBlock, type TextLine } from "../util/svg";

const POLL_MS = 60_000;

const COLORS = { pass: "#2ea043", fail: "#da3633", pending: "#d29922", merged: "#8957e5" } as const;

/**
 * Shows CI state of the pull request for the selected session's branch (via `gh`, read-only).
 * Press to open the PR in the browser.
 */
@action({ UUID: "com.paultyng.agentsd.ci" })
export class CiButton extends ManagedAction {
  private timer: ReturnType<typeof setInterval> | null = null;
  private inFlight = false;
  private cwd: string | null = null;
  private status: CiStatus | null = null;
  private ciListenersBound = false;

  override onWillAppear(ev: WillAppearEvent): void {
    super.onWillAppear(ev);
    if (!this.ciListenersBound && this.manager) {
      this.manager.on("activeSessionChanged", () => void this.refresh());
      this.manager.on("sessionUpdated", (_s, event) => {
        if (event === "Stop") void this.refresh();
      });
      this.ciListenersBound = true;
    }
    this.timer ??= setInterval(() => void this.refresh(), POLL_MS);
    void this.refresh();
  }

  override onWillDisappear(_ev: WillDisappearEvent): void {
    // The SDK has already dropped this key from `actions` when this fires.
    if (this.actions.length === 0 && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  override onKeyDown(_ev: KeyDownEvent): void {
    const url = this.status?.prUrl;
    if (url) {
      execFile("open", [url], (err) => err && streamDeck.logger.warn(`Failed to open PR: ${err}`));
    } else {
      void this.refresh();
    }
  }

  private async refresh(): Promise<void> {
    const cwd = this.manager?.activeSession?.cwd;
    if (!cwd || cwd === "unknown" || this.inFlight) {
      if (!cwd || cwd === "unknown") {
        this.cwd = null;
        this.status = null;
        this.render();
      }
      return;
    }
    this.inFlight = true;
    try {
      const status = await fetchCiStatus(cwd);
      // Ignore the answer if the selection moved while `gh` was running.
      if (this.manager?.activeSession?.cwd === cwd) {
        this.cwd = cwd;
        this.status = status;
        this.render();
      }
    } finally {
      this.inFlight = false;
    }
  }

  protected render(): void {
    const status = this.cwd ? this.status : null;
    let color: string | null = null;
    const lines: TextLine[] = [];

    if (!status) {
      lines.push({ text: "CI", maxSize: 26, minSize: 18, bold: true }, { text: "—", maxSize: 22, minSize: 18 });
    } else if (status.prNumber === null) {
      lines.push({ text: "No PR", maxSize: 26, minSize: 18, bold: true });
    } else if (status.merged) {
      color = COLORS.merged;
      lines.push({ text: `PR #${status.prNumber}`, maxSize: 26, minSize: 18, bold: true }, { text: "Merged", maxSize: 22, minSize: 18 });
    } else {
      const label = { pass: "Passing", fail: "Failing", pending: "Running", none: "No checks" }[status.checks];
      if (status.checks !== "none") color = COLORS[status.checks];
      lines.push({ text: `PR #${status.prNumber}`, maxSize: 26, minSize: 18, bold: true }, { text: label, maxSize: 22, minSize: 18 });
    }

    const image = svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">` +
      (color ? `<rect width="144" height="144" rx="16" fill="${escapeXml(color)}"/>` : "") +
      `${textBlock(lines)}</svg>`,
    );
    for (const act of this.actions) {
      act.setTitle("");
      act.setImage(image);
    }
  }
}
