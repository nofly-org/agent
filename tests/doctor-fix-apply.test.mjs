import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { applyFix } from '../src/agents/settings-fix/apply.mjs';
import { digest, keptCopy } from '../src/agents/settings-fix/backups.mjs';
import { undoLastFix } from '../src/agents/settings-fix/undo.mjs';
import { ownsHome } from '../src/core/user-homes.mjs';
import { planFor, settingsHome, tree } from './helpers/settings-home.mjs';

const CLAUDE = '.claude/settings.json';
const LOCAL = '.claude/settings.local.json';
const WINDOWS = process.platform === 'win32';
const noLinks = WINDOWS ? 'links need extra rights on Windows' : false;
const claude = (allow, more = {}) => ({ permissions: { allow, ...more } });
const modeOf = (file) => fs.statSync(file).mode & 0o777;
const names = (box, files) => files.map(({ file }) => path.relative(box.home, file).split(path.sep).join('/'));
const reasons = (box, files) => files.map(({ file, reason }) => [path.relative(box.home, file).split(path.sep).join('/'), reason]);
const content = (box) => Object.fromEntries(Object.entries(tree(box.home)).filter(([name]) => !name.startsWith('.nofly')).map(([name, { mode, holds }]) => [name, { mode, holds }]));
const fix = (box, vendors, options) => applyFix(planFor(box, vendors, options));
const NOT_TEXT = Buffer.from([0x7b, 0xff, 0x7d]);
const noModes = WINDOWS ? 'scripts have no execute bit on Windows' : false;

function failWrites(t, refuse) {
  const rename = fs.renameSync;
  return t.mock.method(fs, 'renameSync', (from, to) => {
    if (refuse(to)) throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
    return rename(from, to);
  });
}

test('an apply writes exactly the planned text, keeps the file mode and keeps the old file for its owner only', (t) => {
  const key = 'ghp_Zx8vQ2mN5kLr7TyWb3HcJd9FgS4pXuAe6RnV';
  const box = settingsHome(t, { [CLAUDE]: { env: { GITHUB_TOKEN: key }, ...claude(['Bash(*)']) }, 'notes.txt': 'mine\n' });
  if (!WINDOWS) fs.chmodSync(box.at(CLAUDE), 0o600);
  const before = box.read(CLAUDE);
  const plan = planFor(box, 'claude-code');
  const { files, refused, backup } = applyFix(plan);

  assert.deepEqual([names(box, files), refused], [[CLAUDE], []]);
  assert.equal(box.read(CLAUDE), plan.files[0].after);
  assert.equal(backup, path.join(box.home, '.nofly', 'doctor', '000001'));
  assert.equal(fs.readFileSync(path.join(backup, '1.before'), 'utf8'), before);
  const record = fs.readFileSync(path.join(backup, 'record.json'), 'utf8');
  assert.equal(record.includes(key), false);
  assert.deepEqual(JSON.parse(record).files.map(({ file, changes }) => [file, changes.map(({ from, to }) => [from.setting, to.setting])]), [[box.at(CLAUDE), [['permissions.allow', 'permissions.ask']]]]);
  if (!WINDOWS) {
    assert.equal(modeOf(box.at(CLAUDE)), 0o600);
    assert.deepEqual([path.dirname(backup), backup, path.join(backup, '1.before'), path.join(backup, 'record.json')].map(modeOf), [0o700, 0o700, 0o600, 0o600]);
  }
  assert.deepEqual(fs.readdirSync(box.at('.claude')), ['settings.json'], 'no temporary file is left behind');
});

test('nothing to change leaves no backup folder', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Read']) });
  assert.deepEqual(fix(box, 'claude-code'), { files: [], refused: [], backup: null });
  assert.equal(fs.existsSync(box.at('.nofly')), false);
});

