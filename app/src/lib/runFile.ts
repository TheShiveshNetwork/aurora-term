import { notifyError } from "./notify";
import { isWindowsPlatform, quoteArgument } from "./shell";
import { openTerminal } from "./tabs";
import { runCommand } from "./terminal/commands";

function commandFor(filePath: string): string | null {
  const isPowerShell = isWindowsPlatform();
  const file = quoteArgument(filePath, isPowerShell);
  switch (filePath.split(".").pop()?.toLowerCase()) {
    case "py":
      return `python ${file}`;
    case "js":
      return `node ${file}`;
    case "ts":
      return `ts-node ${file}`;
    case "rs":
      return "cargo run";
    case "sh":
      return `bash ${file}`;
    case "bat":
      return isPowerShell ? `& ${file}` : null;
    case "ps1":
      return isPowerShell ? `& ${file}` : `pwsh ${file}`;
    default:
      return null;
  }
}

/** Runs a script in a new terminal. */
export async function runFile(filePath: string) {
  const command = commandFor(filePath);
  if (!command) {
    notifyError("This kind of file cannot be run.");
    return;
  }
  const sessionId = await openTerminal();
  if (sessionId) await runCommand(sessionId, command).catch(notifyError);
}
