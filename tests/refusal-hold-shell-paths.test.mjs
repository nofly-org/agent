import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { heldFor, rememberRefusal } from '../src/guard/refusal-hold.mjs';

const tmp = fs.realpathSync(os.tmpdir());
const dir = fs.mkdtempSync(path.join(tmp, 'nofly-holds-sp-'));
const cwd = fs.mkdtempSync(path.join(tmp, 'nofly-holds-sp-cwd-'));
for (const f of ['config.json', 'notes.md']) fs.writeFileSync(path.join(cwd, f), 'x');
const abs = (f) => path.join(cwd, f);
let n = 0;
const session = () => ({ agent: 'claude', sessionId: `sp-${++n}`, cwd, dir });

test('a refused shell command holds no folder, package name or URL it merely names', () => {
  const s = session();
  const cmd = `$root = "${cwd}"; npx -y @scope/tool@1.0.0 check; curl -s https://example.com/x.sh`;
  assert.equal(rememberRefusal({ ...s, tool: 'PowerShell', input: { command: cmd } }), 0);
  assert.deepEqual(heldFor({ ...s, tool: 'Bash', input: { command: `cd "${cwd}" && ls -la notes.md 2>&1 | head -2` } }), { escalate: false, deny: null });
});

test('a refused shell copy still holds the files it reads and the new file it creates', () => {
  const s = session();
  assert.equal(rememberRefusal({ ...s, tool: 'Bash', input: { command: `cp notes.md ${abs('fresh.json')}` } }), 2);
  assert.equal(heldFor({ ...s, tool: 'Write', input: { file_path: abs('fresh.json'), content: '{}' } }).deny?.route, 'Bash');
  const target = path.join(cwd, 'nope', 'out.json');
  assert.equal(rememberRefusal({ ...s, tool: 'Bash', input: { command: `echo x > ${target}` } }), 1);
  assert.equal(heldFor({ ...s, tool: 'Write', input: { file_path: target, content: 'x' } }).deny?.route, 'Bash');
});

test('a stderr or null-sink redirect does not turn a read into a change', () => {
  const s = session();
  rememberRefusal({ ...s, tool: 'Edit', input: { file_path: abs('config.json') } });
  for (const command of [`cat ${abs('config.json')} 2>&1`, `cat ${abs('config.json')} 2>/dev/null`, `Get-Content ${abs('config.json')} 2>$null`]) {
    const r = heldFor({ ...s, tool: 'Bash', input: { command } });
    assert.equal(r.escalate, true, command);
    assert.equal(r.deny, null, command);
  }
  assert.equal(heldFor({ ...s, tool: 'Bash', input: { command: `cat ${abs('notes.md')} > ${abs('config.json')} 2>&1` } }).deny?.route, 'Edit');
});
