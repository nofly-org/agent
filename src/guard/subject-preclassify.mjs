import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_DIR } from '../core/config.mjs';
import { readRegularText } from '../core/safe-read.mjs';

// ── Commands ────────────────────────────────────────────────────────────────

const PKG_INSTALL = [
  /\b(?:npm|pnpm|cnpm)\s+(?:[-\w=]+\s+)*(?:i|install|add|ci|update|up|upgrade)\b/i,
  /\byarn\s+(?:[-\w=]+\s+)*(?:add|install|up|upgrade|dlx|global\s+add)\b|\byarn\s*$/i,
  /\bbun\s+(?:[-\w=]+\s+)*(?:i|install|add|x)\b|\bbunx\b/i,
  /\b(?:npx|pnpx)\s+\S/i,
  /\b(?:pnpm|npm)\s+(?:dlx|exec)\b/i,
  /\b(?:pip3?|pipx|uv\s+pip|(?:python3?|py)\s+-m\s+pip)\s+(?:[-\w=]+\s+)*(?:install|download)\b/i,
  /\buv\s+(?:add|sync|tool\s+install)\b|\buvx\s+\S/i,
  /\bpoetry\s+(?:add|install|update)\b|\bpipenv\s+(?:install|update)\b|\bconda\s+(?:install|create)\b|\bmamba\s+install\b/i,
  /\bgem\s+install\b|\bbundle(?:r)?\s+(?:install|add|update)\b/i,
  /\bcargo\s+(?:install|add)\b|\bgo\s+(?:install|get)\b/i,
  /\bcomposer\s+(?:require|install|update)\b|\bdotnet\s+(?:add\s+package|tool\s+install)\b|\bnuget\s+install\b|\binstall-package\b|\binstall-module\b/i,
  /\b(?:brew|apt|apt-get|yum|dnf|apk|choco|winget|scoop)\s+(?:[-\w=]+\s+)*(?:install|add)\b/i,
  /\bbrew\s+tap\s+[\w-]+\/[\w-]+/i,
  /\bdeno\s+(?:install|add)\b|\bjsr\s+add\b/i,
];
const IMAGE_CMD = /\b(?:docker|podman|nerdctl|finch)\s+(?:(?:--?\S+\s+)*)(?:pull|run|create|build|buildx|compose|stack|service\s+create)\b|\bdocker-compose\b|\bkubectl\s+(?:run|create|apply|set\s+image|debug)\b|\bkind\s+load\b|\bctr\s+(?:image\s+pull|run)\b/i;
const CONTAINER_CMD = /\b(?:docker|podman|nerdctl|finch)\s+(?:(?:--?\S+\s+)*)(?:run|create|compose|service\s+create)\b|\bdocker-compose\b|\bkubectl\s+(?:run|create|apply|debug)\b/i;
const IAC_CMD = /\b(?:terraform|tofu|terragrunt)\s+(?:init|get|apply|plan|import)\b|\bhelm\s+(?:install|upgrade|template|pull|dependency|repo\s+add)\b|\bansible-galaxy\s+(?:install|collection|role)\b|\bpulumi\s+(?:up|preview|package\s+add)\b|\bpre-commit\s+(?:install|autoupdate|run)\b/i;
const MODEL_CMD = /\bollama\s+(?:pull|run|create)\b|\b(?:huggingface-cli|hf)\s+download\b|\bsnapshot_download\b|\bfrom_pretrained\b|\blms?\s+(?:get|load)\b|\bllamafile\b/i;
const EXTENSION_CMD = /--install-extension\b|\bgh\s+extension\s+install\b|\bovsx\s+get\b/i;
const REMOTE_SCRIPT = /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[\s\S]{0,400}?\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|\b(?:iwr|irm|invoke-webrequest|invoke-restmethod)\b[\s\S]{0,400}?\|\s*(?:iex|invoke-expression)\b|\b(?:ba|z)?sh\s+<\(\s*(?:curl|wget)\b|\bsource\s+<\(\s*curl\b/i;
const MCP_CMD = /\bmcp\s+add\b|\bclaude\s+mcp\b|@modelcontextprotocol\b|\bmcp[-_]server\b|\bgemini\s+mcp\b|\bcodex\s+mcp\b/i;
const GH_ACTION_CMD = /\bgh\s+workflow\s+(?:run|enable)\b/i;


export function normalizeCommand(cmd) {
  const words = String(cmd ?? '').slice(0, 20_000).split(/(\s+)/);
  for (let k = 0; k < words.length; k++) {
    let w = words[k];
    if (!w || /^\s+$/.test(w)) continue;
    const bare = w.replace(/^["']|["']$/g, '');
    const cut = Math.max(bare.lastIndexOf('/'), bare.lastIndexOf('\\'));
    if (cut >= 0 && /\.(?:exe|cmd|bat)$/i.test(bare)) w = bare.slice(cut + 1);
    w = w.replace(/^([\w-]+)\.(?:exe|cmd|bat)$/i, '$1').replace(/^(pip|pipx|python|py|node|ruby|gem|php|go|dotnet|perl)\d+(?:\.\d+)*$/i, '$1');
    words[k] = w;
  }
  return words.join('');
}

/** The subject types a shell command could carry. */
export function commandSubjectTypes(cmd) {
  const c = normalizeCommand(cmd);
  const out = new Set();
  if (!c.trim()) return out;
  if (PKG_INSTALL.some((re) => re.test(c))) { out.add('package'); out.add('remote-script'); }
  if (IMAGE_CMD.test(c)) out.add('image');
  if (CONTAINER_CMD.test(c)) out.add('container');
  if (IAC_CMD.test(c)) out.add('iac-module');
  if (MODEL_CMD.test(c)) { out.add('model'); out.add('model-file'); }
  if (EXTENSION_CMD.test(c)) out.add('extension');
  if (REMOTE_SCRIPT.test(c)) out.add('remote-script');
  if (MCP_CMD.test(c)) out.add('mcp-server');
  if (GH_ACTION_CMD.test(c)) { out.add('gh-action'); out.add('ci-workflow'); }
  return out;
}

// ── Files a shell command writes ────────────────────────────────────────────

const unquote = (s) => String(s ?? '').replace(/^(["'])([\s\S]*)\1$/, '$2');
const TOKEN = String.raw`("[^"]+"|'[^']+'|[^\s;|&()<>]+)`;
const REDIRECT = new RegExp(String.raw`(?:^|[^<>&\d])>>?\s*` + TOKEN, 'g');
const TEE = new RegExp(String.raw`\btee\s+(?:-\S+\s+)*` + TOKEN, 'g');
const COPY_DEST = new RegExp(String.raw`\b(?:cp|mv|install|copy|move|copy-item|move-item)\s+(?:-\S+\s+)*(?:"[^"]+"|'[^']+'|[^\s;|&()<>]+)\s+(?:-\S+\s+)*` + TOKEN, 'gi');
const SED_INPLACE = new RegExp(String.raw`\bsed\s+(?:-\S+\s+)*-i\S*\s+(?:'[^']*'|"[^"]*"|\S+)\s+` + TOKEN, 'g');
const PS_WRITE = /\b(set-content|add-content|out-file|new-item|sc|ac)\s([^|;\n]*)/gi;

export function powershellWrite(verb, args) {
  const named = /-(?:path|filepath|literalpath)\s+("[^"]+"|'[^']+'|\S+)/i.exec(args);
  const positional = /^\s*("[^"]+"|'[^']+'|[^\s-]\S*)/.exec(args);
  const target = unquote((named ?? positional)?.[1] ?? '');
  if (!target) return null;
  if (/^new-item$/i.test(verb) && !/-value\b/i.test(args) && !/-itemtype\s+file/i.test(args)) return null;
  const value = /-value\s+(?:'([^']*)'|"([^"]*)")/i.exec(args);
  return { path: target, text: value ? value[1] ?? value[2] : null, append: /^(?:add-content|ac)$/i.test(verb) || /-append\b/i.test(args) };
}


export function shellWriteTargets(cmd) {
  const c = String(cmd ?? '').slice(0, 20_000);
  const out = [];
  const push = (p, text = null) => {
    const t = unquote(p);
    if (t && !t.startsWith('&') && !/^\/dev\//.test(t) && !/^\$null$/i.test(t)) out.push({ path: t, text });
  };
  const here = /<<-?\s*(['"]?)([A-Za-z_][\w-]*)\1[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*\2\b/.exec(c);
  const echo = /\b(?:echo|printf)\s+(?:-\S+\s+)*(?:'([^']*)'|"([^"]*)")\s*>/.exec(c);
  const inline = here ? here[3] : echo ? echo[1] ?? echo[2] : null;
  for (const m of c.matchAll(REDIRECT)) push(m[1], inline);
  for (const m of c.matchAll(TEE)) push(m[1], inline);
  for (const m of c.matchAll(COPY_DEST)) push(m[1]);
  for (const m of c.matchAll(SED_INPLACE)) push(m[1]);
  for (const m of c.matchAll(PS_WRITE)) {
    const w = powershellWrite(m[1], m[2]);
    if (w) push(w.path, w.text);
  }
  const seen = new Set();
  return out.filter((w) => (seen.has(w.path) ? false : (seen.add(w.path), true))).slice(0, 24);
}

// ── Files ───────────────────────────────────────────────────────────────────

const NOT_ENV = /(?:^|[/.])env\.(?:example|sample|template|dist|defaults?|tmpl|tpl)$|\.(?:example|sample|template)\.env$|(?:^|[/.])env\.(?:[\w-]+\.)?(?:[cm]?[jt]sx?|py|go|rb|java|kt|rs|php|cs|swift|scala|sh|bash|ps1|json|ya?ml|toml|mdx?|html?|lock)$/i;
const BINARY_FILE = /\.(?:vsix|pfx|p12|pkcs12|keystore|jks|jceks|bks|kdbx|keychain)$/i;
const MAX_PATH = 4096;
const AGENT_HOME = '(?:claude|opencode|gemini|codex|cursor|github|qwen|kiro|windsurf|roo|amazonq)';

const PATH_TYPES = [
  { re: /(?:^|\/)(?:package\.json|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|(?:[\w.-]{0,80}[-_.])?(?:requirements|constraints)(?:[-_.][\w.-]{0,80})?\.(?:txt|in)|requirements\/[^/]+\.(?:txt|in)|pyproject\.toml|pipfile(?:\.lock)?|(?:poetry|uv|pdm)\.lock|setup\.(?:py|cfg)|environment\.ya?ml|go\.(?:mod|sum)|cargo\.(?:toml|lock)|gemfile(?:\.lock)?|pubspec\.(?:ya?ml|lock)|composer\.(?:json|lock)|[\w.-]+\.(?:cs|fs|vb)proj|directory\.packages\.props|packages\.config|pom\.xml|build\.gradle(?:\.kts)?|deno\.jsonc?)$/i, types: ['package', 'remote-script'] },
  { re: /(?:^|\/)(?:dockerfile|containerfile)(?:[.-][\w.-]+)?$|(?:^|\/)[\w.-]+\.(?:dockerfile|containerfile)$/i, types: ['image', 'container', 'remote-script', 'package'] },
  { re: /(?:^|\/)(?:docker-)?compose(?:[.-][\w.-]+)?\.ya?ml$/i, types: ['image', 'container'] },
  { re: /(?:^|\/)\.(?:github|gitea|forgejo)\/workflows\/[^/]+\.ya?ml$|(?:^|\/)action\.ya?ml$|(?:^|\/)(?:\.gitlab-ci|azure-pipelines[\w.-]*|bitbucket-pipelines|\.circleci\/config)\.ya?ml$|\.ya?ml$(?<=(?:^|\/)\.(?:gitlab-ci|gitlab\/ci|azure-pipelines|buildkite)\/.+)|(?:^|\/)jenkinsfile(?:\.[\w-]+)?$/i, types: ['ci-workflow', 'gh-action', 'remote-script', 'image', 'container'] },
  { re: /(?:^|\/)\.devcontainer(?:\/[^/]+)?\/devcontainer\.json$|(?:^|\/)\.devcontainer\.json$|(?:^|\/)\.gitpod\.ya?ml$/i, types: ['dev-environment', 'image', 'container', 'extension'] },
  { re: /\.tf(?:\.json)?$|(?:^|\/)chart\.ya?ml$|(?:^|\/)values(?:[.-][\w-]+)?\.ya?ml$|(?:^|\/)\.pre-commit-config\.ya?ml$|(?:^|\/)requirements\.ya?ml$/i, types: ['iac-module', 'image', 'container'] },
  { re: /(?:^|\/)(?:k8s|kubernetes|manifests?|deploy(?:ment)?s?|helm|charts?|kustomize|argocd|ansible|playbooks?|roles)\/.+\.ya?ml$/i, types: ['image', 'container', 'iac-module'] },
  { re: /(?:^|\/)(?:\.?mcp|mcp_config|mcp_settings|cline_mcp_settings|claude_desktop_config|\.claude|opencode)\.jsonc?$|(?:^|\/)(?:\.continue|goose|goose\/config)\/config\.(?:json|ya?ml)$|(?:^|\/)\.continue\/mcpServers\/[^/]+$|(?:^|\/)\.codex\/config\.toml$/i, types: ['mcp-server', 'agent-config'] },
  { re: /(?:^|\/)(?:\.claude\/settings(?:\.local)?|managed-settings|(?:\.gemini|\.qwen|gemini-cli|geminicli|\.vscode|\.?zed|amp|user)\/(?:settings|system-defaults)|\.cursor\/cli(?:-config)?)\.json$|(?:^|\/)\.aider\.conf\.ya?ml$/i, types: ['agent-config', 'agent-hook', 'mcp-server'] },
  { re: /(?:^|\/)(?:hooks|\.cursor|\.windsurf|\.codex)\/hooks\.json$|(?:^|\/)\.github\/hooks\/[^/]+\.json$|(?:^|\/)(?:external_)?plugins\/(?:[^/]+\/){1,6}hooks\.json$|(?:^|\/)(?:\.(?:claude|codex)-plugin\/plugin|gemini-extension)\.json$/i, types: ['agent-hook', 'agent-definition', 'mcp-server'] },
  { re: new RegExp(`(?:^|/)SKILL\\.md$|(?:^|/)\\.${AGENT_HOME}/(?:agents?|commands?|chatmodes|prompts|rules)/(?:[^/]+/){0,4}[^/]+\\.(?:mdc?|toml)$|(?:^|/)\\.clinerules/[^/]+\\.md$|(?:^|/)(?:external_)?plugins/(?:[^/]+/){1,6}(?:agents|commands)/(?:[^/]+/){0,4}[^/]+\\.md$`, 'i'), types: ['agent-definition'] },
  { re: /(?:^|\/)(?:\.well-known\/agent(?:-card)?|agent[-_]card)\.json$/i, types: ['agent-card'] },
  { re: /(?:^|\/)(?:[\w.-]*\.)?env(?:\.[\w.-]+)?$|(?:^|\/)\.envrc$|(?:^|\/)[._]netrc$|(?:^|\/)\.(?:npmrc|yarnrc\.yml|pypirc|pgpass|git-credentials|htpasswd|dockercfg|vault-token|s3cfg|boto|my\.cnf|pgservice\.conf|terraformrc)$|(?:^|\/)(?:\.docker\/config\.json|\.kube\/config|(?:[\w.-]+\.)?kubeconfig(?:\.ya?ml)?|\.aws\/config|(?:\.cargo\/)?credentials(?:\.toml)?|credentials\.tfrc\.json|\.composer\/auth\.json|gh\/hosts\.yml|\.nofly\/config\.json)$|\.(?:pem|key|p8|ppk|asc|ovpn|pfx|p12|pkcs12|keystore|jks|jceks|bks|kdbx|keychain|tfstate|tfstate\.backup|tfvars|tfvars\.json)$|(?:^|\/)id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?$|(?:^|\/)\.ssh\/[^/]+$/i, not: NOT_ENV, types: ['secret-file'] },
  { re: /\.(?:safetensors|gguf|ggml|pt|pt2|pth|ckpt|mar|nemo|onnx|h5|hdf5|keras|joblib|mlmodel|tflite|npy|npz|pb|pdparams|pdopt|bin)$|\.(?:pkl|pickle|pklz|dill|sav)(?:\.(?:gz|bz2|xz))?$/i, types: ['model-file'], binary: true },
  { re: /(?:^|\/)\.vscode\/extensions\.json$|\.vsix$/i, types: ['extension'] },
  { re: /\.ya?ml$/i, types: ['image', 'container', 'iac-module', 'ci-workflow', 'gh-action'], sniff: /^[^\S\n]*(?:services:|apiVersion:|kind:|containers:|jobs:|steps:|runs-on:|stages:|tasks:|roles:|repos:|dependencies:|(?:-[^\S\n]*)?(?:image|uses|hosts):)|^on:/m },
  { re: /\.json$/i, types: ['image', 'container'], sniff: /"apiVersion"\s*:/ },
  { re: /\.(?:jsonc?|toml)$/i, types: ['mcp-server', 'agent-config'], sniff: /"(?:mcpServers|context_servers|mcp_servers|servers|securitySchemes|alwaysAllowExecute|modelContextProtocolServers)"\s*:|^[ \t]*\[mcp_servers\./m },
  { re: /(?:^|\/)manifest\.json$/i, types: ['extension', 'mcp-server'], sniff: /"(?:manifest_version|dxt_version)"\s*:/ },
  { re: /\.(?:py|ipynb|[mc]?[jt]sx?)$/i, types: ['model'], sniff: /\b(?:from_pretrained|SentenceTransformer|torch\.(?:hub|load)|trust_remote_code|hf_hub_download|snapshot_download|load_dataset|load_model)\b|\bpipeline\s*\(/ },
  { re: /\.(?:sh|bash|zsh|ps1)$/i, types: ['remote-script'], sniff: /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b/i },
];

const norm = (p) => String(p ?? '').slice(-MAX_PATH).replace(/\\/g, '/');
export function pathSubjectTypes(p, text = null) {
  const out = new Set();
  const n = norm(p);
  if (!n) return out;
  let decided = false;
  for (const row of PATH_TYPES) {
    if (!row.re.test(n) || row.not?.test(n)) continue;
    if (row.sniff) {
      if (decided || !(typeof text === 'string' && row.sniff.test(text.slice(0, 256 * 1024)))) continue;
    } else {
      if (decided) continue;
      decided = true;
    }
    for (const t of row.types) out.add(t);
  }
  return out;
}

export function subjectBearingPath(p) {
  const n = norm(p);
  if (!n) return false;
  if (/\.ya?ml$/i.test(n)) return true;
  return !binaryFile(n) && PATH_TYPES.some((row) => !row.sniff && row.re.test(n) && !row.not?.test(n));
}

export function binaryFile(p) {
  const n = norm(p);
  return BINARY_FILE.test(n) || PATH_TYPES.some((row) => row.binary && row.re.test(n));
}

// ── The call ────────────────────────────────────────────────────────────────

export function preclassifySubjects({ command, writes = [] }) {
  const out = commandSubjectTypes(command);
  for (const w of writes) for (const t of pathSubjectTypes(w.path, w.text)) out.add(t);
  return out;
}


export function subjectEscalation(candidates, orgTypes) {
  if (!candidates || !candidates.size) return false;
  if (!Array.isArray(orgTypes)) return true;
  return orgTypes.some((t) => candidates.has(t));
}

export const SERVER_SCREENED_TYPES = Object.freeze(['package', 'image', 'iac-module', 'extension', 'model']);

export function serverScreened(candidates) {
  return !!candidates && SERVER_SCREENED_TYPES.some((t) => candidates.has(t));
}

// ── The org's type set, learned from the server's answers ───────────────────

export const SUBJECT_TYPES_FILE = path.join(CONFIG_DIR, 'guard-subject-types.json');
export function subjectTypesTtlMs(types = null) {
  const n = Number(process.env.NOFLY_GUARD_SUBJECT_TTL_MS);
  if (process.env.NOFLY_GUARD_SUBJECT_TTL_MS && Number.isFinite(n) && n >= 0 && n <= 86_400_000) return n;
  return Array.isArray(types) && types.length === 0 ? 60_000 : 10 * 60_000;
}

export function readSubjectTypes({ file = SUBJECT_TYPES_FILE, url = null, now = Date.now() } = {}) {
  try {
    const row = JSON.parse(readRegularText(file));
    if (!row || !Array.isArray(row.types) || typeof row.at !== 'number') return null;
    if (url && row.url && row.url !== url) return null;
    if (now - row.at > subjectTypesTtlMs(row.types) || row.at > now + 60_000) return null;
    return row.types.filter((t) => typeof t === 'string');
  } catch {
    return null;
  }
}

export function rememberSubjectTypes(types, { file = SUBJECT_TYPES_FILE, url = null, now = Date.now() } = {}) {
  try {
    if (!Array.isArray(types)) {
      fs.rmSync(file, { force: true });
      return;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ at: now, url, types: types.filter((t) => typeof t === 'string').slice(0, 64) }), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch {
  }
}
