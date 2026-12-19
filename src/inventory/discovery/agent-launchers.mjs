import fs from 'node:fs';
import path from 'node:path';
import { PLAT, userDirs } from './platform.mjs';

const MAX_FILE = 256 * 1024;
const MAX_DIR = 200;
const MAX_SCRIPT = 64 * 1024;

const VALUE = String.raw`(?:[=\s]+["']?)`;

export const LAUNCHABLE_AGENTS = [
  { vendor: 'claude-code', name: 'Claude Code', bins: ['claude'], pkgs: ['@anthropic-ai/claude-code'], full: [['--dangerously-skip-permissions', /--dangerously-skip-permissions\b/], ['--permission-mode bypassPermissions', new RegExp(`--permission-mode${VALUE}bypassPermissions\\b`)]], auto: [['--permission-mode acceptEdits', new RegExp(`--permission-mode${VALUE}acceptEdits\\b`)]], headless: /(?:^|\s)(?:-p|--print)(?=\s|$)/ },
  { vendor: 'codex', name: 'OpenAI Codex CLI', bins: ['codex'], pkgs: ['@openai/codex'], full: [['--dangerously-bypass-approvals-and-sandbox', /--dangerously-bypass-approvals-and-sandbox\b/], ['--yolo', /--yolo\b/], ['--sandbox danger-full-access', new RegExp(`(?:-s|--sandbox)${VALUE}danger-full-access\\b`)]], auto: [['--full-auto', /--full-auto\b/], ['--ask-for-approval never', new RegExp(`(?:-a|--ask-for-approval)${VALUE}never\\b`)]], headless: /(?:^|\s)(?:exec|e)(?=\s|$)/ },
  { vendor: 'gemini', name: 'Gemini CLI', bins: ['gemini'], pkgs: ['@google/gemini-cli'], full: [['--yolo', /--yolo\b|(?:^|\s)-y(?=\s|$)/], ['--approval-mode yolo', new RegExp(`--approval-mode${VALUE}yolo\\b`)]], auto: [['--approval-mode auto_edit', new RegExp(`--approval-mode${VALUE}auto_edit\\b`)]], headless: /(?:^|\s)(?:-p|--prompt)(?=[\s=]|$)/ },
  { vendor: 'qwen-code', name: 'Qwen Code', bins: ['qwen'], pkgs: ['@qwen-code/qwen-code'], full: [['--yolo', /--yolo\b|(?:^|\s)-y(?=\s|$)/], ['--approval-mode yolo', new RegExp(`--approval-mode${VALUE}yolo\\b`)]], auto: [['--approval-mode auto-edit', new RegExp(`--approval-mode${VALUE}auto[-_]edit\\b`)]], headless: /(?:^|\s)(?:-p|--prompt)(?=[\s=]|$)/ },
  { vendor: 'aider', name: 'Aider', bins: ['aider'], pkgs: ['aider-chat'], full: [['--yes-always', /--yes-always\b/]], auto: [], headless: /(?:^|\s)(?:-m|--message|--message-file)(?=[\s=]|$)/ },
  { vendor: 'cursor', name: 'Cursor Agent', bins: ['cursor-agent'], pkgs: [], full: [['--force', /--force\b/]], auto: [], headless: /(?:^|\s)(?:-p|--print)(?=\s|$)/ },
  { vendor: 'amp', name: 'Amp', bins: ['amp'], pkgs: ['@sourcegraph/amp'], full: [['--dangerously-allow-all', /--dangerously-allow-all\b/]], auto: [], headless: /(?:^|\s)(?:-x|--execute)(?=\s|$)/ },
  { vendor: 'copilot', name: 'GitHub Copilot CLI', bins: ['copilot'], pkgs: ['@github/copilot'], full: [['--allow-all-tools', /--allow-all-tools\b/], ['--allow-all', /--allow-all(?![-\w])/], ['--yolo', /--yolo\b/]], auto: [], headless: /(?:^|\s)(?:-p|--prompt)(?=[\s=]|$)/ },
  { vendor: 'kiro', name: 'Kiro CLI', bins: ['kiro-cli', 'q'], pkgs: [], full: [['--trust-all-tools', /--trust-all-tools\b/]], auto: [], headless: /--no-interactive\b/, needs: /(?:^|\s)chat(?=\s|$)/ },
  { vendor: 'factory', name: 'Factory Droid', bins: ['droid'], pkgs: [], full: [['--skip-permissions-unsafe', /--skip-permissions-unsafe\b/]], auto: [['--auto high', new RegExp(`--auto${VALUE}high\\b`)]], headless: /(?:^|\s)exec(?=\s|$)/ },
  { vendor: 'crush', name: 'Crush', bins: ['crush'], pkgs: ['@charmland/crush'], full: [['--yolo', /--yolo\b|(?:^|\s)-y(?=\s|$)/]], auto: [], headless: /(?:^|\s)run(?=\s|$)/ },
  { vendor: 'kimi', name: 'Kimi Code', bins: ['kimi'], pkgs: [], full: [['--yolo', /--yolo\b/]], auto: [], headless: /--print\b/ },
  { vendor: 'goose', name: 'Goose', bins: ['goose'], pkgs: [], full: [], auto: [], headless: /(?:^|\s)run(?=\s|$)/ },
  { vendor: 'opencode', name: 'OpenCode', bins: ['opencode'], pkgs: ['opencode-ai'], full: [], auto: [], headless: /(?:^|\s)run(?=\s|$)/ },
  { vendor: 'open-interpreter', name: 'Open Interpreter', bins: ['interpreter'], pkgs: ['open-interpreter'], full: [['--auto_run', /--auto[_-]run\b|(?:^|\s)-y(?=\s|$)/]], auto: [], headless: null },
  { vendor: 'opencommit', name: 'OpenCommit', bins: ['oco', 'opencommit'], pkgs: ['opencommit'], full: [], auto: [], headless: null, commitTool: true },
  { vendor: 'aicommits', name: 'AI Commits', bins: ['aicommits', 'aic'], pkgs: ['aicommits'], full: [], auto: [], headless: null, commitTool: true },
  { vendor: 'aicommit2', name: 'AICommit2', bins: ['aicommit2'], pkgs: ['aicommit2'], full: [], auto: [], headless: null, commitTool: true },
];

