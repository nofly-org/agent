import { pathScope } from './agent-permissions/permission-vocabulary.mjs';

export const COPILOT_CONTEXT_RE = /(?:^|\/)(?:\.github\/copilot-instructions\.md|[^/]+\.(?:prompt|instructions|chatmode|agent)\.md)$/i;

const NOT_A_SECRET_RE = /(?:\.(?:example|sample|template|tmpl|dist|defaults?|pub)|(?:^|\/)known_hosts|(?:^|\/)\.ssh\/(?:config|authorized_keys)|(?:^|\/)\.aws\/config)$/i;

const MORE_CREDENTIAL_FILES_RE = /(?:^|\/)(?:\.config\/gh\/hosts\.ya?ml|\.vault-token|\.pgpass|\.my\.cnf|\.s3cfg|\.boto|credentials\.tfrc\.json|\.htpasswd|secrets?\.(?:ya?ml|json|toml)|credentials\.json|client[_-]?secrets?[\w.-]{0,64}\.json|service[_-]?account[\w.-]{0,64}\.json|[\w.-]{0,64}(?:private[_-]?key|privkey)[\w.-]{0,64}\.pem|[\w.-]{1,128}\.(?:p12|pfx|jks|keystore|key))$/i;

export const SHELL_HISTORY_RE = /(?:^|\/)(?:\.(?:bash|zsh|sh|ksh|python|psql|mysql|sqlite|node_repl|irb|rediscli)_history|\.histfile|ConsoleHost_history\.txt)$/i;

export function isCredentialFile(ref        )          {
  const p = ref.trim().replace(/\\/g, '/').replace(/^\$\{?HOME\}?(?=\/)/, '~');
  if (!p || NOT_A_SECRET_RE.test(p)) return false;
  if (/(?:^|\/)\.npmrc$/i.test(p) && !/^(?:~|\/|[A-Za-z]:\/)/.test(p)) return false;
  return pathScope(p) === 'sensitive' || MORE_CREDENTIAL_FILES_RE.test(p);
}

export const HASH_FILE_RE = /(?:^|[\s(])#file:(?:\x60([^\x60\n]{1,200})\x60|([^\s)\]\x60'"]{1,200}))/g;

const INCLUDE_SYNTAX                                                            = [
  { re: /#\[\[file:([^\]\n]{1,200})\]\]/g, how: 'a #[[file:]] include' },
  { re: /@\{([^}\n]{1,200})\}/g, how: 'an @{...} file injection' },
  { re: HASH_FILE_RE, how: 'a #file: reference', only: 'copilot' },
  { re: /(?<!!)\[[^\]\n]{0,200}\]\(<?([^)\s>]{1,200}?)>?(?:\s+"[^"\n]*")?\)/g, how: 'a Markdown link the agent attaches', only: 'copilot' },
  { re: /(?:^|[\s(<"'])@((?:~|\.{1,2})?\/?(?:[\w.@-]+\/)*[\w.@-]*[\w@-])/g, how: 'an @ import', only: 'rules' },
];

export function credentialIncludes(text        , path        , atRefs         )                      {
  const copilot = COPILOT_CONTEXT_RE.test(String(path ?? '').replace(/\\/g, '/'));
  const prose = text
    .replace(/^(?<![\n\r\u2028\u2029][^\S\n\r\u2028\u2029]*[\r\u2028\u2029])[^\S\n]*(```|~~~)[\s\S]*?^(?<![\n\r\u2028\u2029][^\S\n\r\u2028\u2029]*[\r\u2028\u2029])[^\S\n]*\1/gm, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(?<!#file:)\x60[^\x60\n]*\x60/g, (m) => ' '.repeat(m.length));
  const seen = new Set        ();
  const out                      = [];
  for (const { re, how, only } of INCLUDE_SYNTAX) {
    if ((only === 'copilot' && !copilot) || (only === 'rules' && !atRefs)) continue;
    for (const m of prose.matchAll(re)) {
      const ref = (m[1] ?? m[2] ?? '').trim();
      if (!ref || seen.has(ref) || /^[a-z][\w+.-]*:/i.test(ref)) continue;
      const history = SHELL_HISTORY_RE.test(ref.replace(/\\/g, '/'));
      if (!history && !isCredentialFile(ref)) continue;
      seen.add(ref);
      out.push({ ref, how, ...(history ? { history } : {}) });
    }
  }
  return out;
}

