import fs from 'node:fs';
import path from 'node:path';
import { cleanVersion, npmGlobalRoots, parsePackageVersion } from './installed-versions.mjs';
import { PLAT, userDirs } from './platform.mjs';

export const AI_CLIS = [
  { vendor: 'llm', name: 'LLM CLI', pip: 'llm', brew: 'llm' },
  { vendor: 'aichat', name: 'AIChat', cargo: 'aichat', brew: 'aichat' },
  { vendor: 'shell-gpt', name: 'ShellGPT', pip: 'shell-gpt' },
  { vendor: 'fabric', name: 'Fabric', brew: 'fabric-ai', go: 'fabric' },
  { vendor: 'mods', name: 'Mods', brew: 'mods' },
  { vendor: 'tgpt', name: 'tgpt', brew: 'tgpt', go: 'tgpt', note: 'unofficial-providers' },
  { vendor: 'open-interpreter', name: 'Open Interpreter', pip: 'open-interpreter' },
  { vendor: 'gptme', name: 'gptme', pip: 'gptme' },
  { vendor: 'gpt-engineer', name: 'GPT Engineer', pip: 'gpt-engineer' },
  { vendor: 'mentat', name: 'Mentat', pip: 'mentat' },
  { vendor: 'chatblade', name: 'Chatblade', pip: 'chatblade' },
  { vendor: 'elia', name: 'Elia', pip: 'elia-chat' },
  { vendor: 'oterm', name: 'oterm', pip: 'oterm' },
  { vendor: 'promptfoo', name: 'promptfoo', npm: 'promptfoo', brew: 'promptfoo', role: 'evaluation' },
  { vendor: 'task-master', name: 'Task Master AI', npm: 'task-master-ai' },
  { vendor: 'opencommit', name: 'OpenCommit', npm: 'opencommit' },
  { vendor: 'aicommits', name: 'AI Commits', npm: 'aicommits' },
  { vendor: 'ai-shell', name: 'AI Shell', npm: '@builder.io/ai-shell' },
  { vendor: 'repomix', name: 'Repomix', npm: 'repomix', brew: 'repomix', role: 'context-packer' },
  { vendor: 'mcp-inspector', name: 'MCP Inspector', npm: '@modelcontextprotocol/inspector', role: 'mcp-tooling' },
  { vendor: 'mcp-remote', name: 'mcp-remote', npm: 'mcp-remote', role: 'mcp-tooling' },
  { vendor: 'toolhive', name: 'ToolHive', brew: 'thv', role: 'mcp-tooling' },
  { vendor: 'claude-code-router', name: 'Claude Code Router', npm: '@musistudio/claude-code-router', role: 'ai-gateway' },
  { vendor: 'litellm', name: 'LiteLLM', pip: 'litellm', role: 'ai-gateway' },
  { vendor: 'huggingface', name: 'Hugging Face CLI', pip: 'huggingface-hub', brew: 'huggingface-cli', role: 'model-hub' },
  { vendor: 'vllm', name: 'vLLM', pip: 'vllm', role: 'local-runtime' },
  { vendor: 'mlx-lm', name: 'MLX LM', pip: 'mlx-lm', role: 'local-runtime' },
  { vendor: 'llama-cpp', name: 'llama.cpp', brew: 'llama.cpp', role: 'local-runtime' },
  { vendor: 'ramalama', name: 'RamaLama', pip: 'ramalama', brew: 'ramalama', role: 'local-runtime' },
  { vendor: 'whisper-cpp', name: 'whisper.cpp', brew: 'whisper-cpp', role: 'speech' },
  { vendor: 'openai-whisper', name: 'OpenAI Whisper', pip: 'openai-whisper', role: 'speech' },
  { vendor: 'gh-copilot', name: 'GitHub Copilot In The CLI', gh: 'gh-copilot' },
  { vendor: 'gh-models', name: 'GitHub Models CLI', gh: 'gh-models' },
  { vendor: 'amazonq', name: 'Amazon Q Developer CLI', cask: 'amazon-q' },
  { vendor: 'claude-squad', name: 'Claude Squad', brew: 'claude-squad', role: 'agent-orchestrator' },
  { vendor: 'openhands', name: 'OpenHands', pip: 'openhands-ai' },
  { vendor: 'swe-agent', name: 'SWE-agent', pip: 'sweagent' },
  { vendor: 'cline', name: 'Cline CLI', npm: 'cline' },
  { vendor: 'continue', name: 'Continue CLI', npm: '@continuedev/cli' },
  { vendor: 'kilo', name: 'Kilo Code CLI', npm: '@kilocode/cli' },
  { vendor: 'jules', name: 'Jules Tools', npm: '@google/jules' },
  { vendor: 'qodo', name: 'Qodo Command', npm: '@qodo/command' },
  { vendor: 'iflow', name: 'iFlow CLI', npm: '@iflow-ai/iflow-cli' },
  { vendor: 'mistral', name: 'Mistral Vibe', pip: 'mistral-vibe' },
  { vendor: 'crewai', name: 'CrewAI CLI', pip: 'crewai', role: 'agent-framework' },
  { vendor: 'langgraph', name: 'LangGraph CLI', pip: 'langgraph-cli', role: 'agent-framework' },
  { vendor: 'smithery', name: 'Smithery CLI', npm: '@smithery/cli', role: 'mcp-tooling' },
  { vendor: 'fastmcp', name: 'FastMCP CLI', pip: 'fastmcp', role: 'mcp-tooling' },
  { vendor: 'mcp-proxy', name: 'mcp-proxy', pip: 'mcp-proxy', role: 'mcp-tooling' },
  { vendor: 'modal', name: 'Modal CLI', pip: 'modal', role: 'ai-compute' },
  { vendor: 'garak', name: 'garak', pip: 'garak', role: 'evaluation' },
  { vendor: 'pyrit', name: 'PyRIT', pip: 'pyrit', role: 'evaluation' },
  { vendor: 'deepeval', name: 'DeepEval', pip: 'deepeval', role: 'evaluation' },
  { vendor: 'inspect-ai', name: 'Inspect', pip: 'inspect-ai', role: 'evaluation' },
  { vendor: 'lm-eval', name: 'LM Evaluation Harness', pip: 'lm-eval', role: 'evaluation' },
  { vendor: 'whisperx', name: 'WhisperX', pip: 'whisperx', role: 'speech' },
  { vendor: 'piper-tts', name: 'Piper TTS', pip: 'piper-tts', role: 'speech' },
  { vendor: 'autogen-studio', name: 'AutoGen Studio', pip: 'autogenstudio', role: 'agent-platform' },
  { vendor: 'openllm', name: 'OpenLLM', pip: 'openllm', role: 'local-runtime' },
  { vendor: 'nexa', name: 'Nexa SDK', pip: 'nexaai', role: 'local-runtime' },
  { vendor: 'foundry-local', name: 'Foundry Local', brew: 'foundrylocal', role: 'local-runtime' },
  { vendor: 'mcpm', name: 'MCPM', pip: 'mcpm', brew: 'mcpm', role: 'mcp-tooling' },
  { vendor: 'mcp-get', name: 'mcp-get', npm: '@michaellatman/mcp-get', role: 'mcp-tooling' },
  { vendor: 'mcphub', name: 'MCPHub', npm: '@samanhappy/mcphub', role: 'mcp-tooling' },
  { vendor: 'coderabbit', name: 'CodeRabbit CLI', npm: 'coderabbit', role: 'code-review' },
  { vendor: 'sourcery', name: 'Sourcery', pip: 'sourcery', role: 'code-review' },
  { vendor: 'codebuff', name: 'Codebuff', npm: 'codebuff' },
  { vendor: 'codebuff', name: 'Freebuff', npm: 'freebuff' },
];

