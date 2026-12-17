import fs from 'node:fs';
import path from 'node:path';
import { cleanVersion } from './installed-versions.mjs';
import { PLAT, userDirs } from './platform.mjs';

export const MAX_BROWSER_EXTENSIONS = 200;
const MAX_MANIFEST = 1024 * 1024;
const MAX_PREFS = 16 * 1024 * 1024;
const MAX_PROFILES = 16;

export const CHROMIUM_BROWSERS = [
  { browser: 'chrome', label: 'Google Chrome', mac: ['Google', 'Chrome'], win: ['Google', 'Chrome', 'User Data'], linux: ['google-chrome'] },
  { browser: 'edge', label: 'Microsoft Edge', mac: ['Microsoft Edge'], win: ['Microsoft', 'Edge', 'User Data'], linux: ['microsoft-edge'] },
  { browser: 'brave', label: 'Brave', mac: ['BraveSoftware', 'Brave-Browser'], win: ['BraveSoftware', 'Brave-Browser', 'User Data'], linux: ['BraveSoftware', 'Brave-Browser'] },
  { browser: 'arc', label: 'Arc', mac: ['Arc', 'User Data'], win: ['Packages', 'TheBrowserCompany.Arc_ttt1ap7aakyb4', 'LocalCache', 'Local', 'Arc', 'User Data'] },
  { browser: 'vivaldi', label: 'Vivaldi', mac: ['Vivaldi'], win: ['Vivaldi', 'User Data'], linux: ['vivaldi'] },
  { browser: 'opera', label: 'Opera', mac: ['com.operasoftware.Opera'], winRoaming: ['Opera Software', 'Opera Stable'], linux: ['opera'] },
  { browser: 'chromium', label: 'Chromium', mac: ['Chromium'], win: ['Chromium', 'User Data'], linux: ['chromium'] },
  { browser: 'chrome-beta', label: 'Google Chrome Beta', mac: ['Google', 'Chrome Beta'], win: ['Google', 'Chrome Beta', 'User Data'], linux: ['google-chrome-beta'] },
  { browser: 'chrome-dev', label: 'Google Chrome Dev', mac: ['Google', 'Chrome Dev'], win: ['Google', 'Chrome Dev', 'User Data'], linux: ['google-chrome-unstable'] },
  { browser: 'chrome-canary', label: 'Google Chrome Canary', mac: ['Google', 'Chrome Canary'], win: ['Google', 'Chrome SxS', 'User Data'] },
  { browser: 'edge-beta', label: 'Microsoft Edge Beta', mac: ['Microsoft Edge Beta'], win: ['Microsoft', 'Edge Beta', 'User Data'], linux: ['microsoft-edge-beta'] },
  { browser: 'edge-dev', label: 'Microsoft Edge Dev', mac: ['Microsoft Edge Dev'], win: ['Microsoft', 'Edge Dev', 'User Data'], linux: ['microsoft-edge-dev'] },
  { browser: 'edge-canary', label: 'Microsoft Edge Canary', mac: ['Microsoft Edge Canary'], win: ['Microsoft', 'Edge SxS', 'User Data'] },
  { browser: 'brave-beta', label: 'Brave Beta', mac: ['BraveSoftware', 'Brave-Browser-Beta'], win: ['BraveSoftware', 'Brave-Browser-Beta', 'User Data'], linux: ['BraveSoftware', 'Brave-Browser-Beta'] },
  { browser: 'brave-nightly', label: 'Brave Nightly', mac: ['BraveSoftware', 'Brave-Browser-Nightly'], win: ['BraveSoftware', 'Brave-Browser-Nightly', 'User Data'], linux: ['BraveSoftware', 'Brave-Browser-Nightly'] },
  { browser: 'opera-gx', label: 'Opera GX', mac: ['com.operasoftware.OperaGX'], winRoaming: ['Opera Software', 'Opera GX Stable'] },
  { browser: 'comet', label: 'Perplexity Comet', mac: ['Comet'], win: ['Perplexity', 'Comet', 'User Data'] },
  { browser: 'dia', label: 'Dia', mac: ['Dia', 'User Data'] },
];

