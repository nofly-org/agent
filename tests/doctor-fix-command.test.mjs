import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { approvalFindings } from '../src/detect/signals/agent-approvals.mjs';
import { nofly, settingsHome, tree } from './helpers/settings-home.mjs';

const CLAUDE = '.claude/settings.json';
const claude = (allow, more = {}) => ({ permissions: { allow, ...more } });
const lines = (...parts) => `${parts.join('\n')}\n`;
const under = (...parts) => ['~', ...parts].join(path.sep);
const withState = (t, files) => {
  const box = settingsHome(t, files);
  fs.mkdirSync(box.at('.nofly'), { mode: 0o700 });
  return box;
};
const settings = (box) => Object.fromEntries(Object.entries(tree(box.home)).filter(([name]) => !name.startsWith('.nofly')).map(([name, { mode, holds }]) => [name, { mode, holds }]));
const KEY = 'ghp_Zx8vQ2mN5kLr7TyWb3HcJd9FgS4pXuAe6RnV';

const MANY = {
  [CLAUDE]: { env: { GITHUB_TOKEN: KEY }, ...claude(['Bash(*)', 'Bash(npm test:*)', `Bash(curl -H 'X-Key: ${KEY}':*)`], { defaultMode: 'bypassPermissions' }) },
  '.codex/config.toml': 'approval_policy = "never" # quiet\n',
  '.gemini/settings.json': '{ "general": { "defaultApprovalMode": "yolo" } }',
  '.config/crush/crush.json': { permissions: { allowed_tools: ['bash'] } },
  'goose:config.yaml': 'GOOSE_MODE: auto\n',
  '.continue/permissions.yaml': 'allow: [Bash]\nask: []\n',
};

test('--fix prints the plan for each file, says how to apply it, and exits 1', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)'], { defaultMode: 'bypassPermissions' }) });
  const out = nofly(box, ['doctor', '--fix']);
  assert.equal(out.stdout, lines(
    '',
    '  NoFly Doctor - Fix Plan',
    '',
    `  ${under('.claude', 'settings.json')}  Claude Code`,
    '    - permissions.defaultMode: "bypassPermissions"',
    '    + permissions.defaultMode: "default"',
    '      It turns the approval prompt off. With "default", it asks again.',
    '    - permissions.allow: "Bash(*)"',
    '    + permissions.ask: "Bash(*)"',
    '      It lets any shell command run without asking. On the permissions.ask list, a person is asked first.',
    '    + NoFly Firewall Hook',
    '      No NoFly hook checks what this agent does.',
    '',
    '  NoFly can make 3 changes in 1 file.',
    '  Nothing was changed yet. Make them with nofly doctor --fix --apply',
    '',
  ));
  assert.deepEqual([out.status, out.stderr], [1, '']);
});

test('--fix changes nothing at all on the disk, as text and as JSON', (t) => {
  const box = withState(t, MANY);
  const before = tree(box.home);
  for (const args of [['--fix'], ['--fix', '--json'], ['--fix', '--project'], ['--fix', '--agent', 'claude-code,codex']]) {
    assert.equal(nofly(box, ['doctor', ...args]).status, 1);
    assert.deepEqual(tree(box.home), before, args.join(' '));
  }
});

test('--fix --apply makes the changes, a second look finds nothing, and --undo puts every file back', (t) => {
  const box = withState(t, MANY);
  const before = settings(box);
  const planned = nofly(box, ['doctor', '--fix', '--json']).json();
  assert.deepEqual([planned.applied, planned.left, planned.byHand], [false, 0, []]);

  const applied = nofly(box, ['doctor', '--fix', '--apply']);
  assert.equal(applied.status, 0, applied.stdout + applied.stderr);
  assert.match(applied.stdout, new RegExp(`NoFly made ${planned.changes} changes in ${planned.files.length} files\\.`));
  assert.ok(applied.stdout.includes(`The old files are kept in ${under('.nofly', 'doctor', '000001')}, readable only by you.`));
  assert.match(applied.stdout, /Put them back with nofly doctor --undo/);
  assert.match(applied.stdout, /This machine is not enrolled, so these hooks screen on this machine only and send nothing/);
  assert.deepEqual(approvalFindings(box.read(CLAUDE), { path: CLAUDE }).filter(({ severity }) => severity === 'CRITICAL'), []);

  const clean = nofly(box, ['doctor', '--fix']);
  assert.deepEqual([clean.status, /✓ Nothing To Fix - checked Claude Code, Gemini CLI, OpenAI Codex CLI, Crush, Goose, Continue/.test(clean.stdout)], [0, true], clean.stdout);

  const undone = nofly(box, ['doctor', '--undo']);
  assert.equal(undone.status, 0, undone.stdout + undone.stderr);
  assert.ok(undone.stdout.includes(`${under('.claude', 'settings.json')}  Claude Code\n      Put back as it was before.`), undone.stdout);
  assert.match(undone.stdout, /Removed, because NoFly had added it\./);
  assert.deepEqual(settings(box), before);
  const nothing = nofly(box, ['doctor', '--undo']);
  assert.deepEqual([nothing.status, /There is no change of nofly doctor --fix --apply to put back/.test(nothing.stdout)], [0, true]);
});

