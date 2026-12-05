import { action } from "@elgato/streamdeck";
import { ManagedAction } from "./base";
import { escapeXml, svgDataUri, textBlock } from "../util/svg";
import { formatTokens } from "../util/transcript";

/** Prompt size at which the key turns amber / red. Context windows differ by model, so these are absolute. */
const WARN_TOKENS = 150_000;
const ALERT_TOKENS = 400_000;

@action({ UUID: "com.paultyng.agentsd.usage" })
export class UsageButton extends ManagedAction {
  protected render(): void {
    const usage = this.manager?.activeSession?.usage;
    if (!usage) {
      for (const act of this.actions) {
        act.setTitle("—");
        act.setImage(undefined);
      }
      return;
    }

    const color =
      usage.contextTokens >= ALERT_TOKENS ? "#da3633" : usage.contextTokens >= WARN_TOKENS ? "#d29922" : null;
    const image = svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">` +
      (color ? `<rect width="144" height="144" rx="16" fill="${escapeXml(color)}"/>` : "") +
      textBlock([
        { text: "Context", maxSize: 20, minSize: 18 },
        { text: formatTokens(usage.contextTokens), maxSize: 34, minSize: 22, bold: true },
        { text: `${formatTokens(usage.outputTokens)} out`, maxSize: 20, minSize: 18, gapBefore: 6 },
      ]) +
      `</svg>`,
    );
    for (const act of this.actions) {
      act.setTitle("");
      act.setImage(image);
    }
  }
}
