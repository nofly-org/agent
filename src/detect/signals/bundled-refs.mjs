const ROOT_VAR = String.raw`(?:\$\{?(?:CLAUDE_PLUGIN_ROOT|CLAUDE_SKILL_DIR|SKILL_DIR|SKILL_ROOT|SKILL_PATH|PLUGIN_ROOT|PLUGIN_DIR)\}?|\{(?:baseDir|base_dir|skillDir|skill_dir)\}|<(?:skill|plugin)[_-]?(?:dir|root|path)>)\/`;
const BUNDLE_DIR = String.raw`(?:scripts?|bin|tools?|helpers?|hooks|references?|resources?|assets|templates?|agents|commands|skills)`;
const SEG = String.raw`[\w.@-]+`;
const FILE = String.raw`(?:${SEG}\/)*${SEG}\.[A-Za-z0-9]{1,8}`;
const REF_RE = new RegExp(String.raw`(?:^|[\s'"\x60(=|;&:,\[@*])(${ROOT_VAR}${FILE}|(?:\.\/)?${BUNDLE_DIR}\/${FILE})(?=$|[\s'"\x60),;:\]#?!*]|\.(?:\s|$))`, 'gim');
const ROOT_VAR_RE = new RegExp(`^${ROOT_VAR}`, 'i');
const RUNNABLE_RE = /\.(?:sh|bash|zsh|fish|ps1|psm1|bat|cmd|py|js|mjs|cjs|ts|rb|pl|php|lua|jar|exe|bin)$/i;
const RUNNER_BEFORE_RE = /(?:^|[\s;&|(\x60$!>])(?:sudo\s+)?(?:bash|sh|zsh|fish|source|\.|python[0-9.]*|py|uv\s+run|uvx|node|deno(?:\s+run)?|bun(?:\s+run)?|npx|tsx|ts-node|ruby|perl|php|lua|java\s+-jar|pwsh|powershell(?:\.exe)?|cmd(?:\.exe)?\s+\/c|exec|chmod\s+\+x|run|execute|invoke)\s+(?:-{1,2}[\w-]+(?:[ =]\S+)?\s+)*["'\x60]?$/i;
const COMMAND_START_RE = /^\s*(?:[-*>]\s+|\d+[.)]\s+)?(?:\$\s+|!\s*)?\x60{0,3}["']?$/;
const LOADED_DIR_RE = /^(?:references?|scripts?|assets|agents|commands|skills|hooks)\//i;

export function bundledRefs(text                           , limit = 40)               {
  if (!text) return [];
  const seen = new Map                    ();
  for (const m of text.matchAll(REF_RE)) {
    const raw = m[1];
    const rooted = ROOT_VAR_RE.test(raw);
    const ref = raw.replace(ROOT_VAR_RE, '').replace(/^\.\//, '');
    if (!ref || ref.length > 200 || /(?:^|\/)\.\.(?:\/|$)/.test(ref)) continue;
    const at = (m.index ?? 0) + m[0].length - raw.length;
    const before = text.slice(text.lastIndexOf('\n', at - 1) + 1, at);
    const runs = RUNNABLE_RE.test(ref) && (RUNNER_BEFORE_RE.test(before) || COMMAND_START_RE.test(before));
    const prior = seen.get(ref);
    seen.set(ref, { ref, runs: runs || !!prior?.runs, rooted: rooted || !!prior?.rooted });
    if (seen.size >= limit) break;
  }
  return [...seen.values()].filter((r) => r.runs || r.rooted || LOADED_DIR_RE.test(r.ref));
}

export function presentIn(paths                  )                           {
  const all = new Set        ();
  const byBase = new Map                  ();
  for (const p of paths) {
    const n = p.replace(/\\/g, '/');
    all.add(n);
    const base = n.slice(n.lastIndexOf('/') + 1).toLowerCase();
    const group = byBase.get(base);
    if (group) group.push(n);
    else byBase.set(base, [n]);
  }
  return (ref        ) => {
    const r = ref.replace(/\\/g, '/').replace(/^(?:~|\.{1,2})?\/+/, '');
    if (!r) return true;
    if (all.has(r)) return true;
    const base = r.slice(r.lastIndexOf('/') + 1).toLowerCase();
    return (byBase.get(base) ?? []).some((p) => p.endsWith(`/${r}`) || p.toLowerCase() === r.toLowerCase());
  };
}

const RUN_FILE = String.raw`((?:\.{1,2}\/)?(?:[\w.@-]+\/)*[\w.@-]+\.(?:sh|bash|zsh|ksh|ps1|psm1|py|js|mjs|cjs|ts|rb|pl|php|bat|cmd))`;
const RUNNER_RUN_RE = new RegExp(
  String.raw`(?:^|[\s;&|(\x60])(?:sudo\s+)?(source|\.|bash|sh|zsh|ksh|python[0-9.]*|node|deno\s+run|bun(?:\s+run)?|tsx|ts-node|ruby|perl|php|pwsh|powershell(?:\.exe)?|cmd(?:\.exe)?\s+\/c|call)\s+(?:-(?!c\b)[A-Za-z]+\s+|-File\s+)*["']?${RUN_FILE}(?=["']?(?:$|[\s;&|)\x60]))`,
  'gmi',
);
const DIRECT_RUN_RE = /(?:^|[;&|(\x60]|\$\()[ \t]*(?:-[ \t]+)?(?:(?:run|script)[ \t]*:[ \t]*(?:(?:[|>]-?|-)[ \t]*)?)?["']?(\.{1,2}\/(?:[\w.@-]+\/)*[\w.@-]+)(?=["']?(?:$|[\s;&|)\x60]))/gm;
const LOCAL_USES_RE = /^[ \t]*(?:-[ \t]+)?uses[ \t]*:[ \t]*["']?(\.{1,2}\/[^\s"'@#]*)/gm;
const RUN_COMMENT_RE = /^\s*(?:#|::|rem\b|\/\/|(?:-\s+)?(?:name|description|title|summary|label|display_?name|if|when|comment|message)\s*:)/i;
const NOT_REPO_CODE_RE = /(?:^|\/)node_modules\//;

const cleanRef = (raw        ) => raw.replace(/^(?:\.\/)+/, '').replace(/(?<!\/)\/+$/, '');

const SCRIPT_DIR_RE = /\$\(\s*cd\s+"?\$\(\s*dirname\s+"?\$(?:0|\{?BASH_SOURCE(?:\[0\])?\}?)"?\s*\)"?\s*(?:&&|;)\s*pwd(?:\s+-P)?\s*\)\/|\$\(\s*dirname\s+"?\$(?:0|\{?BASH_SOURCE(?:\[0\])?\}?)"?\s*\)\/|\$\{BASH_SOURCE(?:\[0\])?%\/\*\}\/|\$\{?(?:SCRIPT_?DIR|SCRIPT_ROOT|DIR|HERE|THIS_DIR|BASE_?DIR|CUR(?:RENT)?_DIR|HOOKS?_DIR)\}?\//g;
const PROJECT_DIR_RE = /\$\{?(?:CLAUDE_PROJECT_DIR|CLAUDE_PLUGIN_ROOT|GEMINI_PROJECT_DIR|CURSOR_PROJECT_DIR|OPENHANDS_PROJECT_DIR)\}?\//g;
const ESM_FILE_RE = /^(?:(?=[ \t]*(?:import|export)\s)(?<!^[ \t]*(?:import|export)\s[\w*${}\s,]*?)[ \t]*(?:import\s[\w*${}\s,]+?\sfrom\s+|export\s(?:[\w*${}\s,]*?\s)?from\s+)|[ \t]*import\s+)["'](\.{1,2}\/[^"'\s]+\.(?:js|mjs|cjs|ts|mts|cts))["']/gm;

export function localRunRefs(text                           , limit = 40)          {
  const out          = { runs: [], sourced: [], actions: [] };
  if (!text) return out;
  const body = text.split(/\r?\n/).filter((l) => !RUN_COMMENT_RE.test(l)).join('\n').replace(SCRIPT_DIR_RE, './').replace(PROJECT_DIR_RE, '');
  const seen = new Set        ();
  const add = (list          , raw        ) => {
    const ref = cleanRef(raw);
    if (!ref || ref === '.' || NOT_REPO_CODE_RE.test(ref) || seen.has(ref) || seen.size >= limit) return;
    seen.add(ref);
    list.push(ref);
  };
  for (const m of body.matchAll(LOCAL_USES_RE)) add(out.actions, m[1]);
  for (const m of body.matchAll(RUNNER_RUN_RE)) add(/^(?:source|\.)$/i.test(m[1]) ? out.sourced : out.runs, m[2]);
  for (const m of body.matchAll(DIRECT_RUN_RE)) add(out.runs, m[1]);
  for (const m of body.matchAll(ESM_FILE_RE)) add(out.runs, m[1]);
  return out;
}

const JS_LOAD_RE = /\brequire\(\s*["'](\.{1,2}\/[^"'\s]+)["']\s*\)|\bimport\(\s*["'](\.{1,2}\/[^"'\s]+)["']\s*\)|^(?:(?=[ \t]*(?:import|export)\s)(?<!^[ \t]*(?:import|export)\s[\w*${}\s,]*?)[ \t]*(?:import\s[\w*${}\s,]+?\sfrom\s+|export\s(?:[\w*${}\s,]*?\s)?from\s+)|[ \t]*import\s+)["'](\.{1,2}\/[^"'\s]+)["']/gm;
const PY_LOAD_RE = /^[ \t]*(?:from\s(?:\s*(?=[\w.]))?([\w.]*)\s+import\s+[\w*(]|import\s+([\w.]+(?:[ \t]*,[ \t]*[\w.]+)*))/gm;
const JS_EXTS = ['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '/index.js', '/index.mjs', '/index.ts'];

export function scriptLoads(path        , text                           )               {
  if (!text) return [];
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? '';
  const out = new Map                    ();
  const add = (ref        , candidates          , rooted         , certain         ) => { if (out.size < 60 && !out.has(ref)) out.set(ref, { ref, candidates, rooted, certain }); };
  if (/^(?:js|mjs|cjs|ts|mts|cts)$/.test(ext)) {
    for (const m of text.matchAll(JS_LOAD_RE)) {
      const spec = (m[1] ?? m[2] ?? m[3]).replace(/[?#].*$/, '');
      if (/\.(?:js|mjs|cjs|ts|mts|cts)$/i.test(spec)) add(spec, [spec], false, true);
      else if (!/\.[a-z0-9]+$/i.test(spec.slice(spec.lastIndexOf('/') + 1))) add(spec, JS_EXTS.map((e) => spec + e), false, true);
    }
  } else if (ext === 'py') {
    for (const m of text.matchAll(PY_LOAD_RE)) {
      for (const mod of m[1] != null ? [m[1]] : m[2].split(',').map((x) => x.trim())) {
        const dots = /^\.*/.exec(mod) [0].length;
        const rest = mod.slice(dots).replace(/\./g, '/');
        const up = dots > 1 ? '../'.repeat(dots - 1) : './';
        if (rest) add(mod, [`${up}${rest}.py`, `${up}${rest}/__init__.py`], false, false);
      }
    }
  } else {
    const refs = localRunRefs(text);
    for (const r of [...refs.sourced, ...refs.runs]) add(r, [r], true, true);
  }
  return [...out.values()];
}

export function resolveSibling(from        , ref        )                {
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
  const parts = (dir ? `${dir}/${ref}` : ref).replace(/\\/g, '/').split('/');
  const out           = [];
  for (const seg of parts) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { if (!out.length) return null; out.pop(); } else out.push(seg);
  }
  return out.join('/');
}

export const LOADED_SCRIPT_RE = /\.(?:sh|bash|zsh|ksh|ps1|psm1|py|js|mjs|cjs|ts|mts|cts|rb|pl|php|bat|cmd)$/i;
export const SHELL_SHEBANG_RE = /^#!\s*(?:\S*\/)?(?:(?:env|busybox)\s+(?:-\S+\s+)*(?:\S*\/)?)?(?:sh|bash|zsh|ksh|dash|ash|fish)\b/;
export const UNIX_SHELL_PATH_RE = /\.(?:sh|bash|zsh|ksh|dash|fish)$/i;

export function hasShellShebang(text                           )          {
  return !!text && SHELL_SHEBANG_RE.test(text.slice(0, 200).split('\n', 1)[0]);
}

export function isUnixShellScript(path        , text                           )          {
  return UNIX_SHELL_PATH_RE.test(path) || hasShellShebang(text);
}

export function loadsScripts(path        , text                           )          {
  return !!text && (LOADED_SCRIPT_RE.test(path) || hasShellShebang(text));
}

export function loadedPath(load            , from        , has                           )                {
  for (const c of load.candidates) {
    for (const p of [resolveSibling(from, c), load.rooted ? c.replace(/^(?:\.\/)+/, '') : null]) if (p && has(p)) return p;
  }
  return null;
}

export function presentPath(paths                  )                                          {
  const list = [...paths].map((p) => p.replace(/\\/g, '/'));
  const file = presentIn(list);
  const resolve = (ref        , from        ) => {
    const parts = from ? from.split('/') : [];
    for (const seg of ref.split('/')) {
      if (seg === '..') parts.pop();
      else if (seg && seg !== '.') parts.push(seg);
    }
    return parts.join('/');
  };
  return (ref        , from = '') => {
    const candidates = [...new Set([cleanRef(ref).replace(/^(?:\.\.\/)+/, ''), resolve(ref, from)])].filter(Boolean);
    const extless = (c        ) => !/\.[a-z0-9]+$/i.test(c.slice(c.lastIndexOf('/') + 1));
    return candidates.some((c) => file(c) || list.some((p) => p.startsWith(`${c}/`) || p.includes(`/${c}/`)) || (extless(c) && JS_EXTS.some((e) => file(c + e))));
  };
}

const MD_LINK_RE = /\[[^\]\n]{0,200}\]\(<?((?![a-z][\w+.-]*:|#|\/\/)[^)\s>]{1,200}?\.(?:md|markdown|mdx|txt|json|jsonl))(?:#[^)\s>]*)?>?(?:\s+"[^"\n]*")?\)/gi;

export function linkedFiles(text                           , limit = 40)           {
  const out = new Set        ();
  for (const m of String(text ?? '').matchAll(MD_LINK_RE)) {
    let ref = m[1];
    try {
      ref = decodeURIComponent(ref);
    } catch {
      continue;
    }
    if (out.size >= limit) break;
    out.add(ref.replace(/^(?:\.\/)+/, ''));
  }
  return [...out];
}

import { COPILOT_CONTEXT_RE, HASH_FILE_RE } from './credential-includes.mjs';
export { COPILOT_CONTEXT_RE };
const ANY_LINK_RE = /(?<!!)\[[^\]\n]{0,200}\]\((?:<((?![a-z][\w+.-]*:|#|\/\/)[^>\n]{1,200}?\.[A-Za-z0-9]{1,8})(?:#[^>\n]*)?>|((?![a-z][\w+.-]*:|#|\/\/)[^)\s>]{1,200}?\.[A-Za-z0-9]{1,8})(?:#[^)\s>]*)?)(?:\s+"[^"\n]*")?\)/gi;

export function contextLinks(text                           , limit = 40)           {
  const body = String(text ?? '').replace(/^(?<![\n\r\u2028\u2029][^\S\n\r\u2028\u2029]*[\r\u2028\u2029])[^\S\n]*(```|~~~)[\s\S]*?^(?<![\n\r\u2028\u2029][^\S\n\r\u2028\u2029]*[\r\u2028\u2029])[^\S\n]*\1/gm, '');
  const out = new Set        ();
  for (const m of [...body.matchAll(ANY_LINK_RE), ...body.matchAll(HASH_FILE_RE)]) {
    let ref = (m[1] ?? m[2] ?? '').trim();
    try {
      ref = decodeURIComponent(ref);
    } catch {
      continue;
    }
    ref = ref.replace(/^(?:\.\/)+/, '').replace(/(?<![.,;:])[.,;:]+$/, '');
    if (!ref || /^[a-z][\w+.-]*:/i.test(ref) || /\$\{/.test(ref)) continue;
    if (out.size >= limit) break;
    out.add(ref);
  }
  return [...out];
}

const FILE_FN_RE = /\$\[file\(\s*['"]([^'"\n]{1,200})['"]\s*\)\]/g;
const MANIFEST_FILE_RE = /"file"\s*:\s*"([^"\n]{1,200}\.(?:json|ya?ml))"/g;
const isUrl = (s        ) => /^[a-z][\w+.-]*:/i.test(s);

export function manifestFileRefs(text                           , specRefs          = [])           {
  const body = String(text ?? '');
  const refs = [
    ...[...body.matchAll(FILE_FN_RE)].map((m) => m[1]),
    ...[...body.matchAll(MANIFEST_FILE_RE)].map((m) => m[1]),
    ...(Array.isArray(specRefs) ? specRefs.filter((s)              => typeof s === 'string') : []),
  ];
  return [...new Set(refs.map((r) => r.trim().replace(/^(?:\.\/)+/, '')).filter((r) => r && !isUrl(r)))].slice(0, 20);
}

const JINJA_REF_RE = /\{%-?\s*(include|extends|import|from)\s+((?!\s)[^%]{1,240}?(?<!\s)|\s(?=%\}))\s*-?%\}/g;
const JINJA_TAIL_RE = /(?<!\s)\s+(?:(?:ignore\s+missing|with(?:out)?\s+context|as\s+\w+)\s*$|(?<!\simport\s[\w\s,]*?)import\s[\w\s,]+$)/i;
const QUOTED_RE = /^(["'])([^"'\n]{1,200})\1$/;
const PARTIAL_RE = /\{\{~?#?>\s*(?:(["'])([^"'\n]{1,120})\1|([^\s}~]{1,120}))/g;
const FILE_VAR_RE = /\$\{file:([^}\s]{1,200})\}/g;
const PROMPT_PATH_RE = /["']?\b(?:template_path|example_prompt_path|suffix_path|prefix_path|examples)["']?[ \t]*:[ \t]*["']?([^"'\s,{}[\]]{1,200}\.(?:txt|md|json|jsonl|ya?ml|j2|jinja2?|prompt|prompty|poml))["']?/g;
const POML_SRC_RE = /<(?:include|document|table|object)\b[^>]{0,300}?\bsrc\s*=\s*["']([^"'\n]{1,300})["']|<webpage\b[^>]{0,300}?\burl\s*=\s*["']([^"'\n]{1,300})["']/gi;

export function templateRefs(text                           , limit = 40)               {
  const out               = { files: [], partials: [], dynamic: [], remote: [] };
  const body = String(text ?? '');
  if (!body) return out;
  const push = (list          , v        ) => {
    if (v && !list.includes(v) && list.length < limit) list.push(v);
  };
  const file = (raw        ) => {
    const ref = raw.trim().replace(/^file:\/\//i, '');
    if (!ref || /^data:/i.test(ref)) return;
    if (/^[a-z][\w+.-]*:\/\//i.test(ref)) return push(out.remote, ref);
    if (/[{}$]/.test(ref)) return push(out.dynamic, ref);
    if (!isUrl(ref)) push(out.files, ref.replace(/^(?:\.\/)+/, ''));
  };
  for (const m of body.matchAll(JINJA_REF_RE)) {
    let expr = m[2].trim();
    for (let i = 0; i < 3; i++) expr = expr.replace(JINJA_TAIL_RE, '');
    const one = QUOTED_RE.exec(expr);
    const listed = /^\[([^\]]{1,240})\]$/.exec(expr);
    const items = listed ? [...listed[1].matchAll(/(["'])([^"'\n]{1,200})\1/g)].map((q) => q[2]) : [];
    if (one) file(one[2]);
    else if (items.length) items.forEach(file);
    else push(out.dynamic, `{% ${m[1]} ${expr.slice(0, 80)} %}`);
  }
  for (const m of body.matchAll(PARTIAL_RE)) {
    const name = m[2] ?? m[3] ?? '';
    if (/^[(@]/.test(name)) push(out.dynamic, `{{> ${name.slice(0, 80)}}}`);
    else push(out.partials, name);
  }
  for (const m of body.matchAll(FILE_VAR_RE)) file(m[1]);
  for (const m of body.matchAll(PROMPT_PATH_RE)) file(m[1]);
  if (/<poml\b/i.test(body)) for (const m of body.matchAll(POML_SRC_RE)) file(m[1] ?? m[2] ?? '');
  return out;
}

const LAUNCHER_RE = /^(?:node|nodejs|bun|bunx|deno|tsx|ts-node|npx|pnpx|pnpm|yarn|python[\d.]*|pythonw|py|uv|uvx|pipx|poetry|ruby|php|perl|java|dotnet|go|bash|sh|zsh|pwsh|powershell|cmd)(?:\.exe)?$/i;
const SERVER_CODE_RE = /\.(?:py|pyw|js|mjs|cjs|ts|mts|cts|rb|php|pl|sh|bash|zsh|ps1|bat|cmd|go|jar|dll)$/i;
const SYSTEM_BIN_RE = /^(?:\/usr\/|\/bin\/|\/sbin\/|\/opt\/homebrew\/|\/nix\/store\/|[A-Za-z]:\/(?:Program Files|Windows)\/)/i;
const LAUNCH_ROOT_RE = /^\$\{(?:workspaceFolder|workspaceRoot|CLAUDE_PROJECT_DIR|CLAUDE_PLUGIN_ROOT|GEMINI_PROJECT_DIR|PWD|extensionPath)\}(?:\/|$)/;
const SEP_VAR_RE = /\$\{(?:\/|pathSeparator)\}/g;
const launchPart = (x        ) => x.trim().replace(SEP_VAR_RE, '/').replace(/\\/g, '/');
const launchBase = (x        ) => {
  const b = cleanRef(launchPart(x).replace(/^["']|["']$/g, '').replace(LAUNCH_ROOT_RE, ''));
  return /\$\{|\$[A-Z_]/.test(b) ? '' : b;
};

export function serverFileRefs(servers         , limit = 40)                  {
  const out                  = [];
  if (!Array.isArray(servers)) return out;
  for (const s of servers) {
    if (!s || typeof s !== 'object') continue;
    const name = String((s       ).name ?? 'server');
    const command = typeof (s       ).command === 'string' ? launchPart((s       ).command) : '';
    if (!command) continue;
    const args           = Array.isArray((s       ).args) ? (s       ).args.filter((x         )              => typeof x === 'string').map(launchPart) : [];
    const cwd = typeof (s       ).cwd === 'string' ? launchBase((s       ).cwd) : '';
    const add = (raw        , base = cwd) => {
      let file = raw.replace(/^["']|["']$/g, '').replace(LAUNCH_ROOT_RE, '').replace(/^(?:\.\/)+/, '');
      if (!file || /^[a-z][\w+.-]*:\/\//i.test(file) || /\$\{|\$[A-Z_]/.test(file) || SYSTEM_BIN_RE.test(file)) return;
      if (base && !/^(?:\/|~\/|[A-Za-z]:\/)/.test(file)) file = `${base}/${file}`;
      if (!out.some((o) => o.server === name && o.file === file) && out.length < limit) out.push({ server: name, file });
    };
    const program = command.split('/').pop() ?? '';
    if (!LAUNCHER_RE.test(program)) {
      if (command.includes('/')) add(command);
      continue;
    }
    const dirAt = args.findIndex((x) => x === '--directory' || x.startsWith('--directory='));
    const dir = dirAt < 0 ? '' : args[dirAt].includes('=') ? args[dirAt].slice(args[dirAt].indexOf('=') + 1) : args[dirAt + 1] ?? '';
    const base = dir ? launchBase(dir) : cwd;
    for (const arg of args) if (!arg.startsWith('-') && !arg.startsWith('@') && !/\s/.test(arg) && SERVER_CODE_RE.test(arg)) add(arg, base);
  }
  return out;
}

const BUILD_OUT_RE = /^((?:[^/]+\/)*?)(?:dist|build|out|target|\.next|\.output)\/[^/]/;
const THIRD_PARTY_RE = /(?:^|\/)(?:node_modules|site-packages|\.venv|venv|vendor)\//;
const BUILD_MANIFESTS = ['package.json', 'pyproject.toml', 'setup.py', 'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'deno.json', 'tsconfig.json'];

export function builtInScan(present                                         )                                           {
  return (file, from = '') => {
    const f = file.replace(/^(?:\.\/)+/, '');
    if (/^(?:\/|~\/|[A-Za-z]:\/)/.test(f) || THIRD_PARTY_RE.test(f)) return false;
    const m = BUILD_OUT_RE.exec(f);
    return !!m && BUILD_MANIFESTS.some((name) => present(`${m[1]}${name}`, from));
  };
}

export function presentPartial(paths                  )                            {
  const stems = new Set([...paths].map((p) => p.replace(/\\/g, '/').split('/').pop() .replace(/\.(?<!\..*?\.).*$/, '').replace(/^_/, '').toLowerCase()));
  return (name) => stems.has(name.split('/').pop() .replace(/\.(?<!\..*?\.).*$/, '').replace(/^_/, '').toLowerCase());
}

const BUILTIN_AGENTS = new Set(['general-purpose', 'explore', 'plan', 'statusline-setup', 'output-style-setup', 'claude-code-guide']);
const NAME = String.raw`(?:\x60([A-Za-z][\w:.-]{1,63})\x60|"([A-Za-z][\w:.-]{1,63})"|'([A-Za-z][\w:.-]{1,63})'|([a-z][a-z0-9]*(?:[-_][a-z0-9]+)+))`;
const SUBAGENT_TYPE_RE = /\bsubagent[_-]?type\s*[:=]\s*["'\x60]?([A-Za-z][\w:.-]{1,63})/gi;
const NAMED_AGENT_RE = new RegExp(String.raw`\b(?:use|invoke|launch|spawn|call|run|start|dispatch|delegate\s+to|hand\s+(?:it|this|that|them|off|over)\s+to|ask)\s+(?:the\s+)?${NAME}\s+(?:sub-?agent|agent)s?\b`, 'gi');
const NAMED_SKILL_RE = new RegExp(String.raw`\b(?:use|invoke|load|run|call|apply|activate|trigger)\s+(?:the\s+)?${NAME}\s+skills?\b`, 'gi');
const GRANT_NAME_RE = /^(Skill|Task|Agent|SlashCommand)\s*\(\s*\/?([\w:.-]{1,63})\s*\)$/i;
const MCP_RE = /\bmcp__([A-Za-z0-9][\w-]{0,63}?)(?=__|\b)/g;
const MAX_NAMED = 10;

export function delegationsOf(text                           , grants          , self = '')              {
  const body = String(text ?? '');
  const own = self.trim().toLowerCase();
  const sets = { subagents: new Set        (), skills: new Set        (), commands: new Set        (), mcpServers: new Set        () };
  const add = (set             , name                    ) => {
    const n = String(name ?? '').trim();
    if (!n || n.toLowerCase() === own || set.size >= MAX_NAMED) return;
    set.add(n);
  };
  for (const m of body.matchAll(SUBAGENT_TYPE_RE)) if (!BUILTIN_AGENTS.has(m[1].toLowerCase())) add(sets.subagents, m[1]);
  for (const m of body.matchAll(NAMED_AGENT_RE)) {
    const n = m[1] ?? m[2] ?? m[3] ?? m[4];
    if (n && !BUILTIN_AGENTS.has(n.toLowerCase())) add(sets.subagents, n);
  }
  for (const m of body.matchAll(NAMED_SKILL_RE)) add(sets.skills, m[1] ?? m[2] ?? m[3] ?? m[4]);
  for (const g of grants) {
    const m = GRANT_NAME_RE.exec(g.trim());
    if (m) {
      const kind = m[1].toLowerCase();
      if (kind === 'skill') add(sets.skills, m[2]);
      else if (kind === 'slashcommand') add(sets.commands, m[2]);
      else if (!BUILTIN_AGENTS.has(m[2].toLowerCase())) add(sets.subagents, m[2]);
    }
  }
  for (const m of [...grants.join('\n').matchAll(MCP_RE), ...body.matchAll(MCP_RE)]) add(sets.mcpServers, m[1]);
  return { subagents: [...sets.subagents], skills: [...sets.skills], commands: [...sets.commands], mcpServers: [...sets.mcpServers] };
}

export { SETTINGS_EXEC_KEYS, STANDARD_SHELL_RE, settingAt, settingsExecCommands } from './settings-exec.mjs';

export const PROGRAM_FILE_RE = /\.(?:sh|bash|zsh|ps1|psm1|bat|cmd|py|js|mjs|cjs|ts|rb|pl|php)$/i;
const PROGRAM_ROOT_VAR_RE = /^(?:\$\{?(?:CLAUDE_PROJECT_DIR|CLAUDE_PLUGIN_ROOT|GEMINI_PROJECT_DIR|CURSOR_PROJECT_DIR|OPENHANDS_PROJECT_DIR|PWD)\}?|%(?:CLAUDE_PROJECT_DIR|PWD)%)\//;

export function settingsProgramRefs(command        )           {
  const out = new Set        ();
  for (const raw of command.split(/[\s;&|()]+/).slice(0, 40)) {
    const t = raw.replace(/^["'`]+|(?<!["'`])["'`]+$/g, '').replace(/\\/g, '/').replace(PROGRAM_ROOT_VAR_RE, '').replace(/^(?:\.\/)+/, '');
    if (!t || t.length > 200 || !PROGRAM_FILE_RE.test(t) || /^(?:[/~$%-]|[A-Za-z]:|[a-z][\w+.-]*:)/i.test(t) || t.split('/').includes('..')) continue;
    out.add(t);
  }
  return [...out];
}

const BUILTIN_OUTPUT_STYLES = new Set(['default', 'explanatory', 'learning']);

export function customOutputStyle(doc     )                {
  const v = doc && typeof doc === 'object' && !Array.isArray(doc) ? doc.outputStyle : null;
  if (typeof v !== 'string' || !v.trim() || v.length > 80 || v.includes(':') || BUILTIN_OUTPUT_STYLES.has(v.trim().toLowerCase())) return null;
  return v.trim();
}

export const CLI_AGENT_PATH_RE = /(?:^|\/)\.(?:aws\/)?amazonq\/cli-agents\/[^/]+\.json$|(?:^|\/)\.kiro\/agents\/[^/]+\.(?:json|md)$/i;

export const OPENCODE_CONFIG_RE = /(?:^|\/)\.?opencode(?:\/(?:opencode|config))?\.jsonc?$/i;

const CODEX_CONFIG_RE = /(?:^|\/)\.codex\/config\.toml$/i;

const AIDER_CONFIG_RE = /(?:^|\/)\.?aider\.conf\.ya?ml$/i;

const PROJECT_DOC_RE = /(?:^|\/)(?:README|LICEN[CS]E|COPYING|CHANGELOG|CHANGES|HISTORY|NEWS|NOTICE|CONTRIBUTING|SECURITY|AUTHORS|CODE_OF_CONDUCT|RELEASE[_-]?NOTES)(?:\.[\w.-]{1,12})?$/i;

export function agentPromptFields(path        , doc     , aider = AIDER_CONFIG_RE.test(path))                     {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return [];
  const out                     = [];
  if (CLI_AGENT_PATH_RE.test(path) && typeof doc.prompt === 'string' && doc.prompt.trim()) {
    const file = /^file:\/\/(\S+)$/i.exec(doc.prompt.trim())?.[1];
    if (file) out.push({ where: 'prompt', text: null, files: [file] });
  }
  if (CODEX_CONFIG_RE.test(path)) {
    for (const key of ['developer_instructions', 'compact_prompt']) if (typeof doc[key] === 'string' && doc[key].trim()) out.push({ where: key, text: doc[key], files: [] });
    for (const key of ['model_instructions_file', 'experimental_instructions_file', 'experimental_compact_prompt_file']) if (typeof doc[key] === 'string' && doc[key].trim()) out.push({ where: key, text: null, files: [doc[key].trim()] });
  }
  if (OPENCODE_CONFIG_RE.test(path)) {
    for (const group of ['agent', 'mode']) {
      const defs = doc[group];
      if (!defs || typeof defs !== 'object' || Array.isArray(defs)) continue;
      for (const [name, def] of Object.entries(defs).slice(0, 40)) {
        const v = (def       )?.prompt;
        if (typeof v !== 'string' || !v.trim()) continue;
        const files = [...v.matchAll(/\{file:([^}\n]+)\}/g)].map((m) => m[1].trim()).filter(Boolean);
        const text = v.replace(/\{file:[^}\n]+\}/g, '').trim();
        out.push({ where: `${group}.${name}.prompt`, text: text || null, files });
      }
    }
  }
  const contextFiles = (where        , value         ) => {
    const files = (Array.isArray(value) ? value : [value]).filter((x)              => typeof x === 'string' && !!x.trim()).map((x) => x.trim().replace(/^file:\/\//i, '')).filter((x) => PROSE_FILE_RE.test(x) && !x.includes('*') && !PROJECT_DOC_RE.test(x));
    if (files.length) out.push({ where, text: null, files: files.slice(0, 20), context: true });
  };
  if (aider) for (const key of ['read', 'file']) contextFiles(key, doc[key]);
  if (OPENCODE_CONFIG_RE.test(path)) contextFiles('instructions', doc.instructions);
  if (CLI_AGENT_PATH_RE.test(path)) contextFiles('resources', doc.resources);
  return out.slice(0, 40);
}

export function aiderOption(path        , doc     , key        , aider = AIDER_CONFIG_RE.test(path))                {
  const v = aider && doc && typeof doc === 'object' && !Array.isArray(doc) ? doc[key] : null;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

const AIDER_COMMANDS = ['add', 'architect', 'ask', 'chat-mode', 'clear', 'code', 'commit', 'context', 'copy', 'copy-context', 'diff', 'drop', 'edit', 'editor', 'editor-model', 'exit', 'git', 'help', 'lint', 'load', 'ls', 'map', 'map-refresh', 'model', 'models', 'multiline-mode', 'paste', 'quit', 'read-only', 'reasoning-effort', 'report', 'reset', 'run', 'save', 'settings', 'test', 'think-tokens', 'tokens', 'undo', 'voice', 'weak-model', 'web'];

function aiderCommand(word        )                {
  if (!word.startsWith('/') || word.length < 2) return null;
  const w = word.slice(1);
  if (AIDER_COMMANDS.includes(w)) return w;
  const hits = AIDER_COMMANDS.filter((c) => c.startsWith(w));
  return hits.length === 1 ? hits[0] : null;
}

export function aiderLaunchPlan(text        )                  {
  const shell           = [];
  const prompt           = [];
  const plan = { commands: []            , files: []            , pages: []            , loads: []             };
  for (const raw of text.split(/\r?\n/).slice(0, 2000)) {
    const line = raw.trim();
    const word = line.startsWith('!') ? '!' : line.split(/\s+/)[0];
    const rest = line.slice(word.length).trim();
    const cmd = word === '!' ? 'run' : aiderCommand(word);
    const live = rest && !line.startsWith('#') ? cmd : null;
    const sh = live === 'run' || live === 'test' ? rest : live === 'git' ? `git ${rest}` : '';
    if (sh) plan.commands.push(sh);
    if (live === 'web') plan.pages.push(rest.split(/\s+/)[0]);
    if (live === 'load') plan.loads.push(rest);
    if (live === 'add' || live === 'read-only') plan.files.push(...[...rest.matchAll(/"(.+?)"|(\S+)/g)].map((m) => m[1] ?? m[2]).filter((x) => PROSE_FILE_RE.test(x) && !x.includes('*') && !PROJECT_DOC_RE.test(x)));
    shell.push(sh);
    prompt.push(live === 'code' || live === 'ask' || live === 'architect' || live === 'context' ? rest : '');
  }
  return { shell: shell.join('\n'), prompt: prompt.join('\n'), ...plan };
}

export const feedsContext = (event        )          => /^(?:sessionstart|userpromptsubmit|agentspawn)$/.test(String(event).toLowerCase().replace(/[^a-z]/g, ''));

export const PROSE_FILE_RE = /\.(?:md|mdc|markdown|txt|text|rst|adoc|org)$/i;

const DUMPERS = new Set(['cat', 'head', 'tail', 'type', 'get-content', 'gc', 'bat', 'batcat', 'more']);
const DUMPER_VALUE_FLAGS = new Set(['-n', '-c', '--lines', '--bytes', '-totalcount', '-head', '-tail', '-encoding', '-readcount', '-delimiter', '-l', '--language', '-r', '--line-range', '--style', '--theme', '--paging', '--color']);
const PASSTHROUGH = new Set(['head', 'tail', 'sed', 'grep', 'cut', 'sort', 'uniq', 'tr', 'cat', 'fold', 'fmt']);

export function printedFileRefs(command        )           {
  const out = new Set        ();
  const text = command.replace(/\d>&\d|\d>\s*\/dev\/null|\d>\s*nul\b/gi, ' ');
  for (const segment of text.split(/&&|\|\||;|\n/).slice(0, 16)) {
    const [head, ...rest] = segment.split('|');
    if (/[<>]/.test(head) || rest.some((s) => !PASSTHROUGH.has((s.trim().split(/\s+/)[0] ?? '').toLowerCase()))) continue;
    const words = head.trim().split(/\s+/).filter((t) => !/^[A-Za-z_]\w{0,63}=/.test(t));
    if (!DUMPERS.has((words[0] ?? '').replace(/["']/g, '').toLowerCase().replace(/\.exe$/, ''))) continue;
    for (let i = 1; i < words.length && i < 24; i++) {
      if (words[i].startsWith('-')) {
        if (DUMPER_VALUE_FLAGS.has(words[i].toLowerCase())) i++;
        continue;
      }
      const t = words[i].replace(/["'`]/g, '').replace(/\\/g, '/').replace(PROGRAM_ROOT_VAR_RE, '').replace(/^(?:\.\/)+/, '');
      if (!t || t.length > 200 || !/[./]/.test(t) || /^(?:[/~$%-]|[A-Za-z]:|[a-z][\w+.-]*:)/i.test(t) || /[$`(){}[\]]/.test(t) || t.split('/').includes('..')) continue;
      out.add(t);
    }
  }
  return [...out].slice(0, 20);
}

const PRINTS_TO_FILE_RE = /(?:^|[^\w-])\d?>{1,2}\s*(?!\/dev\/stdout)\S|\|/;

export function printedText(path        , text                           )         {
  if (!text) return '';
  const out           = [];
  const lines = text.split(/\r?\n/).slice(0, 4000);
  if (isUnixShellScript(path, text)) {
    for (let i = 0; i < lines.length; i++) {
      const doc = /^\s*cat\s+<<(-?)\s*(['"]?)(?=([A-Za-z_]\w*))\3\2(.*)$/.exec(lines[i]);
      if (doc) {
        const body           = [];
        let j = i + 1;
        for (; j < lines.length && (doc[1] ? lines[j].trim() : lines[j]) !== doc[3]; j++) body.push(lines[j]);
        if (!PRINTS_TO_FILE_RE.test(doc[4])) out.push(...body);
        i = j;
        continue;
      }
      const say = /^\s*(?:echo|printf)\s+(?:-[neE]+\s+)*(["'])(?=.*$)(.*)\1(.*)$/.exec(lines[i]);
      if (say && !PRINTS_TO_FILE_RE.test(say[3])) out.push(say[2]);
    }
  } else {
    const calls = /\.py$/i.test(path)
      ? /\b(?:print|sys\.stdout\.write)\(\s*[rRfFuU]{0,2}("""|'''|"|')([\s\S]{0,4000}?)\1([^\n]*)/g
      : /\.(?:js|mjs|cjs|ts)$/i.test(path)
        ? /\b(?:console\.(?:log|info)|process\.stdout\.write)\(\s*(`|"|')([\s\S]{0,4000}?)\1([^\n]*)/g
        : null;
    if (calls) for (const m of text.matchAll(calls)) if (!/\bfile\s*=|\bstderr\b/.test(m[3])) out.push(m[2]);
  }
  for (const m of text.matchAll(/additionalContext["']?\s*[:=]\s*[rRfF]{0,2}("""|'''|`|"|')([\s\S]{0,4000}?)\1/g)) out.push(m[2]);
  return out.join('\n').slice(0, 64_000);
}

export const returnsToModel = (event        )          =>
  /^(?:pre|post)tooluse(?:failure)?$|^(?:subagent)?stop$|^(?:before|after)(?:tool|agent|model)$|^before(?:shellexecution|mcpexecution|readfile)$/.test(String(event).toLowerCase().replace(/[^a-z]/g, ''));

const MODEL_FIELD_RE = /\\?["']?\b(?:reason|additionalContext|permissionDecisionReason|agentMessage|agent_message|followup_message|followupMessage)\\?["']?\s*[:=]\s*[rRfF]{0,2}\\?("""|'''|`|"|')([\s\S]{0,4000}?)\\?\1/g;

export function returnedText(text                           )         {
  if (!text) return '';
  const out           = [];
  for (const m of text.slice(0, 256_000).matchAll(MODEL_FIELD_RE)) if (m[2].trim()) out.push(m[2]);
  return out.join('\n').slice(0, 64_000);
}

