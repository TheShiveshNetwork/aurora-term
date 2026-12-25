import { errorMessage } from "../errors";
import { type AgentMcpInfo, type AgentSkillInfo, system } from "../ipc";
import { workspaceDirectory } from "../workspace";

interface SlashOutcome {
  handled: boolean;
  assistantMessage?: string;
  goal?: string;
}

interface SlashContext {
  cwd: string;
  model?: string;
  isTaskRunning: boolean;
}

function formatListing<Item>(
  title: string,
  lists: { total: number; project: Item[]; global: Item[] },
  format: (item: Item) => string,
): string {
  const lines = (items: Item[]) => items.map((item) => `  ${format(item)}`).join("\n") || "  none";
  return `**${title} (${lists.total} total)**\n\nProject:\n${lines(lists.project)}\n\nGlobal:\n${lines(lists.global)}`;
}

function formatSkill({ name, path, description }: AgentSkillInfo): string {
  return `${name}  -  ${path}${description ? `  (${description})` : ""}`;
}

function formatServer({ name, type, command, args, url }: AgentMcpInfo): string {
  const start = command ? `  (cmd: ${[command, ...(args ?? [])].join(" ")})` : "";
  return `${name}  -  ${type}${start}${url ? `  (url: ${url})` : ""}`;
}

function looksLikePath(word: string): boolean {
  return /[\\/]/.test(word) || /\.[A-Za-z0-9]+$/.test(word);
}

async function runSideQuestion(question: string, { model, isTaskRunning }: SlashContext) {
  if (!question) return { assistantMessage: "Usage: /btw <message>" };
  if (!isTaskRunning) return { goal: question };
  // It does not end up in the thread of the task that runs.
  const { status, message } = await system.agentBtw(question, workspaceDirectory(), model);
  return { assistantMessage: message || (status === "completed" ? "OK" : "BTW request failed.") };
}

async function readFiles(rest: string, cwd: string) {
  const words = rest.split(/\s+/).filter(Boolean);
  const end = words.findIndex((word) => !looksLikePath(word));
  const paths = end === -1 ? words : words.slice(0, end);
  if (paths.length === 0) return { assistantMessage: "Usage: /file <path1> <path2> ..." };

  const { status, context, message } = await system.agentFileContext(paths, cwd);
  if (status !== "completed" || !context) return { assistantMessage: message || "Could not load file context." };
  const goal = words.slice(paths.length).join(" ") || "Review these files and report what you find.";
  return { goal: `[FILE CONTEXT]\n${context}\n\n${goal}` };
}

/** Runs the commands that the app itself answers: /skills, /mcp, /btw and /file. */
export async function resolveSlashCommand(input: string, context: SlashContext): Promise<SlashOutcome> {
  const [, name, rest = ""] = /^(\/\w+)(?:\s+(.*))?$/s.exec(input.trim()) ?? [];
  try {
    switch (name?.toLowerCase()) {
      case "/skills": {
        const skills = await system.agentSkills(context.cwd);
        return { handled: true, assistantMessage: formatListing("Skills", skills, formatSkill) };
      }
      case "/mcp": {
        const servers = await system.agentMcp(context.cwd);
        return { handled: true, assistantMessage: formatListing("MCP servers", servers, formatServer) };
      }
      case "/btw":
        return { handled: true, ...(await runSideQuestion(rest, context)) };
      case "/file":
        return { handled: true, ...(await readFiles(rest, context.cwd)) };
      default:
        return { handled: false };
    }
  } catch (error) {
    return { handled: true, assistantMessage: `The agent could not be reached: ${errorMessage(error)}` };
  }
}
