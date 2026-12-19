import fs from 'node:fs';
import path from 'node:path';
import { classifyAiExtension } from './browser-extensions.mjs';
import { hostOnly, isInlineSecret } from './ai-workflows.mjs';
import { PLAT, userDirs } from './platform.mjs';

const MAX_VAULTS = 20;
const MAX_PLUGINS = 200;
const MAX_JSON = 512 * 1024;

const KNOWN_AI_PLUGINS = {
  copilot: 'Copilot',
  'smart-connections': 'Smart Connections',
  'obsidian-textgenerator-plugin': 'Text Generator',
  'smart-composer': 'Smart Composer',
  'obsidian-local-gpt': 'Local GPT',
  'chatgpt-md': 'ChatGPT MD',
  'ai-assistant': 'AI Assistant',
  'bmo-chatbot': 'BMO Chatbot',
  ollama: 'Ollama',
  'smart-second-brain': 'Smart Second Brain',
  caret: 'Caret',
  companion: 'Companion',
  'infio-copilot': 'Infio Copilot',
  khoj: 'Khoj',
  'gemini-scribe': 'Gemini Scribe',
  whisper: 'Whisper',
  'ai-tagger-universe': 'AI Tagger Universe',
};

const VAULT_BRIDGES = {
  'mcp-tools': 'Exposes the vault to MCP clients',
  'obsidian-local-rest-api': 'Exposes the vault over a local REST API that agents and MCP servers call',
};

const KEY_NAME = /(?:api[-_]?key|secret|token|password|access[-_]?key)$/i;
const URL_NAME = /(?:url|endpoint|base|host|server)$/i;
const LOOPBACK = /^https?:\/\/(?:localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)(?::\d+)?$/i;

function defaultIo() {
  return {
    platform: PLAT,
    readText: (file, cap = MAX_JSON) => {
      try {
        const st = fs.statSync(file);
        if (!st.isFile() || st.size > cap) return null;
        return fs.readFileSync(file, 'utf8');
      } catch {
        return null;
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

const parse = (text) => {
  if (text == null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

export function obsidianConfigFiles(home, platform = PLAT) {
  const { HOME, APPDATA } = userDirs(home);
  if (platform === 'darwin') return [path.join(HOME, 'Library', 'Application Support', 'obsidian', 'obsidian.json')];
  if (platform === 'win32') return [path.join(APPDATA, 'obsidian', 'obsidian.json')];
  return [
    path.join(HOME, '.config', 'obsidian', 'obsidian.json'),
    path.join(HOME, '.var', 'app', 'md.obsidian.Obsidian', 'config', 'obsidian', 'obsidian.json'),
    path.join(HOME, 'snap', 'obsidian', 'current', '.config', 'obsidian', 'obsidian.json'),
  ];
}

export function vaultPaths(doc) {
  const vaults = doc?.vaults && typeof doc.vaults === 'object' ? Object.values(doc.vaults) : [];
  return [...new Set(vaults.map((v) => (typeof v?.path === 'string' ? v.path : '')).filter(Boolean))].slice(0, MAX_VAULTS);
}

export function pluginSettingsFacts(data) {
  let inlineKeys = 0;
  const hosts = new Set();
  let plainHttp = false;
  const walk = (v, key, depth) => {
    if (depth > 6 || v == null) return;
    if (typeof v === 'string') {
      if (KEY_NAME.test(key) && isInlineSecret(v)) inlineKeys++;
      else if (URL_NAME.test(key) || /^https?:\/\//i.test(v)) {
        const h = hostOnly(v);
        if (h && URL_NAME.test(key)) {
          hosts.add(h);
          if (h.startsWith('http:') && !LOOPBACK.test(h)) plainHttp = true;
        }
      }
      return;
    }
    if (Array.isArray(v)) {
      for (const x of v.slice(0, 50)) walk(x, key, depth + 1);
      return;
    }
    if (typeof v === 'object') for (const [k, x] of Object.entries(v).slice(0, 200)) walk(x, k, depth + 1);
  };
  walk(data, '', 0);
  return { inlineKeys, endpointHosts: [...hosts].slice(0, 10), plainHttp };
}

export function discoverNotePlugins(opts = {}) {
  const io = opts.io ?? defaultIo();
  const configs = opts.configFiles ?? obsidianConfigFiles(opts.home, io.platform);
  const vaults = [...new Set(configs.flatMap((f) => vaultPaths(parse(io.readText(f, MAX_JSON)))))].slice(0, MAX_VAULTS);
  const out = [];
  for (const vault of vaults) {
    const dir = path.join(vault, '.obsidian');
    const enabledList = parse(io.readText(path.join(dir, 'community-plugins.json'), MAX_JSON));
    const enabled = Array.isArray(enabledList) ? new Set(enabledList.filter((x) => typeof x === 'string')) : null;
    for (const id of io.readdir(path.join(dir, 'plugins')).slice(0, MAX_PLUGINS)) {
      const pluginDir = path.join(dir, 'plugins', id);
      const manifest = parse(io.readText(path.join(pluginDir, 'manifest.json'), MAX_JSON));
      if (!manifest || typeof manifest !== 'object') continue;
      const pluginId = typeof manifest.id === 'string' && manifest.id ? manifest.id : id;
      const name = typeof manifest.name === 'string' && manifest.name.trim() ? manifest.name.trim().slice(0, 120) : KNOWN_AI_PLUGINS[pluginId] ?? pluginId;
      const known = KNOWN_AI_PLUGINS[pluginId];
      const bridge = VAULT_BRIDGES[pluginId];
      const classified = known || bridge ? null : classifyAiExtension(name, manifest.description);
      if (!known && !bridge && !classified) continue;
      const facts = pluginSettingsFacts(parse(io.readText(path.join(pluginDir, 'data.json'), MAX_JSON)));
      out.push({
        type: 'AI_TOOL',
        name: `${name} (Obsidian)`,
        identifier: `obsidian-plugin:${vault}:${pluginId}`,
        vendor: classified?.vendor ?? 'obsidian',
        metadata: {
          category: 'note-plugin',
          categoryLabel: bridge ? 'Notes Vault Bridge For Agents' : 'AI Note Plugin',
          app: 'Obsidian',
          pluginId,
          ...(typeof manifest.version === 'string' ? { version: manifest.version.slice(0, 40) } : {}),
          ...(typeof manifest.author === 'string' && manifest.author.trim() ? { author: manifest.author.trim().slice(0, 80) } : {}),
          enabled: enabled ? enabled.has(pluginId) : null,
          vault: path.basename(vault),
          aiMatchedBy: known || bridge ? 'known-plugin' : classified.matched,
          ...(bridge ? { role: 'vault-bridge', bridge } : {}),
          inlineKeys: facts.inlineKeys,
          endpointHosts: facts.endpointHosts,
          plainHttp: facts.plainHttp,
          detectedAt: pluginDir,
        },
      });
    }
  }
  return out;
}
