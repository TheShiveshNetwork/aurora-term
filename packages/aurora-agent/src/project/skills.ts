import * as fs from 'node:fs/promises';
import { homedir } from 'node:os';
import * as path from 'node:path';

type Source = 'project' | 'global';

interface Skill {
  name: string;
  path: string;
  source: Source;
  description?: string;
}

const PROJECT_FOLDERS = ['.agents/skills', '.claude/skills', '.opencode/skills'];
const GLOBAL_FOLDERS = ['.agents/skills', '.claude/skills', '.config/opencode/skills'];

function readDescription(skill: string): string | undefined {
  const text = skill.replaceAll('\r\n', '\n');
  const frontmatter = text.match(/^---\n([\s\S]*?)\n---/)?.[1];
  const description = frontmatter?.match(/^description:\s*(.+)$/m)?.[1]?.trim();
  if (description) return description.replace(/^(["'])(.*)\1$/, '$2');
  return text.match(/^# (.+)$/m)?.[1]?.trim();
}

async function readSkill(folder: string, name: string, source: Source): Promise<Skill | null> {
  try {
    const text = await fs.readFile(path.join(folder, name, 'SKILL.md'), 'utf8');
    return { name, path: path.join(folder, name), source, description: readDescription(text) };
  } catch {
    return null;
  }
}

async function findSkills(root: string, folders: string[], source: Source): Promise<Skill[]> {
  // The folders of the different tools are often links to one another.
  const seen = new Set<string>();
  const skills: Skill[] = [];
  for (const folder of folders.map((name) => path.join(root, name))) {
    const names = await fs.readdir(folder).catch(() => []);
    for (const name of names.sort((a, b) => a.localeCompare(b))) {
      const skill = await readSkill(folder, name, source);
      if (!skill) continue;
      const realPath = await fs.realpath(skill.path);
      if (seen.has(realPath)) continue;
      seen.add(realPath);
      skills.push(skill);
    }
  }
  return skills;
}

export async function listSkills(root: string) {
  const [project, global] = await Promise.all([
    findSkills(root, PROJECT_FOLDERS, 'project'),
    findSkills(homedir(), GLOBAL_FOLDERS, 'global'),
  ]);
  return { project, global };
}