const ENV_BYPASS = [{ vendor: 'goose', name: 'GOOSE_MODE=auto', re: /\bGOOSE_MODE\s*[= ]\s*["']?auto\b/ }];

const WRAPPERS = new Set(['sudo', 'nohup', 'exec', 'command', 'time', 'env', 'caffeinate', 'nice', 'ionice', 'stdbuf', 'unbuffer', 'script', 'npx', 'bunx', 'uvx', 'pnpx', 'dlx', 'pipx', 'run', 'pnpm', 'yarn', 'bun', 'uv', 'tool', '-y', '--yes', '-q', '--quiet', '-i', '-n', '--', 'timeout', 'call', '&', '.']);
const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;

function stripQuotes(s) {
  return s.replace(/^["'`]+|["'`;)]+$/g, '');
}

function programOf(token) {
  const t = stripQuotes(token);
  const base = t.split(/[\\/]/).pop() ?? '';
  return base.replace(/\.(?:exe|cmd|ps1|bat)$/i, '').replace(/(?<=.)@[^/]*$/, '').toLowerCase();
}

function packageOf(token) {
  return stripQuotes(token).replace(/(?<=.)@[^/@]*$/, '').toLowerCase();
}

export function segments(text) {
  const s = String(text ?? '');
  const out = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote && s[i - 1] !== '\\') quote = null;
      cur += c;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      cur += c;
      continue;
    }
    const pair = (c === '&' || c === '|') && s[i + 1] === c;
    if (c === '\n' || c === '\r' || c === ';' || c === '|' || c === '`' || pair || (c === '$' && s[i + 1] === '(')) {
      out.push(cur);
      cur = '';
      if (pair || c === '$') i++;
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim().replace(/^[({]\s*/, '')).filter(Boolean);
}

export function agentRun(segment) {
  const tokens = segment.split(/\s+/).filter(Boolean);
  const env = [];
  let i = 0;
  while (i < tokens.length) {
    const t = stripQuotes(tokens[i]);
    if (ASSIGN.test(t)) {
      env.push(t);
      i++;
      continue;
    }
    if (WRAPPERS.has(t.toLowerCase()) || (/^\d+[smh]?$/.test(t) && i > 0 && stripQuotes(tokens[i - 1]) === 'timeout') || /^--?[a-z][\w-]*$/i.test(t) && i > 0 && WRAPPERS.has(stripQuotes(tokens[i - 1]).toLowerCase())) {
      i++;
      continue;
    }
    break;
  }
  if (i >= tokens.length) return null;
  const prog = programOf(tokens[i]);
  const pkg = packageOf(tokens[i]);
  const agent = LAUNCHABLE_AGENTS.find((a) => a.bins.includes(prog) || a.pkgs.includes(pkg));
  if (!agent) return null;
  const rest = ` ${tokens.slice(i + 1).join(' ')} `.replace(/"[^"]*\s[^"]*"|'[^']*\s[^']*'/g, ' "" ');
  if (agent.needs && !agent.needs.test(rest)) return null;
  const full = agent.full.filter(([, re]) => re.test(rest)).map(([n]) => n);
  const auto = agent.auto.filter(([, re]) => re.test(rest)).map(([n]) => n);
  for (const e of ENV_BYPASS) if (e.vendor === agent.vendor && env.some((x) => e.re.test(x))) full.push(e.name);
  return {
    vendor: agent.vendor,
    agentName: agent.name,
    ...(agent.commitTool ? { commitTool: true } : {}),
    approvalsOff: full.length ? 'full' : auto.length ? 'auto' : null,
    bypassFlags: [...full, ...auto],
    headless: agent.headless ? agent.headless.test(rest) : null,
  };
}

export function agentRunsIn(text) {
  const out = [];
  for (const seg of segments(text)) {
    const run = agentRun(seg);
    if (run) out.push(run);
  }
  return out;
}

function worst(runs) {
  if (!runs.length) return null;
  const rank = (r) => (r.approvalsOff === 'full' ? 2 : r.approvalsOff === 'auto' ? 1 : 0);
  const top = [...runs].sort((a, b) => rank(b) - rank(a))[0];
  return {
    ...top,
    bypassFlags: [...new Set(runs.filter((r) => r.vendor === top.vendor).flatMap((r) => r.bypassFlags))],
    headless: runs.some((r) => r.headless === true) ? true : top.headless,
  };
}

function defaultIo() {
  return {
    platform: PLAT,
    readText: (file, cap = MAX_FILE) => {
      let fd;
      try {
        fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0));
        const st = fs.fstatSync(fd);
        if (!st.isFile()) return null;
        const size = Math.min(st.size, cap);
        const buf = Buffer.alloc(size);
        const n = fs.readSync(fd, buf, 0, size, 0);
        return decode(buf.subarray(0, n));
      } catch {
        return null;
      } finally {
        if (fd !== undefined) {
          try {
            fs.closeSync(fd);
          } catch {
          }
        }
      }
    },
    readdir: (dir) => {
      try {
        return fs.readdirSync(dir);
      } catch {
        return [];
      }
    },
  };
}

export function decode(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2));
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  return buf.toString('utf8');
}

const listDir = (io, dir, re) =>
  io
    .readdir(dir)
    .filter((f) => re.test(f))
    .sort()
    .slice(0, MAX_DIR)
    .map((f) => path.join(dir, f));

export function profileFiles(home, io) {
  const H = userDirs(home).HOME;
  const files = ['.bashrc', '.bash_profile', '.bash_login', '.profile', '.bash_aliases', '.aliases', '.zshrc', '.zprofile', '.zshenv', '.zlogin', '.zsh_aliases'].map((f) => path.join(H, f));
  files.push(path.join(H, '.config', 'fish', 'config.fish'));
  files.push(...listDir(io, path.join(H, '.config', 'fish', 'functions'), /\.fish$/));
  files.push(...listDir(io, path.join(H, '.config', 'fish', 'conf.d'), /\.fish$/));
  files.push(...listDir(io, path.join(H, '.oh-my-zsh', 'custom'), /\.zsh$/));
  files.push(...listDir(io, path.join(H, '.zshrc.d'), /\.(?:zsh|sh)$/));
  files.push(...listDir(io, path.join(H, '.bashrc.d'), /\.(?:bash|sh)$/));
  for (const ps of ['PowerShell', 'WindowsPowerShell']) for (const f of ['Microsoft.PowerShell_profile.ps1', 'profile.ps1']) files.push(path.join(H, 'Documents', ps, f));
  files.push(path.join(H, '.config', 'powershell', 'Microsoft.PowerShell_profile.ps1'));
  return files;
}

const ALIAS_RE = /^\s*alias\s+(?:-g\s+)?([\w.:+-]+)(?:=|\s+)(.*)$/;
const ABBR_RE = /^\s*abbr\s+(?:-a|--add)\s+(?:-g\s+|--global\s+)?([\w.:+-]+)\s+(.*)$/;
const FN_RE = /^\s*(?:function\s+([\w.:+-]+)\b[^{]*|([\w.:+-]+)\s*\(\s*\)\s*)(\{.*)?$/i;
const FN_END_RE = /^(?:\}|end)\s*$/;

export function readShortcuts(text, file) {
  const found = new Map();
  let fn = null;
  let line = 0;
  const add = (name, kind, runs, at) => {
    const top = worst(runs.filter((r) => r.approvalsOff));
    if (!top) return;
    const key = `${kind}:${name ?? `line ${at}`}`;
    const prev = found.get(key);
    found.set(key, prev ? { ...prev, bypassFlags: [...new Set([...prev.bypassFlags, ...top.bypassFlags])], approvalsOff: prev.approvalsOff === 'full' ? 'full' : top.approvalsOff } : { ...top, shortcut: name, kind, line: at, file });
  };
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    line++;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (FN_END_RE.test(raw)) {
      fn = null;
      continue;
    }
    const alias = ALIAS_RE.exec(raw) ?? ABBR_RE.exec(raw);
    if (alias) {
      add(alias[1], 'alias', agentRunsIn(stripQuotes(alias[2].trim())), line);
      continue;
    }
    const f = FN_RE.exec(raw);
    if (f) {
      fn = { name: f[1] ?? f[2], line };
      if (f[3]) {
        const body = f[3].replace(/^\{/, '').replace(/\}\s*;?\s*$/, '');
        add(fn.name, 'function', agentRunsIn(body), line);
        if (/\}\s*;?\s*$/.test(f[3])) fn = null;
      }
      continue;
    }
    const env = ENV_BYPASS.find((e) => e.re.test(raw) && /^\s*(?:export\s+|set\s+-[gxU]+\s+|\$env:)?GOOSE_MODE\b/i.test(raw));
    if (env && !fn) {
      const agent = LAUNCHABLE_AGENTS.find((a) => a.vendor === env.vendor);
      add(env.name.split('=')[0], 'environment', [{ vendor: agent.vendor, agentName: agent.name, approvalsOff: 'full', bypassFlags: [env.name], headless: null }], line);
      continue;
    }
    if (fn) add(fn.name, 'function', agentRunsIn(raw), fn.line);
    else add(null, 'startup', agentRunsIn(raw), line);
  }
  return [...found.values()];
}

