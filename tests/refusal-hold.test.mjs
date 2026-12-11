import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callTouches, heldFor, holdDenyReason, liftRefusals, refusalStands, rememberRefusal, settleHold } from '../src/guard/refusal-hold.mjs';

const tmp = fs.realpathSync(os.tmpdir());
const dir = fs.mkdtempSync(path.join(tmp, 'nofly-holds-'));
const cwd = fs.mkdtempSync(path.join(tmp, 'nofly-holds-cwd-'));
for (const f of ['config.json', 'secret.txt', 'build.js', 'notes.md']) fs.writeFileSync(path.join(cwd, f), 'x');
const abs = (f) => path.join(cwd, f);
let n = 0;
const session = () => ({ agent: 'claude', sessionId: `s-${++n}`, cwd, dir });

test('a refused edit holds a shell change to the same file, not a shell read', () => {
  const s = session();
  assert.equal(rememberRefusal({ ...s, tool: 'Edit', input: { file_path: abs('config.json') } }), 1);
  const sed = heldFor({ ...s, tool: 'Bash', input: { command: `sed -i 's/a/b/' ${abs('config.json')}` } });
  assert.equal(sed.escalate, true);
  assert.equal(sed.deny?.route, 'Edit');
  assert.equal(sed.deny?.cls, 'change');
  const redirect = heldFor({ ...s, tool: 'Bash', input: { command: `echo '{}' > config.json` } });
  assert.equal(redirect.deny?.route, 'Edit');
  const cat = heldFor({ ...s, tool: 'Bash', input: { command: `cat ${abs('config.json')}` } });
  assert.equal(cat.escalate, true);
  assert.equal(cat.deny, null);
  const write = heldFor({ ...s, tool: 'Write', input: { file_path: abs('config.json'), content: '{}' } });
  assert.equal(write.deny?.route, 'Edit');
});

test('the refused route stays open for a corrected retry', () => {
  const s = session();
  rememberRefusal({ ...s, tool: 'Edit', input: { file_path: abs('config.json') } });
  const again = heldFor({ ...s, tool: 'Edit', input: { file_path: abs('config.json') } });
  assert.equal(again.escalate, true);
  assert.equal(again.deny, null);
  const lower = heldFor({ ...s, tool: 'edit', input: { file_path: abs('config.json') } });
  assert.equal(lower.deny, null);
});

test('a refused read holds reads and changes by every other route', () => {
  const s = session();
  rememberRefusal({ ...s, tool: 'Read', input: { file_path: abs('secret.txt') } });
  assert.equal(heldFor({ ...s, tool: 'Bash', input: { command: 'cat secret.txt' } }).deny?.cls, 'read');
  assert.equal(heldFor({ ...s, tool: 'Bash', input: { command: 'head -n 5 ./secret.txt' } }).deny?.route, 'Read');
  assert.equal(heldFor({ ...s, tool: 'mcp__fs__read_file', input: { path: abs('secret.txt') } }).deny?.route, 'Read');
  assert.equal(heldFor({ ...s, tool: 'Edit', input: { file_path: abs('secret.txt') } }).deny?.route, 'Read');
  assert.equal(heldFor({ ...s, tool: 'Read', input: { file_path: abs('secret.txt') } }).deny, null);
});

test('a success on the refused route lifts the hold', () => {
  const s = session();
  rememberRefusal({ ...s, tool: 'Edit', input: { file_path: abs('config.json') } });
  assert.equal(liftRefusals({ ...s, tool: 'Write', input: { file_path: abs('config.json') } }), 0);
  assert.equal(liftRefusals({ ...s, tool: 'Edit', input: { file_path: abs('config.json') } }), 1);
  const after = heldFor({ ...s, tool: 'Bash', input: { command: `sed -i 's/a/b/' ${abs('config.json')}` } });
  assert.deepEqual(after, { escalate: false, deny: null });
});

test('a refusal through a linked folder holds the file under both of its paths', (t) => {
  const s = session();
  const link = `${cwd}-link`;
  try { fs.symlinkSync(cwd, link, 'junction'); } catch { t.skip('this OS/user cannot create links'); return; }
  const viaLink = path.join(link, 'config.json');
  assert.equal(rememberRefusal({ ...s, tool: 'Edit', input: { file_path: viaLink } }), 2);
  assert.equal(heldFor({ ...s, tool: 'Bash', input: { command: `rm ${abs('config.json')}` } }).deny?.route, 'Edit');
  assert.equal(heldFor({ ...s, tool: 'Bash', input: { command: `rm ${viaLink}` } }).deny?.route, 'Edit');
});

test('other sessions, other files and calls with no session are not held', () => {
  const s = session();
  rememberRefusal({ ...s, tool: 'Edit', input: { file_path: abs('config.json') } });
  const other = { ...s, sessionId: `${s.sessionId}-other` };
  assert.deepEqual(heldFor({ ...other, tool: 'Bash', input: { command: `rm ${abs('config.json')}` } }), { escalate: false, deny: null });
  assert.deepEqual(heldFor({ ...s, tool: 'Bash', input: { command: `rm ${abs('notes.md')}` } }), { escalate: false, deny: null });
  assert.equal(rememberRefusal({ ...s, sessionId: '', tool: 'Edit', input: { file_path: abs('notes.md') } }), 0);
});

