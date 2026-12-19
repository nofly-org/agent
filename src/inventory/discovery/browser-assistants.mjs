import fs from 'node:fs';
import path from 'node:path';
import { browserRoots } from './browser-extensions.mjs';
import { PLAT } from './platform.mjs';

const MAX_POLICY_FILE = 256 * 1024;
const MAX_POLICY_FILES = 64;

const STATE_LABEL = {
  'on-by-default': 'On By Default',
  'enabled-by-policy': 'Turned On By Admin Policy',
  'conflicting-policy': 'Admin Policies Disagree',
  'not-set': 'Admin Policy Not Set',
  'policy-not-read': 'Admin Policy Not Read On This OS',
  'setting-not-read': 'Browser Setting Not Read',
};

export const BUILT_IN_ASSISTANTS = [
  {
    vendor: 'brave',
    name: 'Brave Leo',
    aka: ['Leo', 'Leo AI'],
    browsers: ['brave', 'brave-beta', 'brave-nightly'],
    policy: { name: 'BraveAIChatEnabled', linux: '/etc/brave/policies/managed', defaultOn: true },
  },
  {
    vendor: 'opera',
    name: 'Opera AI',
    aka: ['Opera Aria', 'Aria'],
    browsers: ['opera', 'opera-gx'],
  },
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
    files: (dir) => {
      try {
        return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name);
      } catch {
        return [];
      }
    },
  };
}

function policyValue(v) {
  if (v === true || v === 1) return true;
  if (v === false || v === 0) return false;
  return null;
}

export function readManagedPolicy(policy, { platform = PLAT, io = defaultIo(), root } = {}) {
  const dir = root ?? (platform !== 'darwin' && platform !== 'win32' ? policy.linux : null);
  if (!dir) return { name: policy.name, read: false, state: 'policy-not-read' };
  const seen = [];
  for (const file of io.files(dir).filter((f) => f.endsWith('.json')).sort().slice(0, MAX_POLICY_FILES)) {
    const text = io.readFile(path.join(dir, file), MAX_POLICY_FILE);
    if (typeof text !== 'string') continue;
    let doc;
    try {
      doc = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      continue;
    }
    if (!doc || typeof doc !== 'object' || !Object.prototype.hasOwnProperty.call(doc, policy.name)) continue;
    const value = policyValue(doc[policy.name]);
    if (value !== null) seen.push({ value, file: path.join(dir, file) });
  }
  if (!seen.length) return { name: policy.name, read: true, state: policy.defaultOn ? 'on-by-default' : 'not-set' };
  const values = new Set(seen.map((s) => s.value));
  if (values.size > 1) return { name: policy.name, read: true, state: 'conflicting-policy', sources: seen.map((s) => s.file) };
  return { name: policy.name, read: true, state: seen[0].value ? 'enabled-by-policy' : 'disabled-by-policy', sources: seen.map((s) => s.file) };
}

export function discoverBrowserAssistants(opts = {}) {
  const io = opts.io ?? defaultIo();
  const platform = opts.platform ?? PLAT;
  const roots = (opts.roots ?? browserRoots({ home: opts.home, platform })).filter((r) => io.exists(r.dir));
  const out = [];
  for (const assistant of opts.catalogue ?? BUILT_IN_ASSISTANTS) {
    const found = roots.filter((r) => assistant.browsers.includes(r.browser));
    if (!found.length) continue;
    const policy = assistant.policy ? readManagedPolicy(assistant.policy, { platform, io, root: opts.policyRoot }) : null;
    if (policy?.state === 'disabled-by-policy') continue;
    const state = policy ? policy.state : 'setting-not-read';
    out.push({
      type: 'AI_TOOL',
      name: assistant.name,
      identifier: `browser-assistant:${assistant.vendor}`,
      vendor: assistant.vendor,
      metadata: {
        category: 'browser-assistant',
        categoryLabel: 'Built-In Browser Assistant',
        aiFeature: 'built-in',
        aka: assistant.aka,
        builtInTo: found.map((r) => r.label),
        detectedAt: found[0].dir,
        state,
        stateLabel: STATE_LABEL[state] ?? state,
        ...(policy ? { policyName: policy.name, policyRead: policy.read } : {}),
        ...(policy?.sources ? { policyFiles: policy.sources } : {}),
      },
    });
  }
  return out;
}
