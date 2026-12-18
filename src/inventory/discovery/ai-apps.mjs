import fs from 'node:fs';
import path from 'node:path';
import { cleanVersion, parsePlistVersion } from './installed-versions.mjs';
import { PLAT, userDirs } from './platform.mjs';

export const APP_CATEGORY_LABEL = {
  'chat-app': 'AI Chat App',
  'meeting-assistant': 'Meeting Assistant',
  'voice-dictation': 'Voice Dictation',
  'ai-terminal': 'AI Terminal',
  'agentic-browser': 'Agentic Browser',
  'image-generation': 'Image Generation',
  'writing-assistant': 'Writing Assistant',
  'knowledge-assistant': 'Knowledge Assistant',
  'local-runtime': 'Local Model Runtime',
  'ai-editor': 'AI Code Editor',
  'media-editing': 'AI Media Editing',
};

export const AI_APPS = [
  { vendor: 'openai', name: 'ChatGPT Desktop', category: 'chat-app', mac: ['ChatGPT.app'], win: [['Programs', 'ChatGPT']], data: { mac: ['com.openai.chat'], win: ['ChatGPT'] } },
  { vendor: 'perplexity', name: 'Perplexity Desktop', category: 'chat-app', mac: ['Perplexity.app'], win: [['Programs', 'Perplexity']], data: { mac: ['Perplexity'], win: ['Perplexity'] } },
  { vendor: 'microsoft-copilot', name: 'Microsoft Copilot App', category: 'chat-app', mac: ['Copilot.app'] },
  { vendor: 'xai', name: 'Grok Desktop', category: 'chat-app', mac: ['Grok.app'] },
  { vendor: 'deepseek', name: 'DeepSeek Desktop', category: 'chat-app', mac: ['DeepSeek.app'] },
  { vendor: 'mistral', name: 'Le Chat Desktop', category: 'chat-app', mac: ['Le Chat.app'] },
  { vendor: 'poe', name: 'Poe Desktop', category: 'chat-app', mac: ['Poe.app'], win: [['Programs', 'Poe']] },
  { vendor: 'msty', name: 'Msty', category: 'chat-app', mac: ['Msty.app', 'Msty Studio.app'], win: [['Programs', 'Msty']], data: { mac: ['Msty'], win: ['Msty'], linux: ['Msty'] } },
  { vendor: 'anythingllm', name: 'AnythingLLM Desktop', category: 'chat-app', mac: ['AnythingLLM.app'], win: [['Programs', 'AnythingLLM']], data: { mac: ['anythingllm-desktop'], win: ['anythingllm-desktop'], linux: ['anythingllm-desktop'] } },
  { vendor: 'chatbox', name: 'Chatbox', category: 'chat-app', mac: ['Chatbox.app'], win: [['Programs', 'chatbox']], data: { mac: ['xyz.chatboxapp.app'], win: ['xyz.chatboxapp.app'], linux: ['xyz.chatboxapp.app'] } },
  { vendor: 'cherry-studio', name: 'Cherry Studio', category: 'chat-app', mac: ['Cherry Studio.app'], win: [['Programs', 'Cherry Studio']], data: { mac: ['CherryStudio'], win: ['CherryStudio'], linux: ['CherryStudio'] } },
  { vendor: 'boltai', name: 'BoltAI', category: 'chat-app', mac: ['BoltAI.app'] },
  { vendor: 'typingmind', name: 'TypingMind', category: 'chat-app', mac: ['TypingMind.app'] },
  { vendor: 'pieces', name: 'Pieces', category: 'knowledge-assistant', mac: ['Pieces.app', 'Pieces OS.app'], win: [['Programs', 'Pieces'], ['Programs', 'Pieces OS']], data: { mac: ['com.pieces.os'], win: ['Pieces OS'] } },
  { vendor: 'rewind', name: 'Limitless (Rewind)', category: 'knowledge-assistant', mac: ['Rewind.app', 'Limitless.app'], data: { mac: ['com.memoryvault.MemoryVault'] } },
  { vendor: 'screenpipe', name: 'Screenpipe', category: 'knowledge-assistant', mac: ['screenpipe.app'], win: [['Programs', 'screenpipe']], dirs: ['.screenpipe'] },
  { vendor: 'granola', name: 'Granola', category: 'meeting-assistant', mac: ['Granola.app'], win: [['Programs', 'Granola']], data: { mac: ['Granola'], win: ['Granola'] } },
  { vendor: 'fathom', name: 'Fathom', category: 'meeting-assistant', mac: ['Fathom.app'], win: [['Programs', 'Fathom']] },
  { vendor: 'krisp', name: 'Krisp', category: 'meeting-assistant', mac: ['krisp.app', 'Krisp.app'], win: [['Programs', 'Krisp']] },
  { vendor: 'jamie', name: 'Jamie', category: 'meeting-assistant', mac: ['Jamie.app'], win: [['Programs', 'Jamie']] },
  { vendor: 'otter-ai', name: 'Otter', category: 'meeting-assistant', mac: ['Otter.app'] },
  { vendor: 'tldv', name: 'tl;dv', category: 'meeting-assistant', mac: ['tldv.app'] },
  { vendor: 'wispr', name: 'Wispr Flow', category: 'voice-dictation', mac: ['Wispr Flow.app'], win: [['Programs', 'Wispr Flow']], data: { mac: ['Wispr Flow'], win: ['Wispr Flow'] } },
  { vendor: 'superwhisper', name: 'Superwhisper', category: 'voice-dictation', mac: ['superwhisper.app'] },
  { vendor: 'macwhisper', name: 'MacWhisper', category: 'voice-dictation', mac: ['MacWhisper.app'] },
  { vendor: 'aqua-voice', name: 'Aqua Voice', category: 'voice-dictation', mac: ['Aqua Voice.app'], win: [['Programs', 'Aqua Voice']] },
  { vendor: 'voiceink', name: 'VoiceInk', category: 'voice-dictation', mac: ['VoiceInk.app'] },
  { vendor: 'spokenly', name: 'Spokenly', category: 'voice-dictation', mac: ['Spokenly.app'] },
  { vendor: 'warp', name: 'Warp Terminal', category: 'ai-terminal', mac: ['Warp.app'], win: [['Programs', 'Warp']], dirs: ['.warp'] },
  { vendor: 'wave', name: 'Wave Terminal', category: 'ai-terminal', mac: ['Wave.app'], win: [['Programs', 'waveterm']], dirs: ['.waveterm'] },
  { vendor: 'dia', name: 'Dia Browser', category: 'agentic-browser', mac: ['Dia.app'] },
  { vendor: 'opera-neon', name: 'Opera Neon', category: 'agentic-browser', mac: ['Opera Neon.app'], win: [['Programs', 'Opera Neon']] },
  { vendor: 'fellou', name: 'Fellou', category: 'agentic-browser', mac: ['Fellou.app'], win: [['Programs', 'Fellou']] },
  { vendor: 'browseros', name: 'BrowserOS', category: 'agentic-browser', mac: ['BrowserOS.app'] },
  { vendor: 'genspark', name: 'Genspark Browser', category: 'agentic-browser', mac: ['Genspark.app', 'Genspark Browser.app'] },
  { vendor: 'perplexity-comet', name: 'Perplexity Comet', category: 'agentic-browser', win: [['Perplexity', 'Comet', 'Application']] },
  { vendor: 'diffusionbee', name: 'DiffusionBee', category: 'image-generation', mac: ['DiffusionBee.app'], dirs: ['.diffusionbee'] },
  { vendor: 'drawthings', name: 'Draw Things', category: 'image-generation', mac: ['Draw Things.app'] },
  { vendor: 'automatic1111', name: 'Stable Diffusion WebUI', category: 'image-generation', dirs: ['stable-diffusion-webui'] },
  { vendor: 'invokeai', name: 'InvokeAI', category: 'image-generation', mac: ['Invoke Community Edition.app'], win: [['Programs', 'Invoke']], dirs: ['invokeai'] },
  { vendor: 'fooocus', name: 'Fooocus', category: 'image-generation', dirs: ['Fooocus'] },
  { vendor: 'upscayl', name: 'Upscayl', category: 'image-generation', mac: ['Upscayl.app'], win: [['Programs', 'upscayl']] },
  { vendor: 'grammarly', name: 'Grammarly Desktop', category: 'writing-assistant', mac: ['Grammarly Desktop.app'], win: [['Grammarly', 'DesktopIntegrations']] },
  { vendor: 'raycast', name: 'Raycast', category: 'knowledge-assistant', mac: ['Raycast.app'], aiFeature: 'optional' },
  { vendor: 'notion', name: 'Notion', category: 'knowledge-assistant', mac: ['Notion.app'], win: [['Programs', 'Notion']], aiFeature: 'optional' },
  { vendor: 'elephas', name: 'Elephas', category: 'writing-assistant', mac: ['Elephas.app'] },
  { vendor: 'enchanted', name: 'Enchanted', category: 'chat-app', mac: ['Enchanted.app'] },
  { vendor: 'ollamac', name: 'Ollamac', category: 'chat-app', mac: ['Ollamac.app'] },
  { vendor: 'mindmac', name: 'MindMac', category: 'chat-app', mac: ['MindMac.app'] },
  { vendor: 'chatwise', name: 'ChatWise', category: 'chat-app', mac: ['ChatWise.app'] },
  { vendor: 'witsy', name: 'Witsy', category: 'chat-app', mac: ['Witsy.app'], win: [['Programs', 'Witsy']] },
  { vendor: 'nextchat', name: 'NextChat', category: 'chat-app', mac: ['NextChat.app'] },
  { vendor: 'huggingface', name: 'HuggingChat', category: 'chat-app', mac: ['HuggingChat.app'] },
  { vendor: 'void', name: 'Void Editor', category: 'ai-editor', mac: ['Void.app'], dirs: ['.void-editor'] },
  { vendor: 'pearai', name: 'PearAI', category: 'ai-editor', mac: ['PearAI.app'], dirs: ['.pearai'] },
  { vendor: 'mochi-diffusion', name: 'Mochi Diffusion', category: 'image-generation', mac: ['Mochi Diffusion.app'] },
  { vendor: 'topaz-labs', name: 'Topaz Photo AI', category: 'media-editing', mac: ['Topaz Photo AI.app'] },
  { vendor: 'topaz-labs', name: 'Topaz Video AI', category: 'media-editing', mac: ['Topaz Video AI.app'] },
  { vendor: 'topaz-labs', name: 'Topaz Gigapixel AI', category: 'media-editing', mac: ['Topaz Gigapixel AI.app'] },
  { vendor: 'descript', name: 'Descript', category: 'media-editing', mac: ['Descript.app'] },
  { vendor: 'pinokio', name: 'Pinokio', category: 'local-runtime', mac: ['Pinokio.app'], dirs: ['pinokio'] },
  { vendor: 'llamafile', name: 'llamafile', category: 'local-runtime', dirs: ['.llamafile'] },
  { vendor: 'koboldcpp', name: 'KoboldCpp', category: 'local-runtime', mac: ['koboldcpp.app'], dirs: ['koboldcpp'] },
  { vendor: 'open-webui', name: 'Open WebUI', category: 'local-runtime', dirs: ['.open-webui', 'open-webui'] },
  { vendor: 'xinference', name: 'Xinference', category: 'local-runtime', dirs: ['.xinference'] },
  { vendor: 'tabbyml', name: 'Tabby (Self-Hosted Coding AI)', category: 'local-runtime', dirs: ['.tabby'] },
];

