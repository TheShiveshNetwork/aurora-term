import { z } from 'zod';
import { defineTool } from './define-tool';

const isWindows = process.platform === 'win32';

const PLATFORM_NOTES = isWindows
  ? `Shell: Windows PowerShell (5.1)
- Chain dependent commands with \`cmd1; if ($?) { cmd2 }\`. This shell does not support \`&&\`.
- Use double quotes for interpolated strings (\`"Hello $name"\`), single quotes for verbatim strings.
- Prefer full cmdlet names like \`Get-ChildItem\`, \`Set-Content\` and \`Remove-Item\` over aliases.
- Call an executable whose path contains spaces with the call operator: \`& "path/to/exe" args\`.
- Escape special characters with the backtick character.`
  : `Shell: bash
- Chain dependent commands with \`&&\`. Use \`;\` only if it does not matter when an earlier one fails.`;

const USAGE = `${PLATFORM_NOTES}

Usage:
- Quote file paths that contain spaces.
- Before a command creates files or directories, verify that the parent directory exists.
- Do not separate commands with line breaks. Line breaks inside of quoted strings are fine.
- To run a command in another directory, use the \`workdir\` parameter instead of \`cd\`.
- The command runs in the terminal of the user. Long output is shortened to its start and end, so narrow it down.
- A command that takes longer than 30 seconds keeps running, and you get its output so far.
- Use the shell for all git operations, and \`gh pr create\` for pull requests.`;

const PREFERENCE = {
  terminal: `Executes a command in the terminal. The shell is your primary tool: use it whenever a command solves the problem directly. Dedicated tools like read_file or grep_search are optional.`,
  developer: `Executes a command in the terminal. Use it only for what no dedicated tool can do: builds, tests, git, package managers and processes.
- To find files use glob, and to search in them grep_search.
- To read files use read_file, to change them patch_file, and to create them write_file.
- To tell the user something, answer directly instead of printing it.`,
};

const resultSchema = z.object({ stdout: z.string(), stderr: z.string(), exitCode: z.number() });

function createShellTool(role: keyof typeof PREFERENCE) {
  return defineTool({
    id: `shell_${role}`,
    description: `${PREFERENCE[role]}\n\n${USAGE}`,
    input: z.object({
      command: z.string().min(1).describe('The command to execute.'),
      explanation: z.string().describe('Brief explanation of what this command accomplishes.'),
      workdir: z.string().optional().describe('The directory to run the command in. Defaults to the current one.'),
    }),
    needsApproval: true,
    // The app has run the command already, in the terminal of the session.
    execute: async (_input, result) => {
      const output = resultSchema.parse(result);
      return { success: output.exitCode === 0, ...output };
    },
  });
}

export const terminalShellTool = createShellTool('terminal');
export const developerShellTool = createShellTool('developer');

/** Moves the `workdir` of a shell call into its command, as the app only runs the command. */
export function withWorkingDirectory(args: Record<string, unknown>, windows = isWindows): Record<string, unknown> {
  const { workdir, ...rest } = args;
  if (typeof workdir !== 'string' || !workdir || typeof rest.command !== 'string') return args;
  const command = windows
    ? `Set-Location -LiteralPath '${workdir.replaceAll("'", "''")}'; if ($?) { ${rest.command} }`
    : `cd '${workdir.replaceAll("'", "'\\''")}' && ${rest.command}`;
  return { ...rest, command };
}
