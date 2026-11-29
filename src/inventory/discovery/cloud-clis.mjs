import { readdirSync } from 'node:fs';
import path from 'node:path';
import { parseYaml } from '../../core/yaml-lite.mjs';
import { exists, firstExisting, readJson, readText } from './fs-read.mjs';
import { userDirs } from './platform.mjs';

const SECRET_KEYS =
  /^(aws_secret_access_key|aws_session_token|password|client_secret|oauth_token|token|refresh_token|access_token|private_key|id_token)$/i;

function safeValue(key, value) {
  if (SECRET_KEYS.test(String(key ?? '').trim())) return null;
  const v = String(value ?? '').trim();
  return v.length > 200 ? v.slice(0, 200) : v;
}

function parseIni(text) {
  const out = {};
  let section = '';
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const head = /^\[(.+)\]$/.exec(line);
    if (head) {
      section = head[1].trim();
      out[section] = out[section] ?? {};
      continue;
    }
    const eq = line.indexOf('=');
    if (eq < 0 || !section) continue;
    const key = line.slice(0, eq).trim();
    const value = safeValue(key, line.slice(eq + 1));
    out[section] = out[section] ?? {};
    out[section][key] = value;
  }
  return out;
}

function readYaml(file) {
  try {
    const doc = parseYaml(readText(file) ?? '');
    return doc && typeof doc === 'object' && !Array.isArray(doc) ? doc : null;
  } catch {
    return null;
  }
}

const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

const listOf = (v) => (Array.isArray(v) ? v.filter(isMap) : []);

const scalar = (key, v) => (typeof v === 'string' || typeof v === 'number' ? safeValue(key, v) || null : null);

const envPath = (own, name) => (own && process.env[name] ? process.env[name] : null);

function hostOf(url) {
  try {
    return new URL(String(url)).hostname || null;
  } catch {
    return null;
  }
}

function programOf(command) {
  if (typeof command !== 'string' || !command.trim()) return null;
  return command.trim().split(/\s+/)[0].split(/[\\/]/).pop().replace(/\.(exe|cmd|bat|ps1)$/i, '') || null;
}

