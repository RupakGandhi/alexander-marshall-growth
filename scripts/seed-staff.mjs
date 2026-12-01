import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';

const mode = process.argv[2];
const password = process.env.APS_SEED_PASSWORD;
if (!['local', 'prod'].includes(mode) || !password || password.length < 8) {
  throw new Error('Set APS_SEED_PASSWORD to at least eight characters and select local or prod.');
}
const template = readFileSync(new URL('../seed/003_alexander_staff.sql', import.meta.url), 'utf8');
const hash = await bcrypt.hash(password, 10);
const directory = mkdtempSync(join(tmpdir(), 'aps-seed-'));
try {
  const path = join(directory, 'staff.sql');
  writeFileSync(path, template.replaceAll('__APS_SEED_PASSWORD_HASH__', () => "'" + hash + "'"), { mode: 0o600 });
  const args = ['d1', 'execute', 'DB', mode === 'local' ? '--local' : '--remote', '--file', path];
  execFileSync(process.execPath, [fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url)), ...args], { stdio: 'inherit' });
} finally {
  rmSync(directory, { recursive: true, force: true });
}
