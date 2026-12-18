import path from 'node:path';
import { readJson, readText } from './fs-read.mjs';

function emailFacts(email) {
  if (typeof email !== 'string') return {};
  const e = email.trim().slice(0, 254);
  const m = /^[^@\s]+@([^@\s]+\.[^@\s]+)$/.exec(e);
  return m ? { email: e, emailDomain: m[1].toLowerCase() } : {};
}

function str(v, max = 120) {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
}

function prune(o) {
  const out = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') out[k] = v;
  return Object.keys(out).length ? out : null;
}

export function jwtPayload(token) {
  if (typeof token !== 'string') return null;
  const part = token.split('.')[1];
  if (!part || part.length > 20_000) return null;
  try {
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

function claudeAccount(HOME, io) {
  const file = path.join(HOME, '.claude.json');
  const j = io.readJson(file);
  if (!j || typeof j !== 'object') return null;
  const o = j.oauthAccount && typeof j.oauthAccount === 'object' ? j.oauthAccount : null;
  const method = o ? 'subscription' : (typeof j.primaryApiKey === 'string' && j.primaryApiKey ? 'api-key' : undefined);
  return prune({
    ...emailFacts(o?.emailAddress),
    displayName: str(o?.displayName),
    organization: str(o?.organizationName),
    organizationRole: str(o?.organizationRole, 40),
    workspaceRole: str(o?.workspaceRole, 40),
    plan: str(o?.billingType, 60),
    authMethod: method,
    source: method ? file : undefined,
  });
}

function codexAccount(HOME, io) {
  const file = path.join(HOME, '.codex', 'auth.json');
  const j = io.readJson(file);
  if (!j || typeof j !== 'object') return null;
  const claims = jwtPayload(j.tokens?.id_token) || {};
  const auth = claims['https://api.openai.com/auth'] || {};
  const orgs = Array.isArray(auth.organizations) ? auth.organizations : [];
  const defaultOrg = orgs.find((x) => x?.is_default) || orgs[0];
  const method = j.tokens ? 'chatgpt' : (typeof j.OPENAI_API_KEY === 'string' && j.OPENAI_API_KEY ? 'api-key' : undefined);
  return prune({
    ...emailFacts(claims.email),
    plan: str(auth.chatgpt_plan_type, 40),
    organization: str(defaultOrg?.title),
    organizationRole: str(defaultOrg?.role, 40),
    authMethod: method,
    source: method ? file : undefined,
  });
}

function geminiAccount(HOME, io) {
  const accounts = io.readJson(path.join(HOME, '.gemini', 'google_accounts.json'));
  const settings = io.readJson(path.join(HOME, '.gemini', 'settings.json')) || {};
  const selected = settings?.security?.auth?.selectedType ?? settings?.selectedAuthType;
  const method = { 'oauth-personal': 'google-sign-in', 'gemini-api-key': 'api-key', 'vertex-ai': 'vertex-ai', 'cloud-shell': 'cloud-shell', 'compute-default-credentials': 'cloud-credentials' }[selected] ?? str(selected, 40);
  return prune({
    ...emailFacts(accounts?.active),
    authMethod: method,
    source: accounts?.active ? path.join(HOME, '.gemini', 'google_accounts.json') : undefined,
  });
}

function copilotAccount(HOME, io, platform, env) {
  const dirs = [path.join(HOME, '.config', 'github-copilot')];
  if (platform === 'win32') dirs.push(path.join(env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local'), 'github-copilot'));
  for (const dir of dirs) {
    for (const name of ['apps.json', 'hosts.json']) {
      const j = io.readJson(path.join(dir, name));
      if (!j || typeof j !== 'object') continue;
      for (const [key, v] of Object.entries(j)) {
        const login = str(v?.user, 60);
        if (!login) continue;
        const host = key.split(':')[0];
        return prune({ login, host: host && host !== 'github.com' ? host.slice(0, 120) : undefined, authMethod: 'github', source: path.join(dir, name) });
      }
    }
  }
  const cli = io.readJson(path.join(HOME, '.copilot', 'config.json'));
  const user = cli?.last_logged_in_user || (Array.isArray(cli?.logged_in_users) ? cli.logged_in_users[0] : null);
  if (user?.login) {
    const host = typeof user.host === 'string' ? user.host.replace(/^https?:\/\//, '') : '';
    return prune({ login: str(user.login, 60), host: host && host !== 'github.com' ? host.slice(0, 120) : undefined, authMethod: 'github', source: path.join(HOME, '.copilot', 'config.json') });
  }
  return null;
}

function qwenAccount(HOME, io) {
  const settings = io.readJson(path.join(HOME, '.qwen', 'settings.json')) || {};
  const selected = settings?.security?.auth?.selectedType ?? settings?.selectedAuthType;
  const oauth = io.readText(path.join(HOME, '.qwen', 'oauth_creds.json'), 200) != null;
  return prune({ authMethod: str(selected, 40) ?? (oauth ? 'qwen-oauth' : undefined), source: oauth ? path.join(HOME, '.qwen', 'oauth_creds.json') : undefined });
}

const READERS = {
  'claude-code': claudeAccount,
  codex: codexAccount,
  gemini: geminiAccount,
  copilot: copilotAccount,
  'qwen-code': qwenAccount,
};

export function agentAccount(vendor, HOME, opts = {}) {
  const read = READERS[vendor];
  if (!read || !HOME) return null;
  const io = opts.io ?? { readJson, readText };
  try {
    return read(HOME, io, opts.platform ?? process.platform, opts.env ?? {});
  } catch {
    return null;
  }
}