test('undo puts every byte and mode back, and takes away what was added with its folders', (t) => {
  const box = settingsHome(t, { [CLAUDE]: '{\r\n  // mine\r\n  "permissions": { "allow": ["Bash(*)"] }\r\n}', '.codex/config.toml': 'approval_policy = "never" # quiet' });
  if (!WINDOWS) fs.chmodSync(box.at(CLAUDE), 0o640);
  const before = content(box);
  const vendors = ['claude-code', 'codex', 'goose', 'augment', 'cline'];
  const done = fix(box, vendors, { hook: true });
  assert.ok(done.files.length > 6 && done.refused.length === 0);
  assert.notDeepEqual(content(box), before);

  const undone = undoLastFix(box.home);
  assert.deepEqual([names(box, undone.files).sort(), undone.refused, undone.older], [names(box, done.files).sort(), [], 0]);
  assert.deepEqual(content(box), before);
  assert.equal(fs.existsSync(box.at('.nofly/doctor')), false, 'the copies are gone once they are put back');
  assert.deepEqual(undoLastFix(box.home), { files: [], refused: [], older: 0 });
});

test('undo keeps a folder that holds something new', (t) => {
  const box = settingsHome(t);
  fix(box, 'goose', { hook: true });
  box.put('.agents/plugins/mine.json', '{}');
  undoLastFix(box.home);
  assert.deepEqual(Object.keys(content(box)).map((name) => name.split(path.sep).join('/')).sort(), ['.agents', '.agents/plugins', '.agents/plugins/mine.json']);
});

test('a file that changed after the plan is left alone, the others are changed', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), [LOCAL]: claude(['Write']) });
  const plan = planFor(box, 'claude-code');
  box.put(CLAUDE, claude(['Bash(*)', 'Read']));
  const { files, refused } = applyFix(plan);
  assert.deepEqual([names(box, files), reasons(box, refused)], [[LOCAL], [[CLAUDE, 'changed']]]);
  assert.deepEqual(JSON.parse(box.read(CLAUDE)), claude(['Bash(*)', 'Read']));
  assert.match(refused[0].why, /It changed while NoFly was working, so NoFly left it alone/);
});

test('a file that changes while the others are being written is left alone', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), [LOCAL]: claude(['Write']) });
  const plan = planFor(box, 'claude-code');
  failWrites(t, (to) => {
    if (to === box.at(CLAUDE)) box.put(LOCAL, claude(['Write', 'Read']));
    return false;
  });
  const { files, refused } = applyFix(plan);
  assert.deepEqual([names(box, files), reasons(box, refused)], [[CLAUDE], [[LOCAL, 'changed']]]);
  assert.deepEqual(JSON.parse(box.read(LOCAL)), claude(['Write', 'Read']));
});

test('a file that can no longer be read as text is left alone, by an apply and by an undo', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  const plan = planFor(box, 'claude-code');
  const before = box.read(CLAUDE);
  fs.writeFileSync(box.at(CLAUDE), NOT_TEXT);
  assert.deepEqual(reasons(box, applyFix(plan).refused), [[CLAUDE, 'unread']]);
  box.put(CLAUDE, before);
  assert.deepEqual(applyFix(plan).refused, []);
  fs.writeFileSync(box.at(CLAUDE), NOT_TEXT);
  assert.deepEqual(reasons(box, undoLastFix(box.home).refused), [[CLAUDE, 'unread']]);
  assert.deepEqual(fs.readFileSync(box.at(CLAUDE)), NOT_TEXT);
});

test('a file that appeared, or is gone, after the plan is left alone', (t) => {
  const box = settingsHome(t, { [LOCAL]: claude(['Write']) });
  const plan = planFor(box, 'claude-code', { hook: true });
  box.put(CLAUDE, { mine: true });
  fs.rmSync(box.at(LOCAL));
  const { files, refused, backup } = applyFix(plan);
  assert.deepEqual([files, backup, reasons(box, refused).sort()], [[], null, [[CLAUDE, 'changed'], [LOCAL, 'changed']]]);
  assert.deepEqual(JSON.parse(box.read(CLAUDE)), { mine: true });
  assert.equal(fs.existsSync(box.at(LOCAL)), false);
  assert.equal(fs.existsSync(box.at('.nofly')), false);
});

test('a file that became a link to somewhere else after the plan is not followed', { skip: noLinks }, (t) => {
  const outside = settingsHome(t, { 'settings.json': claude(['Bash(*)']) });
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  const plan = planFor(box, 'claude-code');
  fs.rmSync(box.at(CLAUDE));
  fs.symlinkSync(outside.at('settings.json'), box.at(CLAUDE));
  const before = outside.read('settings.json');
  assert.deepEqual(reasons(box, applyFix(plan).refused), [[CLAUDE, 'link']]);
  assert.equal(outside.read('settings.json'), before);
});

