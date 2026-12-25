import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const { parsed = {} } = dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

// `dotenv` keeps variables that are set, but empty.
for (const [name, value] of Object.entries(parsed)) {
  if (!process.env[name]?.trim()) process.env[name] = value;
}
