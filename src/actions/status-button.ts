import { action } from "@elgato/streamdeck";
import { ManagedAction } from "./base";
import { State } from "../types";
import { escapeXml, svgDataUri, textBlock, type TextLine } from "../util/svg";

const AGENT_COLORS = ["#1f6feb", "#d29922", "#e16f24", "#da3633"];

/** "mcp__server__tool_name" → "tool_name": the server prefix only wastes key width. */
function shortenTool(tool: string): string {
  const m = tool.match(/^mcp__.*__(.+)$/);
  return m ? m[1] : tool;
}

function agentColor(count: number): string | null {
  if (count <= 0) return null;
  return AGENT_COLORS[Math.min(count - 1, AGENT_COLORS.length - 1)];
}

@action({ UUID: "com.paultyng.agentsd.status" })
export class StatusButton extends ManagedAction {
  protected render(): void {
    const session = this.manager?.activeSession;
    if (!session) {
      for (const act of this.actions) {
        act.setTitle("—");
        act.setImage(undefined);
      }
      return;
    }

    let label: string;
    switch (session.state) {
      case State.PROCESSING:
        label = "Working";
        break;
      case State.AWAITING_PERMISSION:
        label = "Permission?";
        break;
      case State.AWAITING_ELICITATION:
        label = "Question?";
        break;
      case State.IDLE:
        label = session.lastError ? "Error" : "Idle";
        break;
      default:
        label = session.state;
    }

    // Text is drawn into the image (not setTitle) so each line can be fitted to the key width.
    const lines: TextLine[] = [{ text: label, maxSize: 26, minSize: 18, bold: true }];
    if (session.state === State.PROCESSING && session.currentTool) {
      lines.push({ text: shortenTool(session.currentTool), maxSize: 22, minSize: 18, maxLines: 2 });
    }
    if (session.activeWork > 0) {
      lines.push({
        text: `${session.activeWork} agent${session.activeWork > 1 ? "s" : ""}`,
        maxSize: 20,
        minSize: 18,
        gapBefore: 8,
      });
    }

    const errorColor = session.state === State.IDLE && session.lastError ? "#da3633" : null;
    const color = errorColor ?? agentColor(session.activeWork);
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