const AI_VENDOR_NAMES = [
  { re: /\bclaude\b|\banthropic\b/i, vendor: 'anthropic' },
  { re: /\bchat\s?gpt\b|\bopenai\b|\bgpt-?[345o]/i, vendor: 'openai' },
  { re: /\bgemini\b|\bbard\b/i, vendor: 'google' },
  { re: /\bcopilot\b/i, vendor: 'microsoft-copilot', weak: true },
  { re: /\bperplexity\b/i, vendor: 'perplexity' },
  { re: /\bgrok\b/i, vendor: 'xai', weak: true },
  { re: /\bdeepseek\b/i, vendor: 'deepseek' },
  { re: /\bmistral\b|\ble chat\b/i, vendor: 'mistral', weak: true },
  { re: /\bmonica\b/i, vendor: 'monica-ai', weak: true },
  { re: /\bsider\b/i, vendor: 'sider-ai', weak: true },
  { re: /\bmaxai\b/i, vendor: 'maxai' },
  { re: /\bmerlin\b/i, vendor: 'merlin-ai', weak: true },
  { re: /\bharpa\b/i, vendor: 'harpa' },
  { re: /\baiprm\b/i, vendor: 'aiprm' },
  { re: /\bgrammarly\b/i, vendor: 'grammarly' },
  { re: /\bquillbot\b/i, vendor: 'quillbot' },
  { re: /\bwiseone\b/i, vendor: 'wiseone' },
  { re: /\bliner\b/i, vendor: 'liner', weak: true },
  { re: /\bglasp\b/i, vendor: 'glasp' },
  { re: /\btl;?dv\b/i, vendor: 'tldv' },
  { re: /\bfireflies\b/i, vendor: 'fireflies', weak: true },
  { re: /\botter\.?ai\b/i, vendor: 'otter-ai' },
  { re: /\bfathom\b/i, vendor: 'fathom', weak: true },
  { re: /\bjasper\b/i, vendor: 'jasper', weak: true },
  { re: /\bwritesonic\b/i, vendor: 'writesonic' },
  { re: /\bcompose ai\b/i, vendor: 'compose-ai', weak: true },
  { re: /\bpoe\b/i, vendor: 'poe', weak: true },
  { re: /\bphind\b/i, vendor: 'phind' },
  { re: /\bcodeium\b|\bwindsurf\b/i, vendor: 'codeium' },
  { re: /\btabnine\b/i, vendor: 'tabnine' },
  { re: /\bwordtune\b/i, vendor: 'wordtune' },
  { re: /\brytr\b/i, vendor: 'rytr' },
  { re: /\bhyperwrite\b/i, vendor: 'hyperwrite' },
  { re: /\bcopy\.ai\b/i, vendor: 'copy-ai' },
  { re: /\btactiq\b/i, vendor: 'tactiq' },
  { re: /\bread\.ai\b/i, vendor: 'read-ai' },
  { re: /\bread ai\b/i, vendor: 'read-ai', weak: true },
  { re: /\bnotta\b/i, vendor: 'notta', weak: true },
  { re: /\bsembly\b/i, vendor: 'sembly', weak: true },
  { re: /\bavoma\b/i, vendor: 'avoma' },
  { re: /\bbluedot\b/i, vendor: 'bluedot', weak: true },
  { re: /\byou\.com\b/i, vendor: 'you-com' },
  { re: /\bmeta ai\b/i, vendor: 'meta-ai' },
  { re: /\bkimi\b/i, vendor: 'moonshot', weak: true },
  { re: /\bdoubao\b/i, vendor: 'bytedance-doubao' },
  { re: /\bqwen\b|\btongyi\b/i, vendor: 'alibaba-qwen' },
  { re: /\bchatglm\b|\bzhipu\b/i, vendor: 'zhipu' },
  { re: /\bnotebooklm\b/i, vendor: 'google-ai' },
  { re: /\belevenlabs\b/i, vendor: 'elevenlabs' },
  { re: /\bspeechify\b/i, vendor: 'speechify', weak: true },
  { re: /\bnanobrowser\b/i, vendor: 'nanobrowser' },
  { re: /\bbrowser use\b/i, vendor: 'browser-use', weak: true },
  { re: /\bgenspark\b/i, vendor: 'genspark' },
  { re: /\bmanus\b/i, vendor: 'manus', weak: true },
  { re: /\bsupermaven\b/i, vendor: 'supermaven' },
];

const AI_TOKEN_RE = /\bAI\b|\bA\.I\./;
const AI_NAME_RE = /\b(?:LLMs?|GPTs?|chat\s?bots?)\b|\bAI[- ]?(?:powered|assistant|writer|writing|chat|agent|summar\w*|search|translat\w*|copilot|sidebar)/i;
const AI_DESCRIPTION_RE = /\b(?:chat\s?gpt|gpt-?[345o]\w*|claude|gemini|llms?|large language models?|openai|anthropic|deepseek|perplexity)\b|\bAI[- ](?:powered|assistant|writer|writing|chat|agent|copilot|sidebar|summar\w*)|\bpowered by (?:A\.?I|GPT)\b/i;