function listDir(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

export const CLOUD_CLI_VENDORS = [
  { vendor: '1password' }, { vendor: 'aws' }, { vendor: 'azure' }, { vendor: 'cargo' },
  { vendor: 'databricks' }, { vendor: 'digitalocean' }, { vendor: 'docker' }, { vendor: 'env' },
  { vendor: 'gcp' }, { vendor: 'github' }, { vendor: 'kubernetes' }, { vendor: 'mysql' },
  { vendor: 'netrc' }, { vendor: 'npm' }, { vendor: 'oracle' }, { vendor: 'postgres' },
  { vendor: 'pypi' }, { vendor: 'snowflake' }, { vendor: 'ssh' }, { vendor: 'terraform' },
  { vendor: 'vault' },
];

const asset = (name, vendor, identifier, metadata) => ({
  type: 'CLOUD_CLI',
  name,
  identifier,
  vendor,
  metadata: { category: 'cloud-cli', ...metadata },
});


function azure(HOME, own) {
  const file = path.join(envPath(own, 'AZURE_CONFIG_DIR') || path.join(HOME, '.azure'), 'azureProfile.json');
  if (!exists(file)) return [];
  const profile = readJson(file);
  const subs = Array.isArray(profile?.subscriptions) ? profile.subscriptions : [];
  if (!subs.length) return [asset('Azure CLI', 'azure', file, { provider: 'azure', principal: null, note: 'installed, no subscription in its profile' })];

  return subs.slice(0, 20).map((s) =>
    asset('Azure CLI', 'azure', `${file}#${s.id ?? s.name ?? ''}`, {
      provider: 'azure',
      principal: s?.user?.name ?? null,
      principalType: s?.user?.type ?? null,
      account: s?.name ?? null,
      accountId: s?.id ?? null,
      isDefault: !!s?.isDefault,
      state: s?.state ?? null,
      tenantId: s?.tenantId ?? null,
    }),
  );
}

/** AWS. Profiles, the account/role they assume, and whether a static key sits here. */
const ARN_ACCOUNT = /^arn:aws[a-z-]*:iam::(\d{12}):/;

function awsProfileOf(section) {
  if (section === 'default') return 'default';
  const m = /^profile\s+(.+)$/.exec(section);
  return m ? m[1].trim() : null;
}

function aws(HOME, own) {
  const cfgFile = envPath(own, 'AWS_CONFIG_FILE') || path.join(HOME, '.aws', 'config');
  const credFile = envPath(own, 'AWS_SHARED_CREDENTIALS_FILE') || path.join(HOME, '.aws', 'credentials');
  if (!exists(cfgFile) && !exists(credFile)) return [];

  const cfg = parseIni(readText(cfgFile) ?? '');
  const creds = parseIni(readText(credFile) ?? '');
  const names = new Set([
    ...Object.keys(cfg).map(awsProfileOf).filter(Boolean),
    ...Object.keys(creds),
  ]);

  return [...names].slice(0, 20).map((profileName) => {
    const c = cfg[`profile ${profileName}`] ?? (profileName === 'default' ? cfg.default : null) ?? {};
    const k = creds[profileName] ?? {};
    const session = c.sso_session ? cfg[`sso-session ${c.sso_session}`] ?? {} : {};
    const accountId = c.sso_account_id ?? ARN_ACCOUNT.exec(c.role_arn ?? '')?.[1] ?? null;
    const ssoStartUrl = c.sso_start_url ?? session.sso_start_url ?? null;
    return asset('AWS CLI', 'aws', `${credFile}#${profileName}`, {
      provider: 'aws',
      profile: profileName,
      principal: c.role_arn ?? c.sso_role_name ?? null,
      accountId,
      account: accountId ?? ssoStartUrl ?? null,
      region: c.region ?? null,
      ssoStartUrl,
      sourceProfile: c.source_profile ?? null,
      ssoSession: c.sso_session ?? null,
      hasStaticKey: Object.prototype.hasOwnProperty.call(k, 'aws_access_key_id'),
    });
  });
}

function gcp(HOME, APPDATA, own) {
  const dir = firstExisting([envPath(own, 'CLOUDSDK_CONFIG'), path.join(APPDATA, 'gcloud'), path.join(HOME, '.config', 'gcloud')]);
  if (!dir) return [];
  const cfgDir = path.join(dir, 'configurations');
  const active = (readText(path.join(dir, 'active_config')) ?? '').trim() || 'default';
  const names = listDir(cfgDir)
    .filter((n) => n.startsWith('config_') && n.length > 7)
    .map((n) => n.slice(7))
    .sort((a, b) => Number(b === active) - Number(a === active) || a.localeCompare(b))
    .slice(0, 10);
  return names.map((name) => {
    const file = path.join(cfgDir, `config_${name}`);
    const core = parseIni(readText(file) ?? '').core ?? {};
    return asset('gcloud CLI', 'gcp', file, {
      provider: 'gcp',
      principal: core.account ?? null,
      account: core.project ?? null,
      accountId: core.project ?? null,
      configuration: name,
      isDefault: name === active,
    });
  });
}

const KUBE_STATIC_KEYS = ['token', 'tokenFile', 'client-key-data', 'client-key', 'password'];

function kubernetes(HOME, own) {
  const fromEnv = (envPath(own, 'KUBECONFIG') ?? '').split(path.delimiter).find((p) => p && exists(p));
  const file = fromEnv || firstExisting([path.join(HOME, '.kube', 'config')]);
  if (!file) return [];
  const doc = readYaml(file) ?? {};
  const current = scalar('current-context', doc['current-context']);
  const contexts = listOf(doc.contexts);
  const ctx = contexts.find((c) => c.name === current)?.context;
  const context = isMap(ctx) ? ctx : {};
  const userName = scalar('user', context.user);
  const clusterName = scalar('cluster', context.cluster);
  const entry = listOf(doc.users).find((u) => u.name === userName)?.user;
  const user = isMap(entry) ? entry : {};
  const cluster = listOf(doc.clusters).find((c) => c.name === clusterName)?.cluster;
  const authProvider = isMap(user['auth-provider']) ? scalar('name', user['auth-provider'].name) : null;
  return [
    asset('kubectl', 'kubernetes', file, {
      provider: 'kubernetes',
      principal: userName,
      account: current,
      accountId: current,
      currentContext: current,
      cluster: clusterName,
      server: isMap(cluster) ? hostOf(cluster.server) : null,
      namespace: scalar('namespace', context.namespace),
      authVia: (isMap(user.exec) ? programOf(user.exec.command) : null) ?? authProvider,
      contextCount: contexts.length,
      hasStaticKey: KUBE_STATIC_KEYS.some((k) => k in user),
    }),
  ];
}

function github(HOME, APPDATA, own) {
  const file = firstExisting([
    envPath(own, 'GH_CONFIG_DIR') && path.join(envPath(own, 'GH_CONFIG_DIR'), 'hosts.yml'),
    envPath(own, 'XDG_CONFIG_HOME') && path.join(envPath(own, 'XDG_CONFIG_HOME'), 'gh', 'hosts.yml'),
    path.join(APPDATA, 'GitHub CLI', 'hosts.yml'),
    path.join(HOME, '.config', 'gh', 'hosts.yml'),
  ]);
  if (!file) return [];
  const hosts = Object.entries(readYaml(file) ?? {}).filter(([, h]) => isMap(h));
  if (!hosts.length) return [asset('GitHub CLI', 'github', file, { provider: 'github', principal: null, account: null, hasStaticKey: false })];
  return hosts.slice(0, 10).map(([host, h]) => {
    const users = isMap(h.users) ? Object.keys(h.users) : [];
    const principal = scalar('user', h.user);
    return asset('GitHub CLI', 'github', `${file}#${host}`, {
      provider: 'github',
      principal,
      account: host,
      accounts: [...new Set([principal, ...users].filter(Boolean))].slice(0, 20),
      hasStaticKey: 'oauth_token' in h || users.some((u) => isMap(h.users[u]) && 'oauth_token' in h.users[u]),
    });
  });
}

function terraform(HOME) {
  const rc = [path.join(HOME, '.terraformrc'), path.join(HOME, 'terraform.rc')].find(exists);
  const tfc = path.join(HOME, '.terraform.d', 'credentials.tfrc.json');
  const out = [];
  if (rc) out.push(asset('Terraform', 'terraform', rc, { provider: 'terraform', principal: null, hasStaticKey: /token\s*=/.test(readText(rc) ?? '') }));
  if (exists(tfc)) {
    const j = readJson(tfc);
    for (const host of Object.keys(j?.credentials ?? {}).slice(0, 10)) {
      out.push(asset('Terraform Cloud', 'terraform', tfc + '#' + host, { provider: 'terraform', account: host, principal: null, hasStaticKey: true }));
    }
  }
  return out;
}

function docker(HOME) {
  const file = path.join(HOME, '.docker', 'config.json');
  if (!exists(file)) return [];
  const j = readJson(file);
  const auths = isMap(j?.auths) ? j.auths : {};
  const helpers = isMap(j?.credHelpers) ? j.credHelpers : {};
  const store = typeof j?.credsStore === 'string' ? j.credsStore : null;
  const regs = Object.keys(auths).slice(0, 15);
  if (!regs.length) return [asset('Docker', 'docker', file, { provider: 'registry', principal: null, credsStore: store })];
  const inline = (e) => isMap(e) && ((typeof e.auth === 'string' && e.auth.length > 0) || (typeof e.identitytoken === 'string' && e.identitytoken.length > 0));
  return regs.map((r) =>
    asset('Docker registry', 'docker', file + '#' + r, {
      provider: 'registry',
      account: r,
      principal: null,
      credsStore: typeof helpers[r] === 'string' ? helpers[r] : store,
      hasStaticKey: inline(auths[r]),
    }),
  );
}

const withoutUserinfo = (url) => String(url).replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@\s]*@/i, '$1');

