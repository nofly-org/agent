import fs from 'node:fs';
import path from 'node:path';
import { listProcesses } from './coding-agents.mjs';
import { firstExisting } from './fs-read.mjs';
import { ollamaVersionMeta } from './installed-versions.mjs';
import { userDirs } from './platform.mjs';
import { collectListenContext, runtimeListen } from './runtime-listen.mjs';

export function discoverLocalRuntimes(opts = {}) {
  const { HOME, APPDATA, LOCALAPPDATA, own } = userDirs(opts.home);
  const runtimes = [
    { vendor: 'ollama', name: 'Ollama', dirs: [path.join(HOME, '.ollama'), path.join(LOCALAPPDATA, 'Ollama')], modelsDir: path.join(HOME, '.ollama', 'models', 'manifests'), proc: ['ollama'] },
    { vendor: 'lmstudio', name: 'LM Studio', dirs: [path.join(HOME, '.lmstudio'), path.join(HOME, '.cache', 'lm-studio'), path.join(LOCALAPPDATA, 'LM Studio')], proc: ['lm studio', 'lmstudio', 'lms'] },
    { vendor: 'jan', name: 'Jan', dirs: [path.join(HOME, 'jan'), path.join(HOME, '.jan'), path.join(APPDATA, 'Jan')], proc: ['jan'] },
    { vendor: 'gpt4all', name: 'GPT4All', dirs: [path.join(HOME, '.cache', 'gpt4all'), path.join(HOME, 'Library', 'Application Support', 'nomic.ai', 'GPT4All'), path.join(LOCALAPPDATA, 'nomic.ai', 'GPT4All')], proc: ['gpt4all'] },
    { vendor: 'huggingface', name: 'Hugging Face cache', dirs: [path.join(HOME, '.cache', 'huggingface'), ...(own && process.env.HF_HOME && path.isAbsolute(process.env.HF_HOME) ? [path.join(process.env.HF_HOME, 'hub')] : [])], proc: [] },
    { vendor: 'localai', name: 'LocalAI', dirs: [path.join(HOME, '.localai')], proc: ['local-ai', 'localai'] },
    { vendor: 'textgen', name: 'Text Generation WebUI', dirs: [path.join(HOME, 'text-generation-webui')], proc: ['text-generation-webui', 'oobabooga'] },
    { vendor: 'huggingface-tgi', name: 'Text Generation Inference', dirs: [], proc: ['text-generation-launcher', 'text-generation-router'], procExact: ['text-generation'] },
    { vendor: 'llama-cpp', name: 'llama.cpp Server', dirs: [], proc: ['llama-server'] },
    { vendor: 'tabbyapi', name: 'TabbyAPI', dirs: [path.join(HOME, 'tabbyAPI')], proc: [] },
    { vendor: 'exo', name: 'exo', dirs: [], proc: [], procExact: ['exo'] },
    { vendor: 'nvidia-triton', name: 'NVIDIA Triton Inference Server', dirs: [], proc: ['tritonserver'] },
    { vendor: 'whisper-cpp', name: 'whisper.cpp Server', dirs: [], proc: ['whisper-server'] },
    { vendor: 'swarmui', name: 'SwarmUI', dirs: [path.join(HOME, 'SwarmUI')], proc: [] },
    { vendor: 'sd-forge', name: 'Stable Diffusion WebUI Forge', dirs: [path.join(HOME, 'stable-diffusion-webui-forge')], proc: [] },
    { vendor: 'kohya-ss', name: 'Kohya SS (LoRA Training)', dirs: [path.join(HOME, 'kohya_ss')], proc: [] },
    { vendor: 'vllm', name: 'vLLM', dirs: [], proc: ['vllm'] },
    { vendor: 'comfyui', name: 'ComfyUI', dirs: [path.join(HOME, 'ComfyUI'), path.join(HOME, 'Documents', 'ComfyUI'), path.join(APPDATA, 'ComfyUI')], proc: ['comfyui'] },
    { vendor: 'langflow', name: 'Langflow', dirs: [], proc: ['langflow'], role: 'agent-platform' },
    { vendor: 'flowise', name: 'Flowise', dirs: [path.join(HOME, '.flowise')], proc: ['flowise'], role: 'agent-platform' },
    { vendor: 'n8n', name: 'n8n', dirs: [path.join(HOME, '.n8n')], proc: ['n8n'], role: 'agent-platform' },
    { vendor: 'ruflo', name: 'Ruflo', dirs: [], proc: ['ruflo'], role: 'agent-platform' },
  ];
  const procs = opts.processes ?? (own ? listProcesses() : []);
  const assets = [];
  let listenCtx;
  for (const r of runtimes) {
    const at = firstExisting(r.dirs);
    const running = r.proc.some((tok) => procs.some((p) => p.includes(tok))) || (r.procExact ?? []).some((tok) => procs.includes(tok));
    if (!at && !running) continue;
    const meta = { category: 'local-runtime', detectedAt: at || null, running, ...(r.role ? { role: r.role } : {}) };
    if (running) {
      if (listenCtx === undefined) listenCtx = opts.listen ?? (own ? collectListenContext() : null);
      if (listenCtx) meta.listen = runtimeListen(r, listenCtx);
    }
    if (r.vendor === 'ollama') Object.assign(meta, ollamaVersionMeta(opts.home));
    if (r.vendor === 'ollama' && r.modelsDir) meta.models = ollamaModels(r.modelsDir);
    assets.push({ type: 'AI_TOOL', name: r.name, identifier: at || `proc:${r.vendor}`, vendor: r.vendor, metadata: meta });
  }
  return assets;
}

function ollamaModels(manifestsDir) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 5 || out.length > 100) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else if (e.isFile()) {

        const rel = path.relative(manifestsDir, full).split(path.sep);
        if (rel.length >= 2) out.push(`${rel.slice(1, -1).join('/')}:${rel[rel.length - 1]}`);
      }
    }
  };
  walk(manifestsDir, 0);
  return out.slice(0, 100);
}