export const SENSITIVE_PERMISSIONS = new Set([
  'tabs', 'cookies', 'history', 'clipboardRead', 'clipboardWrite', 'webRequest', 'webRequestBlocking',
  'declarativeNetRequest', 'declarativeNetRequestWithHostAccess', 'scripting', 'debugger', 'nativeMessaging',
  'downloads', 'management', 'proxy', 'privacy', 'identity', 'desktopCapture', 'tabCapture', 'pageCapture',
  'webNavigation', 'bookmarks', 'topSites', 'readingList', 'sessions', 'browsingData', 'contentSettings',
]);

const BROAD_HOST_RE = /^(?:<all_urls>|\*:\/\/\*\/\*|https?:\/\/\*\/\*|\*:\/\/\*\/|https?:\/\/\*\/|file:\/\/\/\*)$/;

const STORE_UPDATE = [
  { re: /clients2\.google\.com\/service\/update2\/crx/, store: 'chrome-web-store' },
  { re: /edge\.microsoft\.com\/extensionwebstorebase/, store: 'edge-add-ons' },
  { re: /extension-updates\.opera\.com/, store: 'opera-add-ons' },
];

const CHROMIUM_LOCATION = { 1: 'store', 2: 'external-pref', 3: 'external-registry', 4: 'unpacked', 5: 'component', 6: 'external-component', 7: 'policy', 8: 'command-line', 9: 'policy', 10: 'external-policy-download' };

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
      try {
        const st = fs.statSync(file);
        if (!st.isFile() || st.size > max) return null;
        return fs.readFileSync(file, 'utf8');
      } catch {
        return null;
      }
    },
    readdir: (dir) => {
      try {
        return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
      } catch {
        return [];
      }
    },
  };
}

const parse = (text) => {
  if (typeof text !== 'string') return null;
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
};

export function browserRoots({ home, platform = PLAT } = {}) {
  const { HOME, APPDATA, LOCALAPPDATA } = userDirs(home);
  const out = [];
  for (const b of CHROMIUM_BROWSERS) {
    let dir = null;
    if (platform === 'darwin' && b.mac) dir = path.join(HOME, 'Library', 'Application Support', ...b.mac);
    else if (platform === 'win32' && b.win) dir = path.join(LOCALAPPDATA, ...b.win);
    else if (platform === 'win32' && b.winRoaming) dir = path.join(APPDATA, ...b.winRoaming);
    else if (platform !== 'darwin' && platform !== 'win32' && b.linux) dir = path.join(HOME, '.config', ...b.linux);
    if (dir) out.push({ engine: 'chromium', browser: b.browser, label: b.label, dir });
  }
  const firefox = platform === 'darwin'
    ? path.join(HOME, 'Library', 'Application Support', 'Firefox', 'Profiles')
    : platform === 'win32'
      ? path.join(APPDATA, 'Mozilla', 'Firefox', 'Profiles')
      : path.join(HOME, '.mozilla', 'firefox');
  out.push({ engine: 'firefox', browser: 'firefox', label: 'Firefox', dir: firefox });
  return out;
}

export function resolveMessage(value, manifestDir, defaultLocale, io) {
  if (typeof value !== 'string') return null;
  const m = /^__MSG_(\w+)__$/.exec(value.trim());
  if (!m) return value;
  for (const loc of [defaultLocale, 'en', 'en_US'].filter(Boolean)) {
    const doc = parse(io.readFile(path.join(manifestDir, '_locales', loc, 'messages.json'), MAX_MANIFEST));
    if (!doc) continue;
    const key = Object.keys(doc).find((k) => k.toLowerCase() === m[1].toLowerCase());
    if (key && typeof doc[key]?.message === 'string') return doc[key].message;
  }
  return null;
}

export function classifyAiExtension(name, description) {
  const n = String(name ?? '');
  const d = String(description ?? '');
  const aiByName = AI_TOKEN_RE.test(n) || AI_NAME_RE.test(n);
  const aiByDescription = AI_DESCRIPTION_RE.test(d);
  const inName = AI_VENDOR_NAMES.find((v) => v.re.test(n));
  const inText = inName ?? AI_VENDOR_NAMES.find((v) => v.re.test(d));
  const strongName = !!inName && !inName.weak;
  if (!strongName && !aiByName && !aiByDescription) return null;
  const vendor = inText && (!inText.weak || aiByName || aiByDescription) ? inText.vendor : null;
  return { vendor, matched: strongName || aiByName ? 'name' : 'description' };
}

