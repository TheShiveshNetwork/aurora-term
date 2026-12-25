import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';

// The agent keeps conversations in the home folder, which must not be the real one.
const home = mkdtempSync(join(tmpdir(), 'aurora-agent-test-'));
process.env.USERPROFILE = home;
process.env.HOME = home;

afterAll(() => rmSync(home, { recursive: true, force: true, maxRetries: 3 }));
