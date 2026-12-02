import { TRUSTED_INSTALLER_ID, printedOnly, tierSeverity, trustedInstallerSource } from './shell.mjs';

const STAGED_LOOPBACK_RE = /^(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|0\.0\.0\.0|\[::1\]|::1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/i;

const STAGED_METADATA_HOSTS = new Set(['169.254.169.254', 'metadata.google.internal']);

function targetsExternalNetwork(line) {
  const urls = line.match(/https?:\/\/[^\s'"`;|)&]+/gi);
  if (!urls?.length) return true;
  return urls.some((raw) => {
    let host;
    try { host = new URL(raw).hostname.toLowerCase(); } catch { return true; }
    if (STAGED_METADATA_HOSTS.has(host)) return true;
    return !STAGED_LOOPBACK_RE.test(host);
  });
}

const FETCH_TO_FILE = [
  /\b(?:curl|wget)\b[^\n;|&]{0,200}?(?:(?<=\s)-[A-Za-z]*[oO]|--output(?:-document)?)[= ]\s*["']?([^\s"'>;|&]+)/gi,
  /\b(?:curl|wget)\b[^\n;|&]{0,200}?>\s*["']?([^\s"'>;|&]+)/gi,
  /\b(?:invoke-webrequest|iwr|curl)\b[^\n;|&]{0,200}?-outfile\s+["']?([^\s"';|&]+)/gi,
];

const BARE_WGET_RE = /\bwget\b(?![^\n;|&]{0,200}(?:-O|--output-document))[^\n;|&]{0,200}?(https?:\/\/[^\s"';|&]+)/gi;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function execPattern(target) {
  const full = escapeRe(target);
  const base = escapeRe(target.replace(/^.*\//, ''));
  const p = `(?:${full}|(?:\\./|/tmp/|~/|\\$\\w+/)?${base})`;
  return new RegExp(
    `\\bchmod\\b[^\\n;|&]{0,40}\\+x[^\\n;|&]{0,40}${p}` +
      `|\\bchmod\\b[^\\n;|&]{0,40}\\b[0-7]*[1357]\\b[^\\n;|&]{0,40}${p}` +
      `|(?:^|[\\n;&|]\\s*|\\bsudo\\s+)(?:ba|z|k|da)?sh\\s+[^\\n]{0,40}${p}` +
      `|(?:^|[\\n;&|]\\s*|\\bsudo\\s+)(?:python[0-9.]*|node|perl|ruby|php|pwsh|powershell)\\s+[^\\n]{0,40}${p}` +
      `|(?:^|[\\n;&|]\\s*)(?:\\.|source)\\s+${p}` +
      `|(?:^|[\\n;&|]\\s*|&&\\s*)(?:sudo\\s+)?\\./${base}\\b`,
    'i',
  );
}

export function scanStagedFetchExec(text, skipLine, tier) {
  if (!text) return [];
  const targets = new Map();
  const record = (name, at, stmt) => {
    if (!name || targets.has(name)) return;
    if (/^\/dev\/(null|stdout|stderr)$/i.test(name)) return;
    if (!targetsExternalNetwork(stmt)) return;
    targets.set(name, { at, trusted: trustedInstallerSource(stmt) });
  };
  const skipped = (at) => {
    const start = text.lastIndexOf('\n', at - 1) + 1;
    const end = text.indexOf('\n', at);
    const line = text.slice(start, end === -1 ? undefined : end);
    return printedOnly(line, at - start) || !!skipLine?.(line);
  };
  for (const re of FETCH_TO_FILE) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const at = m.index ?? 0;
      if (skipped(at)) continue;
      record(m[1], at, m[0]);
    }
  }
  BARE_WGET_RE.lastIndex = 0;
  for (const m of text.matchAll(BARE_WGET_RE)) {
    const at = m.index ?? 0;
    if (skipped(at)) continue;
    let base = '';
    try { base = new URL(m[1]).pathname.split('/').filter(Boolean).pop() ?? ''; } catch { continue; }
    record(base, at, m[0]);
  }
  let trustedTarget = null;
  for (const [target, { at, trusted }] of targets) {
    if (!execPattern(target).test(text.slice(at))) continue;
    if (tier && trusted) {
      trustedTarget ??= target;
      continue;
    }
    return [{ name: 'Downloads a file and then executes it (staged fetch-to-execute)', re: new RegExp(escapeRe(target), 'i'), severity: 'CRITICAL' }];
  }
  if (tier && trustedTarget) {
    return [{ id: TRUSTED_INSTALLER_ID, name: 'Downloads a known vendor installer or a published release and then runs it (staged)', re: new RegExp(escapeRe(trustedTarget), 'i'), severity: tierSeverity(tier) }];
  }
  return [];
}
