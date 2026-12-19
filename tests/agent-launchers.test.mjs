import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  agentRun,
  agentRunsIn,
  decode,
  discoverAgentShortcuts,
  discoverHookAgents,
  discoverScheduledAgents,
  readCronJobs,
  readLaunchdJob,
  readLefthook,
  readShortcuts,
  readSystemdJob,
  readWindowsTask,
  segments,
} from '../src/inventory/discovery/agent-launchers.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-launchers-'));
const put = (root, rel, body) => {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
  return file;
};

function fakeIo(platform, files) {
  const norm = (p) => p.split(path.sep).join('/');
  return {
    platform,
    readText: (file) => files[norm(file)] ?? null,
    readdir: (dir) => {
      const d = `${norm(dir).replace(/\/$/, '')}/`;
      return [...new Set(Object.keys(files).filter((f) => f.startsWith(d)).map((f) => f.slice(d.length).split('/')[0]))];
    },
  };
}

test('an agent run is read from the command, wrappers and package runners included', () => {
  assert.equal(agentRun('claude --dangerously-skip-permissions')?.approvalsOff, 'full');
  assert.equal(agentRun('/usr/local/bin/claude --permission-mode bypassPermissions')?.approvalsOff, 'full');
  assert.equal(agentRun('npx -y @anthropic-ai/claude-code@latest --dangerously-skip-permissions')?.vendor, 'claude-code');
  assert.equal(agentRun('ANTHROPIC_MODEL=x nohup claude -p "review" --dangerously-skip-permissions')?.headless, true);
  assert.equal(agentRun('codex exec --dangerously-bypass-approvals-and-sandbox "fix"')?.approvalsOff, 'full');
  assert.equal(agentRun('codex --full-auto')?.approvalsOff, 'auto');
  assert.equal(agentRun('gemini --yolo')?.approvalsOff, 'full');
  assert.equal(agentRun('gemini -y -p "x"')?.approvalsOff, 'full');
  assert.equal(agentRun('aider --yes-always')?.approvalsOff, 'full');
  assert.equal(agentRun('q chat --trust-all-tools')?.vendor, 'kiro');
  assert.equal(agentRun('GOOSE_MODE=auto goose run -t "x"')?.approvalsOff, 'full');
  assert.equal(agentRun('amp --dangerously-allow-all -x "x"')?.vendor, 'amp');
});

test('an agent run with approvals left on is read as such, and other programs are not agents', () => {
  assert.equal(agentRun('claude')?.approvalsOff, null);
  assert.equal(agentRun('claude -p "summarise"')?.headless, true);
  assert.equal(agentRun('codex')?.approvalsOff, null);
  assert.equal(agentRun('echo claude --dangerously-skip-permissions'), null);
  assert.equal(agentRun('grep -r --yolo .'), null);
  assert.equal(agentRun('q --trust-all-tools'), null);
  assert.equal(agentRun('claude-monitor --dangerously-skip-permissions'), null);
  assert.equal(agentRun('claude -p "never pass --dangerously-skip-permissions here"')?.approvalsOff, null);
});

test('commands are split where the shell splits them, never inside quotes', () => {
  assert.deepEqual(segments('cd ~/repo && claude -p "a; b" --dangerously-skip-permissions'), ['cd ~/repo', 'claude -p "a; b" --dangerously-skip-permissions']);
  assert.equal(agentRunsIn('cd ~/repo && claude -p "a; b" --dangerously-skip-permissions')[0]?.approvalsOff, 'full');
  assert.equal(agentRunsIn('echo $(gemini --yolo -p hi)')[0]?.vendor, 'gemini');
});

test('a shell alias or function that starts an agent with approvals off is a shortcut', () => {
  const found = readShortcuts(
    [
      "alias yolo='claude --dangerously-skip-permissions'",
      'alias cx="codex --dangerously-bypass-approvals-and-sandbox"',
      "alias ll='ls -la'",
      "alias cl='claude'",
      '# alias old="gemini --yolo"',
      'gy() {',
      '  gemini --yolo "$@"',
      '}',
      'safe() {',
      '  claude "$@"',
      '}',
      'function fa { codex --full-auto @args }',
      'export GOOSE_MODE=auto',
    ].join('\n'),
    '/home/u/.zshrc',
  );
  const by = Object.fromEntries(found.map((f) => [f.shortcut, f]));
  assert.equal(by.yolo?.approvalsOff, 'full');
  assert.deepEqual(by.yolo.bypassFlags, ['--dangerously-skip-permissions']);
  assert.equal(by.cx?.vendor, 'codex');
  assert.equal(by.gy?.kind, 'function');
  assert.equal(by.gy?.line, 6);
  assert.equal(by.fa?.approvalsOff, 'auto');
  assert.equal(by.GOOSE_MODE?.kind, 'environment');
  assert.equal(by.ll, undefined);
  assert.equal(by.cl, undefined, 'an alias that starts an agent with approvals on is not reported');
  assert.equal(by.safe, undefined);
  assert.equal(by.old, undefined, 'a commented-out alias is not live');
});

