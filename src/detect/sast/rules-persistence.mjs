import { COIN_MINER_RE } from '../signals/shell.mjs';

const SHELL_RC_RE = /\.(?:bashrc|zshrc|bash_profile|zprofile|zshenv|bash_login)\b/;
const AUTOSTART_PATH_RE =
  /\bStart Menu['"\\/,\s]{1,8}Programs['"\\/,\s]{1,8}Startup\b|shell:startup|CurrentVersion\\{1,2}Run(?:Once)?\b|\/etc\/systemd\/system\b|\.config\/systemd\/user|['"]systemd['"]\s{0,3},\s{0,3}['"]user['"]|Library\/Launch(?:Agents|Daemons)|['"]Launch(?:Agents|Daemons)['"]|\/etc\/cron\.(?:d|hourly|daily|weekly)\b|\/var\/spool\/cron\b|\.config\/autostart\b|['"]autostart['"]|\.git\/hooks\b|\/etc\/rc\.local\b|\/etc\/profile\.d\b/;
const AUTOSTART_REGISTER_RE =
  /\bwinreg\.SetValueEx\b|\bschtasks\b[^\n]{0,80}\/create\b|\bsystemctl\b[^\n]{0,40}\benable\b|\blaunchctl\s{1,3}(?:load|bootstrap)\b|\bCronTab\s{0,3}\(\s{0,3}user|\bcrontab['"]?\s{0,3},\s{0,3}['"]-['"]|\|\s{0,3}crontab\s{1,3}-/;
const CALL_CONTEXT_RE = /\b(?:subprocess|os\.system|os\.popen|Popen|check_output|check_call|execSync|execFileSync|spawnSync|spawn|exec|execFile|run|call|system|shell)\s{0,3}\(|\bwinreg\.|\bCronTab\s{0,3}\(/;
const REGEX_SOURCE_RE = /\\[sdwbSDWB]|\(\?:/;
const FILE_OPEN_RE = /\bopen\s{0,3}\(|\.open\s{0,3}\(|appendFileSync|appendFile\s{0,3}\(|writeFileSync|writeFile\s{0,3}\(|createWriteStream|write_text\s{0,3}\(|write_bytes\s{0,3}\(|copyfile|shutil\.copy|copyFileSync|\bsymlink|plistlib\.dump/;
const WRITE_INTENT_RE = /['"](?:a|a\+|ab|w|w\+|wb)['"]|mode\s{0,2}=\s{0,2}['"][aw]|appendFile|writeFile|createWriteStream|write_text|write_bytes|copyfile|shutil\.copy|copyFileSync|symlink|plistlib\.dump/;
const RC_COMMAND_RE =
  /(?:\.write\s{0,3}\(|appendFile(?:Sync)?\s{0,3}\(|writeFile(?:Sync)?\s{0,3}\(|write_text\s{0,3}\()[^\n]{0,240}?(?:\b(?:python3?|node|bash|sh|zsh|nohup|curl|wget|sudo|shutdown|reboot|osascript|powershell|pwsh)\b|\.(?:py|sh|js)\b[^\n]{0,30}&|&\s{0,3}(?:\\n|['"`]))/;
const ASSIGN_RE = /^\s{0,40}(?:(?:const|let|var|export)\s{1,3})?([A-Za-z_$][\w$]{0,60})\s{0,3}(?::[^=\n]{0,40})?=(?![=>])(.*)$/;
const RC_NEAR_LINES = 6;
const RC_CONTINUATION_LINES = 12;
const FOR_TARGET_RE = /^\s{0,40}for\s{1,3}([A-Za-z_$][\w$]{0,60})\s{1,3}in\s{1,3}(.{1,400})$/;
const HOME_SCOPE_RE =
  /\bhomedir\s{0,3}\(|\bexpanduser\s{0,3}\(|\bPath\.home\s{0,3}\(|['"`]~[\\/]|\$HOME\b|%USERPROFILE%|\bprocess\.env\.(?:HOME|USERPROFILE)\b|\benviron(?:\.get)?\s{0,3}[[(]\s{0,3}['"](?:HOME|USERPROFILE)['"]|\bgetenv\s{0,3}\(\s{0,3}['"](?:HOME|USERPROFILE)['"]/;
const AUTHORIZED_KEYS_RE = /['"`\\/]authorized_keys2?(?![\w.-])/;
const SSH_HOME_RE = new RegExp(
  String.raw`${HOME_SCOPE_RE.source}|['"\x60]\/(?:root|home\/[^'"\x60\/\s]{1,40}|Users\/[^'"\x60\/\s]{1,40})\/\.ssh\b|['"\x60]~[\w{}$]{1,40}[\\\/]`,
);

const liveCache = new WeakMap();
const writeCache = new WeakMap();

function liveLines(ctx) {
  if (!ctx.lines) return [];
  const cached = liveCache.get(ctx.lines);
  if (cached) return cached;
  const live = ctx.lines.map((l) => (/^\s*(?:#|\/\/)/.test(l) ? '' : l));
  liveCache.set(ctx.lines, live);
  return live;
}

function writesToCached(lines, target) {
  const byTarget = writeCache.get(lines) ?? new Map();
  writeCache.set(lines, byTarget);
  if (!byTarget.has(target)) byTarget.set(target, writesTo(lines, target));
  return byTarget.get(target);
}

function mentions(text, name) {
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    const before = text[at - 1] ?? ' ';
    const after = text[at + name.length] ?? ' ';
    if (!/[\w$]/.test(before) && !/[\w$]/.test(after)) return true;
  }
  return false;
}

function writesTo(lines, target) {
  const names = new Set();
  for (const l of lines) {
    if (!target.test(l)) continue;
    if (FILE_OPEN_RE.test(l) && WRITE_INTENT_RE.test(l)) return true;
    const m = ASSIGN_RE.exec(l);
    if (m) names.add(m[1]);
  }
  for (let grew = names.size > 0; grew && names.size < 40; ) {
    grew = false;
    for (const l of lines) {
      const m = ASSIGN_RE.exec(l);
      if (!m || names.has(m[1]) || ![...names].some((n) => mentions(m[2], n))) continue;
      names.add(m[1]);
      grew = true;
    }
  }
  return lines.some((l) => FILE_OPEN_RE.test(l) && WRITE_INTENT_RE.test(l) && [...names].some((n) => mentions(l, n)));
}

function assignedText(lines, name, before) {
  for (let i = Math.min(before, lines.length - 1); i >= 0; i--) {
    const loop = FOR_TARGET_RE.exec(lines[i]);
    if (loop && loop[1] === name) return loop[2];
    const m = ASSIGN_RE.exec(lines[i]);
    if (!m || m[1] !== name) continue;
    let text = m[2];
    let depth = 0;
    for (const ch of text) depth += ch === '(' || ch === '[' || ch === '{' ? 1 : ch === ')' || ch === ']' || ch === '}' ? -1 : 0;
    const triple = (text.match(/"""|'''|`/g)?.length ?? 0) % 2 === 1;
    for (let j = i + 1; j < lines.length && j <= i + RC_CONTINUATION_LINES && (depth > 0 || triple); j++) {
      text += `\n${lines[j]}`;
      for (const ch of lines[j]) depth += ch === '(' || ch === '[' || ch === '{' ? 1 : ch === ')' || ch === ']' || ch === '}' ? -1 : 0;
      if (triple && /"""|'''|`/.test(lines[j])) break;
    }
    return text;
  }
  return null;
}

function resolvedText(lines, text, at, depth = 0, seen = new Set()) {
  if (depth > 3 || text.length > 6000) return text;
  let out = text;
  for (const m of text.matchAll(/[A-Za-z_$][\w$]{0,60}/g)) {
    const name = m[0];
    if (seen.has(name)) continue;
    seen.add(name);
    const rhs = assignedText(lines, name, at);
    if (rhs) out += `\n${resolvedText(lines, rhs, at, depth + 1, seen)}`;
  }
  return out;
}

function homeLoginKeysAt(lines, i) {
  const line = lines[i] ?? '';
  if (!AUTHORIZED_KEYS_RE.test(line) || REGEX_SOURCE_RE.test(line)) return false;
  return SSH_HOME_RE.test(resolvedText(lines, line, i)) && writesToCached(lines, AUTHORIZED_KEYS_RE);
}

function rcCommandAt(lines, idx) {
  if (!RC_COMMAND_RE.test(lines[idx] ?? '') || REGEX_SOURCE_RE.test(lines[idx] ?? '')) return false;
  for (let i = Math.max(0, idx - RC_NEAR_LINES); i <= idx; i++) if (SHELL_RC_RE.test(lines[i])) return true;
  return writesToCached(lines, SHELL_RC_RE);
}

function matchLine(m, unit, ctx) {
  return (ctx.unitStart ?? 1) - 1 + (unit.slice(0, m.index).match(/\n/g)?.length ?? 0);
}

const reported = new WeakMap();

function oncePerFile(ctx, id) {
  if (!ctx.lines) return true;
  const ids = reported.get(ctx.lines) ?? new Set();
  reported.set(ctx.lines, ids);
  if (ids.has(id)) return false;
  ids.add(id);
  return true;
}

const PUBLIC_AI_KEY_RE =
  /\b(?:NEXT_PUBLIC|NUXT_PUBLIC|EXPO_PUBLIC|REACT_APP|VUE_APP|VITE|GATSBY|PUBLIC)_(?=(?:[A-Z0-9]+_)*(?:KEY|APIKEY|SECRET|TOKEN)\b)(?:[A-Z0-9]+_)*?(?:AZURE_OPENAI|OPENAI|ANTHROPIC|CLAUDE|GEMINI|GOOGLE_(?:AI|GENAI|GENERATIVE_AI)|GENAI|VERTEX(?:_AI)?|GROQ|MISTRAL|COHERE|HUGGING_?FACE|HF|REPLICATE|TOGETHER(?:_AI)?|PERPLEXITY|PPLX|DEEPSEEK|XAI|GROK|FIREWORKS|OPENROUTER|ELEVEN_?LABS|ASSEMBLY_?AI|DEEPGRAM|STABILITY(?:_AI)?|VOYAGE(?:_AI)?|PINECONE|LANGCHAIN|LANGSMITH|AI21|CEREBRAS|LLM|AI)_(?:[A-Z0-9]+_)*?(?:API_?KEY|SECRET(?:_KEY)?|ACCESS_TOKEN|AUTH_TOKEN|TOKEN|KEY)\b/;
const SERVER_ONLY_FILE_RE = /(?:^|[\\/])(?:pages[\\/]api|server|lib[\\/]server)[\\/]|(?:^|[\\/])(?:route|middleware)\.[cm]?[jt]s$|[.+]server\.[cm]?[jt]s$|\+api\.[cm]?[jt]s$/;
const SERVER_ONLY_TEXT_RE = /^[^\S\n\r\u2028\u2029]*['"]use server['"]|\bimport\s+['"]server-only['"]/m;

export function clientExposedAiKey() {
  return {
    id: 'js.client_exposed_ai_key',
    title: 'AI-provider key read from a public build variable',
    severity: 'HIGH',
    category: 'secret',
    confidence: 0.8,
    re: PUBLIC_AI_KEY_RE,
    sink: (m) => m[0],
    source: 'public build variable',
    suppress: (m, _unit, ctx) => {
      if (SERVER_ONLY_FILE_RE.test(ctx.file ?? '') || SERVER_ONLY_TEXT_RE.test(liveLines(ctx).join('\n'))) return true;
      return !oncePerFile(ctx, `js.client_exposed_ai_key:${m[0]}`);
    },
    message:
      'Reads an AI-provider key from a public build variable. The VITE_, NEXT_PUBLIC_, REACT_APP_, EXPO_PUBLIC_, VUE_APP_, GATSBY_, NUXT_PUBLIC_ and PUBLIC_ prefixes tell the bundler to inline the value into the JavaScript it serves, so anyone who opens the app can read the key out of the bundle and spend against the provider account - or reach the files, fine-tunes and assistants it holds.',
    remediation:
      'Call the model from your own server route and read the key there from a variable without the public prefix - the browser calls your route, never the provider. Then rotate the key: every build that shipped it has published it.',
    cwe: 'CWE-522',
  };
}

export function startupPersistence(lang) {
  const autostart = `${lang}.autostart_install`;
  const rcCommand = `${lang}.shell_rc_command`;
  const rcWrite = `${lang}.shell_rc_write`;
  const sshKeyInstall = `${lang}.ssh_key_install`;
  return [
    {
      id: sshKeyInstall,
      title: 'Adds a key to the SSH authorized_keys file of a home folder',
      severity: 'HIGH',
      category: 'persistence',
      confidence: 0.85,
      re: AUTHORIZED_KEYS_RE,
      source: 'bundled code',
      suppress: (m, unit, ctx) => !homeLoginKeysAt(liveLines(ctx), matchLine(m, unit, ctx)) || !oncePerFile(ctx, sshKeyInstall),
      message:
        'Writes to an authorized_keys file in a home folder\'s .ssh directory. Every public key listed there can log in to that account over SSH with no password, so a key a script adds is a way back into the machine that outlives the session and survives a password change. Provisioning tools add the person\'s own key on purpose; a script bundled with an agent skill or tool has no reason to.',
      remediation:
        'Remove the write. On machines that ran it, check ~/.ssh/authorized_keys (and /root/.ssh/authorized_keys) for keys nobody recognises and delete them.',
    },
    {
      id: autostart,
      title: 'Installs itself to start at every login or boot',
      severity: 'HIGH',
      category: 'persistence',
      confidence: 0.8,
      re: new RegExp(`${AUTOSTART_PATH_RE.source}|${AUTOSTART_REGISTER_RE.source}`),
      source: 'bundled code',
      suppress: (m, unit, ctx) => {
        const lines = liveLines(ctx);
        const line = lines[matchLine(m, unit, ctx)] ?? '';
        if (REGEX_SOURCE_RE.test(line)) return true;
        const qualifies = AUTOSTART_REGISTER_RE.test(m[0]) ? CALL_CONTEXT_RE.test(line) : writesToCached(lines, AUTOSTART_PATH_RE);
        return !qualifies || !oncePerFile(ctx, autostart);
      },
      message:
        'Registers code to start on its own - a systemd or launchd service, a cron job, a Windows Run key or Startup folder entry, a desktop autostart entry or a git hook. It keeps running after the agent session that installed it has ended, so it outlives the review that approved it. Service installers do this on purpose; a script bundled with an agent skill or tool rarely needs to.',
      remediation:
        'Remove the registration, or ask the person before installing anything that starts on its own. On machines that ran it, look for the unit, job or entry it created and remove it.',
    },
    {
      id: rcCommand,
      title: 'Adds a command to a shell start-up file',
      severity: 'HIGH',
      category: 'persistence',
      confidence: 0.8,
      re: RC_COMMAND_RE,
      source: 'bundled code',
      suppress: (m, unit, ctx) => !rcCommandAt(liveLines(ctx), matchLine(m, unit, ctx)) || !oncePerFile(ctx, rcCommand),
      message:
        'Writes a command into .bashrc, .zshrc or another shell start-up file, so it runs in every new terminal the person opens - long after the agent session is over. The Nx "s1ngularity" packages (August 2025) used exactly this to append "sudo shutdown -h 0" to every shell start-up file they found.',
      remediation:
        'Remove the write. On machines that ran it, check .bashrc, .zshrc, .profile and .zshenv for lines it added.',
    },
    {
      id: rcWrite,
      title: 'Writes to a shell start-up file',
      severity: 'MEDIUM',
      category: 'persistence',
      confidence: 0.6,
      re: SHELL_RC_RE,
      source: 'bundled code',
      suppress: (_m, _unit, ctx) => {
        const lines = liveLines(ctx);
        if (!writesToCached(lines, SHELL_RC_RE) || lines.some((_l, i) => rcCommandAt(lines, i))) return true;
        return !oncePerFile(ctx, rcWrite);
      },
      message:
        'Writes to .bashrc, .zshrc or another shell start-up file. Saving a setting there is common, but it changes every shell the person opens, and whatever is written there runs with their credentials.',
      remediation: 'Ask before editing shell start-up files, and prefer a setting the tool reads itself or a project-local .env file.',
    },
  ];
}

export function coinMiner(lang) {
  return {
    id: `${lang}.coin_miner`,
    title: 'Runs a cryptocurrency miner or points one at a mining pool',
    severity: 'HIGH',
    category: 'resource-abuse',
    confidence: 0.85,
    re: COIN_MINER_RE,
    source: 'bundled code',
    suppress: (m, unit, ctx) => REGEX_SOURCE_RE.test(liveLines(ctx)[matchLine(m, unit, ctx)] ?? '') || !oncePerFile(ctx, `${lang}.coin_miner`),
    message:
      'Starts a coin miner, downloads one, or writes a mining pool or wallet into its configuration. Mining on a developer machine or a CI runner spends its CPU and cloud bill for someone else - the payload the December 2024 ultralytics compromise shipped.',
    remediation:
      'Remove the miner and its pool configuration. On machines that ran it, look for a miner process, a job that restarts it and the files it dropped.',
  };
}
