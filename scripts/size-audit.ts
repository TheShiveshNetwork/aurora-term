import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const INSTALLER = /\.(exe|msi|dmg|deb|rpm|AppImage)$/;

/** The files in a folder and in the folders below it, or none if it does not exist. */
function listFiles(folder: string): string[] {
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));
}

function report(name: string, files: string[]) {
  const bytes = files.reduce((sum, file) => sum + fs.statSync(file).size, 0);
  const size = files.length > 0 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : 'not built';
  console.log(`${name}: ${size}`);
}

const executable = `target/release/aurora-term${process.platform === 'win32' ? '.exe' : ''}`;

report('Frontend (app/dist)', listFiles('app/dist'));
report(`App (${executable})`, fs.existsSync(executable) ? [executable] : []);
for (const file of listFiles('tauri/binaries')) report(`Agent (${path.basename(file)})`, [file]);
for (const file of listFiles('target/release/bundle')) {
  if (INSTALLER.test(file)) report(`Installer (${path.basename(file)})`, [file]);
}

console.log('\nCrates in the app:');
try {
  execFileSync('cargo', ['bloat', '--release', '-p', 'aurora-app', '--bin', 'aurora-term', '--crates'], { stdio: 'inherit' });
} catch {
  console.log('cargo bloat failed. Install it with "cargo install cargo-bloat".');
}
