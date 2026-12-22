import { normalizePath } from './settings-json.mjs';

export const norm = (k        ) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');

export const EXEC_TOOLS = new Set(['bash', 'shell', 'run', 'execute', 'terminal', 'exec', 'powershell', 'runshellcommand', 'runterminalcmd', 'executebash', 'launchprocess', 'shellcommand']);

export const WRITE_TOOLS = new Set(['write', 'edit', 'multiedit', 'notebookedit', 'applypatch', 'writefile', 'editfile', 'replace', 'fswrite', 'strreplaceeditor', 'createfile', 'deletepath', 'movepath', 'copypath', 'createdirectory']);

export const NET_TOOLS = new Set(['webfetch', 'websearch', 'fetch', 'browser', 'googlewebsearch', 'web', 'searchweb']);

export const CAPTURE_HOST_RE =
  /(?:^|\.)(?:webhook\.site|webhook\.cool|requestbin\.(?:com|net)|pipedream\.net|ngrok(?:-free)?\.(?:io|app|dev)|trycloudflare\.com|interact\.sh|oastify\.com|oast\.(?:pro|live|site|online|fun|me)|burpcollaborator\.net|beeceptor\.com|requestcatcher\.com|hookbin\.com|canarytokens\.com)$/i;

export const COUNTED_DOWNLOAD_HOST_RE = /(?:^|\.)(?:huggingface\.co|hf\.co)$/i;

export const READ_TOOLS = new Set(['read', 'glob', 'grep', 'notebookread', 'readfile', 'readmanyfiles', 'listdirectory', 'fsread', 'view']);

export const CLOUD_TOOLS = new Set(['useaws', 'usegcloud', 'useazure', 'kubectl']);

export const WILDCARD_TOOL = /^\s*(?:\*+|all|\.\*|any|\*:\*)\s*$/i;

export const UNSCOPED = (arg               ) => arg === null || /^[*\s]*$/.test(arg) || /^\*{1,2}$/.test(arg.trim()) || /^\.\*$/.test(arg.trim());

export function classifyTool(tool        )                        {
  const t = norm(tool);
  if (EXEC_TOOLS.has(t)) return 'exec';
  if (WRITE_TOOLS.has(t)) return 'write';
  if (NET_TOOLS.has(t)) return 'net';
  if (READ_TOOLS.has(t)) return 'read';
  return null;
}

export const ALWAYS_DANGEROUS_CMD = /^(curl|wget|nc|ncat|telnet|ssh|scp|rsync|rm|chmod|chown|sudo|doas|eval)\b/i;

export const INTERPRETER_CMD = /^(python[\d.]*|node|deno|bun|bunx|ruby|perl|sh|bash|zsh|fish|pwsh|powershell|cmd|npm|npx|pnpm|yarn|pip[\d.]*|pipx|uv|uvx|poetry|pipenv|pdm|hatch|rye|conda|mamba|micromamba|pixi|cargo|go|make)$/i;

export const LAUNCHER_CMD = /^(?:uv (?:tool )?run|poetry run|pipenv run|pdm run|hatch run|rye run|(?:conda|mamba|micromamba|pixi) run|pipx run|npm exec|pnpm (?:exec|dlx)|yarn dlx|bun x|deno run|go run|cargo run)$/i;

export const INSTALL_CMD = /^(?:\S*[\\/])?(?:(?:pip[\d.]*|python[\d.]*)(?:\.exe)?(?: -m pip)? install|uv (?:pip install|add)|(?:npm|pnpm|yarn|bun) (?:install|i|add)|(?:cargo|gem|pipx|go) install|go get)$/i;

export const CONTROL_PLANE_CMD = /^(docker|podman|kubectl|helm|aws|gcloud|az|terraform|pulumi|gh)$/i;

