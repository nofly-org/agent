import fs from 'node:fs';
import path from 'node:path';
import { isAiUsageScannable } from '../../detect/ai-usage.mjs';
import { isWorkspaceModelFile } from './local-models.mjs';
import { polyglotEcosystemOf } from './polyglot-dependencies.mjs';
import { exists } from './fs-read.mjs';
import { userDirs } from './platform.mjs';

const IGNORE_DIRS = new Set([
  'node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'out', '.next', '.nuxt',
  '.cache', '.venv', 'venv', 'env', '__pycache__', '.tox', 'target', 'vendor',
  'bin', 'obj', '.gradle', '.idea', 'coverage', '.pytest_cache', '.mypy_cache',
  'Pods', '.terraform', '.expo', 'tmp', 'temp', '.turbo', '.parcel-cache',
  '.svelte-kit', 'bower_components', '.pnpm-store', 'site-packages', '.yarn', '.dart_tool',
  '.build', 'DerivedData', 'SourcePackages', '_deps', 'vcpkg_installed',
]);

function workspaceParents(HOME) {
  const names = [
    'Desktop', 'Documents', 'source', 'source/repos', 'repos', 'Repos',
    'projects', 'Projects', 'dev', 'Dev', 'Developer', 'git', 'Git', 'code',
    'Code', 'workspace', 'Workspace', 'work', 'src', 'go/src', 'ghq',
    'OneDrive/Desktop', 'OneDrive/Documents',
  ];
  return names.map((n) => path.join(HOME, n)).filter(exists);
}

export function resolveRoots(roots, autoExpand, home) {
  const { HOME } = userDirs(home);
  const out = new Set();
  for (const r of roots || []) if (r) out.add(path.resolve(r));
  if (autoExpand) {
    out.add(HOME);
    for (const parent of workspaceParents(HOME)) {
      out.add(parent);
      try {
        for (const e of fs.readdirSync(parent, { withFileTypes: true })) {
          if (e.isDirectory() && !e.name.startsWith('.') && !IGNORE_DIRS.has(e.name)) {
            out.add(path.join(parent, e.name));
          }
        }
      } catch {

      }
    }
  }
  return [...out].slice(0, 500);
}

const RULE_NAMES = new Set([
  '.cursorrules', '.windsurfrules', '.clinerules', '.roorules', '.aider.conf.yml',
  '.aider.conf.yaml', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'copilot-instructions.md',
]);

const MANIFEST_NAMES = new Set([
  'package.json', 'requirements.txt', 'requirements-dev.txt', 'pyproject.toml',
  'Pipfile', 'environment.yml', 'environment.yaml',
]);

const RULE_DIRS = [
  { re: /[\\/]\.cursor[\\/]rules[\\/][^\\/]+\.(?:mdc|md)$/i, kind: 'cursor-rule' },
  { re: /[\\/]\.github[\\/]instructions[\\/][^\\/]+\.instructions\.md$/i, kind: 'copilot-instructions' },
  { re: /[\\/]\.github[\\/]prompts[\\/][^\\/]+\.prompt\.md$/i, kind: 'copilot-prompt' },
  { re: /[\\/]\.github[\\/]chatmodes[\\/][^\\/]+\.chatmode\.md$/i, kind: 'copilot-chatmode' },
  { re: /[\\/]\.github[\\/]agents[\\/][^\\/]+\.agent\.md$/i, kind: 'copilot-agent' },
  { re: /[\\/]\.windsurf[\\/]rules[\\/][^\\/]+\.md$/i, kind: 'windsurf-rule' },
  { re: /[\\/]\.windsurf[\\/]workflows[\\/][^\\/]+\.md$/i, kind: 'windsurf-workflow' },
  { re: /[\\/]\.kiro[\\/]steering[\\/][^\\/]+\.md$/i, kind: 'kiro-steering' },
  { re: /[\\/]\.clinerules[\\/][^\\/]+\.md$/i, kind: 'cline-rule' },
  { re: /[\\/]\.roo[\\/]rules(?:-[\w-]+)?[\\/][^\\/]+\.md$/i, kind: 'roo-rule' },
  { re: /[\\/]\.continue[\\/](?:rules|prompts)[\\/][^\\/]+\.(?:md|prompt)$/i, kind: 'continue-rule' },
  { re: /[\\/]\.amazonq[\\/]rules[\\/][^\\/]+\.md$/i, kind: 'amazonq-rule' },
  { re: /[\\/]\.trae[\\/]rules[\\/][^\\/]+\.md$/i, kind: 'trae-rule' },
  { re: /[\\/]\.qoder[\\/]rules[\\/][^\\/]+\.md$/i, kind: 'qoder-rule' },
  { re: /[\\/]\.junie[\\/]guidelines\.md$/i, kind: 'junie-guidelines' },
  { re: /[\\/]\.idx[\\/]airules\.md$/i, kind: 'firebase-airules' },
  { re: /[\\/]\.gemini[\\/]styleguide\.md$/i, kind: 'gemini-styleguide' },
];