export const INSTALL_SOURCE_LABEL = {
  npm: 'npm (global)',
  pipx: 'pipx',
  uv: 'uv tool',
  brew: 'Homebrew',
  cask: 'Homebrew Cask',
  cargo: 'Cargo',
  go: 'Go',
  gh: 'GitHub CLI Extension',
};

function defaultIo() {
  return {
    platform: PLAT,
    exists: (p) => {
      try {
        return fs.existsSync(p);
      } catch {
        return false;
      }
    },
    readFile: (file, max) => {
      const st = fs.statSync(file);
      if (!st.isFile() || st.size > max) return null;
      return fs.readFileSync(file, 'utf8');
    },
    readdir: (dir) => fs.readdirSync(dir),
  };
}

const MAX_MANIFEST = 512 * 1024;

const attempt = (fn) => {
  try {
    return fn();
  } catch {
    return null;
  }
};

export const pyNorm = (name) => String(name).toLowerCase().replace(/[-_.]+/g, '-');

function newestVersion(names) {
  const versions = names.map(cleanVersion).filter(Boolean);
  if (!versions.length) return null;
  return versions.sort((a, b) => {
    const pa = a.split(/[.+-]/).map((x) => Number.parseInt(x, 10) || 0);
    const pb = b.split(/[.+-]/).map((x) => Number.parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pb[i] ?? 0) - (pa[i] ?? 0);
    return 0;
  })[0];
}