export function permissionFacts(permissions, hosts) {
  const perms = [...new Set((permissions ?? []).filter((p) => typeof p === 'string'))];
  const hostList = [...new Set((hosts ?? []).filter((h) => typeof h === 'string'))];
  const sensitive = perms.filter((p) => SENSITIVE_PERMISSIONS.has(p));
  return {
    permissions: perms.slice(0, 40),
    sensitivePermissions: sensitive,
    hostAccess: hostList.some((h) => BROAD_HOST_RE.test(h)) ? 'all-sites' : hostList.length ? 'some-sites' : 'none',
    hostCount: hostList.length,
    hosts: hostList.filter((h) => !BROAD_HOST_RE.test(h)).slice(0, 15),
  };
}

function chromiumProfiles(root, io) {
  const names = io.readdir(root.dir);
  const profiles = names.filter((n) => n === 'Default' || /^Profile \d+$/.test(n) || n === 'Guest Profile').slice(0, MAX_PROFILES);
  if (io.exists(path.join(root.dir, 'Extensions'))) profiles.unshift('.');
  return profiles;
}

function chromiumSettings(profileDir, io) {
  for (const f of ['Secure Preferences', 'Preferences']) {
    const doc = parse(io.readFile(path.join(profileDir, f), MAX_PREFS));
    const settings = doc?.extensions?.settings;
    if (settings && typeof settings === 'object') return settings;
  }
  return null;
}

function chromiumState(setting) {
  if (!setting || typeof setting !== 'object') return { enabled: null, installSource: null };
  const disabled = Array.isArray(setting.disable_reasons) ? setting.disable_reasons.length > 0 : typeof setting.disable_reasons === 'number' ? setting.disable_reasons > 0 : setting.state === 0;
  return {
    enabled: typeof setting.state === 'number' || setting.disable_reasons !== undefined ? !disabled : null,
    installSource: CHROMIUM_LOCATION[setting.location] ?? null,
    fromWebStore: typeof setting.from_webstore === 'boolean' ? setting.from_webstore : null,
  };
}

function chromiumExtensions(root, io, add) {
  for (const profile of chromiumProfiles(root, io)) {
    const profileDir = profile === '.' ? root.dir : path.join(root.dir, profile);
    const extDir = path.join(profileDir, 'Extensions');
    const ids = io.readdir(extDir).filter((id) => /^[a-p]{32}$/.test(id));
    if (!ids.length) continue;
    const settings = chromiumSettings(profileDir, io);
    for (const id of ids) {
      const versions = io.readdir(path.join(extDir, id));
      const versionDir = versions.sort().reverse()[0];
      if (!versionDir) continue;
      const dir = path.join(extDir, id, versionDir);
      const manifest = parse(io.readFile(path.join(dir, 'manifest.json'), MAX_MANIFEST));
      if (!manifest || typeof manifest !== 'object') continue;
      const name = resolveMessage(manifest.name, dir, manifest.default_locale, io) ?? manifest.short_name ?? id;
      const description = resolveMessage(manifest.description, dir, manifest.default_locale, io) ?? '';
      const ai = classifyAiExtension(name, description);
      if (!ai) continue;
      const hosts = [
        ...(Array.isArray(manifest.host_permissions) ? manifest.host_permissions : []),
        ...(manifest.manifest_version === 2 && Array.isArray(manifest.permissions) ? manifest.permissions.filter((p) => typeof p === 'string' && (p.includes('://') || p === '<all_urls>')) : []),
        ...(Array.isArray(manifest.content_scripts) ? manifest.content_scripts.flatMap((c) => (Array.isArray(c?.matches) ? c.matches : [])) : []),
      ];
      const perms = (Array.isArray(manifest.permissions) ? manifest.permissions : []).filter((p) => typeof p === 'string' && !p.includes('://') && p !== '<all_urls>');
      const updateUrl = typeof manifest.update_url === 'string' ? manifest.update_url : null;
      const store = updateUrl ? STORE_UPDATE.find((s) => s.re.test(updateUrl))?.store ?? 'self-hosted-update' : null;
      add(root, profile === '.' ? 'Default' : profile, {
        id,
        name,
        description,
        version: cleanVersion(String(manifest.version ?? '')) ?? (typeof manifest.version === 'string' ? manifest.version.slice(0, 32) : null),
        manifestVersion: Number(manifest.manifest_version) || null,
        ai,
        facts: permissionFacts(perms, hosts),
        optionalPermissions: (Array.isArray(manifest.optional_permissions) ? manifest.optional_permissions : []).filter((p) => typeof p === 'string').slice(0, 20),
        contentScripts: Array.isArray(manifest.content_scripts) ? manifest.content_scripts.length : 0,
        externallyConnectable: !!manifest.externally_connectable,
        store,
        homepage: typeof manifest.homepage_url === 'string' ? manifest.homepage_url.slice(0, 300) : null,
        ...chromiumState(settings?.[id]),
      });
    }
  }
}

