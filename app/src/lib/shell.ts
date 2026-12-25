/**
 * Prints the folder and the exit code before each prompt, which is how the app
 * knows that a command is done. The user's own prompt (Oh My Posh, Starship, ...)
 * is shown after it. `$?` has to be read first, because each statement sets it,
 * and `$LastExitCode` keeps the code of the last program that ran.
 */
const POWERSHELL_PROMPT = `$global:auroraOriginalPrompt = (Get-Command prompt -ErrorAction SilentlyContinue).ScriptBlock; function prompt { $succeeded = $?; $code = if ($succeeded) { 0 } elseif ($global:LastExitCode) { $global:LastExitCode } else { 1 }; Write-Host ('__AURORA_CWD__=' + $ExecutionContext.SessionState.Path.CurrentLocation + ';EXIT_CODE=' + $code); if ($global:auroraOriginalPrompt) { & $global:auroraOriginalPrompt } else { return ($ExecutionContext.SessionState.Path.CurrentLocation + '> ') } }; Clear-Host`;

/** `$(pwd)` instead of `$PWD` would reset `$?`. */
const BASH_PROMPT = 'echo "__AURORA_CWD__=$PWD;EXIT_CODE=$?"';

interface ShellLaunch {
  shell: string;
  args: string[];
  env: Record<string, string>;
}

export function isWindowsPlatform(): boolean {
  return window.navigator.userAgent.includes("Windows");
}

export function getDefaultShellLaunch(): ShellLaunch {
  return isWindowsPlatform()
    ? { shell: "powershell.exe", args: ["-NoLogo", "-NoExit", "-Command", POWERSHELL_PROMPT], env: {} }
    : { shell: "bash", args: [], env: { PROMPT_COMMAND: BASH_PROMPT } };
}

/** Quotes an argument, because a file name can contain characters that shells run. */
export function quoteArgument(argument: string, isPowerShell: boolean): string {
  // PowerShell also ends a string at these typographic quotes.
  return isPowerShell
    ? `'${argument.replace(/['\u2018-\u201B]/g, "$&$&")}'`
    : `'${argument.replace(/'/g, "'\\''")}'`;
}

export function changeDirectoryCommand(path: string, isPowerShell: boolean): string {
  const quoted = quoteArgument(path, isPowerShell);
  return isPowerShell ? `Set-Location -LiteralPath ${quoted}` : `cd -- ${quoted}`;
}
