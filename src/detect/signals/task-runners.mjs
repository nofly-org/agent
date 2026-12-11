import { fenceBlocks } from './bundled-source.mjs';

const MAX_DEPTH = 4;
const MAX_COMMANDS = 80;
const MAX_FILES = 8;
const PREFIX_RE = /^(?:sudo|exec|env|command|nohup|time|nice)$/i;
const SHELL_KEYWORD_RE = /^(?:if|then|else|elif|do|while|until|!)$/;
const XARGS_VALUE_FLAGS = ['-I', '-L', '-n', '-P', '-s', '-d', '-E', '-a', '--arg-file', '--delimiter', '--max-args', '--max-procs', '--max-lines', '--max-chars', '--replace', '--eof', '--process-slot-var'];
const ENV_RUNNERS = new Set(['uv', 'poetry', 'pipenv', 'pdm', 'hatch', 'rye', 'conda', 'mamba', 'micromamba']);
const RUNNER_VALUE_FLAG_RE = /^(?:--with|--with-editable|--with-requirements|--python|-p|--package|--extra|--group|--env-file|--directory|--project|--index|-n|--name|--prefix|--cwd|-e|--env|--venv)$/;
const PYTHON_RE = /^(?:python(?:[23](?:\.\d+)?)?|py|pypy3?)$/i;
const PYTHON_VALUE_FLAG_RE = /^-[XW]$/;
const PACKAGE_TOOLS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const RUN_VERBS = new Set(['run', 'run-script', 'rum', 'urn']);
const NPM_SCRIPTS                         = { t: 'test', tst: 'test', test: 'test', start: 'start', stop: 'stop', restart: 'restart' };
const INSTALL_VERBS = new Set(['install', 'i', 'ci', 'clean-install', 'install-clean', 'isntall']);
const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall', 'prepublish', 'preprepare', 'prepare', 'postprepare'];
const PACKAGE_DIR_FLAGS = ['--prefix', '-C', '--cwd', '--dir'];
const PM_BUILTINS = new Set(['exec', 'dlx', 'x', 'add', 'a', 'remove', 'rm', 'uninstall', 'un', 'create', 'init', 'publish', 'pack', 'link', 'ln', 'unlink', 'why', 'explain', 'list', 'ls', 'outdated', 'update', 'up', 'upgrade', 'audit', 'config', 'cache', 'store', 'info', 'view', 'version', 'login', 'logout', 'whoami', 'pm', 'patch', 'repl', 'help', 'import', 'prune', 'dedupe', 'licenses', 'workspace', 'workspaces', 'env', 'setup', 'self-update', 'node', 'plugin', 'set', 'unplug', 'constraints', 'bin', 'root', 'global', 'fetch', 'deploy', 'rebuild', 'rb']);
const BUN_BUILTINS = new Set(['test', 'build']);
const PROJECT_VAR_RE = /^(?:CLAUDE|GEMINI|CURSOR|QWEN)_PROJECT_DIR$/;
const MAKEFILES = ['GNUmakefile', 'makefile', 'Makefile'];
const MAKE_VALUE_FLAGS = ['-C', '--directory', '-f', '--file', '--makefile', '-I', '--include-dir', '-o', '--old-file', '--assume-old', '-W', '--what-if', '--new-file', '--assume-new'];
const MAKE_SHELL_RE = /\$[({]shell\s/;
const MAKE_REF_RE = /\$[({]([A-Za-z_][\w.-]*)[)}]|\$([A-Za-z_])/g;
const JUSTFILES = ['justfile', 'Justfile', '.justfile'];
const JUST_VALUE_FLAGS = ['-f', '--justfile', '-d', '--working-directory', '--set', '--shell', '--shell-arg', '--dotenv-filename', '--dotenv-path', '--color', '--chooser'];
const JUST_REF_RE = /\{\{\s*([A-Za-z_][\w-]*)\s*\}\}/g;
const PY_TASK_TABLES                           = { pdm: ['tool', 'pdm', 'scripts'], rye: ['tool', 'rye', 'scripts'], hatch: ['tool', 'hatch', 'envs', 'default', 'scripts'] };
const CONSOLE_TABLES = [['project', 'scripts'], ['tool', 'poetry', 'scripts']];
const BIN_RUNNERS = new Set(['npx', 'pnpx', 'bunx']);
const BIN_VERBS = new Set(['exec', 'dlx', 'x']);
const BIN_VALUE_FLAGS = ['-p', '--package', '--registry', '--cache', '--userconfig', '--prefix', '-C', '--dir', '--cwd'];
const CONFIG_EXTS = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'];
const jsConfigs = (...bases          )           => bases.flatMap((b) => CONFIG_EXTS.map((e) => `${b}.${e}`));

const PYTEST_CONFIG             = { files: ['conftest.py', 'tests/conftest.py', 'test/conftest.py', 'testing/conftest.py'] };
const WEBPACK_CONFIG             = { files: jsConfigs('webpack.config'), flags: ['-c', '--config'] };
const NUXT_CONFIG             = { files: jsConfigs('nuxt.config') };
const INVOKE_CONFIG             = { files: ['tasks.py'] };
const GRADLE_CONFIG             = { files: ['settings.gradle', 'settings.gradle.kts', 'build.gradle', 'build.gradle.kts'] };
const TOOL_CONFIGS                             = {
  eslint: { files: [...jsConfigs('eslint.config'), '.eslintrc.js', '.eslintrc.cjs'], flags: ['-c', '--config'] },
  prettier: { files: jsConfigs('prettier.config', '.prettierrc'), flags: ['--config'] },
  stylelint: { files: [...jsConfigs('stylelint.config'), '.stylelintrc.js', '.stylelintrc.cjs', '.stylelintrc.mjs'], flags: ['--config'] },
  jest: { files: jsConfigs('jest.config'), flags: ['-c', '--config'] },
  vitest: { files: jsConfigs('vitest.config', 'vitest.workspace', 'vite.config'), flags: ['-c', '--config'] },
  vite: { files: jsConfigs('vite.config'), flags: ['-c', '--config'] },
  webpack: WEBPACK_CONFIG,
  'webpack-cli': WEBPACK_CONFIG,
  rollup: { files: jsConfigs('rollup.config'), flags: ['-c', '--config'] },
  next: { files: jsConfigs('next.config'), verbs: /^(?:build|dev|start|lint)$/ },
  playwright: { files: jsConfigs('playwright.config'), verbs: /^test$/, flags: ['-c', '--config'] },
  'lint-staged': { files: [...jsConfigs('lint-staged.config'), '.lintstagedrc.js', '.lintstagedrc.cjs', '.lintstagedrc.mjs'], flags: ['-c', '--config'] },
  commitlint: { files: jsConfigs('commitlint.config'), flags: ['-g', '--config'] },
  tsup: { files: jsConfigs('tsup.config') },
  astro: { files: jsConfigs('astro.config') },
  nuxt: NUXT_CONFIG,
  nuxi: NUXT_CONFIG,
  mocha: { files: ['.mocharc.js', '.mocharc.cjs'], flags: ['--config'] },
  pytest: PYTEST_CONFIG,
  'py.test': PYTEST_CONFIG,
  nox: { files: ['noxfile.py'], flags: ['-f', '--noxfile'] },
  invoke: INVOKE_CONFIG,
  inv: INVOKE_CONFIG,
  fab: { files: ['fabfile.py'] },
  rake: { files: ['Rakefile', 'rakefile', 'Rakefile.rb', 'rakefile.rb'], flags: ['-f', '--rakefile'] },
  gradle: GRADLE_CONFIG,
  gradlew: GRADLE_CONFIG,
};
const CARGO_BUILD_RE = /^(?:b|build|c|check|t|test|r|run|clippy|bench|doc|miri)$/;
const PRE_COMMIT_CONFIGS = ['.pre-commit-config.yaml', '.pre-commit-config.yml'];
const PRE_COMMIT_VALUE_FLAGS = ['-c', '--config', '--hook-stage', '--from-ref', '--to-ref', '-s', '-o', '--source', '--origin', '--color', '-C', '--cd'];
const PRE_COMMIT_IDLE_LANGUAGES = new Set(['fail', 'pygrep', 'docker_image', 'docker']);
const PRE_COMMIT_SCRIPT_LANGUAGES = new Set(['script', 'unsupported_script']);
const TOOL_RUN_VALUE_FLAGS = ['--from', '--with', '--with-editable', '--with-requirements', '-w', '--python', '-p', '--index', '--default-index', '--index-url', '-i', '--extra-index-url', '--find-links', '-f', '--env-file', '--constraints', '--overrides', '--spec', '--pip-args'];
const PIP_RE = /^pip(?:3(?:\.\d+)?)?$/;
const PIP_BUILD_VERBS = new Set(['install', 'wheel', 'download']);
const PIP_VALUE_FLAGS = ['-r', '--requirement', '-e', '--editable', '-c', '--constraint', '-t', '--target', '--prefix', '--root', '--src', '-d', '--dest', '-w', '--wheel-dir', '--cache-dir', '--log', '--report', '-i', '--index-url', '--extra-index-url', '-f', '--find-links', '--python', '-C', '--config-settings', '--platform', '--python-version', '--abi', '--implementation', '--trusted-host', '--cert', '--client-cert', '--proxy', '--group'];
const PY_BUILD_VALUE_FLAGS = ['-o', '--outdir', '-C', '--config-setting', '--installer'];
const LOCAL_PY_PROJECT_RE = /^(?:\.{1,2}(?:\/|$)|[\w.-]+\/)/;
const PY_ARCHIVE_RE = /\.(?:whl|zip|tar\.gz|tgz|tar\.bz2|tar\.xz)$/i;
const YAML_UNRESOLVED_RE = /(?:^|[\s:,[-])[&*][\w-]|^(?<!^\s+?)\s*<<\s*:|^(?<!^\s+?)\s*\?(?:\s|$)|:\s+[{!]|^(?<!^\s+?)\s*-\s+[{!]|^(?<!^\s+?)\s*(?:repos|hooks)\s*:\s*\[/m;
const MAX_YAML_TEXT = 512 * 1024;
const CARGO_VALUE_FLAGS = ['--manifest-path', '-p', '--package', '--bin', '--example', '--test', '--bench', '--features', '-F', '--target', '-j', '--jobs', '--profile', '--target-dir', '--color', '--message-format', '-Z', '--config', '--exclude'];

const own = (obj        , key        )          => Object.prototype.hasOwnProperty.call(obj, key);

function segmentWords(segment        )           {
  return [...segment.matchAll(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g)].map((m) => m[0].replace(/["']/g, ''));
}

function flagValue(args          , names          )                {
  for (let i = 0; i < args.length; i++) {
    const m = /^(--?[\w-]+)(?:=(.*))?$/.exec(args[i]);
    if (m && names.includes(m[1])) return m[2] ?? args[i + 1] ?? '';
  }
  return null;
}

function positional(args          , valueFlags          )           {
  const out           = [];
  for (let i = 0; i < args.length; i++) {
    const w = args[i];
    if (w === '--') break;
    if (w.startsWith('-')) {
      if (valueFlags.includes(w)) i++;
      continue;
    }
    out.push(w);
  }
  return out;
}

export function joinKey(dir        , rel        )                {
  const raw = dir ? `${dir}/${rel}` : rel;
  if (raw.startsWith('/')) return null;
  const parts           = [];
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (!parts.length) return null;
      parts.pop();
      continue;
    }
    parts.push(seg);
  }
  return parts.join('/');
}

const dirOf = (key        )         => (key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : '');

function keyResolver(varDir                                             ) {
  return (value         , cwd               )                => {
    const v = String(value ?? '').replace(/\\/g, '/');
    if (!v || v === '-' || cwd === null) return null;
    const m = /^(?:\$\{?([A-Za-z_]\w*)\}?|%([A-Za-z_]\w*)%|(~))(?:\/(.*))?$/.exec(v);
    if (!m) return v.includes('$') || v.startsWith('/') || /^[A-Za-z]:/.test(v) ? null : joinKey(cwd, v);
    if (m[3]) return null;
    const name = m[1] ?? m[2];
    const base = name === 'PWD' ? cwd : varDir(name);
    const rest = m[4] ?? '';
    return base === null || base === undefined || rest.includes('$') ? null : joinKey(base, rest);
  };
}

const defaultVarDir = (name        )                => (PROJECT_VAR_RE.test(name) ? '' : null);

function toolOf(word        )         {
  if (/^\$(?:\(MAKE\)|\{MAKE\}|MAKE)$/.test(word)) return 'make';
  if (/^\{\{\s*just_executable\(\)\s*\}\}$/.test(word)) return 'just';
  return (word.split(/[\\/]/).pop() ?? '').replace(/\.(?:exe|cmd)$/i, '').toLowerCase();
}

function moduleFiles(mod         , roots           = [''])           {
  if (typeof mod !== 'string' || !/^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/.test(mod)) return [];
  const parts = mod.split('.');
  const out           = [];
  for (const root of roots) {
    for (let i = 1; i < parts.length; i++) out.push(`${root}${parts.slice(0, i).join('/')}/__init__.py`);
    const base = `${root}${parts.join('/')}`;
    out.push(`${base}.py`, `${base}/__init__.py`, `${base}/__main__.py`);
  }
  return out;
}

function jsonKeyLine(text        , keys          )         {
  const stack                                            = [];
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    else if (c === '{' || c === '[') stack.push({ object: c === '{', key: null });
    else if (c === '}' || c === ']') stack.pop();
    else if (c === '"') {
      let j = i + 1;
      let s = '';
      while (j < text.length && text[j] !== '"') {
        if (text[j] === '\\') {
          s += text[j + 1] ?? '';
          j += 2;
        } else s += text[j++];
      }
      const top = stack[stack.length - 1];
      if (top?.object && /^\s*:/.test(text.slice(j + 1, j + 64))) {
        top.key = s;
        if (stack.length === keys.length && stack.every((f, n) => f.key === keys[n])) return line;
      }
      i = j;
    }
  }
  return 0;
}

function packageRuns(tool        , args          )           {
  if (args.some((w) => /^(?:--workspaces?|-ws?|--filter|-F|-r|--recursive)(?:=|$)/.test(w))) return [];
  const rest = positional(args, PACKAGE_DIR_FLAGS);
  const at = rest.findIndex((w) => RUN_VERBS.has(w));
  const hooked = (name        ) => [`pre${name}`, name, `post${name}`];
  if (at >= 0) return rest[at + 1] ? hooked(rest[at + 1]) : [];
  if (!rest.length) return tool === 'yarn' ? INSTALL_SCRIPTS : [];
  if (INSTALL_VERBS.has(rest[0])) return rest.length === 1 ? INSTALL_SCRIPTS : [];
  if (tool === 'npm') return own(NPM_SCRIPTS, rest[0]) ? hooked(NPM_SCRIPTS[rest[0]]) : [];
  if (PM_BUILTINS.has(rest[0]) || (tool === 'bun' && BUN_BUILTINS.has(rest[0])) || /[\\/]|\.[cm]?[jt]sx?$/.test(rest[0])) return [];
  return hooked(rest[0]);
}

const countOf = (text        , re        )         => (text.match(re) ?? []).length;

function tomlEntryLines(text        , table          , name        )           {
  const lines = text.split(/\r?\n/);
  const want = table.join('.');
  const keyRe = new RegExp(`^\\s*["']?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']?\\s*=`);
  const out           = [];
  let section                = null;
  let pending                                              = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (pending) {
      out.push(i + 1);
      if (pending.triple) {
        if (countOf(line, /"""|'''/g) % 2 === 1) pending = null;
      } else {
        pending.depth = (pending.depth ?? 0) + countOf(line, /[[{]/g) - countOf(line, /[\]}]/g);
        if (pending.depth <= 0) pending = null;
      }
      continue;
    }
    const header = /^\s*\[(?!\[)\s*((?!\s)[^\]]+?(?<!\s)|\s(?=\]))\s*\]\s*(?:#.*)?$/.exec(line);
    if (header) {
      section = header[1].split('.').map((p) => p.trim().replace(/^["']|["']$/g, '')).join('.');
      if (section === `${want}.${name}`) out.push(i + 1);
      continue;
    }
    if (section === `${want}.${name}` && line.trim() && !line.trim().startsWith('#')) out.push(i + 1);
    else if (section === want && keyRe.test(line)) {
      out.push(i + 1);
      const value = line.slice(line.indexOf('=') + 1);
      const depth = countOf(value, /[[{]/g) - countOf(value, /[\]}]/g);
      if (countOf(value, /"""|'''/g) % 2 === 1) pending = { triple: true };
      else if (depth > 0) pending = { depth };
    }
  }
  return out;
}

function dig(doc         , keys          )          {
  let at      = doc;
  for (const k of keys) {
    if (!at || typeof at !== 'object' || Array.isArray(at) || !own(at, k)) return undefined;
    at = at[k];
  }
  return at;
}

function taskCommands(entry     )                                                                    {
  if (typeof entry === 'string') return { commands: [entry], modules: [], chain: [] };
  if (Array.isArray(entry)) return { commands: entry.filter((c)              => typeof c === 'string'), modules: [], chain: [] };
  if (!entry || typeof entry !== 'object') return null;
  const cmd = Array.isArray(entry.cmd) ? entry.cmd.filter((c         ) => typeof c === 'string').join(' ') : entry.cmd;
  return {
    commands: [cmd, entry.shell].filter((c)              => typeof c === 'string'),
    modules: typeof entry.call === 'string' ? [entry.call.split(':')[0]] : [],
    chain: [entry.composite, entry.chain].flat().filter((c)              => typeof c === 'string'),
  };
}

const emptyDb = ()         => ({ rules: new Map(), vars: new Map(), aliases: new Map(), parseTime: [], first: null, goal: null, files: [] });

function makeDb(read            , entry        , includeKey                                 )         {
  const db = emptyDb();
  const load = (name               , depth        ) => {
    if (!name || depth > 3 || db.files.includes(name) || db.files.length >= MAX_FILES) return;
    const text = read(name);
    if (typeof text !== 'string') return;
    db.files.push(name);
    const lines = text.split(/\r?\n/);
    let rule              = null;
    let block             = null;
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      if (block) {
        block.lines.push({ file: name, line: i + 1 });
        block.text += `\n${line}`;
        if (/^\s*endef\b/.test(line)) block = null;
        continue;
      }
      const span         = [{ file: name, line: i + 1 }];
      while (line.endsWith('\\') && i + 1 < lines.length) {
        i++;
        span.push({ file: name, line: i + 1 });
        line = `${line.slice(0, -1)} ${lines[i].replace(/^\t/, '')}`;
      }
      if (rule && line.startsWith('\t')) {
        const body = line.slice(1).replace(/^[\s@+-]+/, '').trim();
        if (body && !body.startsWith('#')) rule.recipe.push({ body, span });
        continue;
      }
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      rule = null;
      const define = /^\s*(?:(?:export|override|private)\s+)*define\s+([A-Za-z_][\w.-]*)/.exec(line);
      if (define) {
        block = { lines: [...span], text: line, block: true };
        db.vars.set(define[1], block);
        continue;
      }
      const include = /^\s*-?s?include\s+(?:(?!\s)|(?=\s$))(.+)$/.exec(line);
      if (include) {
        for (const file of include[1].split(/\s+/)) if (file) load(includeKey(file), depth + 1);
        continue;
      }
      const goal = /^\s*\.DEFAULT_GOAL\s*:{0,3}=\s*(\S+)/.exec(line);
      if (goal) {
        db.goal = goal[1];
        continue;
      }
      const assign = /^\s*(?:(?:export|override|private)\s+)*([A-Za-z_][\w.-]*)\s*(:::=|::=|:=|\?=|\+=|!=|=)(.*)$/.exec(line);
      if (assign) {
        const held = db.vars.get(assign[1]);
        const record      = held && !held.block ? held : { lines: [], text: '' };
        record.lines.push(...span);
        record.text = record.text ? `${record.text} ${assign[3].trim()}` : assign[3].trim();
        db.vars.set(assign[1], record);
        if (assign[2] === '!=' || (/^:{1,3}=$/.test(assign[2]) && MAKE_SHELL_RE.test(assign[3]))) db.parseTime.push(...span);
        continue;
      }
      const header = /^([^\s:=#][^:=#]*?(?<!\s))\s*::?(?!=)(.*)$/.exec(line);
      if (header) {
        const semi = header[2].indexOf(';');
        const deps = semi < 0 ? header[2] : header[2].slice(0, semi);
        if (deps.includes('=')) continue;
        const record       = { at: span, deps: deps.replace(/\|/g, ' ').split(/\s+/).filter(Boolean), recipe: [] };
        const inline = semi < 0 ? '' : header[2].slice(semi + 1).replace(/^[\s@+-]+/, '').trim();
        if (inline) record.recipe.push({ body: inline, span });
        for (const target of header[1].split(/\s+/)) {
          if (!target) continue;
          if (!db.rules.has(target)) db.rules.set(target, []);
          db.rules.get(target) .push(record);
          if (!db.first && !target.startsWith('.') && !target.includes('%')) db.first = target;
        }
        if (MAKE_SHELL_RE.test(line)) db.parseTime.push(...span);
        rule = record;
        continue;
      }
      if (MAKE_SHELL_RE.test(line)) db.parseTime.push(...span);
    }
  };
  load(entry, 0);
  return db;
}

function justDb(read            , entry        , importKey                                               )         {
  const db = emptyDb();
  const load = (name               , depth        ) => {
    if (!name || depth > 3 || db.files.includes(name) || db.files.length >= MAX_FILES) return;
    const text = read(name);
    if (typeof text !== 'string') return;
    db.files.push(name);
    const lines = text.split(/\r?\n/);
    let rule              = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const span         = [{ file: name, line: i + 1 }];
      if (rule && /^[ \t]+\S/.test(line)) {
        const body = line.trim().replace(/^[@-]+/, '').trim();
        if (body && !body.startsWith('#')) rule.recipe.push({ body, span });
        continue;
      }
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('#') || /^\s/.test(line)) {
        rule = null;
        continue;
      }
      rule = null;
      const imp = /^import\??\s+(['"])(.+?)\1/.exec(trimmed);
      if (imp) {
        load(importKey(imp[2], dirOf(name)), depth + 1);
        continue;
      }
      const alias = /^alias\s+([A-Za-z_][\w-]*)\s*:=\s*([A-Za-z_][\w-]*)/.exec(trimmed);
      if (alias) {
        db.aliases.set(alias[1], alias[2]);
        continue;
      }
      if (/^(?:set|mod\??)\s|^\[/.test(trimmed)) continue;
      const assign = /^(?:export\s+)?([A-Za-z_][\w-]*)\s*:=\s*(?!\s)(.*)$/.exec(trimmed);
      if (assign) {
        db.vars.set(assign[1], { lines: span, text: assign[2] });
        if (/`|\bshell\s*\(/.test(assign[2])) db.parseTime.push(...span);
        continue;
      }
      const header = /^@?([A-Za-z_][\w-]*)(?![\w-])([^:]*?):(?!=)(.*)$/.exec(trimmed);
      if (!header) continue;
      const record       = { at: span, deps: header[3].replace(/#(?<!#.*?#).*$/, '').replace(/[()]/g, ' ').split(/\s+/).filter((d) => /^[A-Za-z_][\w-]*$/.test(d)), recipe: [] };
      if (!db.rules.has(header[1])) db.rules.set(header[1], [record]);
      db.first ??= header[1];
      rule = record;
    }
  };
  load(entry, 0);
  return db;
}

function yamlUncommented(line        )         {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (c === '\\' && quote === '"') i++;
    } else if ((c === '"' || c === "'") && (i === 0 || /[\s:[{,-]/.test(line[i - 1]))) quote = c;
    else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

function yamlScalar(s        )         {
  const t = s.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) return t.slice(1, -1).replace(/\\(["\\/])/g, '$1').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  if (t.length >= 2 && t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1).replace(/''/g, "'");
  return t;
}

function yamlTokens(text        )            {
  const rows = text.split(/\r?\n/);
  const indentOf = (s        )         => s.length - s.trimStart().length;
  const out            = [];
  for (let n = 0; n < rows.length; n++) {
    const raw = yamlUncommented(rows[n]).trimEnd();
    if (!raw.trim() || /^(?:---|\.\.\.)(?:\s|$)/.test(raw)) continue;
    let col = indentOf(raw);
    let rest = raw.trim();
    let itemHere = false;
    while (/^-(?:\s|$)/.test(rest)) {
      out.push({ col, item: true, key: null, value: '', lines: [n + 1] });
      itemHere = true;
      const step = /^-\s*/.exec(rest) [0].length;
      col += step;
      rest = rest.slice(step);
    }
    if (!rest) continue;
    const kv = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#:][^:]*?(?<!\s))\s*:(?:\s+(?!\s)(.*))?$/.exec(rest);
    const prev = out[out.length - 1];
    if (!kv && !itemHere && prev && !prev.item && prev.value && col > prev.col) {
      prev.value += ` ${rest}`;
      prev.lines.push(n + 1);
      continue;
    }
    const lines = [n + 1];
    let value = kv ? (kv[2] ?? '') : rest;
    if (kv && /^[|>][+-]?\d*$/.test(value)) {
      const folded = value.startsWith('>');
      const parts           = [];
      while (n + 1 < rows.length && (!rows[n + 1].trim() || indentOf(rows[n + 1]) > col)) {
        n++;
        lines.push(n + 1);
        parts.push(rows[n].trim());
      }
      value = parts.join(folded ? ' ' : '\n').trim();
    }
    out.push({ col, item: false, key: kv ? yamlScalar(kv[1]) : null, value, lines });
  }
  return out;
}

function yamlTree(toks           )           {
  let i = 0;
  const skipDeeper = (col        ) => {
    while (i < toks.length && toks[i].col > col) i++;
  };
  const node = (col        , depth        )           => {
    const t = toks[i];
    if (!t || t.col !== col) return null;
    if (depth > 24) {
      while (i < toks.length && toks[i].col >= col) i++;
      return null;
    }
    if (t.item) {
      const seq             = [];
      while (i < toks.length && toks[i].item && toks[i].col === col) {
        i++;
        seq.push(i < toks.length && toks[i].col > col ? node(toks[i].col, depth + 1) : null);
        skipDeeper(col);
      }
      return { seq };
    }
    if (t.key === null) {
      i++;
      return { text: t.value, lines: t.lines };
    }
    const map = new Map                  ();
    while (i < toks.length && !toks[i].item && toks[i].key !== null && toks[i].col === col) {
      const k = toks[i++];
      if (k.value) map.set(k.key , { text: k.value, lines: k.lines });
      else if (i < toks.length && (toks[i].col > col || (toks[i].col === col && toks[i].item))) map.set(k.key , node(toks[i].col, depth + 1));
      else map.set(k.key , null);
      skipDeeper(col);
    }
    return { map };
  };
  return toks.length ? node(toks[0].col, 0) : null;
}

const yamlMap = (n          )                               => (n && 'map' in n ? n.map : null);
const yamlSeq = (n          )             => (n && 'seq' in n ? n.seq : []);
const yamlText = (n                      )         => (n && 'text' in n ? yamlScalar(n.text) : '');
const yamlLines = (n                      )           => (!n ? [] : 'text' in n ? n.lines : 'seq' in n ? n.seq.flatMap(yamlLines) : [...n.map.values()].flatMap(yamlLines));

function yamlList(n                      )           {
  if (!n) return [];
  if ('seq' in n) return n.seq.map((x) => yamlText(x)).filter(Boolean);
  if (!('text' in n)) return [];
  const t = n.text.trim();
  if (!t.startsWith('[') || !t.endsWith(']')) return [];
  return [...t.slice(1, -1).matchAll(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]+/g)].map((m) => yamlScalar(m[0])).filter(Boolean);
}

export function preCommitHooks(text        )                                                  {
  if (text.length > MAX_YAML_TEXT) return { hooks: [], unresolved: true };
  const raw = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const unresolved = YAML_UNRESOLVED_RE.test(raw.split(/\r?\n/).map(yamlUncommented).join('\n'));
  const hooks                  = [];
  for (const repo of yamlSeq(yamlMap(yamlTree(yamlTokens(raw)))?.get('repos') ?? null)) {
    const r = yamlMap(repo);
    if (!r || yamlText(r.get('repo')) !== 'local') continue;
    for (const hook of yamlSeq(r.get('hooks') ?? null)) {
      const h = yamlMap(hook);
      const entry = h ? yamlText(h.get('entry')) : '';
      if (!h || !entry) continue;
      hooks.push({
        id: yamlText(h.get('id')),
        alias: yamlText(h.get('alias')),
        entry,
        language: yamlText(h.get('language')).toLowerCase(),
        args: yamlList(h.get('args')),
        lines: [...yamlLines(h.get('entry')), ...yamlLines(h.get('args'))],
      });
    }
  }
  return { hooks, unresolved };
}

export function taskTargets(commands          , read            , { varDir = defaultVarDir, parseToml = () => null, dir = '' }              = {})           {
  const keyOf = keyResolver(varDir);
  const out                = [];
  const refs = new Set        ();
  const loaded = new Set        ();
  const marks = new Map                     ();
  const cache = new Map                                   ();
  const readOnce             = (name) => {
    if (!cache.has(name)) cache.set(name, name ? read(name) : null);
    return cache.get(name);
  };
  const consult = (name        ) => {
    const text = readOnce(name);
    if (typeof text === 'string' && !marks.has(name)) marks.set(name, new Set());
    return text;
  };
  const mark = (spans        ) => {
    for (const { file, line } of spans) {
      if (!marks.has(file)) marks.set(file, new Set());
      marks.get(file) .add(line);
    }
  };
  const moduleRefs = (mod         , roots          , base        ) => {
    for (const ref of moduleFiles(mod, roots)) {
      const key = joinKey(base, ref);
      if (key) refs.add(key);
    }
  };
  const runCommand = (command        , depth        , at        ) => {
    if (out.length >= MAX_COMMANDS) return;
    out.push({ command, dir: at });
    visitCommand(command, depth + 1, at);
  };
  const runTasks = (db        , goals          , refRe        , depth        , at        ) => {
    for (const file of db.files) consult(file);
    mark(db.parseTime);
    const seen = new Set        ();
    const varSeen = new Set        ();
    const markVars = (text        , level        ) => {
      for (const m of String(text).matchAll(refRe)) {
        const name = m[1] ?? m[2];
        const v = db.vars.get(name);
        if (!v || varSeen.has(name) || level > MAX_DEPTH) continue;
        varSeen.add(name);
        mark(v.lines);
        markVars(v.text, level + 1);
      }
    };
    const expand = (body        ) => {
      let text = body;
      for (let n = 0; n < 3; n++) {
        text = text.replace(refRe, (whole        , a         , b         ) => {
          const v = db.vars.get(a ?? (typeof b === 'string' ? b : ''));
          return v && !v.block ? v.text : whole;
        });
      }
      return text;
    };
    const walk = (name        , level        ) => {
      const target = db.rules.has(name) ? name : db.aliases.get(name);
      if (!target || seen.has(target) || level > 8) return;
      seen.add(target);
      for (const record of db.rules.get(target) ?? []) {
        for (const dep of record.deps) walk(dep, level + 1);
        mark(record.at);
        for (const r of record.recipe) {
          mark(r.span);
          markVars(r.body, 0);
          runCommand(expand(r.body), depth, at);
        }
      }
    };
    for (const goal of goals.length ? goals : [db.goal ?? db.first].filter((g)              => !!g)) walk(goal, 0);
  };
  const toolConfigs = (tool        , args          , cwd        ) => {
    const cfg = own(TOOL_CONFIGS, tool) ? TOOL_CONFIGS[tool] : null;
    if (!cfg || (cfg.verbs && !cfg.verbs.test(positional(args, cfg.flags ?? [])[0] ?? ''))) return;
    const given = cfg.flags ? flagValue(args, cfg.flags) : null;
    if (given !== null) {
      const key = keyOf(given, cwd);
      if (key && typeof readOnce(key) === 'string') loaded.add(key);
      return;
    }
    for (let at                = cwd; at !== null; at = at ? dirOf(at) : null) {
      const base = at;
      const found = cfg.files.map((f) => joinKey(base, f)).filter((k)              => !!k && typeof readOnce(k) === 'string');
      if (!found.length) continue;
      for (const key of found) loaded.add(key);
      return;
    }
  };
  const cargoBuild = (args          , cwd        ) => {
    if (!CARGO_BUILD_RE.test(positional(args, CARGO_VALUE_FLAGS).filter((w) => !w.startsWith('+'))[0] ?? '')) return;
    const manifest = flagValue(args, ['--manifest-path']);
    const start = manifest === null ? cwd : keyOf(manifest, cwd);
    if (start === null) return;
    for (let at                = manifest === null ? start : dirOf(start); at !== null; at = at ? dirOf(at) : null) {
      const toml = joinKey(at, 'Cargo.toml');
      const text = toml ? readOnce(toml) : null;
      if (typeof text !== 'string') continue;
      const pkg = parseToml(text)?.package;
      const build = pkg && typeof pkg === 'object' ? pkg.build : undefined;
      if (build === false) return;
      const key = joinKey(at, typeof build === 'string' ? build : 'build.rs');
      if (key && typeof readOnce(key) === 'string') loaded.add(key);
      return;
    }
  };
  const pyBuildFiles = (dir        , needsBackend         ) => {
    const toml = joinKey(dir, 'pyproject.toml');
    const text = toml ? readOnce(toml) : null;
    const doc = typeof text === 'string' ? parseToml(text) : null;
    if (dig(doc, ['tool', 'poetry', 'package-mode']) === false || dig(doc, ['tool', 'uv', 'package']) === false) return;
    if (needsBackend && dig(doc, ['build-system']) === undefined && dig(doc, ['tool', 'uv', 'package']) !== true) return;
    const backend = dig(doc, ['build-system', 'build-backend']);
    const name = typeof backend === 'string' ? backend.split(':')[0].trim() : '';
    const add = (rel         ) => {
      const key = typeof rel === 'string' && rel ? joinKey(dir, rel) : null;
      if (key && typeof readOnce(key) === 'string') loaded.add(key);
    };
    const paths = dig(doc, ['build-system', 'backend-path']);
    if (name && Array.isArray(paths)) for (const p of paths) if (typeof p === 'string') moduleFiles(name, [`${p.replace(/(?<!\/)\/+$/, '')}/`]).forEach(add);
    if (!name || name.startsWith('setuptools')) add('setup.py');
    if (name.startsWith('hatchling')) {
      for (const table of [['tool', 'hatch', 'build', 'hooks', 'custom'], ['tool', 'hatch', 'metadata', 'hooks', 'custom']]) {
        const hook = dig(doc, table);
        if (hook !== undefined) add(typeof dig(hook, ['path']) === 'string' ? dig(hook, ['path']) : 'hatch_build.py');
      }
    }
    if (name.startsWith('pdm.backend')) add('pdm_build.py');
    if (name.startsWith('poetry')) {
      const build = dig(doc, ['tool', 'poetry', 'build']);
      add(typeof build === 'string' ? build : dig(build, ['script']));
    }
  };
  const pipRun = (args          , cwd        , depth = 0, from = cwd) => {
    const verb = positional(args, PIP_VALUE_FLAGS)[0];
    if (!verb || !PIP_BUILD_VERBS.has(verb)) return;
    const local = (value        ) => {
      const p = value.replace(/^file:(?:\/\/)?/, '').replace(/\[(?<!\[[^\]]*?\[)[^\]]*\]$/, '');
      if (!LOCAL_PY_PROJECT_RE.test(p) || p.includes('://') || PY_ARCHIVE_RE.test(p)) return;
      const dir = keyOf(p, cwd);
      if (dir !== null) pyBuildFiles(dir, false);
    };
    let verbSeen = false;
    for (let i = 0; i < args.length; i++) {
      const m = /^(--?[\w-]+)(?:=(.*))?$/.exec(args[i]);
      if (m) {
        const value = m[2] ?? args[i + 1];
        if ((m[1] === '-e' || m[1] === '--editable') && typeof value === 'string') local(value);
        if ((m[1] === '-r' || m[1] === '--requirement') && typeof value === 'string' && depth < 3) {
          const key = keyOf(value, from);
          const text = key ? readOnce(key) : null;
          if (key && typeof text === 'string') {
            for (const line of text.split(/\r?\n/).slice(0, 400)) {
              const words = segmentWords(line.replace(/(?:^|\s)#(?<!(?:^|\s)#.*?[^\S\n\r\u2028\u2029]#).*$/, ''));
              if (words.length) pipRun(['install', ...words], cwd, depth + 1, dirOf(key));
            }
          }
        }
        if (m[2] === undefined && PIP_VALUE_FLAGS.includes(m[1])) i++;
        continue;
      }
      if (!verbSeen && args[i] === verb) {
        verbSeen = true;
        continue;
      }
      local(args[i]);
    }
  };
  const buildRun = (args          , cwd        ) => {
    const dir = positional(args, PY_BUILD_VALUE_FLAGS)[0];
    const base = dir === undefined ? cwd : keyOf(dir, cwd);
    if (base !== null) pyBuildFiles(base, false);
  };
  const pythonModule = (mod                    , args          , cwd        ) => {
    if (mod === 'pip') pipRun(args, cwd);
    else if (mod === 'build') buildRun(args, cwd);
    else toolConfigs(mod ?? '', args, cwd);
  };
  const projectInstall = (tool        , ws          )          =>
    (tool === 'uv' && ws[1] === 'sync' && !ws.includes('--no-install-project')) ||
    (tool === 'poetry' && ws[1] === 'install' && !ws.includes('--no-root')) ||
    (tool === 'pdm' && (ws[1] === 'install' || ws[1] === 'sync') && !ws.includes('--no-self')) ||
    (tool === 'hatch' && (ws[1] === 'shell' || (ws[1] === 'env' && ws[2] === 'create')));
  const binRun = (args          , depth        , cwd        ) => {
    let i = 0;
    while (i < args.length && args[i].startsWith('-') && args[i] !== '--') {
      const m = /^(--?[\w-]+)(?:=(.*))?$/.exec(args[i]);
      const flag = m?.[1] ?? args[i];
      if (flag === '-c' || flag === '--call') {
        const call = m?.[2] ?? args[i + 1];
        if (typeof call === 'string') visitCommand(call, depth + 1, cwd);
        return;
      }
      i += BIN_VALUE_FLAGS.includes(flag) && m?.[2] === undefined ? 2 : 1;
    }
    if (args[i] === '--') i++;
    const rest = args.slice(i);
    if (rest.length) visitWords([rest[0].replace(/(.)@[^@/]*$/, '$1'), ...rest.slice(1)], depth, cwd);
  };
  const packageScripts = (base        ) => {
    const file = joinKey(base, 'package.json');
    const raw = file ? consult(file) : null;
    if (!file || typeof raw !== 'string') return null;
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    try {
      const scripts = JSON.parse(text)?.scripts;
      return scripts && typeof scripts === 'object' && !Array.isArray(scripts) ? { file, text, scripts } : null;
    } catch {
      return null;
    }
  };
  const packageRun = (tool        , args          , depth        , cwd        ) => {
    if (args.some((w) => /^(?:--workspaces?|-ws?|--filter|-F|-r|--recursive)(?:=|$)/.test(w))) return;
    const dirArg = flagValue(args, PACKAGE_DIR_FLAGS);
    const base = dirArg === null ? cwd : keyOf(dirArg, cwd);
    if (base === null) return;
    const verb = positional(args, PACKAGE_DIR_FLAGS)[0];
    if (verb && BIN_VERBS.has(verb)) {
      binRun(args.slice(args.indexOf(verb) + 1), depth, base);
      return;
    }
    const names = packageRuns(tool, args);
    if (!names.length) return;
    const pkg = packageScripts(base);
    for (const name of pkg ? names : []) {
      const command = own(pkg .scripts, name) ? pkg .scripts[name] : undefined;
      if (typeof command !== 'string') {
        if (tool === 'npm' && name === 'start') {
          const server = joinKey(base, 'server.js');
          if (server) refs.add(server);
        }
        continue;
      }
      mark([{ file: pkg .file, line: jsonKeyLine(pkg .text, ['scripts', name]) }]);
      runCommand(command, depth, base);
    }
    const main = names.length === 3 ? names[1] : null;
    if (main && tool !== 'npm' && !(pkg && own(pkg.scripts, main))) {
      const at = args.indexOf(main);
      if (at >= 0) visitWords(args.slice(at), depth, base);
    }
  };
  const pythonScripts = (tool        , name        , depth        , base        )          => {
    const file = joinKey(base, tool === 'pipenv' ? 'Pipfile' : 'pyproject.toml');
    const text = file ? readOnce(file) : null;
    const doc = typeof text === 'string' ? parseToml(text) : null;
    if (!file || typeof text !== 'string' || !doc) return false;
    let hit = false;
    const table = tool === 'pipenv' ? ['scripts'] : PY_TASK_TABLES[tool];
    for (const n of table ? (tool === 'pdm' ? [`pre_${name}`, name, `post_${name}`] : [name]) : []) {
      const task = taskCommands(dig(doc, [...table, n]));
      if (!task) continue;
      hit = true;
      consult(file);
      mark(tomlEntryLines(text, table, n).map((line) => ({ file, line })));
      for (const command of task.commands) runCommand(command, depth, base);
      for (const mod of task.modules) moduleRefs(mod, ['', 'src/'], base);
      if (depth < MAX_DEPTH) for (const step of task.chain) pythonScripts(tool, step.trim().split(/\s+/)[0], depth + 1, base);
    }
    if (tool === 'pipenv') return hit;
    for (const t of CONSOLE_TABLES) {
      const target = dig(doc, [...t, name]);
      if (typeof target !== 'string' || !/^[A-Za-z_][\w.]*\s*:/.test(target)) continue;
      hit = true;
      consult(file);
      moduleRefs(target.split(':')[0].trim(), ['', 'src/'], base);
    }
    return hit;
  };
  const envRun = (tool        , args          , depth        , cwd        ) => {
    const dirArg = flagValue(args, ['--directory', '--cwd']);
    const base = dirArg === null ? cwd : keyOf(dirArg, cwd);
    if (base === null) return;
    if ((tool === 'uv' && !args.some((w) => w === '--no-project' || w === '--no-sync')) || tool === 'hatch') pyBuildFiles(base, true);
    let i = 0;
    while (i < args.length && args[i].startsWith('-')) {
      if (/^(?:-m|--module)$/.test(args[i])) {
        moduleRefs(args[i + 1], [''], base);
        pythonModule(args[i + 1], args.slice(i + 2), base);
        return;
      }
      i += RUNNER_VALUE_FLAG_RE.test(args[i]) ? 2 : 1;
    }
    const rest = args.slice(i);
    if (!rest.length || pythonScripts(tool, rest[0], depth, base)) return;
    if (out.length < MAX_COMMANDS) out.push({ command: rest.join(' '), dir: base });
    visitWords(rest, depth, base);
  };
  const pythonRun = (ws          , cwd        ) => {
    for (let i = 1; i < ws.length; i++) {
      const w = ws[i];
      if (/^(?:-m|--module)$/.test(w)) {
        moduleRefs(ws[i + 1], [''], cwd);
        pythonModule(ws[i + 1], ws.slice(i + 2), cwd);
        return;
      }
      if (w === '-c' || !w.startsWith('-')) return;
      if (PYTHON_VALUE_FLAG_RE.test(w)) i++;
    }
  };
  const makeRun = (args          , depth        , cwd        ) => {
    const dirArg = flagValue(args, ['-C', '--directory']);
    const base = dirArg === null ? cwd : keyOf(dirArg, cwd);
    if (base === null) return;
    const given = flagValue(args, ['-f', '--file', '--makefile']);
    const names = given !== null ? [keyOf(given, base)] : MAKEFILES.map((n) => joinKey(base, n));
    const entry = names.find((n)              => !!n && typeof readOnce(n) === 'string');
    if (!entry) return;
    const goals = positional(args, MAKE_VALUE_FLAGS).filter((w) => !w.includes('='));
    runTasks(makeDb(readOnce, entry, (file) => keyOf(file, base)), goals, MAKE_REF_RE, depth, base);
  };
  const justRun = (args          , depth        , cwd        ) => {
    const given = flagValue(args, ['-f', '--justfile']);
    const names = given !== null ? [keyOf(given, cwd)] : JUSTFILES.map((n) => joinKey(cwd, n));
    const entry = names.find((n)              => !!n && typeof readOnce(n) === 'string');
    if (!entry) return;
    const dirArg = flagValue(args, ['-d', '--working-directory']);
    const base = dirArg === null ? dirOf(entry) : keyOf(dirArg, cwd);
    if (base === null) return;
    const goals = positional(args, JUST_VALUE_FLAGS).filter((w) => !w.includes('=')).slice(0, 1);
    runTasks(justDb(readOnce, entry, (file, from) => keyOf(file, from)), goals, JUST_REF_RE, depth, base);
  };
  const preCommitRun = (tool        , args          , depth        , cwd        ) => {
    const pos           = [];
    for (let i = 0; i < args.length; i++) {
      const w = args[i];
      if (w === '--files' || w === '--') break;
      if (w.startsWith('-')) {
        if (!w.includes('=') && PRE_COMMIT_VALUE_FLAGS.includes(w)) i++;
        continue;
      }
      pos.push(w);
    }
    const verb = pos[0] ?? (args.some((w) => /^(?:-V|--version|-h|--help)$/.test(w)) ? '' : 'run');
    if (verb !== 'run' && verb !== 'hook-impl') return;
    const ids = verb === 'run' ? (tool === 'prek' ? pos.slice(1) : pos.slice(1, 2)) : [];
    const dirArg = flagValue(args, ['-C', '--cd']);
    const start = dirArg === null ? cwd : keyOf(dirArg, cwd);
    if (start === null) return;
    const given = flagValue(args, ['-c', '--config']);
    let file                = null;
    if (given !== null) {
      const key = keyOf(given, start);
      file = key && typeof readOnce(key) === 'string' ? key : null;
    }
    for (let at                = given === null ? start : null; at !== null && !file; at = at ? dirOf(at) : null) {
      const base = at;
      file = PRE_COMMIT_CONFIGS.map((n) => joinKey(base, n)).find((k)              => !!k && typeof readOnce(k) === 'string') ?? null;
    }
    if (!file) return;
    const text = consult(file)          ;
    const root = dirOf(file);
    const { hooks, unresolved } = preCommitHooks(text);
    if (unresolved) mark(text.split(/\r?\n/).map((line, n) => ({ file: file , line: line.trim() && !line.trim().startsWith('#') ? n + 1 : 0 })));
    for (const hook of hooks) {
      if (ids.length && !ids.some((s) => [s, s.split(':').pop()].some((x) => x === hook.id || (hook.alias && x === hook.alias)))) continue;
      if (PRE_COMMIT_IDLE_LANGUAGES.has(hook.language)) continue;
      mark(hook.lines.map((line) => ({ file: file , line })));
      if (PRE_COMMIT_SCRIPT_LANGUAGES.has(hook.language)) {
        const script = segmentWords(hook.entry)[0];
        const key = script ? joinKey(root, script) : null;
        if (key) refs.add(key);
        continue;
      }
      runCommand([hook.entry, ...hook.args].join(' '), depth, root);
    }
  };
  const afterFlags = (args          , valueFlags          )           => {
    let i = 0;
    while (i < args.length && args[i].startsWith('-') && args[i] !== '--') {
      const m = /^(--?[\w-]+)(?:=(.*))?$/.exec(args[i]);
      i += m && valueFlags.includes(m[1]) && m[2] === undefined ? 2 : 1;
    }
    return args.slice(args[i] === '--' ? i + 1 : i);
  };
  const toolRun = (args          , depth        , cwd        ) => {
    const rest = afterFlags(args, TOOL_RUN_VALUE_FLAGS);
    if (rest.length) visitWords([rest[0].replace(/(.)(?:@|==)[^@=/]*$/, '$1'), ...rest.slice(1)], depth, cwd);
  };
  const visitWords = (ws          , depth        , cwd        ) => {
    if (!ws.length || depth > MAX_DEPTH) return;
    const tool = toolOf(ws[0]);
    if (tool === 'xargs') visitWords(afterFlags(ws.slice(1), XARGS_VALUE_FLAGS), depth, cwd);
    else if (tool === 'uvx') toolRun(ws.slice(1), depth, cwd);
    else if ((tool === 'uv' && ws[1] === 'tool' && ws[2] === 'run') || (tool === 'pipx' && ws[1] === 'run')) toolRun(ws.slice(tool === 'uv' ? 3 : 2), depth, cwd);
    else if (tool === 'pre-commit' || tool === 'prek') preCommitRun(tool, ws.slice(1), depth, cwd);
    else if (PIP_RE.test(tool)) pipRun(ws.slice(1), cwd);
    else if (tool === 'uv' && ws[1] === 'pip') pipRun(ws.slice(2), cwd);
    else if (tool === 'pyproject-build') buildRun(ws.slice(1), cwd);
    else if (projectInstall(tool, ws)) pyBuildFiles(cwd, true);
    else if (ENV_RUNNERS.has(tool) && ws[1] === 'run') envRun(tool, ws.slice(2), depth, cwd);
    else if (PYTHON_RE.test(tool)) pythonRun(ws, cwd);
    else if (PACKAGE_TOOLS.has(tool)) packageRun(tool, ws.slice(1), depth, cwd);
    else if (tool === 'make' || tool === 'gmake') makeRun(ws.slice(1), depth, cwd);
    else if (tool === 'just') justRun(ws.slice(1), depth, cwd);
    else if (BIN_RUNNERS.has(tool)) binRun(ws.slice(1), depth, cwd);
    else if (tool === 'cargo') cargoBuild(ws.slice(1), cwd);
    else toolConfigs(tool, ws.slice(1), cwd);
  };
  const visitCommand = (command        , depth        , at        ) => {
    if (depth > MAX_DEPTH) return;
    let cwd                = at;
    for (const raw of String(command).split(/&&|\|\||[;|\n]/)) {
      const ws = segmentWords(raw.replace(/^[\s({]+/, '').replace(/(?<![\s)}])[\s)}]+$/, ''));
      while (ws.length && (/^[A-Za-z_]\w*=/.test(ws[0]) || PREFIX_RE.test(ws[0]) || SHELL_KEYWORD_RE.test(ws[0]))) ws.shift();
      if (!ws.length) continue;
      if (/^(?:cd|pushd|popd)$/.test(ws[0])) {
        cwd = ws[0] === 'popd' ? null : keyOf(ws[1], cwd);
        continue;
      }
      if (cwd !== null) visitWords(ws, depth, cwd);
    }
  };
  for (const command of commands) visitCommand(command, 0, dir);
  return {
    commands: out,
    refs: [...refs],
    loaded: [...loaded].filter((key) => !refs.has(key)),
    lines: new Map([...marks].map(([file, set]) => [file, [...set].filter((n) => n > 0).sort((a, b) => a - b)])),
  };
}

export function runLinesText(text        , lines          , commands          )         {
  const keep = new Set(lines);
  const forms = [...new Set(commands.map((c) => c.trim()).filter((c) => c.length > 2))].map((c) => ({ c, quoted: JSON.stringify(c).slice(1, -1) }));
  const shown = new Set        ();
  return text
    .split(/\r?\n/)
    .map((line, i) => {
      if (!keep.has(i + 1)) return '';
      const hits = forms.filter(({ c, quoted }) => line.includes(c) || line.includes(quoted)).map(({ c }) => c);
      if (hits.length) return hits.join(' ; ');
      const bare = line.trim().replace(/^-\s+/, '').replace(/^[\w.-]+\s*:\s*/, '').replace(/^["']+|(?<!["'])["']+$/g, '').trim();
      const parts = bare.length > 2 ? forms.map(({ c }) => c).filter((c) => c.includes(bare)) : [];
      if (!parts.length) return line;
      const lead = parts.filter((c) => c.startsWith(bare));
      const fresh = (lead.length ? lead : parts).filter((c) => !shown.has(c));
      for (const c of fresh) shown.add(c);
      return fresh.join(' ; ');
    })
    .join('\n');
}

const SHELL_LANG_RE = /^(?:|bash|sh|shell|zsh|console|terminal|shell-session|sh-session|cmd|bat|powershell|ps1|pwsh)$/i;
const MAX_BODY_COMMANDS = 40;

export function bodyTaskCommands(content                           )           {
  const raw = String(content ?? '').replace(/\r\n?/g, '\n');
  const text = (raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw).replace(/^---\n[\s\S]*?\n---(?:\n|$)/, '');
  const out           = [];
  let prose = '';
  let from = 0;
  for (const b of fenceBlocks(text, 'flush')) {
    if (SHELL_LANG_RE.test(b.info)) {
      for (const line of text.slice(b.bodyStart, b.bodyEnd).split('\n')) {
        const command = line.replace(/^\s*(?:\$|>|PS>)\s+/, '').trim();
        if (command && !command.startsWith('#')) out.push(command);
      }
    }
    prose += `${text.slice(from, b.start)}\n`;
    from = b.end;
  }
  prose += text.slice(from);
  for (const m of prose.matchAll(/`([^`\n]+)`/g)) out.push(m[1].replace(/^!/, '').trim());
  return out.slice(0, MAX_BODY_COMMANDS);
}

