/**
 * The agent answers with `{"status", "planning", "conclusion", "message"}`.
 * Only `message` may reach the chat, also when the model sends an answer that is
 * cut off, wrapped twice or not valid JSON.
 */
export function sanitizeMessage(raw: string): string {
  const text = raw.trim();
  if (!text.startsWith("{")) return raw;

  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object") {
      const fields = parsed as Record<string, unknown>;
      const message = [fields.message, fields.content].find(
        (value): value is string => typeof value === "string" && value.trim() !== "",
      );
      if (message) return sanitizeMessage(message);
      if (typeof fields.status === "string") {
        return "⚠️ The agent returned an incomplete or malformed response (missing message content).";
      }
    }
  } catch {
    // Not valid JSON, but the text can still be in there.
  }

  const message = extractField(text, "message") || extractField(text, "content");
  return message || "⚠️ The agent returned a malformed response that could not be parsed.";
}

/** Reads a string from JSON that can be cut off or contain quotes without a backslash. */
function extractField(source: string, field: string): string {
  const start = new RegExp(`"${field}"\\s*:\\s*"`).exec(source);
  if (!start) return "";

  let value = "";
  for (let i = start.index + start[0].length; i < source.length; i++) {
    const character = source.charAt(i);
    if (character === "\\") {
      value += character + source.charAt(++i);
    } else if (character === '"' && /^\s*(?:[,}]|$)/.test(source.slice(i + 1))) {
      break;
    } else {
      value += character;
    }
  }
  return unescapeJson(value).trim();
}

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r" };

function unescapeJson(value: string): string {
  return value.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, escape: string) =>
    escape.length > 1 ? String.fromCharCode(parseInt(escape.slice(1), 16)) : (ESCAPES[escape] ?? escape),
  );
}
