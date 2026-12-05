import streamDeck, { type KeyDownEvent, action } from "@elgato/streamdeck";
import { execFile } from "node:child_process";
import { focusClaudeDesktop } from "../util/applescript";
import { desktopSessionUrl, findDesktopSessionId } from "../util/desktop-session";
import { iconButton } from "../util/svg";
import { ManagedAction } from "./base";

function openUrl(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("open", [url], (err) => (err ? reject(err) : resolve()));
  });
}

/**
 * Brings Claude desktop to the front. If the selected session (the one the Session key shows) is
 * a Code-tab session in Claude desktop, also opens it via the app's `claude://code/continue` link.
 * Falls back to just activating the app when the session can't be resolved.
 */
@action({ UUID: "com.paultyng.agentsd.focus" })
export class FocusButton extends ManagedAction {
  override async onKeyDown(_ev: KeyDownEvent): Promise<void> {
    try {
      const sessionId = this.manager?.activeSession?.id;
      const localId = sessionId ? await findDesktopSessionId(sessionId) : null;
      if (localId) {
        try {
          await openUrl(desktopSessionUrl(localId));
          return;
        } catch (err) {
          streamDeck.logger.warn(`Failed to open session link, activating app instead: ${err}`);
        }
      }
      await focusClaudeDesktop();
    } catch (err) {
      streamDeck.logger.warn(`Failed to focus Claude desktop: ${err}`);
    }
  }

  // The manifest's icon files are not shipped, so draw the key: a target ring with crosshair ticks.
  protected render(): void {
    const icon = iconButton(
      "#1f6feb",
      `<circle cx="72" cy="58" r="28" stroke="white" stroke-width="8" fill="none"/>` +
      `<circle cx="72" cy="58" r="8" fill="white"/>` +
      `<path d="M72 14 V30 M72 86 V102 M28 58 H44 M100 58 H116" stroke="white" stroke-width="8" stroke-linecap="round"/>`,
    );
    for (const act of this.actions) {
      act.setTitle("Focus");
      act.setImage(icon);
    }
  }
}