export function cliRoots(home, io = defaultIo()) {
  const { HOME, APPDATA, LOCALAPPDATA } = userDirs(home);
  const win = io.platform === 'win32';
  return {
    npm: npmGlobalRoots(home, io),
    pipx: win ? [path.join(HOME, 'pipx', 'venvs'), path.join(LOCALAPPDATA, 'pipx', 'pipx', 'venvs')] : [path.join(HOME, '.local', 'pipx', 'venvs'), path.join(HOME, '.local', 'share', 'pipx', 'venvs')],
    uv: win ? [path.join(APPDATA, 'uv', 'data', 'tools'), path.join(APPDATA, 'uv', 'tools')] : [path.join(HOME, '.local', 'share', 'uv', 'tools')],
    brew: win ? [] : ['/opt/homebrew/Cellar', '/usr/local/Cellar', '/home/linuxbrew/.linuxbrew/Cellar', path.join(HOME, '.linuxbrew', 'Cellar')],
    cask: io.platform === 'darwin' ? ['/opt/homebrew/Caskroom', '/usr/local/Caskroom'] : [],
    cargo: [path.join(HOME, '.cargo', '.crates2.json')],
    go: [path.join(HOME, 'go', 'bin')],
    gh: win ? [path.join(LOCALAPPDATA, 'GitHub CLI', 'extensions')] : [path.join(HOME, '.local', 'share', 'gh', 'extensions')],
  };
}

function npmHit(pkg, roots, io) {
  for (const root of roots) {
    const file = path.join(root, ...pkg.split('/'), 'package.json');
    const text = attempt(() => io.readFile(file, MAX_MANIFEST));
    if (text == null) continue;
    const version = parsePackageVersion(text, pkg);
    return { source: 'npm', path: path.dirname(file), version, package: { ecosystem: 'npm', name: pkg } };
  }
  return null;
}

function sitePackagesVersion(venv, pkg, io) {
  const norm = pyNorm(pkg).replace(/-/g, '_');
  const dirs = [];
  for (const lib of ['lib', 'Lib']) {
    const base = path.join(venv, lib);
    const entries = attempt(() => io.readdir(base)) ?? [];
    if (entries.includes('site-packages')) dirs.push(path.join(base, 'site-packages'));
    for (const e of entries.filter((d) => /^python\d/.test(d)).slice(0, 4)) dirs.push(path.join(base, e, 'site-packages'));
  }
  for (const d of dirs) {
    const hit = (attempt(() => io.readdir(d)) ?? []).find((e) => e.toLowerCase().startsWith(`${norm.toLowerCase()}-`) && e.endsWith('.dist-info'));
    if (hit) return cleanVersion(hit.slice(norm.length + 1, -'.dist-info'.length));
  }
  return null;
}

function pipxHit(pkg, roots, io) {
  for (const root of roots) {
    const venv = path.join(root, pyNorm(pkg));
    if (!io.exists(venv)) continue;
    const meta = attempt(() => JSON.parse(io.readFile(path.join(venv, 'pipx_metadata.json'), MAX_MANIFEST)));
    const version = cleanVersion(meta?.main_package?.package_version) ?? sitePackagesVersion(venv, pkg, io);
    return { source: 'pipx', path: venv, version, package: { ecosystem: 'pypi', name: pkg } };
  }
  return null;
}

