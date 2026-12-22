import fs from 'node:fs';
import path from 'node:path';

export function managedClaudeFile(name, platform = process.platform, env = process.env, exists = fs.existsSync) {
  if (platform === 'darwin') return `/Library/Application Support/ClaudeCode/${name}`;
  if (platform !== 'win32') return `/etc/claude-code/${name}`;
  const now = path.win32.join(env.ProgramFiles || 'C:\\Program Files', 'ClaudeCode', name);
  const before = path.win32.join(env.ProgramData || 'C:\\ProgramData', 'ClaudeCode', name);
  return !exists(now) && exists(before) ? before : now;
}