function packageRegistries(HOME) {
  const out = [];
  const npmrc = path.join(HOME, '.npmrc');
  if (exists(npmrc)) {
    const t = readText(npmrc) ?? '';
    const reg = /registry\s*=\s*(\S+)/.exec(t);
    out.push(asset('npm', 'npm', npmrc, { provider: 'registry', account: reg ? withoutUserinfo(reg[1]) : 'registry.npmjs.org', principal: null, hasStaticKey: /_authToken\s*=|:_password\s*=|^\s*_auth\s*=/m.test(t) || /:\/\/[^/@\s]+@/.test(reg?.[1] ?? '') }));
  }
  const pypirc = path.join(HOME, '.pypirc');
  if (exists(pypirc)) {
    const ini = parseIni(readText(pypirc) ?? '');
    for (const name of Object.keys(ini).filter((k) => k !== 'distutils').slice(0, 6)) {
      const sect = ini[name] ?? {};
      out.push(asset('PyPI', 'pypi', pypirc + '#' + name, { provider: 'registry', account: name, principal: sect.username ?? null, hasStaticKey: 'password' in sect }));
    }
  }
  const cargo = path.join(HOME, '.cargo', 'credentials.toml');
  if (exists(cargo)) out.push(asset('crates.io', 'cargo', cargo, { provider: 'registry', principal: null, hasStaticKey: true }));
  return out;
}