function uvHit(pkg, roots, io) {
  for (const root of roots) {
    const venv = path.join(root, pyNorm(pkg));
    if (!io.exists(venv)) continue;
    return { source: 'uv', path: venv, version: sitePackagesVersion(venv, pkg, io), package: { ecosystem: 'pypi', name: pkg } };
  }
  return null;
}

function cellarHit(source, name, roots, io) {
  for (const root of roots) {
    const dir = path.join(root, name);
    const versions = attempt(() => io.readdir(dir));
    if (!versions?.length) continue;
    return { source, path: dir, version: newestVersion(versions.map((v) => v.replace(/_\d+$/, ''))) };
  }
  return null;
}

function cargoHit(crate, files, io) {
  for (const file of files) {
    const doc = attempt(() => JSON.parse(io.readFile(file, 4 * MAX_MANIFEST)));
    const keys = Object.keys(doc?.installs ?? {});
    const hit = keys.find((k) => k.split(' ')[0] === crate);
    if (hit) return { source: 'cargo', path: file, version: cleanVersion(hit.split(' ')[1]), package: { ecosystem: 'crates.io', name: crate } };
  }
  return null;
}

function goHit(bin, roots, io) {
  for (const root of roots) {
    for (const name of io.platform === 'win32' ? [`${bin}.exe`] : [bin]) {
      const file = path.join(root, name);
      if (io.exists(file)) return { source: 'go', path: file, version: null };
    }
  }
  return null;
}

function ghHit(ext, roots, io) {
  for (const root of roots) {
    const dir = path.join(root, ext);
    if (!io.exists(dir)) continue;
    const manifest = attempt(() => io.readFile(path.join(dir, 'manifest.yml'), MAX_MANIFEST));
    const tag = manifest ? /^\s*tag:\s*["']?([^"'\s]+)/m.exec(manifest)?.[1] : null;
    return { source: 'gh', path: dir, version: cleanVersion(tag ?? '') };
  }
  return null;
}

export function findCli(cli, roots, io = defaultIo()) {
  const hits = [
    cli.npm ? npmHit(cli.npm, roots.npm, io) : null,
    cli.pip ? pipxHit(cli.pip, roots.pipx, io) : null,
    cli.pip ? uvHit(cli.pip, roots.uv, io) : null,
    cli.brew ? cellarHit('brew', cli.brew, roots.brew, io) : null,
    cli.cask ? cellarHit('cask', cli.cask, roots.cask, io) : null,
    cli.cargo ? cargoHit(cli.cargo, roots.cargo, io) : null,
    cli.go ? goHit(cli.go, roots.go, io) : null,
    cli.gh ? ghHit(cli.gh, roots.gh, io) : null,
  ].filter(Boolean);
  return hits;
}

export function discoverAiClis(opts = {}) {
  const io = opts.io ?? defaultIo();
  const roots = opts.roots ?? cliRoots(opts.home, io);
  const out = [];
  for (const cli of opts.catalogue ?? AI_CLIS) {
    const hits = findCli(cli, roots, io);
    if (!hits.length) continue;
    const first = hits[0];
    const versions = [...new Set(hits.map((h) => h.version).filter(Boolean))];
    out.push({
      type: 'AI_TOOL',
      name: cli.name,
      identifier: `ai-cli:${cli.vendor}`,
      vendor: cli.vendor,
      metadata: {
        category: 'ai-cli',
        categoryLabel: 'AI Command-Line Tool',
        ...(cli.role ? { role: cli.role } : {}),
        ...(cli.note ? { note: cli.note } : {}),
        detectedAt: first.path,
        installSources: [...new Set(hits.map((h) => INSTALL_SOURCE_LABEL[h.source] ?? h.source))],
        installPaths: hits.map((h) => h.path).slice(0, 6),
        ...(first.package ? { package: first.package } : {}),
        ...(versions.length === 1 ? { version: versions[0] } : versions.length > 1 ? { installedVersions: versions.slice(0, 6) } : {}),
      },
    });
  }
  return out;
}