const EXTRA_RULE_NAMES = new Set(['QWEN.md', 'CRUSH.md', 'AGENT.md', '.augment-guidelines', '.rules']);

const NAMED_RULE_KIND = {
  '.cursorrules': 'cursor-rule', '.windsurfrules': 'windsurf-rule', '.clinerules': 'cline-rule', '.roorules': 'roo-rule',
  '.aider.conf.yml': 'aider-config', '.aider.conf.yaml': 'aider-config', 'AGENTS.md': 'agents-md', 'AGENT.md': 'agents-md',
  'CLAUDE.md': 'claude-instructions', 'GEMINI.md': 'gemini-instructions', 'QWEN.md': 'qwen-instructions',
  'CRUSH.md': 'crush-instructions', 'copilot-instructions.md': 'copilot-instructions', '.augment-guidelines': 'augment-guidelines',
};

export function ruleKindOf(base, full) {
  if (NAMED_RULE_KIND[base]) return NAMED_RULE_KIND[base];
  if (RULE_NAMES.has(base)) return 'rules-file';
  if (EXTRA_RULE_NAMES.has(base)) return 'rules-file';
  if (/\.prompty$/i.test(base)) return 'prompty';
  if (/\.prompt\.ya?ml$/i.test(base)) return 'github-models-prompt';
  return RULE_DIRS.find((r) => r.re.test(full))?.kind ?? null;
}

const WORKFLOW_NAMES = new Set(['langgraph.json', 'OAI_CONFIG_LIST', 'OAI_CONFIG_LIST.json', 'flow.dag.yaml', 'flow.dag.yml', 'flow.flex.yaml', 'agents.yaml', 'agents.yml', 'crew.yaml', 'crew.yml', 'root_agent.yaml']);

