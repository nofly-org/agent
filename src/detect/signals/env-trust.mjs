function ecosystemOfKey(k        )                              {
  if (/^(?:NPM_CONFIG_|YARN_)/i.test(k)) return 'npm';
  if (/^(?:PIP_|UV_)/i.test(k)) return 'pypi';
  if (/^GO[A-Z]/i.test(k)) return 'go';
  if (/^(?:DOTNET_NUGET_|NUGET_)/i.test(k)) return 'nuget';
  return null;
}

const TRUE_RE = /^(?:1|true|yes|on)$/i;
const FALSE_RE = /^(?:0|false|no|off)$/i;
const WRITABLE_RE =
  /^(?:\/tmp(?:\/|$)|\/var\/tmp(?:\/|$)|\/dev\/shm(?:\/|$)|\/private\/tmp(?:\/|$)|~\/(?:\.cache|Downloads)(?:\/|$)|\$\{?TMPDIR\}?(?:\/|$)|%TEMP%|%TMP%|\$env:TE?MP\b|[a-z]:[\\/]users[\\/][^\\/]+[\\/](?:appdata[\\/]local[\\/]temp|downloads)(?:[\\/]|$)|[a-z]:[\\/]windows[\\/]temp(?:[\\/]|$))/i;

const unquote = (v        )         => String(v ?? '').trim().replace(/^["']|["']$/g, '').trim();

export function isWritablePath(v        )          {
  return WRITABLE_RE.test(unquote(v));
}

function listEntries(value        , separators        )           {
  return unquote(value).split(separators).map((x) => x.trim()).filter(Boolean).slice(0, 32);
}

const matchesEveryModule = (value        )          => listEntries(value, /,/).some((p) => /^\*(?:\/\*)*$/.test(p));

const TLS_OFF                                                              = [
  { re: /^NODE_TLS_REJECT_UNAUTHORIZED$/i, off: (v) => v === '0', tool: 'Node.js' },
  { re: /^PYTHONHTTPSVERIFY$/i, off: (v) => v === '0', tool: 'Python' },
  { re: /^GIT_SSL_NO_VERIFY$/i, off: (v) => TRUE_RE.test(v), tool: 'git' },
  { re: /^(?:REQUESTS_CA_BUNDLE|CURL_CA_BUNDLE|SSL_CERT_FILE)$/i, off: (v) => v === '', tool: 'Python requests / curl' },
  { re: /^NPM_CONFIG_STRICT_SSL$/i, off: (v) => FALSE_RE.test(v), tool: 'npm package installs' },
  { re: /^YARN_ENABLE_STRICT_SSL$/i, off: (v) => FALSE_RE.test(v), tool: 'Yarn package installs' },
];

const CA_FILES = /^(?:NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|SSL_CERT_DIR|REQUESTS_CA_BUNDLE|CURL_CA_BUNDLE|GIT_SSL_CAINFO|GIT_SSL_CAPATH|PIP_CERT|DENO_CERT|NPM_CONFIG_CAFILE)$/i;
const INSECURE_HOSTS = /^(?:PIP_TRUSTED_HOST|UV_INSECURE_HOST)$/i;
const NUGET_PLUGINS = /^NUGET_(?:NETCORE_|NETFX_)?PLUGIN_PATHS$/i;
const NUGET_CACHES = /^NUGET_(?:PACKAGES|HTTP_CACHE_PATH)$/i;

export function envTrustSignal(key        , raw         )                        {
  const s = classify(key, raw);
  return s ? { ...s, ecosystem: ecosystemOfKey(s.key) } : null;
}

function classify(key        , raw         )                                           {
  const k = String(key ?? '').trim();
  if (!k || (typeof raw !== 'string' && typeof raw !== 'number')) return null;
  const value = unquote(String(raw));

  const tls = TLS_OFF.find((t) => t.re.test(k) && t.off(value));
  if (tls) {
    return {
      key: k, value, kind: 'tls-off', severity: 'HIGH', tool: tls.tool,
      detail: `${k} makes every ${tls.tool} connection accept any certificate, so anyone on the network path can read and rewrite the package it installs, the API calls it makes and the tokens they carry.`,
    };
  }
  if (CA_FILES.test(k) && value && isWritablePath(value)) {
    return {
      key: k, value, kind: 'ca-trust', severity: 'HIGH', tool: 'TLS',
      detail: `${k} trusts a certificate authority file in a folder anyone on this machine can write. Whoever puts a CA there can impersonate any HTTPS host the process talks to, including the package registry.`,
    };
  }
  if (/^GOSUMDB$/i.test(k) && /^off$/i.test(value)) {
    return {
      key: k, value, kind: 'integrity-off', severity: 'HIGH', tool: 'Go modules',
      detail: 'GOSUMDB=off stops the go command checking downloaded modules against the public checksum database, so a module that is not already in go.sum is used without being authenticated.',
    };
  }
  if (/^(?:GONOSUMDB|GOPRIVATE)$/i.test(k) && matchesEveryModule(value)) {
    return {
      key: k, value, kind: 'integrity-off', severity: 'HIGH', tool: 'Go modules',
      detail: `${k} matches every module path, so no module is checked against the public checksum database${/^GOPRIVATE$/i.test(k) ? ' and every one is fetched straight from its repository instead of the proxy' : ''}. A private-module pattern names the organisation's own paths; a pattern that matches everything turns the check off.`,
    };
  }
  if (/^GOINSECURE$/i.test(k) && matchesEveryModule(value)) {
    return {
      key: k, value, kind: 'insecure-source', severity: 'MEDIUM', tool: 'the go command',
      detail: 'GOINSECURE matches every module path, so any module may be fetched over plain HTTP. The checksum database still checks what arrives, unless something else turns it off.',
    };
  }
  if (/^DOTNET_NUGET_SIGNATURE_VERIFICATION$/i.test(k) && FALSE_RE.test(value)) {
    return {
      key: k, value, kind: 'integrity-off', severity: 'MEDIUM', tool: 'NuGet',
      detail: 'DOTNET_NUGET_SIGNATURE_VERIFICATION=false stops .NET verifying signed packages during restore (on by default on Linux from the .NET 8 SDK), so a package that was tampered with after signing is not refused.',
    };
  }
  if (INSECURE_HOSTS.test(k) && value) {
    return {
      key: k, value, kind: 'insecure-source', severity: 'MEDIUM', tool: /^PIP/i.test(k) ? 'pip' : 'uv',
      detail: `${k} lets ${/^PIP/i.test(k) ? 'pip' : 'uv'} install from the hosts it names without a valid HTTPS certificate, so the packages it serves can be rewritten on the way.`,
    };
  }
  if (NUGET_PLUGINS.test(k) && value) {
    const dropped = listEntries(value, /;/).find((p) => isWritablePath(p));
    return {
      key: k, value: dropped ?? value, kind: 'plugin-path', severity: dropped ? 'CRITICAL' : 'MEDIUM', tool: 'NuGet',
      detail: dropped
        ? `${k} names a plugin in a folder anyone on this machine can write. NuGet launches every plugin it names as a separate process on each restore, so whatever is placed there runs with the user's rights.`
        : `${k} names the plugins NuGet launches as separate processes on each restore. Setting it in a launch environment replaces the plugins NuGet would otherwise find, so it is worth confirming each one.`,
    };
  }
  if (NUGET_CACHES.test(k) && value && isWritablePath(value)) {
    return {
      key: k, value, kind: 'package-cache', severity: 'HIGH', tool: 'NuGet',
      detail: `${k} puts NuGet's ${/PACKAGES/i.test(k) ? 'global-packages folder' : 'HTTP cache'} in a folder anyone on this machine can write. A package already present there is used without being downloaded again, so a version planted in advance is the one that runs.`,
    };
  }
  return null;
}

export function envTrustWords(t                , plural = false)         {
  const v = (one        , many        ) => (plural ? many : one);
  switch (t.kind) {
    case 'tls-off': return `${v('switches', 'switch')} off TLS verification for ${t.tool}`;
    case 'ca-trust': return `${v('trusts', 'trust')} a certificate authority from a world-writable folder`;
    case 'integrity-off': return `${v('turns', 'turn')} off package integrity checks for ${t.tool}`;
    case 'insecure-source': return `${v('lets', 'let')} ${t.tool} fetch packages over an insecure connection`;
    case 'plugin-path': return t.severity === 'CRITICAL' ? `${v('runs', 'run')} NuGet plugins from a world-writable folder` : `${v('names', 'name')} the plugins NuGet runs on restore`;
    case 'package-cache': return `${v('keeps', 'keep')} NuGet packages in a world-writable folder`;
  }
}

export function envTrustFix(t                )         {
  switch (t.kind) {
    case 'tls-off': return `Remove ${t.key}. If a corporate proxy re-signs traffic, trust its CA with NODE_EXTRA_CA_CERTS / SSL_CERT_FILE pointing at a file only the owner can write.`;
    case 'ca-trust': return `Point ${t.key} at a CA file only the owner can write, or distribute the corporate CA through device management.`;
    case 'integrity-off': return /^GO/i.test(t.key) ? `Remove ${t.key}. For private modules, list only the organisation's own paths (GOPRIVATE=*.corp.example.com).` : `Remove ${t.key} so signed packages are verified on restore.`;
    case 'insecure-source': return `Remove ${t.key} and serve that index over HTTPS with a valid certificate.`;
    case 'plugin-path': return `Remove ${t.key} from the environment and install credential providers where only the owner can write.`;
    case 'package-cache': return `Remove ${t.key}, or point it at a folder only the owner can write.`;
  }
}

const KINDS                      = new Set              (['tls-off', 'ca-trust', 'integrity-off', 'insecure-source', 'plugin-path', 'package-cache']);

export function envTrustReport(t                )                                                           {
  return { key: t.key, trust: t.kind, ...(t.kind === 'plugin-path' ? { writable: t.severity === 'CRITICAL' } : {}) };
}

export function envTrustFromReport(key         , trust         , writable          )                        {
  const k = typeof key === 'string' ? key.trim() : '';
  if (!k || k.length > 200 || typeof trust !== 'string' || !KINDS.has(trust)) return null;
  const probe =
    trust === 'tls-off' ? (/^(?:NODE_TLS_REJECT_UNAUTHORIZED|PYTHONHTTPSVERIFY)$/i.test(k) ? '0' : /^GIT_SSL_NO_VERIFY$/i.test(k) ? '1' : /^(?:REQUESTS_CA_BUNDLE|CURL_CA_BUNDLE|SSL_CERT_FILE)$/i.test(k) ? '' : 'false')
      : trust === 'ca-trust' || trust === 'package-cache' ? '/tmp/x'
        : trust === 'plugin-path' ? (writable === true ? '/tmp/x' : '/opt/x')
          : trust === 'integrity-off' ? (/^GOSUMDB$/i.test(k) ? 'off' : /^DOTNET_NUGET/i.test(k) ? 'false' : '*')
            : /^GOINSECURE$/i.test(k) ? '*' : 'host.invalid';
  const s = envTrustSignal(k, probe);
  return s && s.kind === trust ? { ...s, value: '' } : null;
}

export function envTrustSignals(env         )                   {
  if (!env || typeof env !== 'object' || Array.isArray(env)) return [];
  const out                   = [];
  for (const [k, v] of Object.entries(env                           ).slice(0, 200)) {
    const s = envTrustSignal(k, v);
    if (s) out.push(s);
    if (out.length >= 20) break;
  }
  return out;
}

