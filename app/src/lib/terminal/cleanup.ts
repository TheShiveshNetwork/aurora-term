const ANSI_REGEX = /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g;

/** The line that `lib/shell.ts` prints before each prompt, and the echo of the command for it. */
const PROMPT_LINES = /(?:\r?\n)?(?:__AURORA_CWD__[^\r\n]*|.*(?:Write-Host|echo)\s+["']?__AURORA_CWD__[^\r\n]*)/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_REGEX, "");
}

interface CleanOptions {
  /**
   * Collapse WinPS Clear-Host erase-walk runs (`\x1b[K\r\n` repetitions).
   *
   * WinPS 5.1 `cls` emulates a clear by walking the cursor from its current row
   * to the bottom of the screen, erasing each line. When the walk exactly fills
   * the viewport, xterm scrolls the buffer (baseY >= 1) AFTER the fresh prompt
   * has been written, and WinPS's absolute `\x1b[<row>;<col>H` tail then lands
   * one row below the prompt - so the next command types on its own row,
   * leaving a stranded duplicate prompt line.
   *
   * The app clears the screen locally (terminal-clear → `\x1b[3J\x1b[H\x1b[2J`)
   * before the shell's clear output arrives, so the walk is redundant there:
   * collapsing its runs keeps the buffer from scrolling and the absolute cursor
   * placement aligned with the prompt. Must only be enabled for clear streams
   * that follow a local clear (script-triggered clears still rely on the walk).
   *
   * The collapse is intentionally NOT gated on `\x1b[3J` being present in the
   * same chunk: the clear stream can arrive split across pty reads, and the
   * caller's `collapseClearWalk` flag already encodes "a local clear just
   * happened". The caller is responsible for arming this flag for the whole
   * clear stream (via a short grace window after the sentinel prompt), since a
   * second walk chunk can arrive after the sentinel has been captured.
   */
  collapseClearWalk?: boolean;
}

export function cleanPtyData(data: string, { collapseClearWalk = false }: CleanOptions = {}): string {
  const clean = data.replace(PROMPT_LINES, "");
  return collapseClearWalk ? clean.replace(/(?:\x1b\[K\r\n)+/g, "\x1b[K\r\n") : clean;
}