test('something left for a person is listed with the reason, and the exit code stays 1 after an apply', (t) => {
  const box = settingsHome(t, { '.codex/config.toml': 'approval_policy = "never"\nsandbox_mode = "danger-full-access"\n', 'managed:managed-settings.json': claude(['Bash(*)']), [CLAUDE]: '{ nope' });
  const out = nofly(box, ['doctor', '--fix', '--apply']);
  assert.equal(out.status, 1);
  assert.match(out.stdout, /Change It By Hand/);
  assert.match(out.stdout, /sandbox_mode: "danger-full-access"\n {6}It lets commands run outside the sandbox\. A tighter sandbox can stop work/);
  assert.match(out.stdout, /managed-settings\.json {2}Claude Code · Managed File\n {4}permissions\.allow: "Bash\(\*\)"\n {6}It lets any shell command run without asking\. Your organization manages this file/);
  assert.match(out.stdout, /could not read this file as JSON, so it checked and changed nothing in it/);
  assert.match(out.stdout, /NoFly made 2 changes in 2 files, and 4 are left for you\./);
  assert.equal(box.read(CLAUDE), '{ nope');
  const again = nofly(box, ['doctor', '--fix']);
  assert.deepEqual([again.status, /4 settings are left for you\. NoFly has nothing to change by itself\./.test(again.stdout), /--apply/.test(again.stdout)], [1, true, false], again.stdout);
});

test('a file NoFly could not read is said, and is not called clean', (t) => {
  const box = settingsHome(t);
  fs.mkdirSync(box.at(CLAUDE), { recursive: true });
  const out = nofly(box, ['doctor', '--fix']);
  assert.equal(out.status, 1);
  assert.match(out.stdout, /Not Read\n\n.*settings\.json {2}Claude Code\n {6}NoFly could not open this file \(.*\), so it checked nothing in it\./);
  assert.doesNotMatch(out.stdout, /Nothing To Fix/);
});

test('the JSON carries every change and reason, and neither the file text nor a key', (t) => {
  const box = settingsHome(t, MANY);
  const plan = nofly(box, ['doctor', '--fix', '--json']);
  const { files, ...rest } = plan.json();
  assert.deepEqual(Object.keys(rest), ['applied', 'agents', 'changes', 'left', 'byHand', 'unread', 'secondLook', 'notes', 'notInstalled']);
  assert.deepEqual(files[0], {
    file: box.at(CLAUDE), agents: ['claude'], scope: 'user', created: false, parts: [],
    changes: [
      { agent: 'claude', kind: 'mode', from: { setting: 'permissions.defaultMode', value: 'bypassPermissions' }, to: { setting: 'permissions.defaultMode', value: 'default' }, why: 'It turns the approval prompt off. With "default", it asks again.' },
      { agent: 'claude', kind: 'shell', from: { setting: 'permissions.allow', value: 'Bash(*)' }, to: null, why: 'It lets any shell command run without asking. It is not moved to permissions.ask, because Bash(npm test:*) would then ask as well.' },
      { agent: 'claude', kind: 'hook', from: null, to: { setting: 'hooks', value: 'NoFly Firewall Hook' }, why: 'No NoFly hook checks what this agent does.' },
    ],
  });
  const applied = nofly(box, ['doctor', '--fix', '--apply', '--json']);
  assert.deepEqual([applied.status, applied.json().applied, applied.json().refused, applied.json().files], [0, true, [], files]);
  assert.equal(applied.json().backup, path.join(box.home, '.nofly', 'doctor', '000001'));
  const undone = nofly(box, ['doctor', '--undo', '--json']);
  assert.deepEqual([undone.status, undone.json().refused, undone.json().older, undone.json().putBack.length], [0, [], 0, files.length]);
  for (const out of [plan, applied, undone, nofly(box, ['doctor', '--fix'])]) assert.equal((out.stdout + out.stderr).includes(KEY), false);
});