test('a link inside the home folder stays a link, and the file it leads to is changed and put back', { skip: noLinks }, (t) => {
  const box = settingsHome(t, { 'dotfiles/settings.json': claude(['Bash(*)']) });
  fs.mkdirSync(box.at('.claude'));
  fs.symlinkSync(box.at('dotfiles/settings.json'), box.at(CLAUDE));
  const before = content(box);
  fix(box, 'claude-code');
  assert.deepEqual(JSON.parse(box.read('dotfiles/settings.json')), claude([], { ask: ['Bash(*)'] }));
  assert.ok(fs.lstatSync(box.at(CLAUDE)).isSymbolicLink());
  undoLastFix(box.home);
  assert.deepEqual(content(box), before);
});

test('one blocked file of a hook leaves out the whole hook, and nothing of another agent', (t) => {
  const box = settingsHome(t);
  const plan = planFor(box, ['augment', 'codex'], { hook: true });
  const scripts = names(box, plan.files).filter((name) => name.startsWith('.augment/') && !name.endsWith('settings.json'));
  assert.ok(scripts.length > 1, 'this hook is made of several files');
  box.put(scripts[1], 'mine');
  const { files, refused } = applyFix(plan);
  assert.deepEqual(names(box, files), ['.codex/hooks.json']);
  assert.deepEqual(reasons(box, refused).filter(([, reason]) => reason === 'changed'), [[scripts[1], 'changed']]);
  assert.ok(refused.length === plan.files.length - 1 && refused.every(({ reason }) => reason === 'changed' || reason === 'group'));
  assert.equal(fs.existsSync(box.at('.augment/settings.json')), false);
});

test('only the old text of files that were changed is kept', (t) => {
  const box = settingsHome(t, { '.augment/settings.json': { theme: 'dark' }, [CLAUDE]: claude(['Bash(*)']) });
  const plan = planFor(box, ['augment', 'claude-code'], { hook: true });
  const script = plan.files.find(({ mode }) => mode)?.file ?? plan.files.find(({ agents, parts }) => agents.includes('augment') && parts.length).file;
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.writeFileSync(script, 'mine');
  const { files, backup } = applyFix(plan);
  assert.deepEqual(names(box, files), [CLAUDE]);
  assert.deepEqual(fs.readdirSync(backup).sort(), ['1.before', 'record.json']);
  assert.deepEqual(JSON.parse(box.read('.augment/settings.json')), { theme: 'dark' });
});

test('when no file could be written, no backup is left', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  const before = content(box);
  failWrites(t, (to) => to === box.at(CLAUDE));
  const { files, refused, backup } = fix(box, 'claude-code');
  assert.deepEqual([files, reasons(box, refused), backup], [[], [[CLAUDE, 'failed']], null]);
  assert.equal(fs.existsSync(box.at('.nofly/doctor')), false);
  assert.deepEqual(content(box), before);
});

test('a write that fails is said, and the files written before it are kept and can be put back', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), [LOCAL]: claude(['Write']) });
  const before = content(box);
  failWrites(t, (to) => to === box.at(LOCAL));
  const { files, refused } = fix(box, 'claude-code');
  assert.deepEqual([names(box, files), reasons(box, refused)], [[CLAUDE], [[LOCAL, 'failed']]]);
  assert.match(refused[0].why, /NoFly could not write it \(ENOSPC\)\./);
  assert.deepEqual(content(box)[path.normalize(LOCAL)], before[path.normalize(LOCAL)]);
  assert.deepEqual(names(box, undoLastFix(box.home).files), [CLAUDE]);
  assert.deepEqual(content(box), before);
});

test('when the copy cannot be kept, nothing is changed', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), '.nofly': 'a file in the place of the state folder' });
  const before = tree(box.home);
  assert.throws(() => fix(box, 'claude-code'));
  assert.deepEqual(tree(box.home), before);
});