function firefoxExtensions(root, io, add) {
  for (const profile of io.readdir(root.dir).slice(0, MAX_PROFILES)) {
    const doc = parse(io.readFile(path.join(root.dir, profile, 'extensions.json'), MAX_PREFS));
    for (const addon of Array.isArray(doc?.addons) ? doc.addons : []) {
      if (!addon || addon.type !== 'extension' || addon.location === 'app-builtin' || addon.location === 'app-system-defaults') continue;
      const name = addon.defaultLocale?.name ?? addon.id;
      const description = addon.defaultLocale?.description ?? '';
      const ai = classifyAiExtension(name, description);
      if (!ai) continue;
      const perms = Array.isArray(addon.userPermissions?.permissions) ? addon.userPermissions.permissions : [];
      const hosts = Array.isArray(addon.userPermissions?.origins) ? addon.userPermissions.origins : [];
      add(root, profile, {
        id: String(addon.id).slice(0, 200),
        name,
        description,
        version: typeof addon.version === 'string' ? addon.version.slice(0, 32) : null,
        manifestVersion: null,
        ai,
        facts: permissionFacts(perms, hosts),
        optionalPermissions: Array.isArray(addon.optionalPermissions?.permissions) ? addon.optionalPermissions.permissions.slice(0, 20) : [],
        contentScripts: null,
        externallyConnectable: false,
        store: typeof addon.sourceURI === 'string' && /addons\.mozilla\.org|addons\.cdn\.mozilla\.net/.test(addon.sourceURI) ? 'firefox-add-ons' : addon.sourceURI ? 'self-hosted-update' : null,
        homepage: null,
        enabled: typeof addon.active === 'boolean' ? addon.active : null,
        installSource: addon.location === 'app-profile' ? 'profile' : addon.location ?? null,
        signed: typeof addon.signedState === 'number' ? addon.signedState > 0 : null,
      });
    }
  }
}

export function discoverBrowserExtensions(opts = {}) {
  const io = opts.io ?? defaultIo();
  const platform = opts.platform ?? io.platform ?? PLAT;
  const byKey = new Map();
  let capped = false;
  const add = (root, profile, ext) => {
    const key = `${root.browser}:${ext.id}`;
    const prior = byKey.get(key);
    if (prior) {
      if (!prior.metadata.profiles.includes(profile)) prior.metadata.profiles.push(profile);
      if (ext.enabled === true) prior.metadata.enabled = true;
      return;
    }
    if (byKey.size >= MAX_BROWSER_EXTENSIONS) {
      capped = true;
      return;
    }
    byKey.set(key, {
      type: 'AI_TOOL',
      name: String(ext.name).slice(0, 200),
      identifier: `browser-extension:${root.browser}:${ext.id}`,
      vendor: ext.ai.vendor ?? 'browser-extension',
      metadata: {
        category: 'browser-extension',
        categoryLabel: 'AI Browser Extension',
        browser: root.browser,
        browserLabel: root.label,
        extensionId: ext.id,
        ...(ext.version ? { version: ext.version } : {}),
        description: String(ext.description ?? '').slice(0, 300),
        profiles: [profile],
        aiMatchedBy: ext.ai.matched,
        ...(ext.ai.vendor ? { aiVendor: ext.ai.vendor } : {}),
        manifestVersion: ext.manifestVersion,
        ...ext.facts,
        optionalPermissions: ext.optionalPermissions,
        contentScripts: ext.contentScripts,
        externallyConnectable: ext.externallyConnectable,
        store: ext.store,
        installSource: ext.installSource ?? null,
        enabled: ext.enabled ?? null,
        ...(ext.signed !== undefined ? { signed: ext.signed } : {}),
        ...(ext.homepage ? { homepage: ext.homepage } : {}),
      },
    });
  };
  for (const root of opts.roots ?? browserRoots({ home: opts.home, platform })) {
    if (!io.exists(root.dir)) continue;
    if (root.engine === 'chromium') chromiumExtensions(root, io, add);
    else firefoxExtensions(root, io, add);
  }
  if (capped) opts.onCap?.({ reason: 'browser-extension-cap', path: null, detail: `more than ${MAX_BROWSER_EXTENSIONS} AI browser extensions; the rest were not read` });
  return [...byKey.values()];
}