const isComposeFile = (base) => /^(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/i.test(base);

const GATEWAY_NAMES = new Set(['litellm_config.yaml', 'litellm-config.yaml', 'litellm.yaml', 'litellm_config.yml', 'proxy_config.yaml', 'config.yaml', 'config.yml', 'kong.yaml', 'kong.yml']);

const isEnvFile = (base) =>
  /^\.env(\..+)?$/.test(base) && !/(example|sample|template|dist)/i.test(base);

const VECTOR_INDEX_BASENAMES = new Set([
  'chroma.sqlite3',
  'index.faiss', 'index.pkl',
  'docstore.json', 'default__vector_store.json',
  'chroma-embeddings.parquet', 'chroma-collections.parquet',
]);

const VECTOR_INDEX_EXTS = new Set(['faiss', 'lance', 'usearch']);

const isVectorIndex = (base) =>
  VECTOR_INDEX_BASENAMES.has(base.toLowerCase()) ||
  VECTOR_INDEX_EXTS.has((base.slice(base.lastIndexOf('.') + 1) || '').toLowerCase());

const MAX_SOURCE_FILES = 600;
const MAX_RULE_FILES = 400;
const MAX_SIDE_FILES = 300;
const EXPLICIT_DIRS = 20_000;
const SHARED_DIRS = 40_000;
const MAX_DEPTH = 6;

const HOME_SKIP = new Set([
  'Library', 'AppData', 'Applications', 'Music', 'Movies', 'Pictures', 'Videos', 'snap', 'go',
  '.npm', '.cargo', '.rustup', '.m2', '.nvm', '.pyenv', '.rbenv', '.conda', 'anaconda3', 'miniconda3',
  '.android', '.dotnet', '.nuget', '.Trash', '.local', '.vscode', '.vscode-server', '.cursor-server', '.docker',
  '.pub-cache', '.gem', '.bundle',
]);

const keyOf = (dir) => path.resolve(dir);

export function walkWorkspace(roots, opts = {}) {
  const found = { mcp: [], rules: [], manifests: [], polyglot: [], env: [], vector: [], source: [], models: [], workflows: [], compose: [], gateways: [], capped: [] };
  const seenDir = new Set();
  const explicit = new Set((opts.explicit ?? []).filter(Boolean).map(keyOf));
  const home = opts.home ? keyOf(opts.home) : null;
  const shared = { dirs: opts.sharedDirs ?? SHARED_DIRS };
  let sourceCapped = false;
  let rulesCapped = false;
  let polyglotCapped = false;

  const consider = (base, full, parentBase) => {
    if (base === '.mcp.json' || base === 'mcp.json') found.mcp.push({ file: full, parentBase });
    else if (base === 'settings.json' && (parentBase === '.gemini' || parentBase === '.zed'))
      found.mcp.push({ file: full, parentBase });
    else if (RULE_NAMES.has(base)) {
      if (base === 'copilot-instructions.md' && parentBase !== '.github') return;
      found.rules.push({ file: full, parentBase });
    } else if (ruleKindOf(base, full)) {
      if (found.rules.length < MAX_RULE_FILES) found.rules.push({ file: full, parentBase, ruleKind: ruleKindOf(base, full) });
      else rulesCapped = true;
    } else if (MANIFEST_NAMES.has(base)) found.manifests.push({ file: full, parentBase });
    else if (polyglotEcosystemOf(base)) {
      if (found.polyglot.length < MAX_SOURCE_FILES) found.polyglot.push({ file: full, parentBase });
      else polyglotCapped = true;
    }
    else if (WORKFLOW_NAMES.has(base)) {
      if (found.workflows.length < MAX_SIDE_FILES) found.workflows.push({ file: full, parentBase });
    } else if (isComposeFile(base)) {
      if (found.compose.length < MAX_SIDE_FILES) found.compose.push({ file: full, parentBase });
    } else if (GATEWAY_NAMES.has(base)) {
      if (found.gateways.length < MAX_SIDE_FILES) found.gateways.push({ file: full, parentBase });
    } else if (isWorkspaceModelFile(base)) {
      if (found.models.length < MAX_SIDE_FILES) found.models.push({ file: full, parentBase });
    }
    else if (isEnvFile(base)) found.env.push({ file: full, parentBase });
    else if (isVectorIndex(base)) found.vector.push({ file: full, parentBase });
    else if (isAiUsageScannable(base)) {
      if (found.source.length < MAX_SOURCE_FILES) found.source.push({ file: full, parentBase });
      else sourceCapped = true;
    }
  };

  const walkRoot = (root, budget) => {
    const atHome = home !== null && keyOf(root) === home;
    const queue = [{ dir: root, depth: 0 }];
    for (let next = 0; next < queue.length; next++) {
      if (budget.dirs <= 0) return false;
      const { dir, depth } = queue[next];
      let real;
      try {
        real = fs.realpathSync(dir);
      } catch {
        continue;
      }
      if (seenDir.has(real)) continue;
      seenDir.add(real);
      budget.dirs--;
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (depth < MAX_DEPTH && !IGNORE_DIRS.has(e.name) && !(atHome && depth === 0 && HOME_SKIP.has(e.name))) queue.push({ dir: full, depth: depth + 1 });
        } else if (e.isFile()) {
          consider(e.name, full, path.basename(dir));
        }
      }
    }
    return true;
  };

  const first = roots.filter((r) => explicit.has(keyOf(r)));
  const rest = roots.filter((r) => !explicit.has(keyOf(r)) && keyOf(r) !== home);
  const last = roots.filter((r) => !explicit.has(keyOf(r)) && keyOf(r) === home);
  for (const root of first) {
    if (!walkRoot(root, { dirs: opts.explicitDirs ?? EXPLICIT_DIRS })) found.capped.push({ reason: 'walk-budget', path: root });
  }
  const shareds = [...rest, ...last];
  for (let i = 0; i < shareds.length; i++) {
    if (walkRoot(shareds[i], shared)) continue;
    found.capped.push({ reason: 'walk-budget', path: shareds[i], ...(shareds.length - i > 1 ? { count: shareds.length - i } : {}) });
    break;
  }
  if (sourceCapped) found.capped.push({ reason: 'source-cap', path: null });
  if (rulesCapped) found.capped.push({ reason: 'rules-cap', path: null });
  if (polyglotCapped) found.capped.push({ reason: 'manifest-cap', path: null });
  return found;
}