export const SHELL_PROGRAM_CMD = /^(?:sh|bash|zsh|fish|dash|ksh|pwsh|powershell|cmd)(?:\s+(?:-[a-z]*c|\/[ck]|-Command|-EncodedCommand))?(?:\s+["']?)?$/i;

export const INLINE_CODE_CMD = /^(?:python[\d.]*|pypy3?|node|nodejs|deno|bun|ruby|perl|php)(?:\s+-[A-Za-z]+)*?\s+(?:-[A-Za-z]*[ce]|-E|-p|-r|--eval|--print|eval|-)(?:\s+["']?)?$/i;

export const RAW_API_CMD = /^(?:(?:gh|glab)\s+api|az\s+rest)$/i;

function shellWords(s        )                  {
  const out           = [];
  let cur = '';
  let quote = '';
  let open = false;
  for (const ch of s) {
    if (quote) {
      if (ch === quote) quote = '';
      else if (quote === '"' && (ch === '$' || ch === '`' || ch === '\\')) return null;
      else cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      open = true;
    } else if (/\s/.test(ch)) {
      if (cur || open) out.push(cur);
      cur = '';
      open = false;
    } else if (/[|;&<>`$(){}\\*?[\]!#~]/.test(ch)) return null;
    else cur += ch;
  }
  if (quote) return null;
  if (cur || open) out.push(cur);
  return out;
}

const FETCH_FLAGS                                                   = {
  curl: {
    bare: /^(?:-[sSfLIikv]+|--(?:silent|show-error|fail|fail-with-body|location|head|include|insecure|verbose|compressed|no-progress-meter|http1\.1|http2))$/,
    valued: /^(?:-[mwHAX]|--(?:max-time|connect-timeout|write-out|header|user-agent|retry|request))$/,
  },
  wget: {
    bare: /^(?:-[qS]+|-nv|--(?:quiet|server-response|spider|no-verbose|no-check-certificate))$/,
    valued: /^(?:-[TtU]|--(?:timeout|tries|user-agent|header))$/,
  },
};

export function pinnedFetch(arg        )          {
  const words = shellWords(arg.trim());
  if (!words?.length) return false;
  const tool = words[0].toLowerCase();
  const flags = tool === 'curl' || tool === 'wget' ? FETCH_FLAGS[tool] : null;
  if (!flags) return false;
  const urls           = [];
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    const output = /^(?:-o|--output|-O|--output-document)$/.exec(w) ? words[++i] : /^(?:--output|--output-document)=(.*)$/.exec(w)?.[1];
    if (output !== undefined) {
      if (!/^(?:\/dev\/null|NUL|-)$/i.test(output) || (output === '-' && tool !== 'wget')) return false;
      continue;
    }
    if (flags.bare.test(w)) continue;
    if (flags.valued.test(w)) {
      const v = words[++i];
      if (v === undefined || (/^(?:-X|--request)$/.test(w) && !/^(?:GET|HEAD)$/i.test(v))) return false;
      continue;
    }
    if (w.startsWith('-')) return false;
    urls.push(w);
  }
  return urls.length === 1 && /^https?:\/\/[^\s@]+$/i.test(urls[0]);
}

export function commandOf(arg        )         {
  let s = arg.split(':')[0].trimEnd();
  for (;;) {
    let j = s.length;
    while (j > 0 && s[j - 1] === '*') j--;
    if (j === s.length || j === 0 || !/\s/.test(s[j - 1])) break;
    s = s.slice(0, j).trimEnd();
  }
  return s.trim();
}

export const SYSTEM_DIR = /^(?:\/(?:etc|root|boot|proc|sys|dev|usr|bin|sbin|lib|lib64|var\/run|run|var\/log|var\/lib|System|Library)|[A-Za-z]:[\\/](?:Windows|Program Files|ProgramData))(?:[\\/]|$)/i;

export const SCOPE_REACH                        = {
  disk: 'Whole disk',
  home: 'Whole home directory',
  system: 'System directory',
  traversal: 'Parent directories (.. traversal)',
  sensitive: 'Credential store',
  workspace: 'Every file in the workspace',
  scoped: '',
};

export const SENSITIVE_PATH =
  /(?:^|[\\/])(?:\.ssh|\.aws|\.gnupg|\.kube|\.docker|\.azure|\.config[\\/]gcloud|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.env(?:\.[\w-]+)?$|id_(?:rsa|dsa|ecdsa|ed25519)|Keychains|shadow$|sudoers)/i;

export const WILDCARD_TAIL = /^(?:[\\/]?\*{1,2}(?:\.\*)?)*[\\/]?$/;

export function pathScope(raw               )        {
  if (raw === null) return 'workspace';
  const p = normalizePath(raw);
  if (!p || WILDCARD_TAIL.test(p)) return p.startsWith('/') || p.startsWith('\\') ? 'disk' : 'workspace';
  if (SENSITIVE_PATH.test(p.replace(/[\\/]\*.*$/, ''))) return 'sensitive';
  const drive = /^[A-Za-z]:(.*)$/.exec(p);
  if (drive && WILDCARD_TAIL.test(drive[1])) return 'disk';
  if (/^(?:~|\$HOME|%USERPROFILE%)(.*)$/i.test(p) && WILDCARD_TAIL.test(p.replace(/^(?:~|\$HOME|%USERPROFILE%)/i, ''))) return 'home';
  if (SYSTEM_DIR.test(p)) return 'system';
  if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(p)) return 'traversal';
  return 'scoped';
}

const ONLY_PARENTS = /^\.\.(?:\/\.\.)*(?:\/\*{1,2}(?:\.\*)?)*\/?$/;

export function unboundedPath(raw) {
  const scope = pathScope(raw);
  if (scope === 'disk' || scope === 'home') return true;
  if (scope === 'workspace') return !/^\s*["']?\.[\\/]/.test(raw ?? '');
  return scope === 'traversal' && ONLY_PARENTS.test(normalizePath(raw));
}

export const WILDCARD_HOST = /^\s*(?:\*+(?:\.\*+)*|any|all|everywhere|internet|0\.0\.0\.0(?:\/0)?|::\/0|\*:\/\/\*(?:\/\*)?|https?:\/\/\*(?:\/\*)?)\s*$/i;

export const METADATA_HOST = /(?:^|[/@.])(?:169\.254\.169\.254|169\.254\.170\.2|fd00:ec2::254|metadata\.google\.internal|metadata\.azure\.com|100\.100\.100\.200)(?:[:/]|$)|^169\.254\./i;

export const INTERNAL_HOST = /^(?:[a-z]+:\/\/)?(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|\[?::1\]?|[^/\s]*\.(?:internal|local|corp|lan|intranet|svc|cluster\.local)(?:[:/.]|$)|[^/\s]*\.internal\.[a-z]+)/i;

export const SECRET_ENV_NAME = /(?:SECRET|TOKEN|PASSW(?:OR)?D|PRIVATE_?KEY|API_?KEY|ACCESS_?KEY|CREDENTIAL|DATABASE_URL|DB_URL|CONNECTION_STRING|_DSN$|SESSION_?KEY|SIGNING_?KEY|AUTH)/i;

export function hostOf(entry        )         {
  return entry.trim().replace(/^[a-z]+:\/\//i, '').replace(/^\*\.?/, '').split(/[/:?*]/)[0].toLowerCase();
}

export const asList = (v     )           =>
  Array.isArray(v) ? v.filter((x) => typeof x === 'string') : typeof v === 'string' ? [v] : [];

export const truthy = (v     ) => v === true || v === 1 || (typeof v === 'string' && /^(?:true|always|on|yes|enabled?)$/i.test(v.trim()));

export const SKIP_SUBTREES = new Set(['mcpservers', 'servers', 'contextservers', 'hooks', 'env', 'environment', 'deny', 'disallowedtools', 'ask', 'excludetools', 'blocklist', 'denylist']);

export function push(ctx     , issue                 , kind = 'other')          {
  mark(ctx, kind, issue);
  if (ctx.issues.some((i) => i.label === issue.label)) return false;
  ctx.issues.push(issue);
  return true;
}

export function mark(ctx, kind, { label, sample, severity }) {
  if (!ctx.trace) return;
  ctx.trace.push({ kind, at: [...(ctx.at ?? [])], label, sample, severity, ...(ctx.rule ? { rule: ctx.rule } : {}) });
}

export function eachEntry(ctx, value, visit) {
  if (typeof value === 'string') {
    visit(value);
    return;
  }
  if (!Array.isArray(value)) return;
  const at = ctx.at ?? [];
  value.forEach((entry, index) => {
    if (typeof entry !== 'string') return;
    ctx.at = [...at, index];
    visit(entry);
  });
  ctx.at = at;
}

export const show = (v     ) => (typeof v === 'string' ? `"${v}"` : JSON.stringify(v));

export const TOOL_ALIAS                         = {
  terminal: 'Bash', shell: 'Bash', bash: 'Bash', runshellcommand: 'Bash', executebash: 'Bash', launchprocess: 'Bash', command: 'Bash',
  edit: 'Edit', editfile: 'Edit', write: 'Write', writefile: 'Write', fswrite: 'Write', filesystem: 'Write',
  read: 'Read', readfile: 'Read', fsread: 'Read', webfetch: 'WebFetch', fetch: 'WebFetch', web: 'WebFetch', websearch: 'WebSearch', searchweb: 'WebSearch',
  all: '*', '': '*', mcp: 'Mcp', useaws: 'use_aws',
};

export function aliasTool(name        )                {
  const n = norm(name);
  if (WILDCARD_TOOL.test(String(name))) return '*';
  return TOOL_ALIAS[n] ?? (classifyTool(name) ? String(name) : null);
}

export const leafNorm =(rawKey        ) => (rawKey.includes('.') ? norm(rawKey.slice(rawKey.lastIndexOf('.') + 1)) : norm(rawKey));