function databases(HOME) {
  const out = [];
  const pgpass = path.join(HOME, '.pgpass');
  if (exists(pgpass)) {
    for (const line of (readText(pgpass) ?? '').split(/\r?\n/).slice(0, 40)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const parts = t.split(':');
      const [host, port, db, user] = parts;
      out.push(
        asset('PostgreSQL', 'postgres', pgpass + '#' + host + ':' + port + ':' + db, {
          provider: 'database',
          account: (host ?? '') + ':' + (port ?? '') + '/' + (db ?? ''),
          principal: user ?? null,
          hasStaticKey: parts.length >= 5,
        }),
      );
    }
  }
  const mycnf = path.join(HOME, '.my.cnf');
  if (exists(mycnf)) {
    const c = parseIni(readText(mycnf) ?? '').client ?? {};
    out.push(asset('MySQL', 'mysql', mycnf, { provider: 'database', account: c.host ?? null, principal: c.user ?? null, hasStaticKey: 'password' in c }));
  }
  return out;
}


function ssh(HOME) {
  const dir = path.join(HOME, '.ssh');
  if (!exists(dir)) return [];
  const hosts = [];
  for (const line of (readText(path.join(dir, 'config')) ?? '').split(/\r?\n/)) {
    const m = /^\s*Host\s+(.+)$/i.exec(line);
    if (m) hosts.push(...m[1].trim().split(/\s+/).filter((h) => h && h !== '*'));
  }
  const keys = ['id_rsa', 'id_ed25519', 'id_ecdsa'].filter((k) => exists(path.join(dir, k)));
  if (!hosts.length && !keys.length) return [];
  return [
    asset('SSH', 'ssh', dir, {
      provider: 'ssh',
      principal: null,
      account: hosts.slice(0, 15).join(', ') || null,
      hostCount: hosts.length,
      hasStaticKey: keys.length > 0,
    }),
  ];
}


function brokers(HOME) {
  const out = [];
  const vault = path.join(HOME, '.vault-token');
  if (exists(vault)) out.push(asset('HashiCorp Vault', 'vault', vault, { provider: 'broker', principal: null, hasStaticKey: true }));
  const op = path.join(HOME, '.config', 'op', 'config');
  if (exists(op)) {
    const j = readJson(op);
    const acct = Array.isArray(j?.accounts) ? j.accounts[0] : null;
    out.push(asset('1Password CLI', '1password', op, { provider: 'broker', principal: acct?.email ?? null, account: acct?.url ?? null }));
  }
  return out;
}