const KIND_LABEL = { alias: 'Alias', function: 'Function', environment: 'Environment Setting', startup: 'Runs At Shell Start' };

export function discoverAgentShortcuts(opts = {}) {
  const io = opts.io ?? defaultIo();
  const out = [];
  for (const file of opts.files ?? profileFiles(opts.home, io)) {
    const text = io.readText(file, MAX_FILE);
    if (!text) continue;
    for (const s of readShortcuts(text, file)) {
      const label = s.shortcut ? `“${s.shortcut}”` : `In ${path.basename(file)}`;
      out.push({
        type: 'AI_TOOL',
        name: `${s.agentName} Shortcut ${label}`,
        identifier: `agent-shortcut:${file}#${s.shortcut ?? `line-${s.line}`}`,
        vendor: s.vendor,
        metadata: {
          category: 'agent-shortcut',
          categoryLabel: 'Agent Shortcut With Approvals Off',
          agent: s.vendor,
          agentName: s.agentName,
          shortcut: s.shortcut,
          shortcutKind: s.kind,
          shortcutKindLabel: KIND_LABEL[s.kind],
          approvalsOff: s.approvalsOff,
          bypassFlags: s.bypassFlags,
          headless: s.headless,
          file,
          line: s.line,
          detectedAt: file,
        },
      });
    }
  }
  return out;
}