function defaultIo() {
  return {
    exists: (p) => {
      try {
        return fs.existsSync(p);
      } catch {
        return false;
      }
    },
    readFile: (file, max) => {
      try {
        const st = fs.statSync(file);
        if (!st.isFile() || st.size > max) return null;
        return fs.readFileSync(file, 'utf8');
      } catch {
        return null;
      }
    },
  };
}

function supportDir(platform, dirs, name) {
  if (platform === 'darwin') return path.join(dirs.HOME, 'Library', 'Application Support', name);
  if (platform === 'win32') return path.join(dirs.APPDATA, name);
  return path.join(dirs.HOME, '.config', name);
}

export function appProbes(app, { platform = PLAT, home, own } = {}) {
  const dirs = userDirs(home);
  const isOwn = own ?? dirs.own;
  const bundles = [];
  const installs = [];
  const data = [];
  if (platform === 'darwin') {
    for (const b of app.mac ?? []) {
      if (isOwn) bundles.push(path.join('/Applications', b));
      bundles.push(path.join(dirs.HOME, 'Applications', b));
    }
  }
  if (platform === 'win32') for (const rel of app.win ?? []) installs.push(path.join(dirs.LOCALAPPDATA, ...rel));
  const support = platform === 'darwin' ? app.data?.mac : platform === 'win32' ? app.data?.win : app.data?.linux;
  for (const name of support ?? []) data.push(supportDir(platform, dirs, name));
  for (const rel of app.dirs ?? []) data.push(path.join(dirs.HOME, rel));
  return { bundles, installs, data };
}