test('--agent takes the reported name and the installer key, and limits the change to that agent', (t) => {
  for (const name of ['claude-code', 'claude', 'Claude-Code']) {
    const box = settingsHome(t, MANY);
    const codex = box.read('.codex/config.toml');
    const out = nofly(box, ['doctor', '--fix', '--apply', '--agent', name, '--json']);
    assert.deepEqual([out.status, out.json().agents, out.json().files.map(({ file }) => file)], [0, [{ agent: 'claude', name: 'Claude Code' }], [box.at(CLAUDE)]], name);
    assert.equal(box.read('.codex/config.toml'), codex);
  }
  const box = settingsHome(t, MANY);
  assert.match(nofly(box, ['doctor', '--fix', '--agent', 'claude-code']).stdout, /Make them with nofly doctor --fix --apply --agent claude-code\n/);
  assert.equal(nofly(box, ['doctor', '--fix', '--agent', 'all', '--json']).json().agents.length, 6);
  assert.deepEqual(nofly(box, ['doctor', '--fix', '--agent', 'continue', '--json']).json().files.map(({ file }) => file), [box.at('.continue/permissions.yaml')]);
});

test('an agent that is not on this machine is said, and nothing is written for it', (t) => {
  const box = withState(t, { [CLAUDE]: {} });
  const before = tree(box.home);
  const out = nofly(box, ['doctor', '--fix', '--apply', '--agent', 'cursor,factory']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /Cursor was not found on this machine, so there is nothing to change for it\.\n\n.*Factory Droid was not found/);
  assert.deepEqual(tree(box.home), before);
});

test('a machine with no coding agent is not called clean', (t) => {
  const out = nofly(settingsHome(t), ['doctor', '--fix']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /No coding agent was found on this machine[\s\S]*That is not a clean result/);
  assert.doesNotMatch(out.stdout, /Nothing To Fix/);
});

const REFUSED = [
  [['--fix', '--agent', 'claude-codex'], /✗ Unknown agent\(s\): claude-codex\. Supported: claude, cursor, .*, zed, continue, roo, trae, all\./],
  [['--fix', '--agent', 'claude-code,nope', '--apply'], /✗ Unknown agent\(s\): nope\. Supported: claude, /],
  [['--fix', '--apply', '--agent', ''], /--agent needs the name of an agent\. Supported: claude, /],
  [['--fix', '--apply', '--agent=,'], /--agent needs the name of an agent\. Supported: claude, /],
  [['--fix', '--apply', 'claude'], /nofly doctor does not take "claude" here\. Name an agent with --agent/],
  [['--fix', '--apply', '--project', './work'], /nofly doctor does not take "\.\/work" here/],
  [['--undo', '000001'], /nofly doctor does not take "000001" here/],
  [['--apply'], /--apply goes with --fix/],
  [['--undo', '--fix'], /--undo stands on its own/],
  [['--undo', '--agent', 'claude'], /--undo stands on its own/],
  [['--fix', '--apply', '--all-users'], /changes only your own files, so it does not take --all-users/],
];

for (const [args, message] of REFUSED) {
  test(`doctor ${args.join(' ')} is refused and changes nothing`, (t) => {
    const box = withState(t, { [CLAUDE]: claude(['Bash(*)']) });
    const before = tree(box.home);
    const out = nofly(box, ['doctor', ...args]);
    assert.deepEqual([out.status, out.stdout], [3, '']);
    assert.match(out.stderr, message);
    assert.deepEqual(tree(box.home), before);
  });
}