test('a copy that fails half way leaves no copy behind and changes nothing', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), [LOCAL]: claude(['Write']) });
  const before = content(box);
  const write = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', (file, ...rest) => {
    if (String(file).endsWith('2.before')) throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
    return write(file, ...rest);
  });
  assert.throws(() => fix(box, 'claude-code'), /no space left/);
  assert.deepEqual(content(box), before);
  assert.equal(fs.existsSync(box.at('.nofly/doctor')), false);
});

test('trouble with the record after the files were written neither fails the fix nor hides it', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), [LOCAL]: claude(['Write']) });
  const before = content(box);
  let records = 0;
  failWrites(t, (to) => to.endsWith('record.json') && ++records > 1);
  const { files, refused, backup } = fix(box, 'claude-code');
  assert.deepEqual([names(box, files), refused, fs.existsSync(backup), records], [[CLAUDE, LOCAL], [], true, 2]);
  box.put(CLAUDE, claude(['Read']));
  const undone = undoLastFix(box.home);
  assert.deepEqual([names(box, undone.files), reasons(box, undone.refused)], [[LOCAL], [[CLAUDE, 'edited']]]);
  assert.deepEqual(content(box)[path.normalize(LOCAL)], before[path.normalize(LOCAL)]);
});

const OLD_CLINE = { '.cline/hooks.json': { hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: 'npx -y @nofly/agent tool-guard --agent cline' }] }] } } };

test('a script that cannot be made executable is taken back, and the hook is not half installed', { skip: noModes }, (t) => {
  const chmod = fs.chmodSync;
  t.mock.method(fs, 'chmodSync', (file, mode) => {
    if (mode === 0o755) throw Object.assign(new Error('operation not supported'), { code: 'ENOTSUP' });
    return chmod(file, mode);
  });
  for (const [vendor, files] of [['cline', OLD_CLINE], ['augment', { '.augment/settings.json': { theme: 'dark' } }]]) {
    const box = settingsHome(t, files);
    const held = () => Object.entries(content(box)).filter(([, { holds }]) => holds !== 'folder');
    const before = held();
    const { files: written, refused } = fix(box, vendor, { hook: true });
    assert.deepEqual([written, [...new Set(refused.map(({ reason }) => reason))].sort()], [[], ['failed', 'group']], vendor);
    assert.deepEqual(held(), before, vendor);
  }
});

test('what was changed is reported in the order of the plan', (t) => {
  const box = settingsHome(t, OLD_CLINE);
  const plan = planFor(box, ['cline', 'augment', 'claude-code'], { hook: true });
  assert.deepEqual(names(box, applyFix(plan).files), names(box, plan.files));
});

test('an old hook file that was removed comes back with its mode', { skip: noModes }, (t) => {
  const box = settingsHome(t, OLD_CLINE);
  fs.chmodSync(box.at('.cline/hooks.json'), 0o640);
  const before = content(box);
  fix(box, 'cline', { hook: true });
  assert.equal(fs.existsSync(box.at('.cline/hooks.json')), false);
  undoLastFix(box.home);
  assert.deepEqual(content(box), before);
});

test('an undo that cannot write the settings file keeps the script they name', (t) => {
  const box = settingsHome(t, { '.augment/settings.json': { theme: 'dark' } });
  const before = content(box);
  const mine = names(box, fix(box, 'augment', { hook: true }).files);
  assert.ok(mine.length > 1, 'this hook is made of several files');
  const applied = content(box);
  const failing = failWrites(t, (to) => to === box.at('.augment/settings.json'));
  const { files, refused } = undoLastFix(box.home);
  assert.deepEqual([files, reasons(box, refused).sort()], [[], mine.map((name) => [name, name.endsWith('settings.json') ? 'failed' : 'held']).sort()]);
  assert.deepEqual(content(box), applied);
  failing.mock.restore();
  assert.deepEqual(undoLastFix(box.home).refused, []);
  assert.deepEqual(content(box), before);
});