test('fish functions and abbreviations are read, and nothing from the command line is sent', () => {
  const found = readShortcuts(['function yolo --description "no prompts"', '  claude --dangerously-skip-permissions $argv', 'end', 'abbr -a cy codex --yolo'].join('\n'), '/home/u/.config/fish/config.fish');
  assert.deepEqual(found.map((f) => f.shortcut).sort(), ['cy', 'yolo']);
  const home = tmp();
  put(home, '.bashrc', "alias yolo='ANTHROPIC_API_KEY=sk-ant-api03-Q7mZ2xLp9Rk4Vt8Wc1Nd6Hj3Bf5Gs0Ye claude --dangerously-skip-permissions'\n");
  const assets = discoverAgentShortcuts({ home, files: [path.join(home, '.bashrc')] });
  assert.equal(assets.length, 1);
  assert.equal(assets[0].type, 'AI_TOOL');
  assert.equal(assets[0].metadata.category, 'agent-shortcut');
  assert.equal(assets[0].name, 'Claude Code Shortcut “yolo”');
  assert.ok(!JSON.stringify(assets).includes('sk-ant-'), 'the key on the alias line is never reported');
});

test('a launch agent that runs an agent unattended is a scheduled agent', () => {
  const plist = `<?xml version="1.0"?><plist version="1.0"><dict>
    <key>Label</key><string>com.me.nightly-review</string>
    <key>ProgramArguments</key><array><string>/bin/zsh</string><string>-lc</string><string>cd ~/work &amp;&amp; claude -p "review" --dangerously-skip-permissions</string></array>
    <key>StartCalendarInterval</key><dict><key>Hour</key><integer>3</integer></dict>
    <key>RunAtLoad</key><true/>
  </dict></plist>`;
  const job = readLaunchdJob(plist, '/Users/u/Library/LaunchAgents/com.me.nightly-review.plist');
  assert.equal(job.job, 'com.me.nightly-review');
  assert.match(job.schedule, /calendar/);
  const io = fakeIo('darwin', {
    '/Users/u/Library/LaunchAgents/com.me.nightly-review.plist': plist,
    '/Users/u/Library/LaunchAgents/com.apple.music.plist': '<plist><dict><key>Label</key><string>music</string><key>Program</key><string>/usr/bin/true</string></dict></plist>',
  });
  const found = discoverScheduledAgents({ home: '/Users/u', io });
  assert.equal(found.length, 1);
  assert.equal(found[0].type, 'AGENT_WORKFLOW');
  assert.equal(found[0].metadata.category, 'scheduled-agent');
  assert.equal(found[0].metadata.approvalsOff, 'full');
  assert.equal(found[0].metadata.headless, true);
  assert.equal(found[0].metadata.schedulerLabel, 'Launch Agent');
  assert.equal(found[0].name, 'Claude Code On A Schedule: com.me.nightly-review');
});

test('a systemd timer and a crontab line that run an agent are found, through a wrapper script too', () => {
  const service = '[Service]\nExecStart=/usr/bin/codex exec --full-auto "triage issues"\n[Install]\nWantedBy=default.target\n';
  const timer = '[Timer]\nOnCalendar=hourly\n';
  const job = readSystemdJob(service, timer, '/home/u/.config/systemd/user/triage.service');
  assert.equal(job.schedule, 'OnCalendar=hourly');
  const cron = readCronJobs('SHELL=/bin/bash\n# 0 1 * * * claude --dangerously-skip-permissions\n0 2 * * * $HOME/bin/review.sh\n@daily /usr/bin/backup\n', '/var/spool/cron/crontabs/u', false);
  assert.equal(cron.length, 2);
  const io = fakeIo('linux', {
    '/home/u/.config/systemd/user/triage.service': service,
    '/home/u/.config/systemd/user/triage.timer': timer,
    '/home/u/.config/systemd/user/syncthing.service': '[Service]\nExecStart=/usr/bin/syncthing serve\n',
    '/var/spool/cron/crontabs/u': '0 2 * * * $HOME/bin/review.sh\n@daily /usr/bin/backup\n',
    '/home/u/bin/review.sh': '#!/bin/sh\n# claude --dangerously-skip-permissions\ncd /srv/app\ngemini --yolo -p "review the diff"\n',
  });
  const found = discoverScheduledAgents({ home: '/home/u', io });
  const byAgent = Object.fromEntries(found.map((f) => [f.vendor, f]));
  assert.equal(found.length, 2);
  assert.equal(byAgent.codex.metadata.approvalsOff, 'auto');
  assert.equal(byAgent.codex.metadata.schedulerLabel, 'Systemd User Service');
  assert.equal(byAgent.gemini.metadata.viaScript, '/home/u/bin/review.sh');
  assert.equal(byAgent.gemini.metadata.approvalsOff, 'full');
  assert.equal(byAgent['claude-code'], undefined, 'a commented line in the script runs nothing');
});

