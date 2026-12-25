import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { getWorkspaceRoot } from '../project/workspace';

/** Adds the rules that a project has for agents. */
export async function withProjectRules(prompt: string): Promise<string> {
  const rules = await fs.readFile(path.join(getWorkspaceRoot(), 'AGENT.md'), 'utf8').catch(() => null);
  if (!rules?.trim()) return prompt;
  return `${prompt}\n\n<system_reminder>\nPROJECT RULES (FROM AGENT.md):\n${rules}\n</system_reminder>`;
}