test('undo leaves alone a file that was edited since, says where the old one is, and puts back the rest', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), [LOCAL]: claude(['Write']) });
  const old = box.read(LOCAL);
  fix(box, 'claude-code');
  box.put(CLAUDE, claude(['Read'], { ask: ['Bash(*)'] }));
  const { files, refused } = undoLastFix(box.home);
  assert.deepEqual([names(box, files), reasons(box, refused)], [[LOCAL], [[CLAUDE, 'edited']]]);
  assert.equal(box.read(LOCAL), old);
  assert.deepEqual(JSON.parse(box.read(CLAUDE)), claude(['Read'], { ask: ['Bash(*)'] }));
  assert.deepEqual(JSON.parse(fs.readFileSync(refused[0].copy, 'utf8')), claude(['Bash(*)']));
});

test('undo of a file that was removed since does not bring it back', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  fix(box, 'claude-code');
  fs.rmSync(box.at(CLAUDE));
  assert.deepEqual(reasons(box, undoLastFix(box.home).refused), [[CLAUDE, 'edited']]);
  assert.equal(fs.existsSync(box.at(CLAUDE)), false);
});

test('a file someone already put back by hand counts as put back', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  const old = box.read(CLAUDE);
  fix(box, 'claude-code');
  box.put(CLAUDE, old);
  assert.deepEqual(undoLastFix(box.home), { files: [], refused: [], older: 0 });
  assert.equal(fs.existsSync(box.at('.nofly/doctor')), false);
});

test('undo keeps a hook whole when one of its files was edited', (t) => {
  const box = settingsHome(t);
  const done = fix(box, ['augment', 'codex'], { hook: true });
  const mine = names(box, done.files).filter((name) => name.startsWith('.augment/'));
  const script = mine.find((name) => !name.endsWith('settings.json'));
  box.put(script, `${box.read(script)}# mine\n`);
  const { files, refused } = undoLastFix(box.home);
  assert.deepEqual(names(box, files), ['.codex/hooks.json']);
  assert.deepEqual(reasons(box, refused).sort(), mine.map((name) => [name, name === script ? 'edited' : 'held']).sort());
  for (const name of mine) assert.ok(fs.existsSync(box.at(name)), name);
});

test('two applies are undone one at a time, the last one first', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  const first = content(box);
  fix(box, 'claude-code');
  box.put(CLAUDE, claude(['Edit'], { ask: ['Bash(*)'] }));
  const second = content(box);
  fix(box, 'claude-code');

  const last = undoLastFix(box.home);
  assert.deepEqual([names(box, last.files), last.older], [[CLAUDE], 1]);
  assert.deepEqual(content(box), second);
  const older = undoLastFix(box.home);
  assert.deepEqual([older.files, reasons(box, older.refused)], [[], [[CLAUDE, 'edited']]], 'the edit between the two is not overwritten');
  assert.deepEqual(content(box), second);
  assert.notDeepEqual(first, second);
});

test('an undo that was refused does not block an older fix for good', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  const before = box.read(CLAUDE);
  fix(box, 'claude-code');
  fix(box, 'codex', { hook: true });
  box.put('.codex/hooks.json', { mine: true });
  assert.deepEqual(reasons(box, undoLastFix(box.home).refused), [['.codex/hooks.json', 'edited']]);
  const next = undoLastFix(box.home);
  assert.deepEqual([names(box, next.files), reasons(box, next.refused)], [[CLAUDE], [['.codex/hooks.json', 'edited']]]);
  assert.equal(box.read(CLAUDE), before);
});

test('undo trusts neither a changed copy nor a record it cannot read', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  const { backup } = fix(box, 'claude-code');
  const applied = box.read(CLAUDE);
  fs.writeFileSync(path.join(backup, '1.before'), '{"permissions":{"allow":["Bash(*)","Write"]}}');
  assert.deepEqual(reasons(box, undoLastFix(box.home).refused), [[CLAUDE, 'copy']]);
  const record = JSON.parse(fs.readFileSync(path.join(backup, 'record.json'), 'utf8'));
  for (const text of ['{ not json', JSON.stringify({ ...record, format: 2 }), JSON.stringify({ ...record, files: [{}] }), 'null']) {
    fs.writeFileSync(path.join(backup, 'record.json'), text);
    assert.deepEqual(undoLastFix(box.home).refused.map(({ reason }) => reason), ['record'], text);
  }
  assert.equal(box.read(CLAUDE), applied);
});