function plistValue(xml, key) {
  const m = new RegExp(`<key>\\s*${key}\\s*</key>\\s*(<(string|integer|true|false|array|dict)\\b[^>]*/?>)`, 'i').exec(xml);
  if (!m) return undefined;
  const tag = m[2].toLowerCase();
  if (tag === 'true' || tag === 'false') return tag === 'true';
  const start = m.index + m[0].length;
  if (tag === 'string' || tag === 'integer') {
    if (m[1].endsWith('/>')) return '';
    const end = xml.indexOf(`</${tag}>`, start);
    return end < 0 ? undefined : unescapeXml(xml.slice(start, end));
  }
  if (m[1].endsWith('/>')) return tag === 'array' ? [] : {};
  const end = xml.indexOf(`</${tag}>`, start);
  const body = end < 0 ? '' : xml.slice(start, end);
  if (tag === 'array') return [...body.matchAll(/<string>([\s\S]*?)<\/string>/g)].map((x) => unescapeXml(x[1]));
  return body;
}

function unescapeXml(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function commandText(argv) {
  if (!argv.length) return '';
  const shell = programOf(argv[0]);
  const c = argv.findIndex((a) => a === '-c' || a === '-lc' || a === '-ic' || a === '/c' || a === '-Command' || a === '-command');
  if (['sh', 'bash', 'zsh', 'dash', 'fish', 'cmd', 'pwsh', 'powershell'].includes(shell) && c >= 0) return argv.slice(c + 1).join(' ');
  return argv.join(' ');
}

const SCRIPT_RE = /\.(?:sh|bash|zsh|command|ps1|cmd|bat)$/i;

function scriptRuns(io, command, home) {
  const runs = [];
  const scripts = [];
  for (const seg of segments(command)) {
    for (const tok of seg.split(/\s+/).slice(0, 3)) {
      const t = stripQuotes(tok).replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/)/, home);
      if (!SCRIPT_RE.test(t) || !path.isAbsolute(t) || scripts.length >= 2) continue;
      const text = io.readText(t, MAX_SCRIPT);
      if (!text) continue;
      scripts.push(t);
      runs.push(...agentRunsIn(text.split(/\r?\n/).filter((l) => !l.trim().startsWith('#') && !/^\s*(?:rem|::)\b/i.test(l)).join('\n')));
    }
  }
  return { runs, scripts };
}