test('--project adds the settings in the current folder, which are left alone without it', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Read']), 'work/.claude/settings.json': claude(['Bash(*)']) });
  const files = (args) => nofly(box, ['doctor', '--fix', '--json', ...args], { cwd: box.at('work') }).json().files.map(({ file, scope }) => [file, scope]);
  assert.deepEqual(files([]), [[box.at(CLAUDE), 'user']]);
  assert.deepEqual(files(['--project']), [[box.at('work/.claude/settings.json'), 'project'], [box.at(CLAUDE), 'user']]);
  const out = nofly(box, ['doctor', '--project', '--fix'], { cwd: box.at('work') });
  assert.match(out.stdout, /work.\.claude.settings\.json {2}Claude Code · Project File/);
  assert.match(out.stdout, /nofly doctor --fix --apply --project\n/);
});

test('--undo refuses a file that was edited again, says so and exits 1', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), 'goose:config.yaml': 'GOOSE_MODE: auto\n' });
  nofly(box, ['doctor', '--fix', '--apply']);
  box.put(CLAUDE, `${box.read(CLAUDE)}\n`);
  const edited = box.read(CLAUDE);
  const out = nofly(box, ['doctor', '--undo']);
  assert.equal(out.status, 1);
  assert.match(out.stdout, /Left Alone\n\n.*settings\.json {2}Claude Code\n {6}It was changed or removed since, so NoFly left it alone\.\n {6}The file from before is kept in .*\.before\n/);
  assert.equal(box.read(CLAUDE), edited);
  assert.equal(box.read('goose:config.yaml'), 'GOOSE_MODE: auto\n');
});

test('when the old files cannot be kept, nothing is changed and the exit code says so', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), '.nofly': 'not a folder' });
  const before = tree(box.home);
  const out = nofly(box, ['doctor', '--fix', '--apply']);
  assert.equal(out.status, 1);
  assert.match(out.stderr, /✗ Nothing was changed: /);
  assert.deepEqual(tree(box.home), before);
});

test('a home folder that belongs to another account is refused', { skip: process.platform === 'win32' ? 'Windows has no user ids' : false }, (t) => {
  const box = withState(t, { [CLAUDE]: claude(['Bash(*)']) });
  const root = process.getuid() === 0;
  if (root) fs.chownSync(box.home, 12345, 12345);
  const before = tree(box.home);
  const env = root ? {} : { HOME: '/', USERPROFILE: '/' };
  for (const args of [['--fix'], ['--fix', '--apply'], ['--undo']]) {
    const out = nofly(box, ['doctor', ...args], { env });
    assert.deepEqual([out.status, out.stdout], [3, '']);
    assert.match(out.stderr, /belongs to another account, so NoFly changes nothing in it\. Run this as the person who owns it, without sudo\./);
  }
  assert.deepEqual(tree(box.home), before);
});

test('doctor names the command when there is something to fix, and its JSON stays as it was', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)'], { defaultMode: 'bypassPermissions' }) });
  const out = nofly(box, ['doctor']);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /Top fixes:\n.*1 coding agent has no runtime firewall → nofly protect\n.*3 agent settings NoFly can change for you, with a preview first → nofly doctor --fix\n/);
  assert.deepEqual(Object.keys(nofly(box, ['doctor', '--json']).json()), [
    'score', 'grade', 'graded', 'hostname', 'codingAgents', 'unguarded', 'mcpServers', 'rulesFiles', 'aiTools', 'modelKeys', 'modelKeysInDotenv', 'riskyArtifacts', 'riskyIssues', 'risky',
  ]);
  nofly(box, ['doctor', '--fix', '--apply']);
  assert.doesNotMatch(nofly(box, ['doctor']).stdout, /doctor --fix/);
  box.put('.codex/config.toml', 'sandbox_mode = "danger-full-access"\n');
  nofly(box, ['doctor', '--fix', '--apply', '--agent', 'codex']);
  assert.match(nofly(box, ['doctor']).stdout, /1 agent setting to change by hand → nofly doctor --fix lists it/);
});

test('the help of doctor explains every option of the fix', (t) => {
  const box = settingsHome(t);
  for (const args of [['help', 'doctor'], ['doctor', '--help']]) {
    const { status, stdout } = nofly(box, args);
    assert.equal(status, 0);
    for (const option of ['--fix', '--apply', '--agent', '--project', '--json', '--undo']) assert.match(stdout, new RegExp(`${option}\\b`), option);
    assert.match(stdout, /DOCTOR --FIX/);
  }
});