const MAX_PLIST_BYTES = 512 * 1024;

export function appVersion(bundle, io = defaultIo()) {
  if (!bundle || !bundle.endsWith('.app')) return null;
  return parsePlistVersion(io.readFile(path.join(bundle, 'Contents', 'Info.plist'), MAX_PLIST_BYTES));
}

export function electronVersion(installDir, io = defaultIo()) {
  for (const rel of [['resources', 'app', 'package.json'], ['package.json']]) {
    const text = io.readFile(path.join(installDir, ...rel), MAX_PLIST_BYTES);
    if (!text) continue;
    try {
      const v = cleanVersion(JSON.parse(text)?.version);
      if (v) return v;
    } catch {
    }
  }
  return null;
}

export function discoverAiApps(opts = {}) {
  const io = opts.io ?? defaultIo();
  const platform = opts.platform ?? PLAT;
  const out = [];
  for (const app of opts.catalogue ?? AI_APPS) {
    const { bundles, installs, data } = appProbes(app, { platform, home: opts.home, own: opts.own });
    const bundle = bundles.find((p) => io.exists(p)) ?? null;
    const install = installs.find((p) => io.exists(p)) ?? null;
    const dataDir = data.find((p) => io.exists(p)) ?? null;
    const at = bundle ?? install ?? dataDir;
    if (!at) continue;
    const version = bundle ? appVersion(bundle, io) : install ? electronVersion(install, io) : null;
    out.push({
      type: 'AI_TOOL',
      name: app.name,
      identifier: at,
      vendor: app.vendor,
      metadata: {
        category: app.category,
        categoryLabel: APP_CATEGORY_LABEL[app.category] ?? null,
        detectedAt: at,
        installedApp: !!(bundle || install),
        dataDir: dataDir,
        ...(version ? { version } : {}),
        ...(app.aiFeature ? { aiFeature: app.aiFeature } : {}),
      },
    });
  }
  return out;
}