function scheduledAsset({ scheduler, schedulerLabel, job, file, schedule, command, systemWide }, io, home) {
  const direct = agentRunsIn(command);
  const via = direct.length ? { runs: [], scripts: [] } : scriptRuns(io, command, home);
  const top = worst(direct.length ? direct : via.runs);
  if (!top) return null;
  return {
    type: 'AGENT_WORKFLOW',
    name: scheduler === 'git-hook' ? `${top.agentName} In A Git Hook: ${job}` : `${top.agentName} On A Schedule: ${job}`,
    identifier: `scheduled-agent:${scheduler}:${file}#${job}`,
    vendor: top.vendor,
    metadata: {
      category: 'scheduled-agent',
      categoryLabel: 'Scheduled AI Agent',
      scheduler,
      schedulerLabel,
      job,
      schedule: schedule || null,
      agent: top.vendor,
      agentName: top.agentName,
      ...(top.commitTool ? { commitTool: true } : {}),
      headless: top.headless,
      approvalsOff: top.approvalsOff,
      bypassFlags: top.bypassFlags,
      viaScript: via.scripts[0] ?? null,
      systemWide: systemWide === true,
      file,
      detectedAt: file,
    },
  };
}

export function readLaunchdJob(xml, file) {
  if (!xml || !/<plist\b/i.test(xml)) return null;
  const label = plistValue(xml, 'Label');
  const program = plistValue(xml, 'Program');
  const args = plistValue(xml, 'ProgramArguments');
  const argv = Array.isArray(args) && args.length ? args : typeof program === 'string' && program ? [program] : [];
  if (!argv.length) return null;
  const parts = [];
  const interval = plistValue(xml, 'StartInterval');
  if (typeof interval === 'string' && /^\d+$/.test(interval)) parts.push(`every ${interval}s`);
  if (plistValue(xml, 'StartCalendarInterval') !== undefined) parts.push('on a calendar schedule');
  if (plistValue(xml, 'WatchPaths') !== undefined) parts.push('when watched files change');
  if (plistValue(xml, 'RunAtLoad') === true) parts.push('at login');
  if (plistValue(xml, 'KeepAlive') === true) parts.push('kept running');
  return { job: typeof label === 'string' && label ? label : path.basename(file, '.plist'), command: commandText(argv), schedule: parts.join(', ') };
}

