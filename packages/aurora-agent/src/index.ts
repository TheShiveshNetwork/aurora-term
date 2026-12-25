import './load-env';
import { configureLogger } from './logger';
import { startServer } from './server';

const DEFAULT_PORT = 4096;

configureLogger({
  level: process.env.LOG_LEVEL,
  pretty: process.env.LOG_PRETTY === '1' || process.env.LOG_PRETTY === 'true',
  filePath: process.env.LOG_FILE_PATH,
});

const token = process.env.AURORA_AGENT_TOKEN;
if (token) {
  // The app holds the other end of stdin, so it closes when the app is gone.
  process.stdin.on('close', () => process.exit(0));
  process.stdin.resume();
}

const portFlag = process.argv.indexOf('--port');
const port = portFlag === -1 ? DEFAULT_PORT : Number(process.argv[portFlag + 1]);
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  console.error('--port needs a port number.');
  process.exit(1);
}

startServer(port, token).catch((error: unknown) => {
  console.error('Failed to start the agent:', error);
  process.exit(1);
});