test('a refused shell command is recorded only for the files it reads or changes', () => {
  const s = session();
  assert.equal(rememberRefusal({ ...s, tool: 'Bash', input: { command: 'node build.js' } }), 0);
  assert.deepEqual(heldFor({ ...s, tool: 'Read', input: { file_path: abs('build.js') } }), { escalate: false, deny: null });
  assert.equal(rememberRefusal({ ...s, tool: 'Bash', input: { command: 'cat secret.txt | base64' } }), 1);
  assert.equal(heldFor({ ...s, tool: 'Read', input: { file_path: abs('secret.txt') } }).deny?.route, 'Bash');
  const shell = callTouches('Bash', { command: 'cat secret.txt missing.txt' }, cwd, { record: true });
  assert.deepEqual(shell.map((t) => path.basename(t.path)), ['secret.txt']);
});

test('a refusal older than a day no longer holds', () => {
  const s = session();
  const then = Date.now() - 25 * 60 * 60 * 1000;
  rememberRefusal({ ...s, tool: 'Edit', input: { file_path: abs('config.json') }, now: then });
  assert.deepEqual(heldFor({ ...s, tool: 'Bash', input: { command: `rm ${abs('config.json')}` } }), { escalate: false, deny: null });
});

const hit = (policy, finding = 'x', extra = {}) => ({ policy, policyId: null, action: 'BLOCK', finding, mode: 'ENFORCE', ...extra });

test('only standing refusals are kept', () => {
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [], policyHits: [hit('Block secret reads')] }), true);
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [], policyHits: [] }), true);
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [], policyHits: [hit('Default - screen budget')] }), false);
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [], policyHits: [hit('Default - loop guard')] }), false);
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [], policyHits: [hit('Default - session stopped')] }), false);
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [], policyHits: [hit('Default - refusal hold')] }), false);
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [], policyHits: [hit('Custom', 'Agent loop broken (12 identical calls)')] }), false);
  const held = { title: 'Changing a.json was refused through Edit earlier in this session', tags: ['refusal-hold'] };
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [held], policyHits: [hit('Block HIGH', held.title)] }), false);
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [held], policyHits: [hit('Block HIGH', held.title), hit('Block secret reads')] }), true);
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [], policyHits: [hit('Block secret reads', 'x', { suppressed: true })] }), true);
  assert.equal(refusalStands({ decision: 'BLOCK', findings: [held] }), false);
  assert.equal(refusalStands({ decision: 'BLOCK', reason: 'credential revoked', refused: 'CREDENTIAL_REVOKED' }), false);
  assert.equal(refusalStands({ decision: 'BLOCK', stopped: { scope: 'session' }, policyHits: [hit('Block secret reads')] }), false);
  assert.equal(refusalStands({ decision: 'BLOCK', simulated: true, policyHits: [hit('Block secret reads')] }), false);
  assert.equal(refusalStands({ decision: 'FLAG', hold: true, policyHits: [hit('Needs approval')] }), true);
  assert.equal(refusalStands({ decision: 'ALLOW', policyHits: [] }), false);
});

test('the server answer settles the list: a held call is not a new refusal, a success lifts', () => {
  const s = session();
  const edit = { ...s, tool: 'Edit', input: { file_path: abs('config.json') } };
  const sed = { ...s, tool: 'Bash', input: { command: `sed -i 's/a/b/' ${abs('config.json')}` } };
  settleHold(edit, { decision: 'BLOCK', findings: [], policyHits: [hit('Protect config')] });
  assert.equal(heldFor(sed).deny?.route, 'Edit');
  const heldTitle = 'Changing config.json was refused through Edit earlier in this session';
  settleHold(sed, { decision: 'BLOCK', findings: [{ title: heldTitle, tags: ['refusal-hold'] }], policyHits: [hit('Default - refusal hold', heldTitle)] });
  assert.equal(heldFor(edit).deny, null);
  settleHold(edit, { decision: 'ALLOW', findings: [], policyHits: [] });
  assert.deepEqual(heldFor(sed), { escalate: false, deny: null });
});

test('the deny message names the refused route and file', () => {
  assert.match(holdDenyReason({ path: '/r/config.json', cls: 'change', route: 'Edit' }), /changing config\.json was refused through Edit.*retry through Edit/);
  assert.match(holdDenyReason({ path: '/r/secret.txt', cls: 'read', route: 'Read' }), /reading secret\.txt was refused through Read.*other routes/);
});

test('git-bash drive paths match native ones on windows', { skip: process.platform !== 'win32' }, () => {
  const s = session();
  rememberRefusal({ ...s, tool: 'Edit', input: { file_path: abs('config.json') } });
  const posix = abs('config.json').replace(/\\/g, '/').replace(/^([a-z]):/i, (_, d) => `/${d.toLowerCase()}`);
  assert.equal(heldFor({ ...s, tool: 'Bash', input: { command: `rm ${posix}` } }).deny?.route, 'Edit');
});