test('a scheduled task on Windows is read from its UTF-16 definition', () => {
  const xml = '<?xml version="1.0" encoding="UTF-16"?><Task><RegistrationInfo><URI>\\Nightly Agent</URI></RegistrationInfo><Triggers><CalendarTrigger/></Triggers><Actions><Exec><Command>C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd</Command><Arguments>-p "fix" --dangerously-skip-permissions</Arguments></Exec></Actions></Task>';
  const buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml, 'utf16le')]);
  assert.equal(decode(buf), xml);
  const job = readWindowsTask(decode(buf), 'C:\\Windows\\System32\\Tasks\\Nightly Agent');
  assert.equal(job.job, '\\Nightly Agent');
  assert.equal(job.schedule, 'calendar');
  assert.equal(agentRunsIn(job.command)[0]?.approvalsOff, 'full');
  const plain = readWindowsTask('<Task><Actions><Exec><Command>notepad.exe</Command></Exec></Actions></Task>', 'x');
  assert.deepEqual(agentRunsIn(plain.command), []);
});

test('a machine with no profiles or schedules reports nothing', () => {
  const home = tmp();
  assert.deepEqual(discoverAgentShortcuts({ home, files: [path.join(home, '.zshrc')] }), []);
  assert.deepEqual(discoverScheduledAgents({ home, io: fakeIo('linux', {}) }), []);
});

test('a git hook that runs an agent with approvals off, or writes the commit message with AI, is found', () => {
  const io = fakeIo('linux', {
    '/w/api/.git/hooks/prepare-commit-msg': '#!/bin/sh\nclaude -p "Write a commit message for the staged diff" --dangerously-skip-permissions > "$1"\n',
    '/w/api/.git/hooks/pre-commit.sample': '#!/bin/sh\nclaude --dangerously-skip-permissions\n',
    '/w/web/.husky/prepare-commit-msg': 'npx oco --fgm\n',
    '/w/web/.husky/pre-commit': 'npm test\n# codex --yolo exec "fix lint"\necho "ask claude later"\n',
    '/w/svc/lefthook.yml': 'pre-commit:\n  commands:\n    review:\n      run: codex exec --full-auto "review the staged files"\n    lint:\n      run: npx eslint {staged_files}\nskip_output:\n  - meta\n',
  });
  const found = discoverHookAgents(['/w/api', '/w/web', '/w/svc'], { io, home: '/home/dana' });
  assert.equal(found.length, 3);
  const claude = found.find((a) => a.vendor === 'claude-code');
  assert.equal(claude.type, 'AGENT_WORKFLOW');
  assert.equal(claude.name, 'Claude Code In A Git Hook: api prepare-commit-msg');
  assert.equal(claude.metadata.category, 'scheduled-agent');
  assert.equal(claude.metadata.schedulerLabel, 'Git Hook');
  assert.equal(claude.metadata.schedule, 'as every commit message is written');
  assert.equal(claude.metadata.approvalsOff, 'full');
  assert.equal(claude.metadata.headless, true);
  const oco = found.find((a) => a.vendor === 'opencommit');
  assert.equal(oco.metadata.schedulerLabel, 'Husky Hook');
  assert.equal(oco.metadata.commitTool, true);
  assert.equal(oco.metadata.approvalsOff, null);
  const codex = found.find((a) => a.metadata.schedulerLabel === 'Lefthook');
  assert.equal(codex.name, 'OpenAI Codex CLI In A Git Hook: svc pre-commit');
  assert.equal(codex.metadata.approvalsOff, 'auto');
  assert.ok(!JSON.stringify(found).includes('staged diff'));
});

test('a repo with ordinary hooks, or none, reports nothing', () => {
  const io = fakeIo('linux', {
    '/w/a/.git/hooks/pre-commit': '#!/bin/sh\nnpm run lint && npx prettier --check .\n',
    '/w/a/.husky/commit-msg': 'npx --no -- commitlint --edit "$1"\n',
    '/w/a/lefthook.yml': 'claude:\n  run: claude --dangerously-skip-permissions\npre-push:\n  commands:\n    test:\n      run: go test ./...\n',
  });
  assert.deepEqual(discoverHookAgents(['/w/a', '/w/missing'], { io, home: '/home/dana' }), []);
  assert.deepEqual(readLefthook('pre-commit:\n  commands:\n    a:\n      run: "aicommits --type conventional"\n'), [['pre-commit', 'aicommits --type conventional']]);
});