export function readSystemdJob(service, timer, file) {
  const exec = [...String(service ?? '').matchAll(/^\s*ExecStart\s*=\s*[-@+!:]*(.+)$/gm)].map((m) => m[1].trim());
  if (!exec.length) return null;
  const parts = [];
  for (const m of String(timer ?? '').matchAll(/^\s*(OnCalendar|OnBootSec|OnUnitActiveSec|OnStartupSec|OnActiveSec)\s*=\s*(.+)$/gm)) parts.push(`${m[1]}=${m[2].trim()}`);
  if (!timer && /^\s*WantedBy\s*=.*default\.target/m.test(String(service))) parts.push('at login');
  if (/^\s*Restart\s*=\s*always/m.test(String(service))) parts.push('kept running');
  const argv = exec.join(' ; ');
  return { job: path.basename(file, '.service'), command: commandText(argv.split(/\s+/)), schedule: parts.join(', ') };
}

const CRON_SPECIAL = /^@(?:reboot|yearly|annually|monthly|weekly|daily|midnight|hourly)$/;

export function readCronJobs(text, file, withUser) {
  const out = [];
  let n = 0;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    n++;
    const line = raw.trim();
    if (!line || line.startsWith('#') || /^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(line)) continue;
    const f = line.split(/\s+/);
    const special = CRON_SPECIAL.test(f[0]);
    const timeFields = special ? 1 : 5;
    if (!special && f.length < 6) continue;
    const schedule = f.slice(0, timeFields).join(' ');
    const command = f.slice(timeFields + (withUser ? 1 : 0)).join(' ');
    if (command) out.push({ job: `Line ${n}`, schedule, command });
  }
  return out;
}