test('a copy is read only from the folder of its own fix', (t) => {
  const box = settingsHome(t, { 'fix/1.before': 'old', 'elsewhere.txt': 'other' });
  assert.equal(keptCopy(box.at('fix'), { copy: '1.before', before: digest('old') }), 'old');
  assert.equal(keptCopy(box.at('fix'), { copy: '../elsewhere.txt', before: digest('other') }), null);
  assert.equal(keptCopy(box.at('fix'), { copy: null, before: digest('old') }), null);
});

test('a new fix comes after every kept one, in a folder only its owner can open', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), '.nofly/doctor/000001/x': '', '.nofly/doctor/000004/x': '', '.nofly/doctor/notes/x': '' });
  if (!WINDOWS) fs.chmodSync(box.at('.nofly/doctor'), 0o755);
  const { backup } = fix(box, 'claude-code');
  assert.equal(path.basename(backup), '000005');
  if (!WINDOWS) assert.equal(modeOf(box.at('.nofly/doctor')), 0o700);
});

test('undo does not write through a link that now leads outside the home folder', { skip: noLinks }, (t) => {
  const outside = settingsHome(t);
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  fix(box, 'claude-code');
  const applied = box.read(CLAUDE);
  outside.put('settings.json', applied);
  fs.rmSync(box.at(CLAUDE));
  fs.symlinkSync(outside.at('settings.json'), box.at(CLAUDE));
  assert.deepEqual(reasons(box, undoLastFix(box.home).refused), [[CLAUDE, 'link']]);
  assert.equal(outside.read('settings.json'), applied);
});

test('the last ten fixes can be undone, older copies are removed', (t) => {
  const box = settingsHome(t);
  for (let i = 0; i < 12; i++) {
    box.put(CLAUDE, claude(['Bash(*)', `Bash(make step-${i})`]));
    fix(box, 'claude-code');
  }
  const kept = fs.readdirSync(box.at('.nofly/doctor'));
  assert.deepEqual([kept.length, kept[0], kept[9]], [10, '000003', '000012']);
});

test('settings of a project are changed and put back inside that project only', { skip: noLinks }, (t) => {
  const outside = settingsHome(t, { 'settings.json': claude(['Write']) });
  const box = settingsHome(t, { 'work/.claude/settings.json': claude(['Bash(*)']) });
  fs.symlinkSync(outside.at('settings.json'), box.at('work/.claude/settings.local.json'));
  const before = content(box);
  const plan = planFor(box, 'claude-code', { project: box.at('work') });
  assert.deepEqual(plan.byHand.map(({ reason }) => reason), ['link']);
  assert.deepEqual(names(box, applyFix(plan).files), ['work/.claude/settings.json']);
  assert.deepEqual(JSON.parse(outside.read('settings.json')), claude(['Write']));
  undoLastFix(box.home);
  assert.deepEqual(content(box), before);
});

test('only the home folder of the person who runs it is ever written', (t) => {
  const other = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  const plan = planFor(other, 'claude-code');
  const mine = settingsHome(t);
  const before = tree(other.home);
  assert.throws(() => applyFix(plan), /only in the home folder of the person who runs it/);
  assert.throws(() => undoLastFix(other.home), /only in the home folder of the person who runs it/);
  assert.throws(() => fix(mine, 'claude-code', { own: false, hook: true }), /only in the home folder of the person who runs it/);
  assert.deepEqual(tree(other.home), before);
  assert.deepEqual(fs.readdirSync(mine.home), []);
});

test('a home folder belongs to the account that runs only when both agree', (t) => {
  const { home } = settingsHome(t);
  const { uid } = fs.statSync(home);
  assert.equal(ownsHome(home, { getuid: () => uid }), true);
  assert.equal(ownsHome(home, { getuid: () => uid + 1 }), false, 'sudo with the home folder kept');
  assert.equal(ownsHome(home, { getuid: () => uid, current: path.dirname(home) }), false);
  assert.equal(ownsHome(home, { getuid: undefined }), true, 'Windows has no user ids');
  assert.equal(ownsHome(path.join(home, 'missing'), { getuid: () => uid, current: path.join(home, 'missing') }), false);
});