function otherClouds(HOME) {
  const out = [];
  const simple = [
    { name: 'Databricks', vendor: 'databricks', file: path.join(HOME, '.databrickscfg'), provider: 'databricks' },
    { name: 'Snowflake CLI', vendor: 'snowflake', file: path.join(HOME, '.snowflake', 'config'), provider: 'snowflake' },
    { name: 'OCI CLI', vendor: 'oracle', file: path.join(HOME, '.oci', 'config'), provider: 'oci' },
    { name: 'doctl', vendor: 'digitalocean', file: path.join(HOME, '.config', 'doctl', 'config.yaml'), provider: 'digitalocean' },
  ];
  for (const c of simple) {
    if (!exists(c.file)) continue;
    const ini = parseIni(readText(c.file) ?? '');
    const first = Object.keys(ini)[0];
    const sect = ini[first] ?? {};
    out.push(
      asset(c.name, c.vendor, c.file, {
        provider: c.provider,
        account: sect.host ?? sect.tenancy ?? first ?? null,
        principal: sect.user ?? sect.username ?? null,
        hasStaticKey: 'token' in sect || 'password' in sect || 'key_file' in sect,
      }),
    );
  }
  const netrc = [path.join(HOME, '.netrc'), path.join(HOME, '_netrc')].find(exists);
  if (netrc) {
    const machines = [...(readText(netrc) ?? '').matchAll(/machine\s+(\S+)/gi)].map((m) => m[1]).slice(0, 15);
    for (const m of machines) out.push(asset('netrc credential', 'netrc', netrc + '#' + m, { provider: 'netrc', account: m, principal: null, hasStaticKey: true }));
  }
  return out;
}


const ENV_CRED_NAMES =
  /\b(AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|AWS_SESSION_TOKEN|AWS_PROFILE|AZURE_CLIENT_ID|AZURE_CLIENT_SECRET|AZURE_TENANT_ID|GOOGLE_APPLICATION_CREDENTIALS|GCLOUD_PROJECT|KUBECONFIG|VAULT_TOKEN|DATABRICKS_TOKEN|SNOWFLAKE_ACCOUNT|DIGITALOCEAN_ACCESS_TOKEN|GITHUB_TOKEN|GH_TOKEN|NPM_TOKEN|DOCKER_PASSWORD|ARM_CLIENT_ID|ARM_CLIENT_SECRET|ARM_SUBSCRIPTION_ID|AZURE_SUBSCRIPTION_ID|AWS_ROLE_ARN|AWS_WEB_IDENTITY_TOKEN_FILE|GOOGLE_CREDENTIALS|CLOUDSDK_CONFIG)\b/g;

const SHELL_PROFILES = [
  '.bashrc',
  '.bash_profile',
  '.zshrc',
  '.profile',
  '.zprofile',
  path.join('.config', 'fish', 'config.fish'),
  ...['Documents', path.join('OneDrive', 'Documents')].flatMap((d) => [
    path.join(d, 'PowerShell', 'Microsoft.PowerShell_profile.ps1'),
    path.join(d, 'WindowsPowerShell', 'Microsoft.PowerShell_profile.ps1'),
  ]),
];

function envAuth(HOME, own = true) {
  const names = new Set();
  for (const f of SHELL_PROFILES.map((n) => path.join(HOME, n))) {
    if (!exists(f)) continue;
    for (const m of (readText(f) ?? '').matchAll(ENV_CRED_NAMES)) names.add(m[1]);
  }

  for (const k of own ? Object.keys(process.env) : []) {
    ENV_CRED_NAMES.lastIndex = 0;
    if (ENV_CRED_NAMES.test(k)) names.add(k);
  }
  if (!names.size) return [];
  return [
    asset('Environment credentials', 'env', 'env://cloud-credentials', {
      provider: 'env',
      principal: null,
      variables: [...names].sort().slice(0, 30),
      hasStaticKey: true,
    }),
  ];
}


export function discoverCloudClis(opts = {}) {
  const { HOME, APPDATA, own } = userDirs(opts.home);
  return [
    ...azure(HOME, own),
    ...aws(HOME, own),
    ...gcp(HOME, APPDATA, own),
    ...kubernetes(HOME, own),
    ...github(HOME, APPDATA, own),
    ...terraform(HOME),
    ...docker(HOME),
    ...packageRegistries(HOME),
    ...databases(HOME),
    ...ssh(HOME),
    ...brokers(HOME),
    ...otherClouds(HOME),
    ...envAuth(HOME, own),
  ];
}

export const __test = { parseIni, safeValue, SECRET_KEYS, ENV_CRED_NAMES, programOf, hostOf };
