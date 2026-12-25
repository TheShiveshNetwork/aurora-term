import { createWriteStream, mkdirSync, type WriteStream } from 'node:fs';
import { dirname } from 'node:path';

const LEVELS = ['trace', 'debug', 'info', 'warn', 'error'] as const;
type LogLevel = (typeof LEVELS)[number];

const COLORS: Record<LogLevel, string> = {
  trace: '\x1b[90m',
  debug: '\x1b[36m',
  info: '\x1b[32m',
  warn: '\x1b[33m',
  error: '\x1b[31m',
};
const RESET = '\x1b[0m';
const DIM = '\x1b[2m';

let minimumLevel: LogLevel = 'info';
let isPretty = false;
let logFile: WriteStream | null = null;

function reportFileError(path: string, error: unknown) {
  logFile = null;
  process.stderr.write(`Failed to write the log file ${path}: ${error}\n`);
}

/** Call this once, before anything is logged. */
export function configureLogger(options: { level?: string; pretty: boolean; filePath?: string }) {
  minimumLevel = LEVELS.find((level) => level === options.level) ?? 'info';
  isPretty = options.pretty;
  const { filePath } = options;
  if (!filePath) return;
  try {
    mkdirSync(dirname(filePath), { recursive: true });
    logFile = createWriteStream(filePath, { flags: 'a' });
    logFile.on('error', (error) => reportFileError(filePath, error));
  } catch (error) {
    reportFileError(filePath, error);
  }
}

type Context = Record<string, unknown>;

function formatPretty(level: LogLevel, message: string, context: Context): string {
  const time = new Date().toLocaleTimeString('en-US', { hour12: false });
  const details = Object.keys(context).length > 0 ? ` ${DIM}${JSON.stringify(context)}${RESET}` : '';
  return `${DIM}${time}${RESET} ${COLORS[level]}${level.toUpperCase().padEnd(5)}${RESET} ${message}${details}`;
}

/** Do not log prompts, answers, commands or file contents: the log file is not private to the user. */
class Logger {
  constructor(private readonly context: Context = {}) {}

  child(context: Context): Logger {
    return new Logger({ ...this.context, ...context });
  }

  debug(message: string, context?: Context) {
    this.write('debug', message, context);
  }

  info(message: string, context?: Context) {
    this.write('info', message, context);
  }

  warn(message: string, context?: Context) {
    this.write('warn', message, context);
  }

  error(message: string, context?: Context) {
    this.write('error', message, context);
  }

  private write(level: LogLevel, message: string, context?: Context) {
    if (LEVELS.indexOf(level) < LEVELS.indexOf(minimumLevel)) return;
    const merged = { ...this.context, ...context };
    const line = JSON.stringify({ time: new Date().toISOString(), level, msg: message, context: merged });
    const output = level === 'error' ? process.stderr : process.stdout;
    output.write(`${isPretty ? formatPretty(level, message, merged) : line}\n`);
    logFile?.write(`${line}\n`);
  }
}

export const rootLogger = new Logger();