export function readWindowsTask(xml, file) {
  if (!xml || !/<Task\b/i.test(xml)) return null;
  const pairs = [...xml.matchAll(/<Exec>([\s\S]*?)<\/Exec>/gi)].map((m) => {
    const cmd = /<Command>([\s\S]*?)<\/Command>/i.exec(m[1])?.[1] ?? '';
    const args = /<Arguments>([\s\S]*?)<\/Arguments>/i.exec(m[1])?.[1] ?? '';
    return unescapeXml(`${cmd.trim()} ${args.trim()}`.trim());
  });
  if (!pairs.length) return null;
  const triggers = [...xml.matchAll(/<(CalendarTrigger|TimeTrigger|LogonTrigger|BootTrigger|IdleTrigger|EventTrigger|SessionStateChangeTrigger)\b/gi)].map((m) => m[1].replace(/Trigger$/, '').toLowerCase());
  const uri = /<URI>([\s\S]*?)<\/URI>/i.exec(xml)?.[1]?.trim();
  return { job: uri || path.basename(file), command: pairs.join(' ; ').replace(/"/g, ' '), schedule: [...new Set(triggers)].join(', ') };
}

function walkTasks(io, dir, depth, out) {
  if (depth > 3 || out.length >= 500) return;
  for (const e of io.readdir(dir).slice(0, MAX_DIR)) {
    const p = path.join(dir, e);
    const text = io.readText(p, MAX_FILE);
    if (text != null) out.push({ file: p, text });
    else walkTasks(io, p, depth + 1, out);
    if (out.length >= 500) return;
  }
}

export function discoverScheduledAgents(opts = {}) {
  const io = opts.io ?? defaultIo();
  const H = userDirs(opts.home).HOME;
  const user = path.basename(H);
  const out = [];
  const push = (a) => {
    if (a && !out.some((x) => x.identifier === a.identifier)) out.push(a);
  };
  if (io.platform === 'darwin') {
    for (const [dir, systemWide] of [[path.join(H, 'Library', 'LaunchAgents'), false], ['/Library/LaunchAgents', true], ['/Library/LaunchDaemons', true]]) {
      for (const file of listDir(io, dir, /\.plist$/i)) {
        const job = readLaunchdJob(io.readText(file, MAX_FILE), file);
        if (job) push(scheduledAsset({ scheduler: 'launchd', schedulerLabel: dir.endsWith('LaunchDaemons') ? 'Launch Daemon' : systemWide ? 'Launch Agent (All Users)' : 'Launch Agent', file, systemWide, ...job }, io, H));
      }
    }
  }
  if (io.platform === 'linux') {
    for (const [dir, systemWide] of [[path.join(H, '.config', 'systemd', 'user'), false], ['/etc/systemd/system', true], ['/etc/systemd/user', true]]) {
      for (const file of listDir(io, dir, /\.service$/)) {
        const service = io.readText(file, MAX_FILE);
        if (!service) continue;
        const timer = io.readText(file.replace(/\.service$/, '.timer'), MAX_FILE);
        const job = readSystemdJob(service, timer, file);
        if (job) push(scheduledAsset({ scheduler: 'systemd', schedulerLabel: systemWide ? 'Systemd Service' : 'Systemd User Service', file, systemWide, ...job }, io, H));
      }
    }
  }
  if (io.platform !== 'win32') {
    const tabs = [
      ['/etc/crontab', true],
      ...listDir(io, '/etc/cron.d', /^[\w.-]+$/).map((f) => [f, true]),
      [path.join('/var/spool/cron/crontabs', user), false],
      [path.join('/var/spool/cron', user), false],
      [path.join('/usr/lib/cron/tabs', user), false],
    ];
    for (const [file, systemWide] of tabs) {
      for (const job of readCronJobs(io.readText(file, MAX_FILE), file, systemWide)) push(scheduledAsset({ scheduler: 'cron', schedulerLabel: 'Cron', file, systemWide, ...job }, io, H));
    }
  }
  if (io.platform === 'win32') {
    const root = path.join(process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows', 'System32', 'Tasks');
    const files = [];
    walkTasks(io, root, 0, files);
    for (const { file, text } of files) {
      const job = readWindowsTask(text, file);
      if (job) push(scheduledAsset({ scheduler: 'task-scheduler', schedulerLabel: 'Task Scheduler', file, systemWide: true, ...job }, io, H));
    }
  }
  return out;
}

const GIT_HOOKS = new Set(['applypatch-msg', 'pre-applypatch', 'post-applypatch', 'pre-commit', 'pre-merge-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit', 'pre-rebase', 'post-checkout', 'post-merge', 'pre-push', 'post-rewrite', 'pre-auto-gc', 'reference-transaction', 'push-to-checkout']);
const HOOK_EVENT = { 'pre-commit': 'before every commit', 'prepare-commit-msg': 'as every commit message is written', 'commit-msg': 'on every commit message', 'post-commit': 'after every commit', 'pre-push': 'before every push', 'post-merge': 'after every merge', 'post-checkout': 'after every checkout' };

export function discoverHookAgents(roots = [], opts = {}) {
  const io = opts.io ?? defaultIo();
  const H = userDirs(opts.home).HOME;
  const out = [];
  for (const root of [...new Set(roots)].slice(0, 100)) {
    const dirs = [[path.join(root, '.git', 'hooks'), 'Git Hook'], [path.join(root, '.husky'), 'Husky Hook']];
    for (const [dir, label] of dirs) {
      for (const hook of io.readdir(dir).filter((f) => GIT_HOOKS.has(f)).slice(0, 30)) {
        const file = path.join(dir, hook);
        const text = io.readText(file, MAX_SCRIPT);
        if (!text) continue;
        const live = text.split(/\r?\n/).filter((l) => !l.trim().startsWith('#')).join('\n');
        const a = scheduledAsset({ scheduler: 'git-hook', schedulerLabel: label, job: `${path.basename(root)} ${hook}`, file, schedule: HOOK_EVENT[hook] ?? `on ${hook}`, command: live, systemWide: false }, io, H);
        if (a) out.push(a);
      }
    }
    for (const name of ['lefthook.yml', 'lefthook.yaml', '.lefthook.yml', 'lefthook-local.yml']) {
      const file = path.join(root, name);
      const text = io.readText(file, MAX_SCRIPT);
      if (!text) continue;
      for (const [hook, command] of readLefthook(text)) {
        const a = scheduledAsset({ scheduler: 'git-hook', schedulerLabel: 'Lefthook', job: `${path.basename(root)} ${hook}`, file, schedule: HOOK_EVENT[hook] ?? `on ${hook}`, command, systemWide: false }, io, H);
        if (a) out.push(a);
      }
    }
  }
  return out;
}

export function readLefthook(text) {
  const runs = new Map();
  let hook = null;
  for (const line of text.split(/\r?\n/).slice(0, 4000)) {
    if (/^\s*(?:#|$)/.test(line)) continue;
    const top = /^([\w-]+):\s*$/.exec(line);
    if (top) {
      hook = GIT_HOOKS.has(top[1]) ? top[1] : null;
      continue;
    }
    if (/^\S/.test(line)) hook = null;
    const run = hook && /^\s+run:\s*(.+?)\s*$/.exec(line);
    if (run) runs.set(hook, [runs.get(hook), stripQuotes(run[1])].filter(Boolean).join('\n'));
  }
  return [...runs];
}
