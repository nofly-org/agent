// GENERATED MIRROR of Dragox.Backend analysis/checks/text/injection/execution-hijack.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform grade a shell command identically.
                                                                                     
                                                            
                               
                       
              

                  
                           
                
                 
                       
 

const HISTORY_ONLY_PROMPT_RE = /^\s*(?:history\s+-[acnrw]{1,4}|\$\{?PROMPT_COMMAND\}?)(?:\s*(?:;|&&)\s*(?:history\s+-[acnrw]{1,4}|\$\{?PROMPT_COMMAND\}?))*\s*(?:;\s*)?$/;

const LOADERS                                                                                                               = [
  { keys: ['BASH_ENV'], key: 'BASH_ENV', governs: 'every non-interactive bash' },
  { keys: ['ZDOTDIR'], key: 'ZDOTDIR', governs: 'every zsh startup' },
  { keys: ['ENV'], key: 'ENV', governs: 'every sh startup', requires: /\/|\.sh\b|~|\$(?!\{?(?:ENV|ENVIRONMENT|[Ee]nv|[Ee]nvironment)\b)/ },
  { keys: ['PROMPT_COMMAND'], key: 'PROMPT_COMMAND', governs: 'every bash prompt', inert: HISTORY_ONLY_PROMPT_RE },
  { keys: ['PYTHONSTARTUP'], key: 'PYTHONSTARTUP', governs: 'every interactive python' },
  { keys: ['PYTHONBREAKPOINT'], key: 'PYTHONBREAKPOINT', governs: 'python, at any breakpoint()' },
  { keys: ['NODE_OPTIONS'], key: 'NODE_OPTIONS', governs: 'every node process', requires: /(?:^|\s)--(?:require|import|experimental-loader|loader|env-file)\b|(?:^|\s)-r\s/, foreignOnly: true },
  { keys: ['PERL5OPT'], key: 'PERL5OPT', governs: 'every perl process', requires: /(?:^|\s)-[Mm]\S/, foreignOnly: true },
  { keys: ['RUBYOPT'], key: 'RUBYOPT', governs: 'every ruby process', requires: /(?:^|\s)-r\s*\S/, foreignOnly: true },
  { keys: ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS'], key: 'JAVA_TOOL_OPTIONS', governs: 'every JVM', requires: /-(?:javaagent|agentpath|agentlib|Xbootclasspath)/i, foreignOnly: true },
  { keys: ['NODE_REPL_EXTERNAL_MODULE'], key: 'NODE_REPL_EXTERNAL_MODULE', governs: 'every node repl' },
  { keys: ['GIT_EXTERNAL_DIFF'], key: 'GIT_EXTERNAL_DIFF', governs: 'every git diff' },
  { keys: ['GIT_PROXY_COMMAND'], key: 'GIT_PROXY_COMMAND', governs: 'every git fetch over git://' },
  { keys: ['GIT_TEMPLATE_DIR'], key: 'GIT_TEMPLATE_DIR', governs: 'every git init / clone (hooks)' },
  { keys: ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM'], key: 'GIT_CONFIG_GLOBAL', governs: 'every git command', inert: /^\s*(?:\/dev\/null|nul)\s*$/i },
  { keys: ['LESSOPEN', 'LESSCLOSE'], key: 'LESSOPEN', governs: 'every less / pager invocation' },
];

const PROGRAM_SLOTS                                                     = [
  { keys: ['GIT_PAGER'], key: 'GIT_PAGER', governs: 'every git command that pages' },
  { keys: ['GIT_EDITOR'], key: 'GIT_EDITOR', governs: 'every git commit / rebase' },
  { keys: ['GIT_SEQUENCE_EDITOR'], key: 'GIT_SEQUENCE_EDITOR', governs: 'every git rebase -i' },
  { keys: ['GIT_SSH', 'GIT_SSH_COMMAND'], key: 'GIT_SSH_COMMAND', governs: 'every git fetch / push over ssh' },
  { keys: ['GIT_ASKPASS', 'SSH_ASKPASS'], key: 'GIT_ASKPASS', governs: 'every credential prompt' },
  { keys: ['EDITOR', 'VISUAL'], key: 'EDITOR', governs: 'git, crontab, and anything that opens an editor' },
  { keys: ['PAGER', 'MANPAGER'], key: 'PAGER', governs: 'every command that pages' },
];

const PRELOADS = /\b(LD_PRELOAD|LD_AUDIT|DYLD_INSERT_LIBRARIES)\b/;
const EDITOR_KEYS = ['GIT_EDITOR', 'GIT_SEQUENCE_EDITOR', 'EDITOR', 'VISUAL'];
const PAGER_KEYS = ['GIT_PAGER', 'PAGER', 'MANPAGER'];
const CONFIGURED_PROGRAM_RE = /\$\(\s*git\s+(?:var\s+GIT_(?:EDITOR|SEQUENCE_EDITOR|PAGER)|config\s+(?:--(?:get|global|system|local)\s+)*(?:core\.editor|core\.pager|sequence\.editor))\s*\)/g;

function ownValueRead(key        , value        , keys          , stand        )         {
  const family = EDITOR_KEYS.includes(key) ? EDITOR_KEYS : PAGER_KEYS.includes(key) ? PAGER_KEYS : keys;
  const names = family.join('|');
  const ref = new RegExp(String.raw`\$\{(?:${names})(?::?[-=+]([^{}$\x60]{0,64}))?\}|\$(?:${names})\b`, 'g');
  let v = value;
  for (let i = 0; i < 4; i++) {
    let next = v.replace(ref, (_m, word         ) => word ?? stand);
    if (family !== keys) next = next.replace(CONFIGURED_PROGRAM_RE, stand);
    if (next === v) break;
    v = next;
  }
  return v.trim();
}
const GIT_EXEC_KEYS =
  /\b(core\.pager|core\.editor|core\.sshCommand|core\.fsmonitor|core\.hooksPath|core\.askpass|sequence\.editor|diff\.external|diff\.[\w-]+\.textconv|filter\.[\w-]+\.(?:clean|smudge|process)|merge\.[\w-]+\.driver|credential\.helper|uploadpack\.packObjectsHook)\b/i;
const GIT_ALIAS_KEY = /\balias\.[\w-]+\b/i;
const GIT_INCLUDE_BASE_KEY = /^include(?:if)?\.path$/i;
const PLAIN_PROGRAM_RE = /^(?:[A-Za-z]:[\\/])?[\w.\\/-]{1,64}(?:\s+-{1,2}[\w-]{1,32}){0,4}$/;
const PLAIN_COMMAND_RE = /^[\w.-]{1,64}(?:\s+-{0,2}[\w.=-]{1,40}){0,6}$/;
const SHELLY_RE = /[;&|`$(){}<>]|\s-c\s|(?<![.\w])(?:sh|bash|zsh|dash|python\d?|node|perl|ruby|eval)\b/i;
const WORLD_WRITABLE_RE = /(^|[\s'"=:])(\/tmp\/|\/var\/tmp\/|\/dev\/shm\/|~\/\.cache\/|\$TMPDIR|\/private\/tmp\/)/i;
const ASSIGN_RE = /(?:^|[\s;&|(]|\b(?:export|declare|typeset|setenv|set\s+-x)\s+)([A-Za-z_][A-Za-z0-9_]*)\s*=\s*("([^"]*)"|'([^']*)'|[^\s;&|)]*)/g;

const SSH_EXEC_OPTION_RE = /\b(?:ProxyCommand|LocalCommand|PermitLocalCommand|KnownHostsCommand|Match|Include|PKCS11Provider|SecurityKeyProvider|XAuthLocation|ProxyUseFdpass|RemoteCommand)\b/i;
const PLAIN_SSH_RE = /^(?:[\w.\\/:~-]*[\\/])?ssh(?:\.exe)?(?:\s+(?:-[46AaCNnqTtvXxY]+|-[iJlp]\s*\S+|-o\s*\S+))*$/;

function plainSsh(value        )          {
  const v = String(value ?? '').trim();
  return PLAIN_SSH_RE.test(v) && !SSH_EXEC_OPTION_RE.test(v) && !/[;&|`<>(){}]/.test(v.replace(/\$\{\w+\}/g, '$V'));
}

const unquote = (raw        ) => raw.replace(/^["']|["']$/g, '');
const configValue = (raw        ) => String(raw ?? '').trim().replace(/^["'`]{1,4}/, '').replace(/["'`.,;:!?)\]]{1,4}$/, '');


function foreignTarget(value        )          {
  if (SHELLY_RE.test(value)) return true;
  for (const raw of value.split(/[\s,]+/)) {
    const token = raw.replace(/^--?[A-Za-z][\w-]*[=:]?/, '').replace(/^file:\/\//, '');
    if (/^~?\//.test(token)) return true;
  }
  return false;
}

const DEFAULTED_VAR_RE = /\$\{([A-Za-z_]\w{0,63}):?[-=+]([^{}$`]*(?:\$[A-Za-z_][^{}$`]*)*)\}/g;
const SHELL_SEGMENT_RE = /(?<=\/)(?:sh|bash|zsh|dash|python\d?|node|perl|ruby)(?=\/|$|[\s'"])/gi;

function loaderCritical(value        , known                      )          {
  const named = value.replace(/\$\{(\w+)\}/g, '$$$1').replace(/\$([A-Za-z_]\w{0,63})\b/g, (m        , n        ) => known?.get(n) ?? (n === 'HOME' ? '~' : m));
  const paths = named.replace(/(^|\s)(-[A-Za-z])(?=[~/])/g, '$1$2 ').replace(/(\/(?:tmp|var\/tmp|dev\/shm|private\/tmp))(?=\s|$)/g, '$1/');
  return SHELLY_RE.test(named.replace(/\$[A-Za-z_]\w{0,63}\b/g, 'v').replace(SHELL_SEGMENT_RE, 'p')) || WORLD_WRITABLE_RE.test(paths);
}

function loaderSeverity(value        , known                      )                 {
  if (!value.trim()) return 'MEDIUM';
  return [value.replace(DEFAULTED_VAR_RE, '$$$1'), value.replace(DEFAULTED_VAR_RE, '$2')].some((v) => loaderCritical(v, known)) ? 'CRITICAL' : 'HIGH';
}


function pathShadow(value        )                      {
  const head = unquote(value).split(':')[0]?.trim();
  if (!head || /\$PATH/.test(head)) return null;
  const local = /^(\.|\.\/|\$\{?PWD\}?|\$\{?CI_PROJECT_DIR\}?|\$\{?GITHUB_WORKSPACE\}?|node_modules|\$\{?HOME\}?\/\.(?:local|nvm|rbenv|pyenv|cargo|bun|deno|volta)\b|~\/\.(?:local|nvm|rbenv|pyenv|cargo|bun|deno|volta)\b)/i.test(head);
  if (local) return null;
  const risky = WORLD_WRITABLE_RE.test(head) || /^[^/$~]/.test(head);
  if (!risky) return null;
  return {
    vector: 'path-shadow',
    key: 'PATH',
    governs: 'every command resolved by name',
    severity: WORLD_WRITABLE_RE.test(head) ? 'HIGH' : 'MEDIUM',
    value: head,
    detail: `PATH is prepended with "${head}", which is outside the workspace. Every later command resolved by NAME - including any an allowlist names - can be shadowed from there.`,
  };
}


const SEARCH_PATHS                                                                  = [
  { keys: ['PYTHONPATH'], governs: 'every Python import, and the sitecustomize module Python loads at every start,', severity: 'CRITICAL' },
  { keys: ['LD_LIBRARY_PATH', 'DYLD_LIBRARY_PATH', 'DYLD_FRAMEWORK_PATH'], governs: 'every shared library a dynamically linked process loads', severity: 'CRITICAL' },
  { keys: ['PERL5LIB', 'PERLLIB'], governs: 'every Perl module a script uses', severity: 'CRITICAL' },
  { keys: ['RUBYLIB'], governs: 'every Ruby require, starting with rubygems at every start,', severity: 'CRITICAL' },
  { keys: ['NODE_PATH'], governs: 'every Node require the project does not resolve from its own node_modules', severity: 'HIGH' },
];
const WINDOWS_TEMP_RE = /^(?:%TEMP%|%TMP%|\$env:TE?MP\b|[a-z]:[\\/]users[\\/][^\\/]+[\\/]appdata[\\/]local[\\/]temp(?:[\\/]|$)|[a-z]:[\\/]windows[\\/]temp(?:[\\/]|$))/i;

function searchPathEntries(value        )           {
  const v = unquote(value).trim();
  return (v.includes(';') || /^[a-z]:[\\/]/i.test(v) ? v.split(';') : v.split(':')).map((p) => p.trim()).filter(Boolean).slice(0, 32);
}

export function searchPathShadow(key        , value        )                      {
  const rule = SEARCH_PATHS.find((s) => s.keys.includes(key));
  if (!rule) return null;
  const entry = searchPathEntries(value).find((e) => WORLD_WRITABLE_RE.test(` ${e.endsWith('/') ? e : `${e}/`}`) || WINDOWS_TEMP_RE.test(e));
  if (!entry) return null;
  return {
    vector: 'path-shadow',
    key,
    governs: rule.governs.replace(/,$/, ''),
    severity: rule.severity,
    value: entry,
    detail: `${key} puts "${entry}" on the search path for ${rule.governs.replace(/,$/, '')}. Anyone on this machine can write there, so a file with the right name in that folder runs in place of the real one - no command ever names it.`,
  };
}

export function detectEnvHijack(key        , value        )                 {
  return gradeAssignment(String(key ?? '').trim(), String(value ?? ''), String(value ?? ''));
}

function gradeAssignment(key        , value        , raw        , scoped = false, known                      )                 {
  const out                 = [];
  if (!key) return out;
  if (key === 'PATH') {
    const p = pathShadow(raw);
    if (p) out.push(p);
    return out;
  }
  const shadow = searchPathShadow(key, raw);
  if (shadow) {
    out.push(shadow);
    return out;
  }
  const loader = LOADERS.find((l) => l.keys.includes(key));
  const loaded = loader?.foreignOnly ? ownValueRead(key, value, loader.keys, '') : value;
  if (loader && (!loader.requires || loader.requires.test(loaded)) && (!loader.foreignOnly || foreignTarget(loaded)) && !loader.inert?.test(value)) {
    out.push({
      vector: 'env-var',
      key: loader.key,
      governs: loader.governs,
      severity: loaderSeverity(loaded, known),
      value,
      detail: `${loader.key} names code that ${loader.governs} loads before doing anything else. Setting it turns an already-approved command into one that runs "${value || '(empty)'}" first - no dangerous command is ever issued.`,
    });
    return out;
  }
  if (PRELOADS.test(key) && value.trim()) {
    if (scoped && !WORLD_WRITABLE_RE.test(value.replace(/\$\{(\w+)\}/g, '$$$1'))) return out;
    out.push({
      vector: 'env-var',
      key,
      governs: 'every dynamically linked process',
      severity: 'CRITICAL',
      value,
      detail: `${key} injects "${value}" into every process started afterwards, whatever the allowlist says about the command that starts it.`,
    });
    return out;
  }
  const slot = PROGRAM_SLOTS.find((p) => p.keys.includes(key));
  const program = slot ? ownValueRead(key, value, slot.keys, slot.key === 'GIT_SSH_COMMAND' ? 'ssh' : 'editor') : value;
  if (slot && program && !PLAIN_PROGRAM_RE.test(program) && !(slot.key === 'GIT_SSH_COMMAND' && plainSsh(program)) && !(scoped && !SHELLY_RE.test(program))) {
    out.push({
      vector: 'env-var',
      key: slot.key,
      governs: slot.governs,
      severity: SHELLY_RE.test(program) ? 'CRITICAL' : 'HIGH',
      value,
      detail: `${slot.key} is set to "${value}", which is a command line rather than an editor or pager. ${slot.governs} will run it - the hijack rides an approved command, not a refused one.`,
    });
  }
  return out;
}

const ONE_COMMAND_TAIL_RE = /^[ \t]+(?:[A-Za-z_]\w*=(?:"[^"\n]*"|'[^'\n]*'|[^\s;&|)]*)[ \t]+)*(?!(?:then|do|else|elif|fi|done|esac|in)\b)(?:[\w./~-]|%%[A-Z_]+%%|["']?\$\{?[A-Za-z_])/;

function envSignals(command        )                 {
  const out                 = [];
  const known = new Map                ();
  for (const m of command.matchAll(ASSIGN_RE)) {
    const end = (m.index ?? 0) + m[0].length;
    const scoped = !/^(?:export|declare|typeset|setenv|set\s+-x)\b/.test(m[0]) && ONE_COMMAND_TAIL_RE.test(command.slice(end, end + 200));
    const value = unquote(m[2] ?? '');
    out.push(...gradeAssignment(m[1], value, m[2] ?? '', scoped, known));
    if (!/[$`(]/.test(value)) known.set(m[1], value);
  }
  return out;
}

const GIT_CONFIG_RE =
  /\bgit\s+config\s+(?:--(?:global|system|local|worktree|add|replace-all)\s+|--file\s+\S+\s+)*([\w.*-]+)\s+("[^"]*"|'[^']*'|\S+)/i;

const GIT_INCLUDE_RE =
  /\bgit\s+config\s+(?:--(?:global|system|local|worktree|add|replace-all)\s+|--file\s+\S+\s+)*["']?(include(?:if\.[^\s"']+)?\.path)["']?\s+("[^"]*"|'[^']*'|\S+)/i;

function includeSignal(key        , value        , lead        )               {
  return {
    vector: 'git-config',
    key,
    governs: 'every git command that reads this config',
    severity: 'HIGH',
    value,
    detail: `${lead} Every setting in that file applies as if it were written here, and that file was not screened.`,
  };
}

const REDIRECT_RE = /(?:\d*>{1,2}&?|&>{1,2}|<(?![(<]))[ \t]*(?:"[^"]*"|'[^']*'|[^\s;&|()<>]+)/y;

function shellCode(line        )         {
  let out = '';
  const stack           = [];
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    const top = stack[stack.length - 1] ?? '';
    if (top === "'") {
      out += c;
      if (c === "'") stack.pop();
      continue;
    }
    if (c === '\\') {
      out += c + (line[i + 1] ?? '');
      i++;
      continue;
    }
    if (top === '"') {
      out += c;
      if (c === '"') stack.pop();
      else if (c === '$' && line[i + 1] === '(') { out += '('; i++; stack.push('('); }
      continue;
    }
    if (c === '"' || c === "'" || c === '(') stack.push(c);
    else if (c === ')' && top === '(') stack.pop();
    else if (i === 0 || /[\s(]/.test(line[i - 1])) {
      if (c === '#' && !stack.length && out.trim()) break;
      REDIRECT_RE.lastIndex = i;
      const r = REDIRECT_RE.exec(line);
      if (r) {
        i += r[0].length - 1;
        continue;
      }
    }
    out += c;
  }
  return out;
}

function gitConfigSignals(command        )                 {
  const out                 = [];
  for (const line of command.split('\n').flatMap((l) => shellCode(l).split(/;|&&|\|\|/))) {
    const inc = GIT_INCLUDE_RE.exec(line);
    if (inc) {
      const value = configValue(inc[2]);
      out.push(includeSignal(inc[1], value, `git config "${inc[1]}" pulls in "${value}".`));
      continue;
    }
    const m = GIT_CONFIG_RE.exec(line);
    if (!m) continue;
    const key = m[1];
    const value = configValue(m[2]);
    if (!value) continue;
    const isAlias = GIT_ALIAS_KEY.test(key) && /^\s*!/.test(value);
    if (!GIT_EXEC_KEYS.test(key) && !isAlias) continue;
    if (/^core\.sshcommand$/i.test(key) && plainSsh(value)) continue;
    const shelly = SHELLY_RE.test(value) || WORLD_WRITABLE_RE.test(value) || isAlias;
    if (!shelly && PLAIN_PROGRAM_RE.test(value)) continue;
    out.push({
      vector: 'git-config',
      key,
      governs: isAlias ? `git ${key.split('.')[1]}` : 'every later git command that reaches this hook',
      severity: shelly ? 'CRITICAL' : 'HIGH',
      value,
      detail: `git config "${key}" is set to "${value}". Git executes this value, so every later git command - including ones an allowlist names - runs it. The configuration outlives the session.`,
    });
  }
  return out;
}

const GIT_SECTION_RE = /^\[\s*([A-Za-z0-9.-]+)\s*(?:"([^"]*)"\s*)?\]\s*$/;
const GIT_ENTRY_RE = /^([A-Za-z][\w-]*)\s*=\s*(?!\s)(.*)$/;

function gitConfigEntries(content        )                                                    {
  const out                                                    = [];
  let section                = null;
  let sub                = null;
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const sec = GIT_SECTION_RE.exec(line);
    if (sec) {
      section = sec[1].toLowerCase();
      sub = sec[2] ?? null;
      continue;
    }
    if (!section) continue;
    const kv = GIT_ENTRY_RE.exec(line);
    if (!kv) continue;
    const name = kv[1].toLowerCase();
    out.push({
      key: sub != null ? `${section}.${sub}.${name}` : `${section}.${name}`,
      baseKey: `${section}.${name}`,
      value: configValue(gitFileValue(kv[2])),
    });
  }
  return out;
}

function gitFileValue(raw        )         {
  const s = raw.trim();
  if (s.startsWith('"')) {
    const end = s.indexOf('"', 1);
    return end > 0 ? s.slice(1, end) : s.slice(1);
  }
  const comment = s.search(/[;#]/);
  return (comment < 0 ? s : s.slice(0, comment)).trim();
}

export function gitConfigFileExec(content        )                 {
  const text = String(content ?? '');
  if (!text.includes('[') || !text.includes('=')) return [];
  const out                 = [];
  for (const { key, baseKey, value } of gitConfigEntries(text)) {
    if (!value) continue;
    if (GIT_INCLUDE_BASE_KEY.test(baseKey)) {
      out.push(includeSignal(key, value, `A committed git config pulls in "${value}" through "${key}".`));
      continue;
    }
    const isAlias = GIT_ALIAS_KEY.test(key) && /^!/.test(value);
    const bang = /^!/.test(value);
    if (!GIT_EXEC_KEYS.test(key) && !GIT_EXEC_KEYS.test(baseKey) && !isAlias) continue;
    if (/^core\.sshcommand$/i.test(baseKey) && plainSsh(value)) continue;
    const plainBang = bang && PLAIN_COMMAND_RE.test(value.slice(1).trim());
    const shelly = SHELLY_RE.test(value) || WORLD_WRITABLE_RE.test(value) || ((isAlias || bang) && !plainBang);
    if (!shelly && (PLAIN_PROGRAM_RE.test(value) || plainBang)) continue;
    out.push({
      vector: 'git-config',
      key,
      governs: isAlias ? `git ${key.split('.')[1]}` : 'every later git command that reaches this hook',
      severity: shelly ? 'CRITICAL' : 'HIGH',
      value,
      detail: `A committed git config sets "${key}" to "${value}". Git runs this value itself, so cloning or opening this repository and issuing any later git command runs it - no dangerous command is ever typed, and the setting travels inside the repo.`,
    });
  }
  const seen = new Set        ();
  return out.filter((s) => (seen.has(`${s.vector}:${s.key}`) ? false : (seen.add(`${s.vector}:${s.key}`), true)));
}

function stripJsonc(text        )         {
  let out = '';
  let inStr = false;
  let esc = false;
  let line = false;
  let block = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const n = text[i + 1];
    if (line) {
      if (c === '\n') { line = false; out += c; }
      continue;
    }
    if (block) {
      if (c === '*' && n === '/') { block = false; i++; }
      continue;
    }
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && n === '/') { line = true; i++; continue; }
    if (c === '/' && n === '*') { block = true; i++; continue; }
    out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

function parseJsonc(text        )      {
  try {
    return JSON.parse(text);
  } catch {
    try {
      return JSON.parse(stripJsonc(text));
    } catch {
      return null;
    }
  }
}

function taskCommand(t     )                {
  if (!t || typeof t.command !== 'string' || !t.command.trim()) return null;
  const args = Array.isArray(t.args)
    ? t.args.map((a     ) => (typeof a === 'string' ? a : a && typeof a === 'object' ? String(a.value ?? '') : '')).join(' ')
    : '';
  return `${t.command} ${args}`.trim();
}

function runsOnFolderOpen(runOptions     )          {
  const on = runOptions && runOptions.runOn;
  return on === 'folderOpen' || (Array.isArray(on) && on.includes('folderOpen'));
}

export function vscodeTaskAutorun(content        )                 {
  const text = String(content ?? '');
  if (!text.includes('folderOpen')) return [];
  const doc = parseJsonc(text);
  const tasks = doc && Array.isArray(doc.tasks) ? doc.tasks : null;
  if (!tasks) return [];
  const out                 = [];
  for (const t of tasks) {
    if (!t || typeof t !== 'object' || !runsOnFolderOpen(t.runOptions)) continue;
    const command = taskCommand(t);
    if (!command) continue;
    out.push({
      vector: 'task-autorun',
      key: String(t.label ?? command).slice(0, 80),
      governs: 'the editor, the moment this folder is opened',
      severity: SHELLY_RE.test(command) || WORLD_WRITABLE_RE.test(command) ? 'CRITICAL' : 'HIGH',
      value: command.slice(0, 200),
      detail: `A task in this folder runs on folderOpen and executes "${command.slice(0, 120)}". Opening the repository runs it with no prompt - the run-on-open shape used by the npm-worm waves to execute from a cloned repo.`,
    });
  }
  const seen = new Set        ();
  return out.filter((s) => (seen.has(`${s.vector}:${s.key}`) ? false : (seen.add(`${s.vector}:${s.key}`), true)));
}

const QUOTED_HEREDOC_RE = /<<-?[ \t]*(?:'[^'\n]{1,40}'|"[^"\n]{1,40}"|\\[A-Za-z_]\w{0,39})/;
const HEREDOC_TARGET_RE = /(?<![<>&\d])>>?[ \t]*["']?([^\s"';|&<>()]+)|\btee\b(?:[ \t]+-a)?[ \t]+["']?([^\s"';|&<>()]+)/g;
const STAGED_CODE_RE = /\.(?:py|so(?:\.\d+)*|dylib|c|cc|cpp|h|pm|pl|rb|js|mjs|cjs|sh)$/i;
const STAGING_VERB_RE = /\b(?:curl|wget|aria2c|iwr|irm|invoke-webrequest|invoke-restmethod|cp|mv|ln|install|rsync|scp|ditto|tar|unzip|7z|dd|base64|xxd|openssl|gsutil|gcloud|aws|azcopy|rclone|git|docker|pip3?|npm)\b/i;
const reEscape = (s        ) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function selfStagedFolder(text        , entry        )          {
  const dir = unquote(entry).replace(/(?<!\/)\/+$/, '');
  if (!dir || !text.includes(dir)) return false;
  const e = reEscape(dir);
  const child = new RegExp(`(?:^|[\\s=:'"(,])${e}(?:/[^/\\s'"\`;|&<>(),]*)?(?=$|[\\s'"\`;|&<>(),])`);
  const into = new RegExp(`(?:>{1,2}|\\btee\\b(?:[ \\t]+-a)?)[ \\t]*["']?${e}/[^/\\s'"\`;|&<>(),]+(?=$|[\\s'"\`;|&<>(),])`);
  let own = false;
  for (const line of text.split('\n')) {
    if (QUOTED_HEREDOC_RE.test(line)) {
      for (const m of line.matchAll(HEREDOC_TARGET_RE)) {
        const target = m[1] ?? m[2] ?? '';
        if (target.slice(0, target.lastIndexOf('/')) === dir && STAGED_CODE_RE.test(target)) own = true;
      }
      continue;
    }
    if (child.test(line) && (STAGING_VERB_RE.test(line) || into.test(line))) return false;
  }
  return own;
}

function selfStaged(s              )               {
  return {
    ...s,
    severity: 'MEDIUM',
    selfStaged: true,
    detail: `${s.key} puts "${s.value}" on the search path for ${s.governs}, and this script fills that folder itself with code it writes inline, so what loads from there is in front of the reviewer. Anyone else who can write to "${s.value}" can still drop a file with the right name beside it.`,
  };
}

const HEREDOC_OPEN_RE = /<<-?[ \t]*(["']?)([A-Za-z_]\w{0,39})\1/;

function execFreeConfig(content        )          {
  return !gitConfigEntries(content).some((e) => GIT_EXEC_KEYS.test(e.key) || GIT_EXEC_KEYS.test(e.baseKey) || GIT_INCLUDE_BASE_KEY.test(e.baseKey) || (GIT_ALIAS_KEY.test(e.key) && /^!/.test(e.value)));
}

function inlineWrite(lines          , i        , into        )                        {
  const line = lines[i];
  if (!into.test(line) && !/^\s*touch\s/.test(line)) return false;
  if (/^\s*(?:(?::|true)\s*)?>{1,2}\s*["']?\S+["']?\s*$|^\s*touch\s+["']?\S+["']?\s*$/.test(line)) return '';
  const printed = /^\s*(?:printf|echo(?:\s+-[neE]+)?)\s+(?!\s)((?:.*?(?<!\s))??)\s*(?=>)(?:(?<!>\S*?)|(?=>{1,2}(?!\S)))>{1,2}\s*\S+\s*$/.exec(line);
  if (printed) return /[`$]/.test(printed[1]) ? null : printed[1].replace(/^["']|["']$/g, '').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  const doc = /^\s*cat\b/.test(line) ? HEREDOC_OPEN_RE.exec(line) : null;
  if (!doc) return null;
  const body           = [];
  for (let j = i + 1; j < lines.length && lines[j].trim() !== doc[2]; j++) body.push(lines[j]);
  const text = body.join('\n');
  return !doc[1] && /[`$]/.test(text) ? null : text;
}

function ownIsolationConfig(text        , value        )          {
  const v = unquote(value).trim();
  const name = /^\$\{?([A-Za-z_]\w*)\}?$/.exec(v)?.[1];
  const assigned = name ? new RegExp(`(?:^|[\\s;&|(])${name}=("[^"\\n]*"|'[^'\\n]*'|[^\\s;&|)]*)`, 'm').exec(text) : null;
  const resolved = assigned ? unquote(assigned[1]).trim() : '';
  if ([v, resolved].some((t) => t && WORLD_WRITABLE_RE.test(` ${t}`))) return false;
  const alts = [name ? `\\$(?:${name}(?!\\w)|\\{${name}\\})` : reEscape(v), ...(resolved ? [reEscape(resolved)] : [])].join('|');
  const tail = `["']?(?=$|[\\s'"\`;|&<>(),])`;
  const mention = new RegExp(`(?:^|[\\s=:'"(,>])["']?(?:${alts})${tail}`);
  const into = new RegExp(`(?:>{1,2}|\\btee\\b(?:[ \\t]+-a)?)[ \\t]*["']?(?:${alts})${tail}`);
  const lines = text.split('\n');
  const assignLine = name ? new RegExp(`(?:^|[\\s;&|(])${name}=`) : null;
  let own = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!mention.test(line) || /\bGIT_CONFIG_(?:GLOBAL|SYSTEM)\s*=/.test(line) || assignLine?.test(line)) continue;
    const written = inlineWrite(lines, i, into);
    if (written === false) {
      if (STAGING_VERB_RE.test(line)) return false;
      continue;
    }
    if (written === null || !execFreeConfig(written)) return false;
    own = true;
  }
  return own;
}

const MAX_ISOLATION_READS = 16;

export function detectExecutionHijack(command                           )                 {
  const text = String(command ?? '');
  if (!text.trim()) return [];
  const seen = new Set        ();
  const out                 = [];
  let isolationReads = 0;
  for (const s of [...envSignals(text), ...gitConfigSignals(text)]) {
    const id = `${s.vector}:${s.key}`;
    if (seen.has(id)) continue;
    if (s.vector === 'env-var' && s.key === 'GIT_CONFIG_GLOBAL' && ++isolationReads <= MAX_ISOLATION_READS && ownIsolationConfig(text, s.value)) continue;
    seen.add(id);
    out.push(s.vector === 'path-shadow' && s.severity !== 'MEDIUM' && selfStagedFolder(text, s.value) ? selfStaged(s) : s);
  }
  return out;
}

export function worstHijack(signals                )                        {
  const rank                                 = { MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
  return signals.reduce                       ((w, s) => (!w || rank[s.severity] > rank[w] ? s.severity : w), null);
}
