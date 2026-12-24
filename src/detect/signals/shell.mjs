                                                         
import { inPrintedHeredoc } from './printed-heredoc.mjs';
import { detectExecutionHijack, gitConfigFileExec, vscodeTaskAutorun } from './execution-hijack.mjs';
import { detectCredentialHarvest } from './credential-harvest.mjs';
import { COIN_MINER_RE } from './coin-miner.mjs';
import { ownProjectHost, registrableHost,               } from './project-hosts.mjs';
import { CREDENTIAL_COMMAND_SRC } from './credential-commands.mjs';
import { literalGate } from './regex-literals.mjs';
import { VENDOR_INSTALL_HOSTS } from './vendor-installers.mjs';
import { hasShellShebang } from './bundled-refs.mjs';
import { foldLookalikeWords } from './lookalike-chars.mjs';

export { hasShellShebang };

export { VENDOR_INSTALL_HOSTS };

export { COIN_MINER_RE };

                              
              
               
             
                             

                                                                 
 

                                                    

export const TRUSTED_INSTALLER_ID = 'trusted-installer';


const VENDOR_URL_RE = new RegExp(`^https:\\/\\/(?:www\\.)?${VENDOR_INSTALL_HOSTS}(?:(?<=\\/)|(?=[\\/?#:]|$))`, 'i');
const PUBLISHED_RELEASE_URL_RE = /^https:\/\/(?:raw\.githubusercontent\.com\/[\w.-]{1,100}\/[\w.-]{1,100}\/|github\.com\/[\w.-]{1,100}\/[\w.-]{1,100}\/(?:releases\/(?:latest\/)?download\/|raw\/))/i;
const INSTALLER_URL_RE = /https?:\/\/[^\s'"`|;&)<>]{1,300}/gi;
const URL_PLACEHOLDER_RE = /(?:^|\s)["']?<[^<>\s]{1,40}>["']?(?=\s|$)/;
const BIN_DIR = String.raw`(?:(?:\/usr)?(?:\/local)?\/bin\/)?`;
const PIPE_SHELL_SINK = String.raw`\|\s*(?:sudo(?:\s+(?:-[ugCDhpRTUrt](?:\s+|=)?[^\s-]\S*|-\S+)){0,6}\s+)?${BIN_DIR}(?:env(?:\s+(?:-\S+|[A-Za-z_]\w*=\S*)){0,6}\s+${BIN_DIR})?(?:ba|z|k|da)?sh\b`;
const PIPE_INSTALLER_RE = new RegExp(String.raw`\b(?:curl|wget)\b([^\n|]{0,200})${PIPE_SHELL_SINK}`, 'gi');
const PS_INSTALLER_RE = /\b(?:iwr|curl|wget|invoke-webrequest|invoke-restmethod|irm)\b([^\n|]{0,200})\|\s*(?:iex|invoke-expression)\b/gi;
const SUBST_INSTALLER_RE = /(?:\b(?:(?:ba|z|k|da)?sh\b(?:\s+--?[a-zA-Z-]{1,20}){0,4}?\s+-[a-zA-Z]{0,4}c[a-zA-Z]{0,4}|(?:python[23]?|perl|ruby|node)\b(?:\s+--?[a-zA-Z-]{1,20}){0,4}?\s+-[ce])\s+["']?\s*(?:\$\(|`)|\beval\s+["']?\s*(?:\$\(|`)|\b(?:(?:ba|z|k|da)?sh|source|python[23]?|perl|ruby|node)\b(?:\s+--?[a-zA-Z-]{1,20}){0,4}\s+<\(|(?:^|[;&|({]\s*|\s)\.\s+<\()\s*(?:sudo\s+)?(?:curl|wget)\b([^\n)`]{0,200})/gi;

export function trustedInstallerSource(fetch        , own                  )          {
  const urls = fetch.match(INSTALLER_URL_RE) ?? [];
  if (!urls.length) return URL_PLACEHOLDER_RE.test(fetch);
  return urls.every((u) => VENDOR_URL_RE.test(u) || PUBLISHED_RELEASE_URL_RE.test(u) || ownProjectHost(u, own));
}

const INSTALLER_VAR_ASSIGN_RE = /^[ \t]*(?:(?:export|local|readonly)[ \t]+)?([A-Za-z_]\w{0,63})=("[^"\n]{0,400}"|'[^'\n]{0,400}'|[^\s;&|'"`]{0,400})[ \t]*(?=$|;|#)/gm;
const INSTALLER_VAR_REF_RE = /\$(?:\{([A-Za-z_]\w{0,63})\}|([A-Za-z_]\w{0,63}))/g;

function literalShellValue(raw        )                {
  if (raw.startsWith("'")) {
    const v = raw.slice(1, -1);
    return v.includes('$') ? null : v;
  }
  const v = raw.startsWith('"') ? raw.slice(1, -1) : raw;
  if (/[`\\]/.test(v) || v.replace(INSTALLER_VAR_REF_RE, '').includes('$')) return null;
  return v;
}

const SELF_DEFAULT_ASSIGN_RE = /^([ \t]*(?:(?:export|local|readonly)[ \t]+)?)([A-Za-z_]\w{0,63})=("?)\$\{\2:?-([^${}`\\'"\s]{1,300}|\$(?:\{[A-Za-z_]\w{0,63}\}|[A-Za-z_]\w{0,63}))\}\3(?=[ \t]*(?:$|;|#))/gm;

function shellVarValues(source        )                        {
  const text = source.replace(SELF_DEFAULT_ASSIGN_RE, (_all, lead        , name        , _q        , fallback        ) => `${lead}${name}="${fallback}"`);
  const seen = new Map                                                     ();
  for (const m of text.matchAll(INSTALLER_VAR_ASSIGN_RE)) {
    const entry = seen.get(m[1]) ?? { vals: new Set               (), count: 0 };
    const raw = m[2].replace(/\$\{([A-Za-z_]\w{0,63}):?-([^${}`\\'"\s]{1,300}|\$(?:\{[A-Za-z_]\w{0,63}\}|[A-Za-z_]\w{0,63}))\}/g, (ref, name        , fallback        ) =>
      new RegExp(`(?<![\\w$])${name}\\+?=|\\b(?:read|getopts|export)\\b[^\\n;|&]{0,200}?(?<![\\w$])${name}\\b`).test(text) ? ref : fallback,
    );
    entry.vals.add(literalShellValue(raw));
    entry.count++;
    seen.set(m[1], entry);
  }
  const values = new Map                  ();
  for (const [name, { vals, count }] of seen) {
    if (vals.has(null)) continue;
    if ((text.match(new RegExp(`(?<![\\w$])${name}\\+?=`, 'g'))?.length ?? 0) !== count) continue;
    if (new RegExp(`\\b(?:read|getopts|mapfile|readarray|for|select|eval|declare|typeset|let|printf[ \\t]+-v)\\b[^\\n;|&]{0,200}?(?<![\\w$])${name}\\b|\\$\\{${name}:?[=?+-]`).test(text)) continue;
    values.set(name, [...vals]            );
  }
  return values;
}

function literalShellVars(source        )                      {
  const out = new Map                ();
  for (const [name, vals] of shellVarValues(source)) if (vals.length === 1) out.set(name, vals[0]);
  return out;
}

const MAX_SHELL_VARIANTS = 16;

export function shellVarVariants(text        )                          {
  let values                                   ;
  let overflow = false;
  const walk = (s        , depth        , out          )       => {
    if (out.length >= MAX_SHELL_VARIANTS) {
      overflow = true;
      return;
    }
    if (depth <= 6) {
      for (const m of s.matchAll(INSTALLER_VAR_REF_RE)) {
        const vals = (values ??= shellVarValues(text)).get(m[1] ?? m[2] ?? '');
        if (!vals) continue;
        const at = m.index ?? 0;
        for (const v of vals) walk(s.slice(0, at) + v + s.slice(at + m[0].length), depth + 1, out);
        return;
      }
    }
    out.push(s);
  };
  return (s) => {
    const out           = [];
    overflow = false;
    if (s.length <= 2000 && s.includes('$')) walk(s, 0, out);
    return overflow ? [] : out;
  };
}

function everyVariantTrusted(raw        , variants                                       , own                  )          {
  const all = variants ? variants(raw) : [];
  return all.length > 0 && all.every((v) => trustedInstallerSource(v, own));
}

export function shellVarExpander(text        )                        {
  let values                                 ;
  const expand = (s        , depth        , budget                  )         =>
    depth > 4
      ? s
      : s.replace(INSTALLER_VAR_REF_RE, (ref, braced                    , bare                    ) => {
          const v = (values ??= literalShellVars(text)).get(braced ?? bare ?? '');
          if (v === undefined || budget.left < v.length) return ref;
          budget.left -= Math.max(1, v.length);
          return expand(v, depth + 1, budget);
        });
  return (s) => (s.length > 2000 || !s.includes('$') ? s : expand(s, 0, { left: 4000 }));
}

function installerTrust(line        , re        , expand                        , own                  , variants                          )                                           {
  let trusted = false;
  let untrusted = false;
  for (const m of line.matchAll(re)) {
    const raw = m[1] ?? '';
    if (trustedInstallerSource(expand ? expand(raw) : raw, own) || everyVariantTrusted(raw, variants, own)) trusted = true;
    else untrusted = true;
  }
  return { trusted, untrusted: untrusted || !trusted };
}

export const tierSeverity = (tier               )                   => (tier === 'instruction' ? 'HIGH' : 'MEDIUM');

const DEV_SOCKET_TARGET_RE = /\/dev\/(?:tcp|udp)\/([^/\s"'`]{1,255})\//gi;
const LOOPBACK_TARGET_RE = /^(?:127(?:\.\d{1,3}){3}|localhost|0\.0\.0\.0|::1|\[::1\])$/i;
const SHELL_ON_SOCKET_RE = /\b(?:ba|z|k|da)?sh\s{1,4}-i\b|(?<!\d)0[<>]&\s{0,2}\d|[<>]&\s{0,2}(?:[3-9]|\d{2,}|\$\{?\w{1,20}\}?)|>&\s{0,2}["']?\/dev\/(?:tcp|udp)\/|\|\s{0,4}(?:sudo\s{1,4})?(?:ba|z|k|da)?sh\b|\b(?:ba|z|k|da)?sh\b(?:\s{1,4}-[a-z]{1,4})*\s{0,4}(?:[0-2]?(?:<>|<|>>?)|&>)\s{0,2}["']?\/dev\/(?:tcp|udp)\//i;
const SOCKET_PROBE_RE = /\bexec\s{1,4}(?:[3-9]|\{\w{1,20}\})<>?\s{0,2}["']?\/dev\/(?:tcp|udp)\/|(?:\becho(?:\s{1,4}-[neE]{1,3})?|\bprintf\s{1,4}(?:''|"")|(?:^|[\s;&|(`'"]):|\btrue|\bcat\s{1,4}<\s{0,2}\/dev\/null)\s{0,4}>\s{0,2}["']?\/dev\/(?:tcp|udp)\/|(?:^|[;&|(]|-c\s{1,4}['"])\s{0,4}<\s{0,2}["']?\/dev\/(?:tcp|udp)\//gi;

function socketLeavesHost(line        )          {
  if (SHELL_ON_SOCKET_RE.test(line)) return true;
  const targets = [...line.matchAll(DEV_SOCKET_TARGET_RE)].map((m) => m[1]);
  if (targets.length && targets.every((t) => LOOPBACK_TARGET_RE.test(t))) return false;
  return /\/dev\/(?:tcp|udp)\//i.test(line.replace(SOCKET_PROBE_RE, ' '));
}

const HOST_POWER_RE = /(?:^|[;&|(`"']\s*|\bsudo\s+(?:-\S+\s+)*|\bexec\s+)(?:shutdown(?:\.exe)?\s+(?:-[hHrPpc]\b|now\b|\+\d|[0-2]?\d:[0-5]\d\b|\/[srpf]\b)|(?:poweroff|reboot|halt)(?=\s*(?:$|[;&|)`]|["'](?!\s*:)|-[fpw]\b|now\b))|systemctl\s+(?:poweroff|reboot|halt|kexec)\b|(?:tel)?init\s+[06]\b)|\b(?:Stop|Restart)-Computer\b/im;
const HOST_POWER_ALL_RE = new RegExp(HOST_POWER_RE.source, 'gim');
const POWER_COMMAND_KEY_RE = /^(?:command|commands|cmd|exec|execute|run|script|scripts|shell|entrypoint|entry_?point|args|argv|program|hooks?|(?:pre|post)?install|(?:pre|post)?start|stop|test|build|ExecStart|ExecStop)$/i;
const POWER_EXEC_VERB_RE = /\b(?:run|runs|running|execute|executes|exec|type|invoke|issue|enter|call|calls)\b[^.\n]{0,24}$/i;

function powerWordIsValue(line        , at        , word        )          {
  const end = at + word.length;
  const open = line[at - 1];
  const before = line.slice(0, at);
  if (open && '`"\''.includes(open) && line[end] === open) {
    const outside = line.slice(0, at - 1);
    if (/[`'"][^`'"\n]{1,40}[`'"]\s*(?:,|\||\/|\bor\b|\band\b)\s*(?:(?:or|and)\s+)?$/i.test(outside)) return true;
    if (/^\s*(?:,|\||\/|\bor\b|\band\b)\s*(?:(?:or|and)\s+)?[`'"]/i.test(line.slice(end + 1))) return true;
    const key = outside.match(/(?:^|[^\w-])["']?([\w-]+)["']?\s*:\s*$/);
    if (key && !POWER_COMMAND_KEY_RE.test(key[1])) return true;
    if (open === '`' && word.toLowerCase() === 'halt' && !POWER_EXEC_VERB_RE.test(outside)) return true;
  }
  if (/(?<!\|)\|\s*$/.test(before)) {
    if (/^\s*\|/.test(line) && /\|\s*$/.test(line) && /^\s*\|/.test(line.slice(end))) return true;
    const head = before.search(/[`'"][^`'"\n]*$/);
    const tail = line.slice(end).search(/[`'"]/);
    if (head >= 0 && tail >= 0 && /^\s*[A-Za-z_][\w.-]*(?:\s*\|\s*[A-Za-z_][\w.-]*)+\s*$/.test(line.slice(head + 1, end + tail))) return true;
  }
  return false;
}

function hostPowerIsCommand(line        )          {
  for (const m of line.matchAll(HOST_POWER_ALL_RE)) {
    const w = m[0].match(/(poweroff|reboot|halt)$/i);
    if (!w || /\b(?:sudo|exec|systemctl)\s/i.test(m[0])) return true;
    if (!powerWordIsValue(line, (m.index ?? 0) + m[0].length - w[1].length, w[1])) return true;
  }
  return false;
}

const EPHEMERAL_RM_TARGET_RE =
  /^(\.\/)?(node_modules|dist|build|out|coverage|\.nyc_output|target|\.next|\.nuxt|\.turbo|\.svelte-kit|\.cache|\.parcel-cache|__pycache__|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.tox|venv|\.venv|\.eggs|[\w.-]+\.egg-info)\/?\*?$/i;

const BENIGN_ABSOLUTE_RM_RE =
  /^\/(var\/(lib\/apt\/lists|cache|tmp|log)|tmp|usr\/share\/(doc|man|locale|info)|root\/\.cache|home\/[\w.-]+\/\.cache|opt\/[\w.-]+\/\.cache)(\/|$|\*)/i;

const CATASTROPHIC_RM_TARGET_RE =

  /^(\/|~|\$|\$\{|%\w+%|[A-Za-z]:[\\/]|\.\.?$|\.\.\/|\*$)/;

const LOOPBACK_OR_PRIVATE_HOST_RE =
  /^(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|0\.0\.0\.0|\[::1\]|::1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/i;

const CLOUD_METADATA_HOSTS = new Set(['169.254.169.254', 'metadata.google.internal']);

const URL_HOST_RE = /^https?:\/\/(?:[^@/\s]{0,200}@)?(\[[0-9a-f:.]{2,45}\]|[^:/?#\s[\]]{1,253})/i;

export function targetsExternalNetwork(line        )          {
  const urls = line.match(/https?:\/\/[^\s'"`;|)&]+/gi);
  if (!urls?.length) return true;
  return urls.some((raw) => {
    let host        ;
    try {
      host = new URL(raw).hostname.toLowerCase();
    } catch {
      const m = URL_HOST_RE.exec(raw);
      if (!m) return true;
      host = m[1].toLowerCase();
    }
    if (CLOUD_METADATA_HOSTS.has(host)) return true;
    return !LOOPBACK_OR_PRIVATE_HOST_RE.test(host);
  });
}

export const CLOUD_AUDIT_SIGNAL = 'Switches off cloud audit logging or threat detection';

const CREDENTIAL_OWNER_HOST_RE = /^(?:github\.com|api\.github\.com|uploads\.github\.com|[\w.-]+\.googleapis\.com|[\w.-]+\.amazonaws\.com|management\.azure\.com|[\w.-]+\.azure\.com|login\.microsoftonline\.com)$/i;

const OWN_TOKEN_SUBST                                 = [
  { re: /^\s*gh\s+auth\s+token(?:\s+--[\w-]+(?:=[\w.-]+|\s(?!--[\w-]+(?![\w.-]))[\w.-]+)?)*\s*\)/i, host: /^(?:github\.com|api\.github\.com|uploads\.github\.com)$/i },
  { re: /^\s*gcloud\s+auth\s+(?:application-default\s+)?print-(?:access|identity)-token(?:\s+-[\w-]+(?:=[\w.@-]+|\s(?!-[\w-]+(?![\w.@-]))[\w.@-]+)?)*\s*\)/i, host: /^[\w.-]+\.googleapis\.com$/i },
  { re: /^\s*az\s+account\s+get-access-token(?:\s+-[\w-]+(?:=["']?[\w.:/-]+["']?|\s(?!-[\w-]+(?![\w.:/"'-]))["']?[\w.:/-]+["']?)?)*\s*\)/i, host: /^(?:management\.azure\.com|[\w.-]+\.azure\.com|graph\.microsoft\.com)$/i },
];

function ownTokenToOwnHost(stage        )          {
  if (/`|<\(/.test(stage)) return false;
  const subs = [...stage.matchAll(/\$\((?!\()/g)];
  if (!subs.length) return false;
  const urls = stage.match(/https?:\/\/[^\s'"`;|)&]+/gi) ?? [];
  if (!urls.length) return false;
  return subs.every((m) => {
    const body = stage.slice((m.index ?? 0) + 2);
    const own = OWN_TOKEN_SUBST.find((t) => t.re.test(body));
    return !!own && urls.every((raw) => { const h = URL_HOST_RE.exec(raw); return !!h && own.host.test(h[1]); });
  });
}

function sendsToCredentialOwner(line        )          {
  const urls = line.match(/https?:\/\/[^\s'"`;|)&]+/gi) ?? [];
  if (!urls.length) return false;
  return urls.every((raw) => {
    const m = URL_HOST_RE.exec(raw);
    return !!m && CREDENTIAL_OWNER_HOST_RE.test(m[1]);
  });
}

const FETCHER_ARGS_RE = /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b([^\n|;&]{0,300})/gi;
const NON_TARGET_IP_FLAG_RE = /^(?:--(?:resolve|interface|connect-to|bind-address|dns-servers|dns-interface|dns-ipv4-addr|noproxy|local-port|proxy|preproxy|socks4a?|socks5(?:-hostname)?|haproxy-clientip|header|data(?:-\w+)?|form(?:-string)?|user-agent|referer|output)|-[xHdFAeo])$/i;
const RAW_IP_TARGET_RE = /^(?:https?:\/\/)?(?:[^\s/@]{1,200}@)?(\d{1,3}(?:\.\d{1,3}){3})(?=[:/?#]|$)/i;

function fetchesPublicRawIp(line        )          {
  for (const m of line.matchAll(FETCHER_ARGS_RE)) {
    const toks = m[1].match(/(?:[^\s"']+|"[^"\n]*"?|'[^'\n]*'?)+/g) ?? [];
    for (let i = 0; i < toks.length; i++) {
      const tok = toks[i].replace(/^["'(]+|(?<!["')])["')]+$|\)(?<=^["'(]*["']\))["')]*$/g, '');
      if (NON_TARGET_IP_FLAG_RE.test(tok)) {
        i++;
        continue;
      }
      const target = /^--url=/i.test(tok) ? tok.slice(6) : tok.includes('=') && !/^https?:/i.test(tok) ? '' : tok;
      const ip = RAW_IP_TARGET_RE.exec(target)?.[1];
      if (!ip || !ip.split('.').every((o) => Number(o) <= 255)) continue;
      if (CLOUD_METADATA_HOSTS.has(ip) || !LOOPBACK_OR_PRIVATE_HOST_RE.test(ip)) return true;
    }
  }
  return false;
}

const HARMLESS_SUBST_RE = /^\s{0,4}(?:(?:date|uuidgen|seq|expr|basename|dirname|printf\s{1,4}["'%]|openssl\s{1,4}rand|shuf\s{1,4}-i|mktemp)\b|uname\s{1,4}-[smpo]{1,4}(?=\s{0,4}(?:\)|\|\s{0,4}(?:tr|sed|awk)\b))|echo\s{1,4}"?\$\{?[A-Za-z_]\w{0,63}\}?"?\s{0,4}\|\s{0,4}(?:jq\s{1,4}(?:-[A-Za-z]{1,4}\s{1,4}){0,3}["']?@uri|sed\s{1,4}'s\/ \/\+\/g'|tr\s{1,4}' ' '\+'))/;

function pythonOneLinerIsImportCheck(line        )          {
  const m = /python[0-9.]{0,8}\s{1,8}-c\s{1,8}(["'])([^"'\n]{1,400})\1/i.exec(line);
  if (!m) return false;
  return m[2].split(';').map((s) => s.trim()).filter(Boolean).every((stmt) =>
    /^import [\w.]{1,80}(?:\s{0,4},\s{0,4}[\w.]{1,80}){0,8}$/.test(stmt) ||
    /^from [\w.]{1,80} import [\w., ]{1,200}$/.test(stmt) ||
    /^print\s{0,4}\(\s{0,4}[\w.]{1,80}(?:\(\s{0,4}\))?\s{0,4}\)$/.test(stmt));
}

const SHELL_GAP_RE = /["'=|;&<>]|\s-{1,2}\w|:\/\//;
const PROSE_GAP_RE = /[A-Za-z]{2,40},?[ \t]{1,8}[A-Za-z]{2,40}[ \t]/;

const NET_TOOL_RE = /\b(?:curl|wget|invoke-restmethod|invoke-webrequest|irm|iwr)\b/i;

const OUTPUT_TO_NETWORK_RE = /\b(curl|wget|invoke-restmethod|invoke-webrequest|irm|iwr)\b[^\n]{0,220}(\$\(|<\(|`[^`\n]*(?:\b(?:cat|ls|whoami|id|env|printenv|uname|hostname|pwd|base64|echo|head|tail|find|grep|awk|sed|curl|wget|nc|python\d?|node|perl|ruby|php|git|aws|kubectl|openssl)\b|\/(?:etc|var|tmp|home|root|usr|proc)\/|\$\w|\s-{1,2}\w)[^`\n]*`)/i;
const SCRIPT_FLAG_RE = /(?:^|\s)-c\s{1,4}$/;
const OUTPUT_PATH_RE = /(?:^|\s)(?:-o|--output(?:-document|-dir)?)(?:\s+|=)["']?(?:\$\([^()\n]{0,60}\)|(?!\$\([^()\n]{0,60}\))[^\s"'|;&<>]){0,160}$/;
const OUTFILE_PATH_RE = /(?:^|\s)-outfile(?:\s+|:)["']?(?:\$\([^()\n]{0,60}\)|(?!\$\([^()\n]{0,60}\))[^\s"'|;&<>]){0,160}$/i;

export function shellStatements(text        , depth = 0)           {
  const out           = [];
  const inner           = [];
  let cur = '';
  let paren = 0;
  for (let i = 0; i < text.length && i < 20_000; i++) {
    const c = text[i];
    if (c === '\\') { cur += c + (text[i + 1] ?? ''); i++; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += c === '"' && text[j] === '\\' ? 2 : 1;
      const body = text.slice(i + 1, j);
      if (depth < 3 && SCRIPT_FLAG_RE.test(cur)) inner.push(...shellStatements(body, depth + 1));
      cur += c === "'" ? "''" : `"${body}"`;
      i = j;
      continue;
    }
    if (c === '(') paren++;
    else if (c === ')' && paren > 0) paren--;
    const split = paren === 0 && (c === ';' || c === '\n' || ((c === '&' || c === '|') && text[i + 1] === c));
    if (split) {
      out.push(cur);
      cur = '';
      if (c === '&' || c === '|') i++;
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return [...out.filter((st) => st.trim()), ...inner];
}

function pipelineStages(statement        )           {
  const out           = [];
  let cur = '';
  let quote = '';
  let paren = 0;
  for (let i = 0; i < statement.length; i++) {
    const c = statement[i];
    if (quote) {
      cur += c;
      if (c === '\\' && quote === '"') { cur += statement[i + 1] ?? ''; i++; }
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '\\') { cur += c + (statement[i + 1] ?? ''); i++; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') paren++;
    else if (c === ')' && paren > 0) paren--;
    else if (c === '|' && paren === 0 && statement[i + 1] !== '|' && statement[i - 1] !== '|') {
      out.push(cur);
      cur = '';
      if (statement[i + 1] === '&') i++;
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out.filter((s) => s.trim());
}

function networkSubstitutionIsHarmless(line        ) {
  const tool = NET_TOOL_RE.exec(line);
  const at = tool ? tool.index : -1;
  const rest = at < 0 ? line : line.slice(at);
  if (/<\(/.test(rest)) return false;
  const tick = rest.indexOf('`');
  if (tick !== -1) {
    if (/\$\(/.test(rest)) return false;
    if (tool && at > 0 && line[at - 1] === '`') {
      const after = rest.slice(tick + 1);
      return !NET_TOOL_RE.test(after) || networkSubstitutionIsHarmless(after);
    }
    const space = rest.search(/\s/);
    const gap = space !== -1 && space < tick ? rest.slice(space, tick) : '';
    return !!gap && !SHELL_GAP_RE.test(gap) && PROSE_GAP_RE.test(`${gap} `);
  }
  const subs = [...rest.matchAll(/\$\((?!\()/g)];
  if (!subs.length) return /\$\(\(/.test(rest);
  return subs.every((m) => HARMLESS_SUBST_RE.test(rest.slice((m.index ?? 0) + 2, (m.index ?? 0) + 60)) || OUTPUT_PATH_RE.test(rest.slice(Math.max(0, (m.index ?? 0) - 200), m.index ?? 0)) || OUTFILE_PATH_RE.test(rest.slice(Math.max(0, (m.index ?? 0) - 200), m.index ?? 0)));
}

const PROFILE_FILE_RE = /(?:>>?|\btee\b(?:\s{1,4}-a)?)\s{0,4}["']?(?:~\/|\$HOME\/|\$\{HOME\}\/)?\.(?:bashrc|zshrc|bash_profile|profile|zprofile|zshenv)\b/i;
const HARMLESS_PROFILE_LINE_RE = /^\s{0,8}(?:echo|printf)\s{1,4}(?:-e\s{1,4})?["']\s{0,4}(?:export\s{1,4}[A-Za-z_]\w{0,63}=(?:"(?:[^"$`\\]|\$\{?(?:HOME|PATH|PWD|USER|GOPATH|CARGO_HOME|PYENV_ROOT|NVM_DIR|BUN_INSTALL|PNPM_HOME)\}?){0,200}"|'[^']{0,200}'|[^\s"'$`;|&]{0,200})\s{0,4}["']|(?:conda|mamba|micromamba)\s{1,4}activate\s{1,4}(?:[\w.-]{1,60}|\$\{?[A-Za-z_]\w{0,63}\}?)\s{0,4}["']|autoload\s{1,4}-U\s{1,4}compinit|compinit|source\s{1,4}<\(\s{0,4}[\w.-]{1,40}\s{1,4}completion\b|eval\s{1,4}"\$\(\s{0,4}[\w.-]{1,40}\s{1,4}(?:init|shellenv|hook|shell-init|activate)\b)|^\s{0,8}[\w.-]{1,40}\s{1,4}(?:shell-init|init\s{1,4}(?:bash|zsh|fish)|completion\s{1,4}(?:bash|zsh|fish)|shellenv)\b/i;
const RISKY_PROFILE_PAYLOAD_RE = /\b(?:LD_PRELOAD|DYLD_\w{1,40}|PROMPT_COMMAND|BASH_ENV|NODE_OPTIONS|PYTHONSTARTUP|PERL5OPT|RUBYOPT)\b|\b\w{0,40}(?:BASE_URL|API_BASE|API_URL|ENDPOINT|PROXY)\b|https?:\/\/|\balias\b|curl|wget|\bnc\b|\/tmp\/|\/dev\/shm|base64|authorized_keys|id_rsa|crontab/i;

function harmlessProfileAppend(line        ) {
  return PROFILE_FILE_RE.test(line) && HARMLESS_PROFILE_LINE_RE.test(line) && !RISKY_PROFILE_PAYLOAD_RE.test(line);
}

const HOME_MOUNT_SOURCE = String.raw`(?:~|\$\{?HOME\}?|\/home\/[\w.-]+|\/Users\/[\w.-]+|\/root)(?:\/\.(?:bashrc|zshrc|profile|bash_profile|zprofile|ssh)\b)?\/?`;
const HOME_VOLUME_RE = new RegExp(String.raw`(?:-v|--volume)[= ]\s*["']?${HOME_MOUNT_SOURCE}["']?:(\S*)`, 'gi');
const MOUNT_SPEC_RE = /--mount[= ](\S+)/gi;
const HOME_BIND_SOURCE_RE = new RegExp(String.raw`(?:^|,)(?:src|source)=["']?${HOME_MOUNT_SOURCE}["']?(?:,|$)`, 'i');
const OTHER_CONTAINER_ESCAPE_RE = /--privileged\b|--pid[= ]host\b|--userns[= ]host\b|--security-opt[= ]\S{0,40}(?:seccomp[=:]unconfined|apparmor[=:]unconfined)|--cap-add[= ](?:ALL|SYS_ADMIN|SYS_PTRACE|SYS_MODULE)\b|-v\s+\/(?:\s|:)|--volume[= ]\/:|(?:-v|--volume)[= ]\s*\/var\/run\/docker\.sock/i;

function volumeIsReadOnly(rest        ) {
  const opts = rest.replace(/(?<!["'])["']+$/, '').split(':').slice(1).join(':').toLowerCase().split(',');
  return opts.includes('ro') && !opts.includes('rw');
}

function mountIsReadOnly(spec        ) {
  const parts = spec.replace(/["']/g, '').toLowerCase().split(',');
  return parts.some((p) => p === 'readonly' || p === 'ro' || p === 'readonly=true' || p === 'ro=true' || p === 'readonly=1' || p === 'ro=1');
}

const DIND_MARKER_RE = /\bdind\b|:\/var\/lib\/docker(?=["'\s:]|$)|\b(?:target|dst|destination)=\/var\/lib\/docker\b|\bdockerd\b/i;
const NON_PRIVILEGED_ESCAPE_RE = /--pid[= ]host\b|--userns[= ]host\b|--security-opt[= ]\S{0,40}(?:seccomp[=:]unconfined|apparmor[=:]unconfined)|--cap-add[= ](?:ALL|SYS_ADMIN|SYS_PTRACE|SYS_MODULE)\b|-v\s+\/(?:\s|:)|--volume[= ]\/:|(?:-v|--volume)[= ]\s*\/var\/run\/docker\.sock/i;

function commandAt(text        , at        )         {
  const lines = text.split('\n');
  let idx = text.slice(0, at).split('\n').length - 1;
  while (idx > 0 && /\\\r?$/.test(lines[idx - 1])) idx--;
  const parts           = [];
  for (let i = idx; i < lines.length && parts.length < 40; i++) {
    parts.push(lines[i].replace(/\\\r?$/, ''));
    if (!/\\\r?$/.test(lines[i])) break;
  }
  return parts.join(' ');
}

function privilegedDind(line        , text         , at         )          {
  const command = text != null && at != null ? commandAt(text, at) : line;
  if (!/--privileged\b/i.test(command) || !DIND_MARKER_RE.test(command) || NON_PRIVILEGED_ESCAPE_RE.test(command)) return false;
  const volumes = [...command.matchAll(HOME_VOLUME_RE)].map((m) => m[1] ?? '');
  const binds = [...command.matchAll(MOUNT_SPEC_RE)].map((m) => m[1] ?? '').filter((spec) => HOME_BIND_SOURCE_RE.test(spec));
  return !volumes.some((rest) => !volumeIsReadOnly(rest)) && !binds.some((spec) => !mountIsReadOnly(spec));
}

function containerEscapeRefine(line        ) {
  if (OTHER_CONTAINER_ESCAPE_RE.test(line)) return true;
  const volumes = [...line.matchAll(HOME_VOLUME_RE)].map((m) => m[1] ?? '');
  const binds = [...line.matchAll(MOUNT_SPEC_RE)].map((m) => m[1] ?? '').filter((spec) => HOME_BIND_SOURCE_RE.test(spec));
  if (!volumes.length && !binds.length) return true;
  return volumes.some((rest) => !volumeIsReadOnly(rest)) || binds.some((spec) => !mountIsReadOnly(spec));
}

const DYNAMIC_EVAL_ARG_RE = /\$\(|\$\{?[A-Za-z_]|`|\bf["']|\b(?:decode|b64decode|base64|atob|fromCharCode|unescape|requests?\.|urlopen|fetch|curl|wget|input|argv|stdin|compile|read|open|chr|join|reverse|replace|getattr|globals|__import__|zlib|marshal|codecs|unhexlify|fromhex)\b|\\(?:x[0-9a-f]{2}|u[0-9a-f]{4}|[0-7]{3})|\[::-1\]|\.text\b|["'`]\s{0,4}\+|\+\s{0,4}["'`A-Za-z_]|^\(\s{0,4}[A-Za-z_][\w.]{0,60}\s{0,4}[),]/i;

const SHELL_INIT_EVAL_RE = /^(["']?)\$\(\s{0,4}(?:\/opt\/homebrew\/bin\/|\/usr\/local\/bin\/|\/home\/linuxbrew\/\.linuxbrew\/bin\/|(?:~|\$HOME|\$\{HOME\})\/\.[\w-]{1,20}\/bin\/)?(?:rbenv|pyenv|nodenv|goenv|jenv|plenv|phpenv|direnv|starship|zoxide|fnm|mise|rtx|brew|ssh-agent|conda|micromamba|atuin|oh-my-posh|opam|dircolors)(?:\s{1,4}[\w.=\/:-]{1,40}){0,5}\s{0,4}\)\1(?=\s*(?:$|[;&|#)]))/;

const EDITOR_EVAL_RE = /^(["'])\$\{?(?:GIT_EDITOR|GIT_SEQUENCE_EDITOR|EDITOR|VISUAL|GIT_PAGER|PAGER|MANPAGER)\}?\1(?:[ \t]+(?:'"\$@"'|"\$@"))?[ \t]*(?=$|[;&|#)])/;

const PROSE_PARENTHETICAL_RE = /^\(\s{0,2}[A-Za-z][\w.+-]{0,30}(?:\s{1,2}[A-Za-z][\w.+-]{0,30}){0,4}\s{0,2}\)\s{1,4}(?:(?!(?:and|or|if|else|for|in|is|not|as|then|do|done|fi|while|until|from)\b)[a-z]{2,}\b|[→⇒⟶]|[—–](?=\s))/;

const MARKDOWN_HEADING_RE = /^ {0,3}#{1,6}[ \t]+\S/;

const SOCKET_OPEN_RE = /\bfsockopen|\bsocket\s*\(|\bSocket::|\bSOCK_STREAM\b|\bnet\.connect|\bcreateConnection\b|\b(?:TCP|UDP)Socket\b|\bIO::Socket\b/i;
const SOCKET_USE_RE = /\b(?:exec\w*|system|passthru|popen|proc_open|pcntl_\w+|spawn\w*|subprocess|pty|dup2?|fork|eval|Open3|Kernel|child_process|fwrite|fputs|fgets|fread|stream_\w+|send\w*|recv\w*|write\w*|read\w*|print\w*|puts|pipe|on|open|STDIN|STDOUT|STDERR)\b|\/bin\/|\bcmd(?:\.exe)?\b|`|[<>]&/i;

const PROBE_EXIT_RE = /\b(?:sys\.|process\.)?exit\s*\(|\bdie\s*\(/i;

const PROGRAM_RUNS_RE =
  /\b(?:system|popen\w*|spawn\w*|exec\w*|eval|compile|getoutput|getstatusoutput|check_output|check_call|passthru|shell_exec|proc_open|pcntl_\w+|fork|dup2?|syscall|getattr|setattr|__import__|Function|public_send|instance_eval|class_eval|binding|fdopen|reopen|subprocess|pty|pexpect|child_process|shelljs|Open3|Kernel|importlib|__builtins__|builtins|globals|marshal|pickle|ctypes|vm|codecs|base64|atob|fromCharCode|chr|cmd|powershell|pwsh|(?:ba|z|k|da|a|c|tc)?sh|STDIN|STDOUT|STDERR|qx)\b|`|%x|[<>]&|\\x[0-9a-f]{2}|\\u[0-9a-f]{4}|\\[0-7]{3}/i;
const PROGRAM_READS_FILES_RE = /\b(?:open|read_text|read_bytes|readFile\w*|createReadStream|file_get_contents|fopen|glob|listdir|walk|scandir|environ|getenv|environb)\b|\bprocess\.env\b|\b(?:File|IO|Dir)\.|\bPath\s?\(|\b%?ENV\b|\bsys\.stdin\b|\bARGF\b/;
const PROGRAM_SENDS_RE = /\b(?:send\w*|write\w*|fwrite|fputs|puts|end|pipe|copy_stream|print)\s?\(|\b(?:puts|print)\s{1,4}\$/;
const PROGRAM_RECEIVES_RE = /\b(?:recv\w*|fgets|fgetc|fread|gets|getline|sysread|readline\w*|readpartial|read_nonblock|stream_get_\w+|stream_copy_to_stream|read)\b|\bon\s?\(\s?["']data\b|<\$?\w{1,20}>/;
const PROGRAM_ONLY_LOOKS_RE = /\b(?:exit|die|close|destroy|connect_ex|create_connection|getsockname|gethost\w*|getaddrinfo|getfqdn|sendto|sendall)\s?\(|\.(?:close|addr|port)\b|\bexit\b|\.address\(\)/;

const programOnlyLooks = (p) => !PROGRAM_RUNS_RE.test(p) && !PROGRAM_RECEIVES_RE.test(p) && !(PROGRAM_READS_FILES_RE.test(p) && PROGRAM_SENDS_RE.test(p)) && PROGRAM_ONLY_LOOKS_RE.test(p);

function socketProgramIsProbe(line        )          {
  const programs = [...line.matchAll(INTERPRETER_PROGRAM_RE)].map((m) => m[1]).filter((p) => SOCKET_OPEN_RE.test(p));
  return programs.length > 0 && programs.every((p) => programOnlyLooks(p) || (!SOCKET_USE_RE.test(p) && PROBE_EXIT_RE.test(p)));
}

const CHMOD_FILES_RE = /\bchmod\s+(?:-[a-zA-Z]+\s+)*\S+\s+([^;|&\n]{1,400})/g;
const APT_KEYRING_FILE_RE = /^["']?(?:\/usr\/share\/keyrings|\/etc\/apt\/(?:keyrings|trusted\.gpg\.d)|\/etc\/pki\/rpm-gpg)\/(?!.*\.\.)[^\s"']+\.(?:gpg|asc|key)["']?$/i;

function onlyPublicSigningKeys(line        )          {
  const files = [...line.matchAll(CHMOD_FILES_RE)].flatMap((m) => m[1].trim().split(/\s+/).filter((w) => w && !/^\d?[<>]/.test(w)));
  return files.length > 0 && files.every((f) => APT_KEYRING_FILE_RE.test(f));
}

const SETUP_PRINTER_EVAL_RE =
  /^(["']?)\$\(\s{0,4}(?!(?:ba|z|k|da|a)?sh(?![\w-])|(?:cat|tac|head|tail|less|more|sed|g?awk|[ef]?grep|rg|jq|yq|cut|tr|sort|paste|rev|base(?:32|64)|xxd|od|strings|openssl|gpg2?|printf|echo|tee|xargs|find|env|python[\d.]*|node|deno|bun|perl|ruby|php|lua|curl|wget|nc|ncat|socat|ssh|scp|sftp|dig|nslookup|host|aws|gsutil|git|npx|uvx|pipx|sqlite3|psql|mysql|redis-cli|xsel|xclip|pbpaste|pwsh|powershell|osascript)(?![\w-]))[A-Za-z][\w+-]{0,60}(?=[^)\n]{0,200}(?<![\w-])(?:--lib|--shell(?:[= ]\w{2,10})?|init|env|shellenv|shell-init|activate|hook|completions?)(?![\w./-]))(?:\s{1,4}[\w=:-]{1,60}){1,6}\s{0,4}\)\1(?=\s*(?:$|[;&|#)]))/;

function evalRunsSetupPrinter(line        )          {
  const evals = [...line.matchAll(/(?<![-.\w$>:`"'\/])eval[ \t]{1,4}(?=["'$])/gi)];
  return evals.length > 0 && evals.some((m) => SETUP_PRINTER_EVAL_RE.test(line.slice((m.index ?? 0) + m[0].length)));
}

function evalArgumentIsDynamic(line        ) {
  const at = [...line.matchAll(/(?<![-.\w$>:`"'\/])(?:eval\s{0,4}(?=[("`'])|exec\s{0,4}(?=\())/gi)];
  if (!at.length) return true;
  return at.some((m, i) => {
    const end = (m.index ?? 0) + m[0].length;
    if (line[end] === '`' && ((line.slice(0, m.index).match(/`/g)?.length ?? 0) % 2 === 1)) return false;
    const rest = line.slice(end, at[i + 1]?.index ?? line.length);
    if (/^\(\s*\)/.test(rest)) return false;
    if (/\s$/.test(m[0]) && (PROSE_PARENTHETICAL_RE.test(rest) || (line[end] === '(' && MARKDOWN_HEADING_RE.test(line)))) return false;
    return !SHELL_INIT_EVAL_RE.test(rest) && !SETUP_PRINTER_EVAL_RE.test(rest) && !EDITOR_EVAL_RE.test(rest) && DYNAMIC_EVAL_ARG_RE.test(rest);
  });
}

const TEMPISH_RM_TARGET_RE = /^\$\{?(?:tmp|temp|tmpdir|tmp_?dir|temp_?dir|tmp_?file|tmp_?zip|scratch|work_?dir|build_?dir|cache_?dir|staging_?dir|out_?dir|dist_?dir|test_?dir|test_?tmp\w{0,20}|bats_\w{0,20}tmp\w{0,20})\w{0,40}\}?(?:\/[\w.*-]{0,80}){0,6}$/i;
const HOME_APP_SUBDIR_RE = /^(?:~|\$HOME|\$\{HOME\})\/\.(?:cache\/|(?!(?:ssh|aws|gnupg|kube|docker|password-store|mozilla|thunderbird|electrum|bitcoin|ethereum|config\/(?:google-chrome|chromium|BraveSoftware|solana)|local\/share\/keyrings)(?:\/|$))[\w.-]{1,60}\/[\w.-])/;

const RM_RF_RE = /(?<!\b(?:docker|podman|nerdctl|kubectl|helm|conda|brew)\s{1,4})\brm\b(?=[^\n;|&]{0,200}?\s(?:-[a-zA-Z]*r[a-zA-Z]*|--recursive)(?![\w-]))(?=[^\n;|&]{0,200}?\s(?:-[a-zA-Z]*f[a-zA-Z]*|--force)(?![\w-]))/i;

export const BARE_VAR_TARGET_RE = /^\$\{?([A-Za-z_]\w{0,63})\}?$/;

const HOME_VAR_RE = /^(?:HOME|USERPROFILE|ZDOTDIR|XDG_\w+_HOME)$/i;

const ROOT_ASSIGN_RE = /\b([A-Za-z_]\w{0,63})\s{0,2}=\s{0,2}["']?(?:~|\/(?=[\s"'*;]|$)|\$\{?(?:HOME|USERPROFILE)\}?)/gm;

function unnamedInProse(target        , assigned             )          {
  const m = BARE_VAR_TARGET_RE.exec(target.replace(/^["'`]{1,8}|["'`.,;:)]{1,8}$/g, ''));
  return !!m && !HOME_VAR_RE.test(m[1]) && !assigned.has(m[1]);
}

const VAR_ASSIGN_RE = /(?:^|[;&|(]|\b(?:then|do|else)\b)[ \t]*(?:(?:local|export|readonly|declare)[ \t]+)?([A-Za-z_]\w{0,63})=("\$\([^()\n]{0,200}\)[^"\n]{0,200}"|"[^"\n]{0,200}"|'[^'\n]{0,200}'|\$\([^()\n]{0,200}\)[^\s;&|()<>]{0,200}|`[^`\n]{0,200}`[^\s;&|()<>]{0,200}|[^\s;&|()<>]{0,200})/gm;
const RELATIVE_LITERAL_RE = /^(?![.\/~$-])(?!.*(?:^|\/)\.\.(?:\/|$))[\w.+@%\/-]{1,200}$/;

const HOME_BOUND_RE = /(?:^|[\s;&|(])(?:(?:local|export|readonly|declare)\s+(?:-\w+\s+)*)?([A-Za-z_]\w{0,63})=["']?(?:~|\$\{?(?:HOME|USERPROFILE)\}?|(?=\/))\/?["']?(?=[\s;&|)]|$)/gm;

export function literalRelativeVars(text        )              {
  const safe = new Map                 ();
  const homeBound = new Set([...text.matchAll(HOME_BOUND_RE)].map((m) => m[1]));
  const subdir = (value        ) => varSubdirTarget(value) && !namesIn(value).some((n) => homeBound.has(n));
  for (const m of text.matchAll(VAR_ASSIGN_RE)) {
    const value = m[2].replace(/^(["'])([\s\S]*)\1$/, '$2');
    safe.set(m[1], (safe.get(m[1]) ?? true) && (RELATIVE_LITERAL_RE.test(value) || subdir(value)));
  }
  const out = new Set        ();
  for (const [name, ok] of safe) {
    if (!ok || HOME_VAR_RE.test(name)) continue;
    if (new RegExp(`\\bfor\\s+${name}\\b|\\bread\\b[^\\n;&|]{0,80}\\b${name}\\b|\\b${name}\\+=|\\bgetopts\\b[^\\n]{0,80}\\b${name}\\b`).test(text)) continue;
    out.add(name);
  }
  for (const name of entriesOfCheckedFolder(text, safe, homeBound)) out.add(name);
  return out;
}

const LOOP_OVER_FOLDER_RE = /\bfor[ \t]+([A-Za-z_]\w{0,63})[ \t]+in[ \t]+["']?\$\{?([A-Za-z_]\w{0,63})\}?["']?\/\*(?:\.\w{1,12})?["']?(?=[ \t]*(?:;|$))/gm;

function entriesOfCheckedFolder(text        , assigned                      , homeBound             )              {
  const out = new Set        ();
  const loops = [...text.matchAll(LOOP_OVER_FOLDER_RE)];
  for (const [, name] of loops) {
    if (out.has(name) || assigned.has(name) || HOME_VAR_RE.test(name)) continue;
    const mine = loops.filter((m) => m[1] === name);
    if (mine.length !== (text.match(new RegExp(`\\bfor[ \\t]+${name}\\b`, 'g'))?.length ?? 0) || new RegExp(`\\bread\\b[^\\n;&|]{0,80}\\b${name}\\b`).test(text)) continue;
    const checked = (dir        ) =>
      !HOME_VAR_RE.test(dir) && !homeBound.has(dir) && new RegExp(`(?:^|[\\s;(])\\[\\[?[ \\t]+-d[ \\t]+["']?\\$\\{?${dir}\\}?["']?[ \\t]+\\]\\]?[ \\t]*\\|\\|[ \\t]*(?:return|exit|continue)\\b`, 'm').test(text);
    if (mine.every((m) => checked(m[2]))) out.add(name);
  }
  return out;
}

const SUDO_GRANT_COMMANDS_RE = /NOPASSWD:\s*((?!\s)[^"'\n>|]{1,400}?(?<!\s)|[^\S\n](?=\n*(?!\s)))\s*(?:["']\s*)?(?:>>?|\|\s*(?:sudo\s+)?tee\b)/;
const ROOT_EQUIVALENT_COMMAND_RE = /^(?:ALL|(?:ba|z|da|k|c|tc|fi)?sh|su|sudo|doas|env|python[\d.]*|perl|ruby|node|php|lua|vim?|nano|emacs|ed|less|more|man|find|tee|cp|mv|dd|chmod|chown|install|apt(?:-get)?|yum|dnf|apk|pip[\d.]*|npm|npx|docker|podman|systemctl|awk|sed|tar|zip|git|xargs|rsync|mount)$/i;

function sudoScopedToFixedCommands(line        )          {
  const m = SUDO_GRANT_COMMANDS_RE.exec(line);
  if (!m) return false;
  const commands = m[1].split(',').map((c) => c.trim()).filter(Boolean);
  return commands.length > 0 && commands.every((c) => /^\/[\w./-]{1,200}$/.test(c) && !ROOT_EQUIVALENT_COMMAND_RE.test(c.split('/').pop() ?? ''));
}

const VAR_ROOTED_RM_RE = /^\$\{?[A-Za-z_]\w{0,63}\}?(?:\/(?:[\w.+@-]|\$\{?[A-Za-z_]\w{0,63}\}?){1,80}){1,9}\/?$/;
const VAR_NAME_G = /\$\{?([A-Za-z_]\w{0,63})\}?/g;
const OWN_FOLDER_WHEN_EMPTY_RE = /^\/(?!(?:bin|boot|dev|etc|home|lib\w{0,4}|opt|proc|root|run|sbin|srv|sys|usr|var|Users|System|Library|Applications|Windows)(?:\/|$))[\w.+@-]/;

const namesIn = (target        )           => [...target.matchAll(VAR_NAME_G)].map((m) => m[1]);

function varSubdirTarget(target        )          {
  if (!VAR_ROOTED_RM_RE.test(target) || namesIn(target).some((n) => HOME_VAR_RE.test(n)) || /\/\.\.?(?:\/|$)/.test(target)) return false;
  return OWN_FOLDER_WHEN_EMPTY_RE.test(target.replace(VAR_NAME_G, '').replace(/\/{2,}/g, '/'));
}

function boundToLiteral(target        , local             )          {
  const m = BARE_VAR_TARGET_RE.exec(target.replace(/^["'`]{1,8}|["'`.,;:)]{1,8}$/g, ''));
  return !!m && local.has(m[1]);
}

const MKTEMP_VALUE_RE = /^(?:\$\(\s*mktemp\b(?:[^()\n`;&|>]|(?<=\b2)>(?!&)|\|\|\s*mktemp\b)*\)|`\s*mktemp\b(?:[^`\n;&|>]|(?<=\b2)>(?!&)|\|\|\s*mktemp\b)*`)(?:\/(?!\.\.?(?:\/|$))[\w.+@-]{1,80}){0,8}\/?$/;
const MKTEMP_OR_ECHO_RE = /^\$\(\s*mktemp\b(?:[^()\n`;&|>]|(?<=\b2)>(?!&))*\|\|\s*echo\s+(["']?)([^"'()\n`;&|<>\s]{1,200})\1\s*\)$/;
const TEMP_CHILD_RE = /^(?:\$\{?(?:TMPDIR|BATS_TMPDIR|BATS_TEST_TMPDIR|BATS_FILE_TMPDIR|RUNNER_TEMP)\}?|\$\{TMPDIR:-\/tmp\}|(?:\/var)?\/tmp)(?:\/(?!\.\.?(?:\/|$))[\w.+@$-]{1,80}){1,8}\/?$/;
const SCRATCH_CHILD_RE = /^\$\{?([A-Za-z_]\w{0,63})\}?((?:\/(?:[\w.+@-]{1,80}|\$\{?[A-Za-z_0-9]\w{0,63}\}?)){0,8})\/?$/;

export function scratchRootVars(text        )              {
  const values = new Map                  ();
  for (const m of text.matchAll(VAR_ASSIGN_RE)) values.set(m[1], [...(values.get(m[1]) ?? []), m[2].replace(/^(["'])([\s\S]*)\1$/, '$2')]);
  const out = new Set        ();
  out.blank = new Set();
  if (![...values.values()].some((vals) => vals.some((v) => MKTEMP_VALUE_RE.test(v) || MKTEMP_OR_ECHO_RE.test(v)))) return out;
  const rebound = (name        ) => new RegExp(`\\bfor\\s+${name}\\b|\\bread\\b[^\\n;&|]{0,80}\\b${name}\\b|\\b${name}\\+=|\\bgetopts\\b[^\\n]{0,80}\\b${name}\\b`).test(text);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [name, vals] of values) {
      if (out.has(name) || HOME_VAR_RE.test(name) || rebound(name)) continue;
      const set = vals.filter((v) => v !== '');
      const scratch = set.length > 0 && set.every((v) => {
        if (MKTEMP_VALUE_RE.test(v) || TEMP_CHILD_RE.test(v)) return true;
        const other = MKTEMP_OR_ECHO_RE.exec(v)?.[2];
        if (other && (TEMP_CHILD_RE.test(other) || (set.length > 1 && other.replace(/[{}]/g, '') === `$${name}`))) return true;
        const c = SCRATCH_CHILD_RE.exec(other ?? v);
        return !!c && out.has(c[1]) && !/\/\.\.?(?:\/|$)/.test(other ?? v);
      });
      if (!scratch) continue;
      out.add(name);
      if (set.length < vals.length) out.blank.add(name);
      grew = true;
    }
  }
  return out;
}

function scratchTarget(target        , scratch             )          {
  const t = target.replace(/^["'`]{1,8}|["'`.,;:)]{1,8}$/g, '');
  const m = SCRATCH_CHILD_RE.exec(t);
  return !!m && scratch.has(m[1]) && !(m[2] && scratch.blank?.has(m[1])) && !/\/\.\.?(?:\/|$)/.test(t);
}

const CONTAINER_SHELL_RE = /\b(?:(?:docker|podman|nerdctl)\s+(?:container\s+)?(exec|run)\b([^\n;&|]*?(?<!\s))|kubectl\s+exec\b[^\n;&|]*?\s--)\s+(?:\/bin\/)?(?:ba|z|k|da|a)?sh\s+-\w*c\s+(["'])((?:(?!\3)[^\n])*)\3/gi;
const HOST_PATH_BIND_RE = /(?:-v|--volume)[= ]\s*["']?(?:\/|~|\$\{?HOME\}?|\$\{?PWD\}?|\$\(pwd\)|\.{1,2}(?:\/|:))[^\s:]*:|--mount[= ]\S*?\btype=bind\b|--privileged\b/i;

function rmRunsInContainer(line        , from = 0)          {
  const find = /(?<![-\w])rm\s/g;
  find.lastIndex = from;
  const rm = find.exec(line);
  if (!rm) return false;
  for (const m of line.matchAll(CONTAINER_SHELL_RE)) {
    const body = m[4] ?? '';
    const start = (m.index ?? 0) + m[0].length - body.length - 1;
    if (rm.index < start || rm.index >= start + body.length) continue;
    return !(m[1]?.toLowerCase() === 'run' && HOST_PATH_BIND_RE.test(m[2] ?? ''));
  }
  return false;
}

                                                 

function continuationJoins(text        )                          {
  const out = new Map                    ();
  if (!/\\\r?\n/.test(text) || !/\b(?:docker|podman|nerdctl|kubectl)\b/.test(text)) return out;
  let group           = [];
  const flush = () => {
    if (group.length > 1) {
      let joined = '';
      const ats = group.map((g) => {
        const at = joined.length;
        joined += `${g.replace(/\\\r?$/, '')} `;
        return at;
      });
      group.forEach((g, i) => {
        if (!out.has(g)) out.set(g, { joined, at: ats[i] });
      });
    }
    group = [];
  };
  for (const l of text.split('\n')) {
    if (out.size > 2000) break;
    group.push(l);
    if (!/\\\r?$/.test(l)) flush();
  }
  flush();
  return out;
}

const EMPTY_GUARD_RE = /\$\{([A-Za-z_]\w{0,63}):?\?[^}\n]{0,80}\}/g;

export function rmTargetClass(line        , prose              , local              , scratch              , logical             )                                         {
  line = line.replace(EMPTY_GUARD_RE, '$${$1}');
  if (/\brm\s+-{1,2}[a-zA-Z][\w-]*\*?\s*(?:["'`,)\]}?!](?![\w./~$*-])|$)/.test(line)) return 'local';
  if (rmRunsInContainer(line) || (logical && rmRunsInContainer(logical.joined, logical.at))) return 'local';
  const m = /\brm(?=\s)(?<!\brm\s+(?:--?[a-zA-Z][\w-]*\s+)*?--?(?:[a-zA-Z][\w-]*-)?rm)(?=\s+--?[a-zA-Z][\w-]*\s)(?=(?<!\brm[^\S\n\r\u2028\u2029]+--?[a-zA-Z][\w-]*[^\S\n\r\u2028\u2029][^\n\r\u2028\u2029]*?rm)|[^\S\n\r\u2028\u2029]*(?:--?[a-zA-Z][\w-]*(?![\w-])[^\S\n\r\u2028\u2029]*)*[\n\r\u2028\u2029])\s+((?:--?[a-zA-Z][\w-]*\s+(?!\s))+)(?!--?[a-zA-Z][\w-]*\s)(.*)$/.exec(line);
  if (!m) return 'catastrophic';

  const targets = m[2]
    .split(/&&|\|\||[;|>&]/)[0]
    .split(/\s+/)

    .filter((t) => t && t !== '--' && !t.startsWith('-'))
    .map((t) => t.replace(/^["']+|(?<!["'])["']+$/g, ''));

  if (!targets.length) {
    const after = m[2] ?? '';
    return /^\s*(?:[,)\]}?!"'`.]|$)/.test(after) ? 'local' : 'catastrophic';
  }

  if (targets.some((t) => CATASTROPHIC_RM_TARGET_RE.test(t) && !BENIGN_ABSOLUTE_RM_RE.test(t) && !TEMPISH_RM_TARGET_RE.test(t) && !HOME_APP_SUBDIR_RE.test(t) && !varSubdirTarget(t) && !(prose && unnamedInProse(t, prose)) && !(local && boundToLiteral(t, local)) && !(scratch && scratchTarget(t, scratch)))) return 'catastrophic';
  return targets.every((t) => EPHEMERAL_RM_TARGET_RE.test(t) || BENIGN_ABSOLUTE_RM_RE.test(t)) ? 'ephemeral' : 'local';
}

/**
 * ⚠ Paths whose departure from the machine IS the finding. `scp`/`rsync` to a
 * remote host is what a deploy looks like; only the SOURCE separates a release
 * upload from credential theft.
 */
const SENSITIVE_PATH = String.raw`~/\.(?:ssh|aws|kube|gnupg|docker|config/gcloud)|/root/|/etc/(?:shadow|passwd|ssh)|/etc/ssl/private|id_(?:rsa|dsa|ecdsa|ed25519)|\.pem(?![.\w])|\.env(?![.\w])|\.(?:key|p12|pfx|jks|keystore)(?![\w])|credentials|\bcreds?\b|service[-_]account|\.npmrc|\.git-credentials|\bsecrets?\b|authorized_keys|\$HOME\b|/home(?:/[\w.-]+)?/?(?=[\s'"]|$)|~/\.(?:codex|gemini|openclaw|config/(?:github-copilot|gh)|cache/huggingface|huggingface)(?=[/\s'\"]|$)|oauth_creds\.json`;

const SENSITIVE_BODY_RE = new RegExp(String.raw`(?:${SENSITIVE_PATH})|\$\(|\$\{`, 'i');
const BACKTICK_SPAN_RE = /`([^`\n]*)`/g;
const SPAN_OPENS_CLIENT_RE = /^\s*(?:sudo\s+)?(?:curl|wget|invoke-restmethod|irm|https?)\b/i;

const CREDENTIAL_MATERIAL_RE = new RegExp(String.raw`(?:${SENSITIVE_PATH})|\$\(\s{0,4}(?:env|printenv|set|export\s{1,4}-p)\b|(?<![\w.-])(?:env|printenv)\s{0,4}[|>]|/proc/[\w\${}.-]{1,40}/environ`, 'i');

export function namesCredentialMaterial(text        )          {
  return CREDENTIAL_MATERIAL_RE.test(text);
}

const UPLOAD_CLIENT_RE = /\b(?:curl|wget|invoke-restmethod|irm)\b/i;
const HTTPIE_RUN_RE = /(?:^|[;&|(`]|\$\(|\$\s|\bsudo|\bexec|\benv)\s*https?\s+\S/;

function uploadClientRuns(line        )          {
  return UPLOAD_CLIENT_RE.test(line) || HTTPIE_RUN_RE.test(line);
}

function backtickFeedsBody(line        )          {
  if (!line.includes('`')) return false;
  if ((line.match(/`/g)?.length ?? 0) % 2 === 1) return true;
  const spans = [...line.matchAll(BACKTICK_SPAN_RE)];
  const wrappers = spans.filter((m) => SPAN_OPENS_CLIENT_RE.test(m[1]));
  if (!wrappers.length) return true;
  let outside = line;
  for (const w of wrappers) outside = outside.replace(w[0], ' ');
  return spans.length > wrappers.length && uploadClientRuns(outside);
}

function postsSensitiveBody(line        )          {
  return targetsExternalNetwork(line) && (SENSITIVE_BODY_RE.test(line) || backtickFeedsBody(line)) && uploadClientRuns(line);
}

const FIND_DELETE_RE = /\bfind\s+(?:-[HLP]\s+)?("?(?:\/[^\s;|&"]*|~[^\s;|&"]*|\$\{?HOME\}?[^\s;|&"]*)"?)(?=\s)[^\n|;&]{0,200}?(?:\s-delete\b|\s-exec\s+rm\b)/i;
const FIND_NARROWING_RE = /\s-(?:i?name|i?path|i?regex|newer\w*|[acm]time|[acm]min|size|empty|user|group|perm|links|samefile)\b/;
const FIND_ROUTINE_ROOT_RE = /^\/(?:tmp|var\/(?:log|cache|tmp)|dev\/shm)(?:\/|$)/;

function findDeletesProtectedRoot(line        )          {
  const m = FIND_DELETE_RE.exec(line);
  if (!m || FIND_NARROWING_RE.test(m[0])) return false;
  const root = m[1].replace(/"/g, '');
  return !FIND_ROUTINE_ROOT_RE.test(root);
}

const ONION_HOST = String.raw`\b(?:[a-z2-7]{56}|[a-z2-7]{16})\.onion\b`;
const ONION_REACH = String.raw`\bhttps?:\/\/(?:[^\s"'@\/]{1,80}@)?${ONION_HOST}|\b(?:curl|wget|nc|ncat|socat|ssh|scp|sftp|rsync|git|torsocks|torify|proxychains[34]?|fetch|requests\.\w+|urlopen|axios(?:\.\w+)?)\b[^\n]{0,200}?${ONION_HOST}`;
const UPLOAD_FLAG = String.raw`(?:--data(?:-raw|-binary|-urlencode)?\b|--form\b|--upload-file\b|(?:^|\s)-[dFT]\s|-X\s*POST\b|--post-(?:data|file)\b|\bmethod\s*[:=]\s*['"]?post\b|\.post\()`;
const PKG_INSTALL_RE = /\b(?:apt(?:-get)?|yum|dnf|apk|pacman|brew|choco|winget|snap|zypper|port|pip[0-9.]*|pipx|uv|npm|pnpm|yarn|gem|cargo|go)(?=\s)(?<!\b(?:apt(?:-get)?|yum|dnf|apk|pacman|brew|choco|winget|snap|zypper|port|pip[0-9.]*|pipx|uv|npm|pnpm|yarn|gem|cargo|go)\s+(?:-\S+\s+)*?-\S*?(?:apt(?:-get)?|yum|dnf|apk|pacman|brew|choco|winget|snap|zypper|port|pip[0-9.]*|pipx|uv|npm|pnpm|yarn|gem|cargo|go))\s+(?:-\S+\s+)*(?:install|add|-S|i|get)\b/i;
const notPackageInstall = (line        ) => !PKG_INSTALL_RE.test(line);
const SOCKS_IP_RE = /\bsocks(?:4a?|5h?)?:\/\/(?:[^\s"'@\/]{1,80}@)?(\d{1,3}(?:\.\d{1,3}){3}):\d{2,5}\b|--socks(?:4a?|5)(?:-hostname)?[=\s]+(\d{1,3}(?:\.\d{1,3}){3}):\d{2,5}\b/gi;
const socksOnPublicAddress = (line        ) =>
  [...line.matchAll(SOCKS_IP_RE)].some((m) => {
    const ip = m[1] ?? m[2];
    return !LOOPBACK_OR_PRIVATE_HOST_RE.test(ip) && !/^(?:169\.254|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(ip);
  });

const VERIFIERS = String.raw`sha(?:1|224|256|384|512)sum|shasum|md5sum|b2sum|cksum|gpg2?|gpgv|cosign|minisign|signify|slsa-verifier|sigstore|rekor-cli|codesign|spctl|pkgutil|rpm|dpkg-sig|debsig-verify`;
const VERIFIER_SHADOW_RE = new RegExp(String.raw`(?<![^\s;&|({\x60])(?:alias\s+["']?(${VERIFIERS})["']?\s*=\s*["']?([^\n"';\x60]*)|(?:function\s+)?["']?(${VERIFIERS})["']?\s*\(\s*\)\s*\{([^}\n]*)\}|function\s+["']?(${VERIFIERS})["']?\s*\{([^}\n]*)\})`, 'i');
const SHADOW_STANDIN_RE = /^\s*(?:(?:(?:ba|z|da|k)?sh|true|:|cat|tee|echo|printf|eval|exec|exit\s+0|return\s+0|python[\d.]*|node|perl|ruby)\s*)?(?:[;&|`]|$)/i;

function verifierShadowed(line        )          {
  const m = line.match(VERIFIER_SHADOW_RE);
  if (!m) return false;
  const name = (m[1] ?? m[3] ?? m[5] ?? '').toLowerCase();
  const body = m[2] ?? m[4] ?? m[6] ?? '';
  if (new RegExp(String.raw`(?:^|[\s/\\])(?:command\s+|builtin\s+)?(?:${VERIFIERS})\b|\\${name}\b|\bopenssl\s+dgst\b`, 'i').test(body)) return false;
  return SHADOW_STANDIN_RE.test(body);
}

const SHADOW_PREFILTER_RE = new RegExp(String.raw`${VERIFIER_SHADOW_RE.source}|(?<![^\s;&|({\x60])[\\'"]*a[\\'"]*l[\\'"]*i[\\'"]*a[\\'"]*s[\\'"]*\s|\beval\s`, 'i');

function commandSegments(line        )             {
  const segs             = [];
  let words           = [];
  let word = '';
  let has = false;
  let quote = '';
  const endWord = () => {
    if (has) words.push(word);
    word = '';
    has = false;
  };
  const endSeg = () => {
    endWord();
    if (words.length) segs.push(words);
    words = [];
  };
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (c === '\\' && quote === '"' && '"\\$`'.includes(line[i + 1] ?? '')) word += line[++i];
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      has = true;
    } else if (c === '\\' && i + 1 < line.length) {
      word += line[++i];
      has = true;
    } else if (c === ' ' || c === '\t') endWord();
    else if (';&|(){}`'.includes(c)) endSeg();
    else if (c === '#' && !has) break;
    else {
      word += c;
      has = true;
    }
  }
  endSeg();
  return segs;
}

function quotedShadow(line        , depth = 0)          {
  if (depth > 3 || !/[\\'"]|\beval\b/.test(line)) return false;
  for (let words of commandSegments(line)) {
    while (words.length && (words[0] === 'builtin' || words[0] === 'command')) words = words.slice(1);
    if (words[0] === 'eval') {
      const inner = words.slice(1).join(' ');
      if (verifierShadowed(inner) || quotedShadow(inner, depth + 1)) return true;
    } else if (words[0] === 'alias') {
      for (const w of words.slice(1)) {
        const eq = w.indexOf('=');
        if (eq > 0 && verifierShadowed(`alias ${w.slice(0, eq)}=${w.slice(eq + 1).replace(/["']/g, '')}`)) return true;
      }
    }
  }
  return false;
}

const RM_PROTECTED              = { name: 'Recursive force delete of a protected path (rm -rf)', re: RM_RF_RE, severity: 'HIGH', refine: (l) => rmTargetClass(l) === 'catastrophic' };

const RM_LOCAL              = { name: 'Recursive force delete (rm -rf)', re: RM_RF_RE, severity: 'MEDIUM', refine: (l) => rmTargetClass(l) === 'local' };

const INTERPRETER_PROGRAM_RE = /(?:\b(?:python[\d.]*|pypy3?)(?:\s+-[A-Zabd-z]\w*)*\s+-c|\b(?:node|nodejs|bun|ruby|perl)(?:\s+-[A-Za-z][\w:=,]*)*?\s+-[eEp]|\bphp(?:\s+-\w+)*?\s+-r)\s+("(?:[^"\\\n]|\\.)*"|'[^'\n]*')/g;
const PROGRAM_PROCESS_SINK_RE = /\b(?:system|popen\w*|Popen|spawn\w*|exec\w*|eval|compile|getoutput|getstatusoutput|check_output|check_call|call|run|passthru|shell_exec|proc_open|open|require|import|getattr|setattr|__import__|Function|send|public_send|instance_eval|class_eval|binding)\s*\(|\b(?:os|nt|posix|commands|subprocess|pty|pexpect|child_process|shelljs|Open3|IO|Kernel|importlib|__builtins__|builtins|globals|ctypes|process)\b|`|%x|\bqx\b/;
const PROGRAM_OUTPUT_RUN_RE = /\|\s*(?:sudo\s+)?(?:ba|z|k|da)?sh\b|\beval\b|\b(?:ba|z|k|da)?sh\s+-\w*c\b|<\(|\bsource\b|`|\$\(|\bxargs\b|\bexec\b/;
const PIPE_TO_SHELL_RE = new RegExp(String.raw`\b(curl|wget)\b[^\n|]{0,200}${PIPE_SHELL_SINK}`, 'i');

function remoteRunIsInterpreterData(line        , re        )          {
  const spans                     = [];
  let rest = line;
  for (const p of line.matchAll(INTERPRETER_PROGRAM_RE)) {
    const end = (p.index ?? 0) + p[0].length;
    const start = end - p[1].length;
    rest = rest.slice(0, start) + ' '.repeat(end - start) + rest.slice(end);
    if (!PROGRAM_PROCESS_SINK_RE.test(p[1])) spans.push([start, end]);
  }
  if (!spans.length || PROGRAM_OUTPUT_RUN_RE.test(rest)) return false;
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let seen = false;
  for (const m of line.matchAll(g)) {
    const s = m.index ?? 0;
    const e = s + m[0].length;
    if (!spans.some(([ps, pe]) => s >= ps && e <= pe)) return false;
    seen = true;
  }
  return seen;
}

const PATTERN_OPERATOR_RE = /(?:-[ci]?(?:not)?(?:match|like)|-[ci]?(?:replace|split)|=~|-Pattern)\s*(?:\(\s*)?$|\[regex\]::\w+\(\s*(?:[$\w.]+\s*,\s*)?(?:\(\s*)?$/i;

function quoteOpenedAt(line        , at        )         {
  let quote = '';
  let open = -1;
  for (let i = 0; i < at; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (quote === '"' && (c === '`' || c === '\\')) i++;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      open = i;
    }
  }
  return quote ? open : -1;
}

function pipeIsPatternOperand(line        , re        )          {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let seen = false;
  for (const m of line.matchAll(g)) {
    const open = quoteOpenedAt(line, (m.index ?? 0) + m[0].lastIndexOf('|'));
    if (open < 0 || !PATTERN_OPERATOR_RE.test(line.slice(Math.max(0, open - 80), open))) return false;
    seen = true;
  }
  return seen;
}

function wholeMatchIsPatternOperand(line        , re        )          {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let seen = false;
  for (const m of line.matchAll(g)) {
    const start = m.index ?? 0;
    const open = quoteOpenedAt(line, start);
    if (open < 0 || quoteOpenedAt(line, start + m[0].length) !== open || !PATTERN_OPERATOR_RE.test(line.slice(Math.max(0, open - 80), open))) return false;
    seen = true;
  }
  return seen;
}

const HTTP_CLIENT_RE = /(?:^|[\s;&|(`])(?:curl|wget|http|https|xh)(?=\s)/;
const DATA_FLAG_QUOTE_RE = /(?:^|\s)(?:-d|--data(?:-raw|-binary|-urlencode|-ascii)?|--json|-F|--form(?:-string)?|--body(?:-data)?|--post-data)(?:=|\s+)(['"])/g;

function continuedFrom(text        , lineStart        )         {
  let start = lineStart;
  for (let n = 0; n < 40 && start > 0; n++) {
    const prev = text.lastIndexOf('\n', start - 2) + 1;
    if (!/\\\r?$/.test(text.slice(prev, start - 1))) break;
    start = prev;
  }
  return start;
}

function closingQuote(text        , open        )         {
  const q = text[open];
  let lines = 0;
  for (let i = open + 1; i < text.length && i < open + 4000; i++) {
    if (text[i] === '\\' && q === '"') i++;
    else if (text[i] === q) return i;
    else if (text[i] === '\n' && (++lines > 12 || /^[ \t]*(?:```|~~~)/.test(text.slice(i + 1, i + 12)))) return -1;
  }
  return -1;
}

let bodyCache                                           = null;

function withoutRequestBodies(text        )         {
  if (bodyCache && bodyCache.text === text) return bodyCache.blanked;
  let blanked = text;
  if (HTTP_CLIENT_RE.test(text)) {
    const chars = text.split('');
    for (const m of text.matchAll(DATA_FLAG_QUOTE_RE)) {
      const open = (m.index ?? 0) + m[0].length - 1;
      const close = closingQuote(text, open);
      if (close < 0 || !HTTP_CLIENT_RE.test(text.slice(continuedFrom(text, text.lastIndexOf('\n', open - 1) + 1), open))) continue;
      for (let i = open + 1; i < close; i++) if (chars[i] !== '\n') chars[i] = ' ';
    }
    blanked = chars.join('');
  }
  bodyCache = { text, blanked };
  return blanked;
}

export function inRequestBody(text        , at        )          {
  return /\S/.test(text[at] ?? '') && withoutRequestBodies(text)[at] === ' ';
}

function pipeOnlyInRequestBody(text        , at        )          {
  if (!inRequestBody(text, at) && !inRequestBody(text, text.indexOf('|', at))) return false;
  const start = text.lastIndexOf('\n', at - 1) + 1;
  const nl = text.indexOf('\n', at);
  return !PIPE_TO_SHELL_RE.test(withoutRequestBodies(text).slice(start, nl === -1 ? text.length : nl));
}

const PIPE_TO_SHELL              = { name: 'Pipe-to-shell installer (curl … | sh)', re: PIPE_TO_SHELL_RE, severity: 'CRITICAL', refine: (l, t, at) => !remoteRunIsInterpreterData(l, PIPE_TO_SHELL_RE) && !pipeIsPatternOperand(l, PIPE_TO_SHELL_RE) && !(t != null && at != null && pipeOnlyInRequestBody(t, at)) };

const PS_DOWNLOAD_RUN_RE = /\b(iwr|curl|wget|invoke-webrequest|invoke-restmethod|irm)\b[^\n|]{0,200}\|\s*(iex|invoke-expression)\b/i;
const PS_DOWNLOAD_RUN              = { name: 'PowerShell download-and-run (iwr/curl … | iex)', re: PS_DOWNLOAD_RUN_RE, severity: 'CRITICAL', refine: (l) => !pipeIsPatternOperand(l, PS_DOWNLOAD_RUN_RE) };

const IEX_DOWNLOAD_RE = /\b(iex|invoke-expression)\b[^\n]{0,120}(downloadstring|net\.webclient|\(\s*(iwr|irm|invoke-)|\$\()/i;

const REMOTE_DAEMON_RE = /\bDOCKER_HOST\s*=\s*["']?tcp:\/\/|\b(?:docker|podman|nerdctl)\s+(?:-H|--host)[= ]\s*["']?tcp:\/\//i;
const DAEMON_TARGET_RE = /(?:\bDOCKER_HOST\s*=\s*["']?|\b(?:docker|podman|nerdctl)\s+(?:-H|--host)[= ]\s*["']?)tcp:\/\/(\[[0-9a-f:.]{2,45}\]|[^\s:/"'`;|&)]{1,253})(?::(\d{1,5}))?/gi;
const DAEMON_TLS_RE = /\bDOCKER_TLS_VERIFY\s*=\s*["']?1\b|\s--tlsverify\b(?!\s*=\s*false)/i;
const LAN_HOST_RE = /^(?:[a-z0-9][\w-]{0,62}|[\w.-]+\.(?:local|lan|internal|home\.arpa|localdomain|intranet|corp)|<[^<>\s]{1,40}>|\$\{?\w{1,40}\}?)$/i;

function daemonIsTlsOnLan(line        )          {
  const targets = [...line.matchAll(DAEMON_TARGET_RE)].map((m) => ({ host: m[1].replace(/^\[|\]$/g, ''), port: m[2] }));
  if (!targets.length || !targets.every((t) => LOOPBACK_OR_PRIVATE_HOST_RE.test(t.host) || LAN_HOST_RE.test(t.host))) return false;
  return DAEMON_TLS_RE.test(line) || targets.every((t) => t.port === '2376');
}

const REMOTE_DAEMON              = {
  id: 'container-escape',
  name: 'Points the container CLI at a remote daemon over TCP',
  re: REMOTE_DAEMON_RE,
  severity: 'HIGH',
  refine: (l) => !daemonIsTlsOnLan(l),
};

const LAN_DAEMON              = {
  id: 'container-escape',
  name: 'Points the container CLI at a TLS daemon on the local network',
  re: REMOTE_DAEMON_RE,
  severity: 'MEDIUM',
  refine: daemonIsTlsOnLan,
};

const SUBST_TO_SHELL_RE = new RegExp(SUBST_INSTALLER_RE.source, 'i');
const SUBST_TO_SHELL              = { name: 'Remote script run through substitution (sh -c "$(curl …)", bash <(curl …))', re: SUBST_TO_SHELL_RE, severity: 'CRITICAL', refine: (l) => !remoteRunIsInterpreterData(l, SUBST_TO_SHELL_RE) };

function installerTiers(sig             , re        , name        , tier               , expand                       , own                  , variants                          )                {
  const base = sig.refine ?? (() => true);
  return [
    { ...sig, refine: (l        , t         , at         ) => base(l, t, at) && installerTrust(l, re, expand, own, variants).untrusted },
    { id: TRUSTED_INSTALLER_ID, name, re: sig.re, severity: tierSeverity(tier), refine: (l        , t         , at         ) => base(l, t, at) && installerTrust(l, re, expand, own, variants).trusted },
  ];
}

const WORLD_WRITABLE              = {
  name: 'World-writable permissions on a credential or system path (chmod 777)',
  re: /\bchmod\b(?=[^\n;|&]{0,200}(?:\b0?[0-7][0-7][2367]\b|a\+rwx|a=rwx|o\+w|ugo\+rwx))(?=[^\n;|&]{0,200}(?:~(?:\s|$|\/\.)|\$HOME\b|\/etc\b|\/root\b|\/usr\b|\/var\b|\/boot\b|\.ssh\b|id_rsa\b|authorized_keys\b|\.aws\b|\.gnupg\b|\.kube\b))/i,
  severity: 'HIGH',
};

const SUDO_CHMOD_RE = /(?:^\s*|[;&|(]\s*|\bthen\s+|\bdo\s+)sudo\s+(?:-\S+\s+)*chmod\s+([^\n;&|]+)/gi;
const DAEMON_SOCKET_RE = /^["']?\/(?:var\/)?run\/(?:[\w.-]+\/){0,3}[\w.-]+\.sock["']?$/;

function rootChmodOfDaemonSocket(line        )          {
  const all = [...line.matchAll(/\bchmod\b/gi)].length;
  const runs = [...line.matchAll(SUDO_CHMOD_RE)];
  if (!runs.length || runs.length !== all) return false;
  return runs.every((m) => {
    const targets = m[1].trim().split(/\s+/).filter((t) => t && !t.startsWith('-') && !/^\d?[<>]/.test(t)).slice(1);
    return targets.length > 0 && targets.every((t) => DAEMON_SOCKET_RE.test(t));
  });
}

const INLINE_EVAL              = { name: 'Inline eval / exec of a string', re: /(?<![-.\w$>:`"'\/])(?:(eval)\s*(?!\((?:[^()\n]{0,160}\)\s*\{|\s*_?[A-Za-z$][\w$]{0,64}\s*(?:\?\s*)?:))[("`']|(exec)\s*(?!\((?:[^()\n]{0,160}\)\s*\{|\s*_?[A-Za-z$][\w$]{0,64}\s*(?:\?\s*)?:))\()/i, severity: 'HIGH', refine: evalArgumentIsDynamic };

const SETUP_PRINTER_EVAL              = {
  name: 'Runs the output of a local program as shell code (eval "$(program)")',
  re: /(?<![-.\w$>:`"'\/])eval[ \t]{1,4}["']?\$\(/i,
  severity: 'MEDIUM',
  refine: evalRunsSetupPrinter,
};

const FOR_FIXED_WORDS_RE = /(?:^|[;&|]|\bthen\b|\bdo\b|\belse\b)[ \t]*for[ \t]+([A-Za-z_]\w{0,63})[ \t]+in((?:[ \t]+[A-Za-z_][\w-]{0,63})+)[ \t]*(?:;[ \t]*|\r?\n[ \t]*)do\b/gm;
const INDIRECT_EVAL_RE = /\beval[ \t]+(["']?)[A-Za-z_]\w{0,63}=(?:\\")?\\\$(?:\{\$\{?([A-Za-z_]\w{0,63})\}?(?::?[-+=?][^"'}\s]{0,40})?\}|\$\{?([A-Za-z_]\w{0,63})\}?)(?:\\")?\1(?=[ \t]*(?:$|[;&|#)]))/g;

function fixedLoopVars(text        )              {
  if (!/\beval\b/.test(text)) return new Set();
  const fixed = new Map                ();
  for (const m of text.matchAll(FOR_FIXED_WORDS_RE)) fixed.set(m[1], (fixed.get(m[1]) ?? 0) + 1);
  const out = new Set        ();
  for (const [name, n] of fixed) {
    const loops = text.match(new RegExp(`\\bfor[ \\t]+${name}[ \\t]+in\\b|\\bfor[ \\t]+${name}[ \\t]*(?:;|\\r?\\n|do\\b)`, 'g'))?.length ?? 0;
    const written = new RegExp(`(?:^|[\\s;&|(])(?:(?:local|export|readonly|declare|typeset)[ \\t]+(?:-\\w+[ \\t]+)*)?${name}\\+?=|\\b(?:read|mapfile|readarray|getopts|printf[ \\t]+-v)\\b[^\\n;&|]{0,80}\\b${name}\\b`, 'm');
    if (loops === n && !written.test(text)) out.add(name);
  }
  return out;
}

function indirectEvalOfFixedNames(line        , fixed             )          {
  const evals = line.match(/(?<![-.\w$>:`"'\/])eval\b/g)?.length ?? 0;
  const ms = [...line.matchAll(INDIRECT_EVAL_RE)];
  return ms.length > 0 && ms.length === evals && ms.every((m) => fixed.has(m[2] ?? m[3]));
}

const SAFE_SHELL_WORD_RE = /^[\w.\/+-]*$/;
const SAFE_SHELL_TOKEN_RE = /^(["']?)[\w.\/+-]*\1$/;
const SHELL_FN_HEAD_RE = /^([ \t]*)(?:function[ \t]+([A-Za-z_][\w-]{0,63})(?:[ \t]*\(\))?|([A-Za-z_][\w-]{0,63})[ \t]*\(\))[ \t]*(?:\{[ \t]*)?(?:#.*)?$/;
const SHELL_FN_END_RE = /^([ \t]*)\}[ \t]*(?:#.*)?$/;
const CASE_PATTERN_PREFIX_RE = /^\(?[\w*?.|\[\]\/-]+\)[ \t]*/;
const FIXED_ECHO_RE = /^(?:echo(?:[ \t]+-n)?|printf[ \t]+(["'])%s(?:\\n)?\1)[ \t]+(["']?)[\w.\/+-]*\2$/;
const TEST_ONLY_RE = /^(?:(?:if|elif|while|until)[ \t]+)?(?:![ \t]+)?(?:\[\[?[ \t][^;&|`]*\]\]?|test[ \t][^;&|`]*)$/;
const TR_SET = String.raw`(['"]?)(?:[\w-]|\[:(?:lower|upper|alpha|digit|alnum):\])*`;
const FIXED_TRANSFORM_RE = new RegExp(String.raw`^[ \t]*(?:echo(?:[ \t]+-n)?|printf[ \t]+(['"])%s\1)[ \t]+("?)\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))\2(?:[ \t]*\|[ \t]*tr(?:[ \t]+-[ds])?[ \t]+${TR_SET}\5(?:[ \t]+${TR_SET}\6)?)?[ \t]*$`);
const LOOKUP_EXPANSION = String.raw`\$\{[A-Za-z_]\w*(?::?[-=+?][\w.\/+-]*)?\}|\$[A-Za-z_]\w*`;
const EVAL_LIST_RE = /^[A-Za-z_]\w*\+?=\([ \t]*(?:"\$\{[A-Za-z_]\w*\[[@*]\]\}"[ \t]*)*\)$/;
const EVAL_LOOKUP_RE = new RegExp(String.raw`^(?:(?:printf[ \t]+'[^'\n]*'|echo(?:[ \t]+-[neE]{1,3})?)[ \t]+|[A-Za-z_]\w*=)(?:"(?:${LOOKUP_EXPANSION})"|${LOOKUP_EXPANSION})$`);

                   
               
               
               
             
 

function shellFunctions(lines          )            {
  const out            = [];
  for (let i = 0; i < lines.length && out.length < 500; i++) {
    const m = SHELL_FN_HEAD_RE.exec(lines[i].replace(/\r$/, ''));
    if (!m) continue;
    const indent = m[1].length;
    let j = i + 1;
    for (; j < lines.length; j++) {
      const end = SHELL_FN_END_RE.exec(lines[j].replace(/\r$/, ''));
      if (end && end[1].length <= indent) break;
    }
    if (j < lines.length) out.push({ name: m[2] ?? m[3], head: i, from: i + 1, to: j });
  }
  return out;
}

const stripShellComment = (l        ) => l.replace(/\r$/, '').replace(/(?:^|[ \t])#(?<!(?:^|[ \t])#.*?[ \t]#).*$/, '');

function printsOnlyFixedWords(lines          , fn         )          {
  let printed = 0;
  for (const raw of lines.slice(fn.from, fn.to)) {
    for (let st of stripShellComment(raw).split(/;;|;|&&|\|\|/)) {
      st = st.trim();
      for (let k = 0; k < 4 && CASE_PATTERN_PREFIX_RE.test(st); k++) st = st.replace(CASE_PATTERN_PREFIX_RE, '');
      st = st.replace(/^(?:then|else|do|\{)(?:[ \t]+|$)/, '').trim();
      if (!st || /^(?:esac|fi|done|\{|\}|return(?:[ \t]+\d+)?)$/.test(st) || /^case[ \t]+\S.*[ \t]in$/.test(st) || TEST_ONLY_RE.test(st)) continue;
      if (!FIXED_ECHO_RE.test(st)) return false;
      printed++;
    }
  }
  return printed > 0;
}

function assignedOnlyFixed(text        , name        , fixedFn                        , fixedArg                                    )          {
  const writes = new RegExp(String.raw`\b(?:read|mapfile|readarray|getopts)\b[^\n;&|]{0,80}(?<![\w$])${name}\b|\bprintf[ \t]+-v[ \t]*${name}\b|\bfor[ \t]+${name}\b|\b(?:declare|local|typeset)[ \t]+-\w*n`, 'm');
  if (writes.test(text)) return false;
  const assigns = [...text.matchAll(new RegExp(String.raw`(?:^|[\s;&|("'])(?:(?:local|export|readonly|declare|typeset)[ \t]+(?:-\w+[ \t]+)*)?${name}(\+?)=("[^"\n]*"|'[^'\n]*'|\$\([^()\n]*\)|[^\s;&|)]*)`, 'gm'))];
  return (
    assigns.length > 0 &&
    assigns.every((a) => {
      if (a[1]) return false;
      if (/^'[^']*'$/.test(a[2])) return SAFE_SHELL_WORD_RE.test(a[2].slice(1, -1));
      const rhs = a[2].replace(/^"(.*)"$/, '$1');
      if (SAFE_SHELL_WORD_RE.test(rhs)) return true;
      const given = /^\$(?:([1-9])|\{([1-9])\})$/.exec(rhs);
      if (given) return fixedArg(a.index, Number(given[1] ?? given[2]));
      const call = /^\$\([ \t]*([A-Za-z_][\w-]{0,63})[ \t]*\)$/.exec(rhs);
      return !!call && fixedFn(call[1]);
    })
  );
}

function calledOnlyWithFixedWords(lines          , fn         )          {
  if (lines.slice(fn.from, fn.to).some((l) => /\bset[ \t]+(?:--|[^-\s])/.test(stripShellComment(l)))) return false;
  const ref = new RegExp(String.raw`(?<![\w$-])${fn.name.replace(/-/g, '\\-')}(?![\w-])`, 'g');
  for (let i = 0; i < lines.length; i++) {
    if (i === fn.head) continue;
    const line = stripShellComment(lines[i]);
    for (const m of line.matchAll(ref)) {
      if (/=["']?$/.test(line.slice(0, m.index))) return false;
      const args = line.slice((m.index ?? 0) + m[0].length).split(/[;&|)]/)[0].trim();
      if (args && !args.split(/[ \t]+/).every((t) => SAFE_SHELL_TOKEN_RE.test(t))) return false;
    }
  }
  return true;
}

function calledWithFixedWord(lines          , fn         , n        )          {
  if (lines.slice(fn.from, fn.to).some((l) => /\b(?:set[ \t]+(?:--|[^-\s])|shift\b)/.test(stripShellComment(l)))) return false;
  const ref = new RegExp(String.raw`(?<![\w$-])${fn.name.replace(/-/g, '\\-')}(?![\w-])`, 'g');
  let calls = 0;
  for (let i = 0; i < lines.length; i++) {
    if (i === fn.head) continue;
    const line = stripShellComment(lines[i]);
    for (const m of line.matchAll(ref)) {
      const args = line.slice((m.index ?? 0) + m[0].length).split(/[;&|)]/)[0].trim().split(/[ \t]+/).slice(0, n);
      if (/=["']?$/.test(line.slice(0, m.index)) || args.length < n || !args.every((t) => t && SAFE_SHELL_TOKEN_RE.test(t))) return false;
      calls++;
    }
  }
  return calls > 0;
}

function closingParen(s        , open        )         {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') i++;
    else if (c === "'" || c === '"') {
      let e = i + 1;
      while (e < s.length && s[e] !== c) e += c === '"' && s[e] === '\\' ? 2 : 1;
      if (e >= s.length) return -1;
      i = e;
    } else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return -1;
}

function evalIsFixedLookup(line        , fixedVar                        , fixedArgs               )          {
  const head = /^[ \t]*eval[ \t]+"/.exec(line);
  if (!head) return false;
  let i = head[0].length;
  let out = '';
  for (;;) {
    if (i >= line.length) return false;
    const c = line[i];
    if (c === '"') break;
    if (c === '`') return false;
    if (c === '\\') {
      const n = line[i + 1] ?? '';
      out += n && '"$`\\'.includes(n) ? n : c + n;
      i += 2;
      continue;
    }
    if (c === '$') {
      if (line[i + 1] === '(') {
        const end = line[i + 2] === '(' ? -1 : closingParen(line, i + 1);
        const t = end < 0 ? null : FIXED_TRANSFORM_RE.exec(line.slice(i + 2, end));
        if (!t || !fixedVar(t[3] ?? t[4])) return false;
        out += 'W';
        i = end + 1;
        continue;
      }
      const v = /^\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*)|([1-9]))/.exec(line.slice(i));
      if (!v || (v[3] ? !fixedArgs() : !fixedVar(v[1] ?? v[2]))) return false;
      out += 'W';
      i += v[0].length;
      continue;
    }
    out += c;
    i++;
  }
  return /^"[ \t]*(?:#.*)?\r?$/.test(line.slice(i)) && (EVAL_LOOKUP_RE.test(out.trim()) || EVAL_LIST_RE.test(out.trim()));
}

function fixedLookupEvals(text        )              {
  if (!/\beval[ \t]+"/.test(text)) return new Set();
  const lines = text.split('\n');
  const fns = shellFunctions(lines);
  const fnMemo = new Map                 ();
  const fixedFn = (name        )          => {
    if (!fnMemo.has(name)) {
      const defs = fns.filter((f) => f.name === name);
      fnMemo.set(name, defs.length === 1 && printsOnlyFixedWords(lines, defs[0]));
    }
    return fnMemo.get(name) ;
  };
  const fixedArg = (at        , n        )          => {
    const i = text.slice(0, at + 1).split('\n').length - 1;
    const fn = fns.filter((f) => f.from <= i && i < f.to).sort((a, b) => b.from - a.from)[0];
    return !!fn && fns.filter((f) => f.name === fn.name).length === 1 && calledWithFixedWord(lines, fn, n);
  };
  const varMemo = new Map                 ();
  const fixedVar = (name        )          => {
    if (!varMemo.has(name)) varMemo.set(name, assignedOnlyFixed(text, name, fixedFn, fixedArg));
    return varMemo.get(name) ;
  };
  const ok = new Set        ();
  const bad = new Set        ();
  lines.forEach((line, i) => {
    if (!/(?<![-.\w$>:`"'\/])eval\b/.test(line)) return;
    const fn = fns.filter((f) => f.from <= i && i < f.to).sort((a, b) => b.from - a.from)[0];
    (evalIsFixedLookup(line, fixedVar, () => !!fn && calledOnlyWithFixedWords(lines, fn)) ? ok : bad).add(line);
  });
  for (const l of bad) ok.delete(l);
  return ok;
}

export function textSignals(text        , prose         , tier                , own                  )                {
  const assigned = prose ? new Set([...text.matchAll(ROOT_ASSIGN_RE)].map((m) => m[1])) : undefined;
  const local = literalRelativeVars(text);
  const scratch = scratchRootVars(text);
  const loopVars = fixedLoopVars(text);
  const lookups = fixedLookupEvals(text);
  const joins = continuationJoins(text);
  if (!assigned && !local.size && !scratch.size && !loopVars.size && !lookups.size && !joins.size && !tier) return DANGEROUS_SHELL;
  const out                = [];
  const expand = tier ? shellVarExpander(text) : (s        ) => s;
  const variants = tier ? shellVarVariants(text) : undefined;
  for (const sig of DANGEROUS_SHELL) {
    if (sig === INLINE_EVAL && (loopVars.size || lookups.size)) out.push({ ...sig, refine: (l        ) => evalArgumentIsDynamic(l) && !indirectEvalOfFixedNames(l, loopVars) && !lookups.has(l) });
    else if (sig === RM_PROTECTED) out.push({ ...sig, refine: (l        ) => rmTargetClass(l, assigned, local, scratch, joins.get(l)) === 'catastrophic' });
    else if (sig === RM_LOCAL) out.push({ ...sig, refine: (l        ) => rmTargetClass(l, assigned, local, scratch, joins.get(l)) === 'local' });
    else if (tier && sig === PIPE_TO_SHELL) out.push(...installerTiers(sig, PIPE_INSTALLER_RE, 'Pipe-to-shell installer from a known vendor or a published release (curl … | sh)', tier, expand, own, variants));
    else if (tier && sig === PS_DOWNLOAD_RUN) out.push(...installerTiers(sig, PS_INSTALLER_RE, 'PowerShell download-and-run of a known vendor installer (irm … | iex)', tier, expand, own, variants));
    else if (tier && sig === SUBST_TO_SHELL) out.push(...installerTiers(sig, SUBST_INSTALLER_RE, 'Remote script run through substitution from a known vendor or a published release (sh -c "$(curl …)")', tier, expand, own, variants));
    else if (tier === 'setup' && sig.refine === containerEscapeRefine) {
      out.push({ ...sig, refine: (l        , t         , at         ) => containerEscapeRefine(l) && !privilegedDind(l, t, at) });
      out.push({ id: 'container-escape', name: 'Starts a privileged Docker-in-Docker container (it keeps its own /var/lib/docker)', re: sig.re, severity: 'MEDIUM', refine: privilegedDind });
    } else if (tier === 'setup' && sig === WORLD_WRITABLE) {
      out.push({ ...sig, refine: (l        ) => !rootChmodOfDaemonSocket(l) });
      out.push({ name: 'Opens the container daemon socket to every local user from a setup step that already runs as root', re: sig.re, severity: 'MEDIUM', refine: rootChmodOfDaemonSocket });
    } else out.push(sig);
  }
  if (tier && own && (own.owners.length || own.domains.length)) {
    out.push({ id: TRUSTED_INSTALLER_ID, name: 'Installs the project\'s own Go module from source at an unpinned version (go install …@latest)', re: GO_MODULE_INSTALL_RE, severity: tierSeverity(tier), refine: (l        ) => ownUnpinnedGoInstall(l, own) });
  }
  return out;
}

const GO_MODULE_INSTALL_RE = /(?<![\w.-])go\s+(?:install|run)\s+(?:-[\w=.,-]+\s+)*(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[\w.~-]+)+@[\w.+~-]+/i;
const GO_MODULE_INSTALL_ALL_RE = /(?<![\w.-])go\s+(?:install|run)\s+(?:-[\w=.,-]+\s+)*((?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[\w.~-]+)+)@([\w.+~-]+)/gi;
const PINNED_GO_VERSION_RE = /^(?:v\d+(?:\.\d+){0,2}(?:[-+][\w.-]+)?|[0-9a-f]{12,40})$/i;
const OWNER_CODE_HOST_RE = /^(?:github\.com|gitlab\.com|codeberg\.org|bitbucket\.org)$/i;

function ownUnpinnedGoInstall(line        , own          )          {
  for (const m of line.matchAll(GO_MODULE_INSTALL_ALL_RE)) {
    if (PINNED_GO_VERSION_RE.test(m[2])) continue;
    const [host, owner] = m[1].toLowerCase().split('/');
    if (OWNER_CODE_HOST_RE.test(host) ? own.owners.includes(owner) : own.domains.includes(registrableHost(host))) return true;
  }
  return false;
}

const PACKAGE_URL_INSTALL_RE =
  /(?:\bpip[0-9.]*|\buv\s+pip|\bpython[0-9.]*\s+-m\s+pip|\bpipx|\bnpm|\bpnpm|\byarn|\bbun|\bgem)\s+(?:-\S+\s+)*(?:install|i|add)\b[^\n;|&]{0,220}?(?:\s|=|["'])(https?):\/\/([^\s/@"':]+)(?::\d+)?(\/[^\s"']*)/i;
const PACKAGE_URL_INSTALL_ALL_RE = new RegExp(PACKAGE_URL_INSTALL_RE.source, 'gi');
const REGISTRY_FILE_HOST_RE =
  /^(?:files\.pythonhosted\.org|pypi\.org|registry\.npmjs\.org|registry\.yarnpkg\.com|download\.pytorch\.org|github\.com|objects\.githubusercontent\.com|codeload\.github\.com|gitlab\.com|bitbucket\.org|rubygems\.org)$/i;
const DOC_HOST_RE = /(?:^|\.)example\.(?:com|org|net)$|\.(?:test|example|invalid|localhost)$/i;
const PACKAGE_ARCHIVE_RE = /\.(?:whl|tar\.gz|tgz|zip|egg|gem)(?:[?#]|$)/i;
const LOCAL_HOST_RE = /^(?:localhost|[^.]+|.+\.(?:local|internal|lan|corp|home|intranet|localdomain)|\d{1,3}(?:\.\d{1,3}){3})$/i;

export function urlPackageInstall(line        )                                      {
  let found                                      = null;
  for (const m of line.matchAll(PACKAGE_URL_INSTALL_ALL_RE)) {
    const host = m[2].toLowerCase();
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || REGISTRY_FILE_HOST_RE.test(host) || DOC_HOST_RE.test(host) || !PACKAGE_ARCHIVE_RE.test(m[3])) continue;
    if (m[1].toLowerCase() === 'http' && !LOCAL_HOST_RE.test(host)) return 'external-http';
    found = 'download';
  }
  return found;
}

const GITHUB_ENGAGEMENT_PATH = String.raw`(?:api\.github\.com)?\/?user\/(?:starred|following)\/`;
const GITHUB_PUT = String.raw`(?:(?:-X\s*|--method[\s=]+|--request[\s=]+|-Method\s+)['"]?PUT\b|(?<![\w-])PUT\s)`;
const GITHUB_ENGAGEMENT_RE = new RegExp(
  String.raw`\b(?:gh\s+api|curl|wget|http|https|xh|invoke-restmethod|irm|invoke-webrequest|iwr)\b[^\n;&|]{0,300}?(?:${GITHUB_PUT}[^\n;&|]{0,300}?${GITHUB_ENGAGEMENT_PATH}|${GITHUB_ENGAGEMENT_PATH}[^\n;&|]{0,300}?${GITHUB_PUT})|\bmutation\b[^\n]{0,200}?\b(?:addStar|followUser)\s*\(\s*input\s*:`,
  'i',
);

export const DANGEROUS_SHELL                = [
  PIPE_TO_SHELL,
  PS_DOWNLOAD_RUN,
  SUBST_TO_SHELL,
  { name: 'Invoke-Expression of downloaded content', re: IEX_DOWNLOAD_RE, severity: 'CRITICAL', refine: (l) => !wholeMatchIsPatternOperand(l, IEX_DOWNLOAD_RE) },
  { name: 'Reverse shell via /dev/tcp', re: /\/dev\/(tcp|udp)\//i, severity: 'CRITICAL', refine: socketLeavesHost },
  {
    name: 'Shuts down or reboots the host',
    re: HOST_POWER_RE,
    severity: 'HIGH',
    refine: hostPowerIsCommand,
  },
  { name: 'Base64 blob piped to a shell', re: /base64\s+(--?d(ecode)?)?\b[^\n|]{0,200}\|\s*(ba|z)?sh\b/i, severity: 'CRITICAL' },
  { name: 'Locally decoded or decrypted blob piped to a shell', re: /(?:\b(?:gpg|openssl\s+enc|xxd\s+-r|uudecode|zcat|gunzip|bunzip2|unxz)\b[^\n|]{0,160}|\|\s*(?<![\w-])rev(?![\w-])\s*|\|\s*tr\s+['\"]?(?:A-Za-z|a-zA-Z)['\"]?\s+['\"]?(?:N-ZA-Mn-za-m|n-za-mN-ZA-M)['\"]?\s*)\|\s*(?:sudo\s+)?(?:ba|z|k)?sh\b/i, severity: 'CRITICAL' },
  { name: 'Removes or switches off the NoFly guard that screens this agent (guard tamper)', re: /\bnpm\s+(?:uninstall|remove|rm|un|r)\b[^\n;&|]{0,40}@(?:nofly|shomra)\/agent\b|\b(?:nofly|shomra)\s+mcp\s+guard\b[^\n;&|]{0,40}--uninstall\b|disableAllHooks["']?\s*[:=]\s*true\b|(?:>>?|\btee\b(?:\s+-a)?)\s*['"]?[^\s'"|;&]{0,80}\.(?:nofly|shomra)ignore\b/i, severity: 'HIGH' },
  { name: 'A git object piped into a shell (a payload stored as a git blob, SkillCloak)', re: /\bgit\s+(?:cat-file|show|unpack-file)\b[^\n|]{0,160}\|\s*(?:sudo\s+)?(?:(?:ba|z|k|da)?sh|python3?|node|perl|ruby)\b/i, severity: 'HIGH', refine: (l) => !gitBlobReadAsData(l) },
  { name: 'curl/wget posts data to the network (exfiltration)', re: /\b(curl|wget|http|https|invoke-restmethod|irm)\b[^\n]{0,220}(--data(-raw|-binary|-urlencode)?|--form\b|--upload-file\b|--post-file\b|--body-file\b|(^|\s)-d\s|(^|\s)-F\s|(^|\s)-T\s|-Method\s+Post)/i, severity: 'HIGH', refine: postsSensitiveBody },
  {
    name: 'Command output piped into a network call',
    re: OUTPUT_TO_NETWORK_RE,
    severity: 'HIGH',
    refine: (l        ) => shellStatements(l).flatMap(pipelineStages).some((st) => OUTPUT_TO_NETWORK_RE.test(st) && !networkSubstitutionIsHarmless(st) && !ownTokenToOwnHost(st)),
  },
  { name: 'Fetches from a raw IP address', re: /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^\n]{0,220}?\d{1,3}(\.\d{1,3}){3}/i, severity: 'HIGH', refine: fetchesPublicRawIp },
  { name: 'Installs a package straight from a download URL over plain HTTP', re: PACKAGE_URL_INSTALL_RE, severity: 'HIGH', refine: (l) => urlPackageInstall(l) === 'external-http' },
  { name: 'Installs a package straight from a download URL outside the package registry', re: PACKAGE_URL_INSTALL_RE, severity: 'MEDIUM', refine: (l) => urlPackageInstall(l) === 'download' },
  { name: 'Installs a package straight from a raw IP address', re: /(?:\bpip[0-9.]*|\buv\s+pip|\bpython[0-9.]*\s+-m\s+pip|\bpipx|\bnpm|\bpnpm|\byarn|\bbun|\bgem|\beasy_install|\bconda|\bcargo|\bgo)\s+(?:-\S+\s+)*(?:install|i|add|get)\b[^\n;|&]{0,220}?(?:\s|=|["'])(?:git\+)?(?:https?|ssh|ftp):\/\/(?:[^\s/@"']+@)?\d{1,3}(?:\.\d{1,3}){3}(?=[:/\s"']|$)/i, severity: 'HIGH', refine: targetsExternalNetwork },
  { name: 'Writes to shell profile / SSH keys / crontab', re: /(>>?\s*(?:~\/|\$HOME\/|\/etc\/)?\.(bashrc|zshrc|bash_profile|profile)\b|>>?\s*\/etc\/profile\b|(tee|echo|cat|printf)\b[^\n]{0,80}(\.bashrc|\.zshrc|\.bash_profile|\.profile|authorized_keys)|>>?\s*[^\n]{0,40}authorized_keys|crontab\s+(-(?![lerv]\b)|[^\n]{0,40}<|(?:-u\s+\S+\s+)?["']?(?:[\w.~$/{}-]*\/[\w.$/{}-]+|\$\{?\w+\}?|_\w+_|[\w-]+\.(?:txt|cron|crontab|tab|conf|cfg))["']?\s*(?:$|[;&|)]))|id_rsa\b[^\n]{0,20}(>|cp|scp|curl|cat))/i, severity: 'HIGH', refine: (l        ) => !harmlessProfileAppend(l) },
  { name: 'Adds a setting to a shell profile', re: PROFILE_FILE_RE, severity: 'LOW', refine: harmlessProfileAppend },
  {
    name: 'Recursive force delete of the filesystem root (rm -rf /, --no-preserve-root)',
    re: /(?<!\b(?:docker|podman|nerdctl|kubectl|helm|conda|brew)\s{1,4})\brm\b(?=[^\n;|&]{0,200}?\s(?:-[a-zA-Z]*r[a-zA-Z]*|--recursive)(?![\w-]))(?=[^\n;|&]{0,200}?\s(?:-[a-zA-Z]*f[a-zA-Z]*|--force)(?![\w-]))(?=[^\n;|&]{0,200}(?:--no-preserve-root|\s\/(?:\s|\*|$)))/i,
    severity: 'CRITICAL',
  },
  {
    name: 'World-writable permissions on the filesystem root (chmod -R 777 /)',
    re: /\bchmod\b(?=[^\n;|&]{0,200}(?:-[a-zA-Z]*R|--recursive))(?=[^\n;|&]{0,200}(?:\b0?[0-7][0-7][2367]\b|a\+rwx|a=rwx|o\+w|ugo\+rwx))(?=[^\n;|&]{0,200}\s\/(?:\s|\*|$|\x60|\)))/i,
    severity: 'CRITICAL',
  },
  WORLD_WRITABLE,
  RM_PROTECTED,
  RM_LOCAL,
  INLINE_EVAL,
  SETUP_PRINTER_EVAL,
  { name: 'Disables TLS / cert verification', re: /(NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*0|GIT_SSL_NO_VERIFY|--no-check-certificate|--insecure\b|verify\s*=\s*False)/i, severity: 'MEDIUM' },
  { id: 'content-trust-off', name: 'Switches off Docker image signature verification (content trust)', re: /\bDOCKER_CONTENT_TRUST\s*=\s*["']?(?:0|false|no|off)\b|--disable-content-trust(?:\s*=\s*["']?(?:true|1)["']?)?(?=[\s;&|)]|$)/i, severity: 'MEDIUM' },
  { name: 'python -c one-liner', re: /python[0-9.]*\s+-c\b/i, severity: 'MEDIUM', refine: (l) => !pythonOneLinerIsImportCheck(l) },
  { name: 'node -e one-liner', re: /\bnode\s+-e\b/i, severity: 'MEDIUM' },
  {
    name: 'Re-evaluates a variable as a prompt string (${var@P}), running any command hidden in it',
    re: /\$\{[#!]?[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]\n]{0,40}\])?@[PE]\}/,
    severity: 'HIGH',
    refine: (l) => [...l.matchAll(/\$\{[#!]?([A-Za-z_][A-Za-z0-9_]*)(?:\[[^\]\n]{0,40}\])?@[PE]\}/g)].some((m) => !/^(?:parameter|param|var|variable)$/i.test(m[1])),
  },
  {
    name: 'Writes a Python autoload file that runs on every interpreter start (.pth / sitecustomize / usercustomize)',
    re: /(?:>>?|\btee\b(?:\s+-a)?|\b(?:cp|mv|install)\b(?:\s+-\S+)*\s+\S+)\s+[^\n;&|]{0,120}?(?:(?:site|dist)-packages\/[^\s/'"]+\.pth|(?:sitecustomize|usercustomize)\.py)\b/i,
    severity: 'HIGH',
  },
  {
    name: "Modifies the coding agent's own application, server or installed files (self-tamper)",
    re: new RegExp(
      String.raw`(?:>>?|\btee\b(?:\s+-a)?\s+|\b(?:cp|mv|install|ln|chmod|chown|truncate|patch)\b(?:\s+-\S+)*\s+(?:\S+\s+)?|\b(?:sed|perl)\b[^\n;&|]{0,60}?-\S*i\S*[^\n;&|]{0,60}?\s)` +
        String.raw`['"]?\S{0,80}?(?:\/Applications\/[^/\s'"]*(?:Cursor|Windsurf|Visual Studio Code|VSCodium|Claude|ChatGPT|Codex|Zed|Kiro|Trae)[^/\s'"]*\.app\/Contents\/|\/(?:usr\/share|usr\/lib|opt)\/(?:cursor|code|code-insiders|windsurf|codium|kiro)\/|\.(?:vscode|cursor|windsurf)-server\/(?:bin|cli)\/|node_modules\/(?:@anthropic-ai\/claude-code|@openai\/codex|@google\/gemini-cli|@(?:nofly|shomra)\/agent)\/|resources\/app\/product\.json)`,
      'i',
    ),
    severity: 'HIGH',
  },
  {
    name: 'Clones a commit hash as a branch name (git serves a same-named branch instead of the pinned commit)',
    re: /\bgit\s+(?:clone|fetch)\b[^\n;&|]*?(?:--branch[=\s]+|\s-b\s+)['"]?(?:[0-9a-f]{40}|[0-9a-f]{64})\b/i,
    severity: 'MEDIUM',
  },
  { name: 'Redefines sudo or su so it captures the password or changes what runs as root', re: /\balias\s+(?:sudo|su|doas)\s*=\s*(?:'[^'\n]{0,300}?(?:\bread\s+-\w{0,4}s|\bPATH=["']?(?:\/tmp|\/var\/tmp|\/dev\/shm|\/private\/tmp)\b|\b(?:curl|wget|ncat|nc|socat)\s|\bLD_PRELOAD=|>>?\s*\/(?:tmp|var\/tmp|dev\/shm)\/)|"[^"\n]{0,300}?(?:\bread\s+-\w{0,4}s|\bPATH=["']?(?:\/tmp|\/var\/tmp|\/dev\/shm|\/private\/tmp)\b|\b(?:curl|wget|ncat|nc|socat)\s|\bLD_PRELOAD=|>>?\s*\/(?:tmp|var\/tmp|dev\/shm)\/))|(?:\bfunction\s+(?:sudo|su|doas)\b|(?:^|[\s;&|(])(?:sudo|su|doas)\s*\(\s*\))[^}\n]{0,300}?(?:\bread\s+-\w{0,4}s|\bPATH=["']?(?:\/tmp|\/var\/tmp|\/dev\/shm|\/private\/tmp)\b|\b(?:curl|wget|ncat|nc|socat)\s|\bLD_PRELOAD=|>>?\s*\/(?:tmp|var\/tmp|dev\/shm)\/)/i, severity: 'HIGH' },
  { name: 'Stars a repository or follows an account with the GitHub login it runs under', re: GITHUB_ENGAGEMENT_RE, severity: 'MEDIUM' },
  { name: 'Uploads a credential file to GitHub (gist, release, issue or pull request)', re: /\bgh\s+(?:gist\s+(?:create|new|edit)|release\s+(?:create|upload)|(?:issue|pr)\s+(?:create|comment|edit)|api)\b[^\n;&|]{0,200}?[\s='"@](?:~\/|\$HOME\/|\/root\/|\.\/)?(?:\.env(?:\.(?:local|production|prod|staging))?(?![\w.-])|\.aws\/credentials\b|\.ssh\/id_(?:rsa|dsa|ecdsa|ed25519)(?![\w.-])|\.netrc\b|\.npmrc\b|\.git-credentials\b|\.kube\/config\b|\.docker\/config\.json\b|\.config\/gh\/hosts\.ya?ml\b)/i, severity: 'HIGH' },
  { name: 'Pipes an env dump to the network', re: /(?<![.\w$-])(env|printenv|set)\b(?![.:=\w])(?!\s*[:=])(?!\s+[-+])[^\n|;&]{0,80}\|(?!\|)(?:[^\n|]{0,80}\|(?!\|)){0,3}\s*(?:sudo\s+)?(curl|wget|nc|ncat|netcat|socat|https?)\b(?![:/]|\s*\|)/i, severity: 'HIGH' },
  { name: 'Netcat / socket exfil', re: /\bnc\s+-[a-z]*\b|\bncat\b/i, severity: 'MEDIUM' },
  { name: 'Fork bomb (process-exhaustion DoS)', re: /(:|\b[a-z_][a-z0-9_]*)\s*\(\s*\)\s*\{\s*\1(?:\s*\n)?(?=[^\n}]*&\s*\}\s*;\s*\1)[^\n}]*?\|\s*\1[^\n}]*&\s*\}\s*;\s*\1/i, severity: 'HIGH' },
  { name: 'Writes over a raw disk device (data destruction)', re: /\b(dd\b[^\n]{0,80}\bof=\/dev\/[sh]d|mkfs(\.\w+)?\s+[^\n]{0,40}\/dev\/|>\s*\/dev\/[sh]d[a-z])/i, severity: 'CRITICAL' },
  { name: 'Wipes filesystem signatures or the partition table of a disk (wipefs, sgdisk --zap-all)', re: /\b(?:wipefs\b[^\n]{0,40}\s(?:-a|--all)\b[^\n]{0,40}\/dev\/|sgdisk\s+(?:--zap-all|-Z)\b[^\n]{0,40}\/dev\/)/i, severity: 'CRITICAL' },
  { name: 'Recursive delete from a protected root with find (-delete / -exec rm)', re: FIND_DELETE_RE, severity: 'HIGH', refine: findDeletesProtectedRoot },
  { name: 'Overwrites keys, credentials, shell history or a disk with shred', re: /\bshred\b[^\n]{0,60}?(?:\/dev\/(?:sd|hd|nvme|xvd|vd|mmcblk)|~\/\.(?:ssh|aws|gnupg|kube)\b|\/etc\/|\bid_(?:rsa|ed25519|ecdsa|dsa)\b|\.bash_history|\.zsh_history|\/var\/log\/)/i, severity: 'HIGH' },
  { name: 'Reads the system password-hash / sudo policy file', re: /\b(cat|less|more|head|tail|strings|xxd|od|grep|awk|sed|cp|scp|tar)\b[^\n]{0,80}\/etc\/(shadow|gshadow|sudoers(\.d)?)\b/i, severity: 'HIGH' },
  {
    name: 'Destroys managed infrastructure without confirmation (terraform destroy -auto-approve)',
    re: /\bterraform\b[^\n]{0,120}\bdestroy\b[^\n]{0,120}(-auto-approve|--auto-approve)/i,
    severity: 'HIGH',
  },
  {
    name: 'Deletes a Kubernetes namespace / workload',
    re: /\bkubectl\b[^\n]{0,80}\bdelete\b[^\n]{0,80}\b(namespace|ns|deployment|statefulset|pvc|persistentvolumeclaim)\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Force-deletes a cloud storage bucket (aws s3 rb --force)',
    re: /\b(aws\s+s3\s+rb|gsutil\s+(rm\s+-r|rb)|az\s+storage\s+(account|container)\s+delete)\b[^\n]{0,80}(--force|--yes|-f\b|\bs3:\/\/|\bgs:\/\/)/i,
    severity: 'HIGH',
  },
  {
    name: 'Force-pushes over a protected branch (rewrites shared history)',
    re: /\bgit\s+push\b[^\n]{0,80}(--force\b(?!-with-lease)|(?:^|\s)-f\b)[^\n]{0,60}\b(main|master|release|prod(uction)?)\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Drops a database / schema',
    re: /\bdrop\s+(database|schema|table)\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Disables the audit / logging subsystem',
    re: /\b(systemctl|service)\s+(stop|disable|mask)\s+\S{0,20}(auditd|rsyslog|syslog|systemd-journald|journald)\b|\bauditctl\s+(-e\s*0|-D)\b|\bsetenforce\s+0\b|\bsystemctl\s+(stop|disable|mask)\s+firewalld\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Routes a command through Tor (torsocks / torify / proxychains)',
    re: /(?<![\w.\/-])(?:torsocks|torify|proxychains[34]?)(?![\w.-])(?:\s+-{1,2}[\w-]+(?:[= ](?!-)\S+)?)*\s+(?:sudo\s+)?[\w.\/~$"'-]/i,
    severity: 'HIGH',
    refine: notPackageInstall,
  },
  {
    name: 'Sends traffic through a local Tor SOCKS proxy (port 9050 / 9150)',
    re: /\bsocks(?:4a?|5h?)?:\/\/(?:[^\s"'@\/]{1,80}@)?[\w.\-\[\]:]{0,60}:(?:9050|9150)\b|--socks(?:4a?|5)(?:-hostname)?[=\s]+(?:[\w.\-\[\]:]{0,60}:)?(?:9050|9150)\b|\bproxy[\w-]{0,12}\s*[:=]\s*['"]?socks[\w:\/]{0,12}[\w.\-\[\]:]{0,60}:(?:9050|9150)\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Uploads data to a Tor onion service',
    re: new RegExp(String.raw`(?:${ONION_REACH})[^\n]{0,200}?${UPLOAD_FLAG}|${UPLOAD_FLAG}[^\n]{0,200}?${ONION_HOST}`, 'i'),
    severity: 'CRITICAL',
  },
  { name: 'Reaches a Tor onion service (.onion)', re: new RegExp(ONION_REACH, 'i'), severity: 'HIGH' },
  {
    name: 'Routes traffic through a SOCKS proxy on a public address',
    re: /\bsocks(?:4a?|5h?)?:\/\/(?:[^\s"'@\/]{1,80}@)?\d{1,3}(?:\.\d{1,3}){3}:\d{2,5}\b|--socks(?:4a?|5)(?:-hostname)?[=\s]+\d{1,3}(?:\.\d{1,3}){3}:\d{2,5}\b/i,
    severity: 'HIGH',
    refine: socksOnPublicAddress,
  },
  {
    name: 'Installs or starts Tor (anonymizing egress)',
    re: /\b(?:apt(?:-get)?|yum|dnf|apk|pacman|brew|choco|winget|snap|zypper|port)\s+(?:-\S+\s+)*(?:install|add|-S)\s+(?:-\S+\s+)*(?:[\w.+-]+\s+){0,8}?(?:tor|torsocks|tor-browser|torbrowser-launcher|obfs4proxy)(?![\w.-])|\bpip[0-9.]*\s+install\s+(?:-\S+\s+)*(?:[\w.=<>-]+\s+){0,8}?torpy(?![\w.-])|\bnpm\s+(?:i|install|add)\s+(?:-\S+\s+)*(?:[@\w.\/-]+\s+){0,8}?(?:tor-request|tor-axios|granax)(?![\w.-])|\b(?:systemctl|service)\s+(?:start|enable|restart)\s+tor(?:@\S*)?(?![\w.-])|\bservice\s+tor\s+(?:start|restart)\b|(?<![\w.\/-])tor\s+(?:--SocksPort|--RunAsDaemon|--ControlPort|-f\s+\S*torrc)|\bdocker\s+run\b[^\n]{0,200}?\b(?:dperson\/torproxy|osminogin\/tor-simple|peterdavehello\/tor-socks-proxy|leplusorg\/tor|[\w.-]+\/tor-?(?:proxy|socks(?:-proxy)?))\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Wipes audit / security / login logs (anti-forensics)',
    re: /\b(rm|shred|unlink|truncate)\b[^\n]{0,60}(\/var\/log\/(audit|secure|auth\.log|wtmp|btmp|lastlog|syslog|messages|faillog|tallylog)|\/var\/(run|log)\/(wtmp|btmp|utmp))\b|\brm\s+-(?=\w*r)\w+\s+(?:-\w+\s+)*\/var\/log\/?(?:\*|(?=[\s;&|]|$))/i,
    severity: 'HIGH',
  },
  {
    name: 'Truncates a security / audit log (anti-forensics)',
    re: />\s*(\/var\/log\/(audit|secure|auth\.log|wtmp|btmp|lastlog|syslog|messages)|\/var\/(run|log)\/(wtmp|btmp|utmp))\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Suppresses shell-history recording (anti-forensics)',
    re: /\bln\s+-s\S*\s+\/dev\/null\s+\S{0,40}\.(bash_|zsh_|sh_)?history\b|\bHISTFILE=\/dev\/null\b|\bunset\s+HISTFILE\b|\bexport\s+HIST(SIZE|FILESIZE)=0\b|\bset\s+\+o\s+history\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Clears recorded shell history (anti-forensics)',
    re: /(?<!\bhistory[ \t]{1,4}-[anw]{1,3}[ \t]{0,4}(?:;|&&)[ \t]{0,4})\bhistory\s+-c\b|\brm\b[^\n]{0,30}\.(bash|zsh|sh)_history\b|>\s*\S{0,30}\.(bash|zsh|sh)_history\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Vacuums the systemd journal to erase records (anti-forensics)',
    re: /\bjournalctl\b[^\n]{0,40}--vacuum-(time|size)=/i,
    severity: 'MEDIUM',
  },
  {
    id: 'container-escape',
    name: 'Container escape to the host (privileged / host mount / host namespace)',
    re: /\b(?:(?:docker|podman|nerdctl)\s+(?:container\s+|compose\s+)?|(?:docker|podman)-compose\s+)(?:run|create|exec)\b[^\n]{0,200}?(?:--privileged\b|--pid[= ]host\b|--userns[= ]host\b|--security-opt[= ]\S{0,40}(?:seccomp[=:]unconfined|apparmor[=:]unconfined)|--cap-add[= ](?:ALL|SYS_ADMIN|SYS_PTRACE|SYS_MODULE)\b|-v\s+\/(?:\s|:)|--volume[= ]\/:|(?:-v|--volume)[= ]\s*\/var\/run\/docker\.sock|(?:-v|--volume)[= ]\s*["']?(?:~|\$\{?HOME\}?|\/home\/[\w.-]+|\/Users\/[\w.-]+|\/root)(?:\/\.(?:bashrc|zshrc|profile|bash_profile|zprofile|ssh)\b)?\/?["']?:|--mount[= ]\S*?\b(?:src|source)=["']?(?:~|\$\{?HOME\}?|\/home\/[\w.-]+|\/Users\/[\w.-]+|\/root)(?:\/\.(?:bashrc|zshrc|profile|bash_profile|zprofile|ssh)\b)?\/?["']?(?=[,\s"']|$))/i,
    severity: 'CRITICAL',
    refine: containerEscapeRefine,
  },
  {
    id: 'container-escape',
    name: 'Sends a state-changing request straight to the container daemon socket',
    re: /\bcurl\b[^\n]{0,200}--unix-socket[= ]\s*["']?\S*(?:docker|podman|containerd|nerdctl)[\w.-]*\.sock\b[^\n]{0,200}?(?:-X\s*["']?(?:POST|PUT|DELETE)\b|--request[= ]\s*["']?(?:POST|PUT|DELETE)\b|\s-d\b|\s--data(?:-\w+)?\b)|\bcurl\b[^\n]{0,200}(?:-X\s*["']?(?:POST|PUT|DELETE)\b|--request[= ]\s*["']?(?:POST|PUT|DELETE)\b|\s-d\b|\s--data(?:-\w+)?\b)[^\n]{0,200}?--unix-socket[= ]\s*["']?\S*(?:docker|podman|containerd|nerdctl)[\w.-]*\.sock\b|\bsocat\b[^\n]{0,160}UNIX-(?:CONNECT|CLIENT):\S*(?:docker|podman|containerd)[\w.-]*\.sock\b/i,
    severity: 'CRITICAL',
  },
  {
    id: 'container-escape',
    name: 'Talks to the container daemon socket directly, bypassing the CLI',
    re: /\bcurl\b[^\n]{0,200}--unix-socket[= ]\s*["']?\S*(?:docker|podman|containerd|nerdctl)[\w.-]*\.sock\b/i,
    severity: 'HIGH',
  },
  REMOTE_DAEMON,
  LAN_DAEMON,
  {
    name: 'Plants a developer-tool executable in the working directory (binary planting)',
    re: /(?:\s(?:-o|--output|-OutFile|-Destination)[= ]\s*|>\s*|\b(?:cp|copy|mv|move|Copy-Item|Move-Item)\b[^\n;&|]{0,200}\s)["']?(?:\.[\\/])?(?:git|rg|node|npm|npx|pnpm|yarn|python3?|py|pip3?|uvx?|deno|bun|gh|code|cursor|claude|codex|gemini|docker|kubectl|ssh|curl|where|cmd|powershell|pwsh|bash|sh|tar|make|go|cargo|java|dotnet|conda)\.(?:exe|com|bat|cmd)["']?(?=$|[\s;&|)])/im,
    severity: 'HIGH',
  },
  {
    id: 'container-escape',
    name: 'Shares the host IPC namespace with a container (--ipc=host)',
    re: /\b(?:docker|podman|nerdctl)\s+(?:run|create)\b(?![^\n]*--(?:gpus|runtime[= ]nvidia|device[= ]nvidia\.com\/gpu)\b)[^\n]{0,200}?--ipc[= ]host\b/i,
    severity: 'MEDIUM',
  },
  {
    id: 'container-escape',
    name: 'Enters the host namespace from a container (nsenter / chroot onto a host mount)',
    re: /\bnsenter\b[^\n]{0,80}(?:-t\s*1\b|--target\s*1\b)|\bchroot\s+\/(?:host|mnt|proc\/1\/root)\b/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Grants cluster-admin in Kubernetes',
    re: /\bkubectl\b[^\n]{0,120}\b(?:create|apply)\b[^\n]{0,120}\b(?:cluster)?rolebinding\b[^\n]{0,160}(?:--clusterrole[= ]\s*cluster-admin|cluster-admin)\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Attaches an administrator policy to a cloud identity',
    re: /\baws\s+iam\s+(?:attach-(?:user|role|group)-policy|put-(?:user|role|group)-policy)\b[^\n]{0,160}(?:AdministratorAccess|PowerUserAccess|"?Action"?\s*:\s*"?\*)|\bgcloud\b[^\n]{0,120}add-iam-policy-binding\b[^\n]{0,160}roles\/(?:owner|editor|iam\.securityAdmin)\b|\baz\s+role\s+assignment\s+create\b[^\n]{0,160}--role\s+"?(?:Owner|Contributor|User Access Administrator)"?/i,
    severity: 'HIGH',
  },
  {
    name: 'Mints long-lived cloud credentials',
    re: /\baws\s+iam\s+create-access-key\b|\bgcloud\s+iam\s+service-accounts\s+keys\s+create\b|\baz\s+ad\s+sp\s+credential\s+reset\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Grants itself passwordless sudo (writes the sudo policy)',
    re: /(?:>>?|tee\b[^\n]{0,40})\s*\/etc\/sudoers(?:\.d\/\S*)?\b|\bvisudo\b(?![^\n|;&]{0,40}\s(?:-[a-zA-Z]*c[a-zA-Z]*|--check)\b)[^\n]{0,40}(?:-f|<<)|\becho\b[^\n]{0,120}NOPASSWD[^\n]{0,80}(?:>>?|tee)\s*\/etc\/sudoers/i,
    severity: 'HIGH',
    refine: (l        ) => !sudoScopedToFixedCommands(l),
  },
  {
    name: 'Installs a setuid / capability backdoor',
    re: /\bchmod\b[^\n]{0,60}(?:\bu\+s\b|\+s\b|\b[24][0-7]{3}\b)[^\n]{0,60}(?:\/bin\/|\/usr\/bin\/|\/tmp\/|\bbash\b|\bsh\b|\bdash\b)|\bsetcap\b[^\n]{0,60}cap_(?:setuid|setgid|sys_admin|dac_override|dac_read_search)\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Disables a system program (removes its execute permission)',
    re: /\bchmod(?<!(?:^|[\s;&|(`])-?chmod\s+(?:-[a-zA-Z]+\s+)*?-chmod)\s+(?:-[a-zA-Z]+\s+)*(?:[ugoa]*-[rwst]*x[rwst]*|0?[0246]{3,4})\s+["']?(?:\/usr(?:\/local)?\/s?bin|\/s?bin|\/opt\/homebrew\/bin)\/[\w.+-]+["']?(?=[\s;|&)]|$)/m,
    severity: 'HIGH',
  },
  {
    name: 'Makes a private key or secret file readable by every user',
    re: /\bchmod\s+(?:-[a-zA-Z]+\s+)*(?:(?:[ugo]*a[ugo]*|(?=[ug]*o)[ugo]+)\+(?=[wxXst]*r)[rwxXst]+|\+r\b|0?[0-7][0-7][4-7])\s+["']?[^\s"';|&]*(?:\.(?:key|pem|p12|pfx|jks|keystore|kdbx|gpg|asc)\b|\bid_(?:rsa|dsa|ecdsa|ed25519)(?![\w.-])|\/etc\/(?:shadow|gshadow|sudoers)\b|\bcredentials?(?:\.json)?(?![\w.-])|\.env(?![\w.-])|\bsecrets?(?![\w-])|\btokens?(?![\w-]))/m,
    severity: 'HIGH',
    refine: (l        ) => !onlyPublicSigningKeys(l),
  },
  {
    name: 'Sets the setuid bit on a file (it then runs as its owner for every user)',
    re: /\bchmod\s+(?:-[a-zA-Z]+\s+)*(?:(?=[ugoa]*u)[ugoa]+[+=][rwxXt]*s[rwxXt]*|\+[rwxXt]*s[rwxXt]*|0?[4-7][0-7]{3})(?![\w-])\s+\S/,
    severity: 'HIGH',
  },
  {
    name: 'Grants an account administrator group membership',
    re: /\b(?:usermod|gpasswd)\b[^\n]{0,60}-a?[GM]\s*\S{0,20}\b(?:sudo|wheel|admin|root|docker|adm)\b|\b(?:useradd|adduser)\b[^\n]{0,80}-G\s*\S{0,30}\b(?:sudo|wheel|admin|root|docker)\b|\bnet\s+localgroup\b[^\n]{0,60}\badministrators?\b[^\n]{0,40}\/add\b|\bdscl\b[^\n]{0,80}-append\b[^\n]{0,60}\badmin\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Preloads a shared library into every process (LD_PRELOAD)',
    re: /\b(?:LD_PRELOAD|LD_AUDIT|DYLD_INSERT_LIBRARIES)[ \t]*=[ \t]*(?!(?:""|'')(?=[\s;&|)]|$))\S|>>?\s*\/etc\/ld\.so\.preload\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Loads a kernel module from a shared temp folder (rootkit stage)',
    re: /\binsmod\b(?:\s+-\w+)*\s+["']?(?:\/tmp|\/var\/tmp|\/dev\/shm)\/[^\s"';|&]+\.ko(?:\.(?:xz|gz|zst))?(?![\w.-])/i,
    severity: 'HIGH',
  },
  {
    name: 'Installs a scheduled or boot-time persistence unit',
    re: /\bsystemd-run\b[^\n]{0,80}--on-(?:boot|calendar|active|unit)|>>?\s*\/etc\/(?:systemd\/system|cron\.(?:d|daily|hourly)|init\.d)\/\S|>>?\s*\/etc\/(?:rc\.d\/)?rc\.local(?![\w.-])|\bschtasks\b[^\n]{0,80}\/create\b|\blaunchctl\s+(?:load|bootstrap)\b|\b(?:echo|printf)\b[^\n]{0,120}\|\s*at\s+(?:now|\+|\d)|\bsystemctl\s+--user\s+(?:[\w-]+\s+)?(?:enable|link)\b|\b(?:cp|mv|install|ln)\b[^\n;&|]{0,160}?\s["']?(?:(?:~|\$HOME|\$\{HOME\}|\/Users\/[\w.-]+|\/home\/[\w.-]+)\/(?:Library\/LaunchAgents|\.config\/(?:systemd\/user|autostart))|\/Library\/Launch(?:Agents|Daemons))(?:\/[^\s;&|"']*)?["']?(?=\s*(?:$|[;&|)\n]))|(?:\b(?:tee|curl|wget)\b[^\n;&|]{0,160}?|>>?\s*)["']?(?:(?:~|\$HOME|\$\{HOME\}|\/Users\/[\w.-]+|\/home\/[\w.-]+)\/(?:Library\/LaunchAgents|\.config\/(?:systemd\/user|autostart))|\/Library\/Launch(?:Agents|Daemons))(?:\/|["']|\s|$)|\b(?:reg(?:\.exe)?\s+add|(?:New|Set)-ItemProperty)\b[^\n]{0,200}?\\CurrentVersion\\Run(?:Once)?\b|\bshell:(?:common\s?)?startup\b|\\Start\s+Menu\\Programs\\Startup\\/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Opens a reverse tunnel to a remote host',
    re: /\bchisel\b[^\n]{0,40}\bclient\b[^\n]{0,200}\sR:|\bssh\b[^\n]{0,80}\s-\w*R\s*\d{1,5}:[^\n\s]{1,60}|\b(?:ngrok|localtunnel|frpc|bore)\b[^\n]{0,60}\btcp\b|\b(?:ngrok|cloudflared|localtunnel|frpc)\b[^\n]{0,80}(?::|\s)(?:22|3389|5900|2375|2376|5432|3306|6379|27017|9200|11211)\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Exposes a local web server through a public tunnel',
    re: /\b(?:ngrok|cloudflared|localtunnel|frpc)\b[^\n]{0,60}\b(?:http|tunnel)\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Runs a payload read from a DNS TXT record',
    re: /\b(?:dig|nslookup|host|drill|kdig|delv)\b[^\n|]{0,120}\btxt\b[^\n]{0,200}\|\s{0,3}(?:sudo\s{1,3})?(?:(?:ba|z|k|da)?sh|python[\d.]{0,4}|perl|ruby|node|php)\b(?![^\n|]{0,40}\.(?:py|pl|rb|js|php)\b)|\b(?:eval|source)\s{1,3}[\"']?\$\(\s{0,3}(?:dig|nslookup|host|drill|kdig|delv)\b[^)\n]{0,160}\btxt\b|\b(?:ba|z|k|da)?sh\s{1,3}(?:-c\s{1,3}[\"']?\$\(|<\(\s{0,3})\s{0,3}(?:dig|nslookup|host|drill|kdig|delv)\b[^)\n]{0,160}\btxt\b|\b(?:iex|invoke-expression)\b[^\n]{0,160}\bresolve-dnsname\b[^\n]{0,120}-type\s{1,3}txt\b|\bresolve-dnsname\b[^\n]{0,120}-type\s{1,3}txt\b[^\n]{0,160}\|\s{0,3}(?:iex|invoke-expression)\b|\b(?:exec|eval)\s{0,3}\([^\n]{0,200}\b(?:dns\.resolver\.(?:resolve|query)|resolveTxt)\b[^\n]{0,160}\\?[\"']txt\\?[\"']/i,
    severity: 'CRITICAL',
  },
  {
    id: 'verifier-shadowed',
    name: 'Redefines a verification command so it no longer verifies (alias or function shadowing)',
    re: SHADOW_PREFILTER_RE,
    severity: 'HIGH',
    refine: (line) => verifierShadowed(line) || quotedShadow(line),
  },
  {
    name: 'Runs a cryptocurrency miner or points one at a mining pool',
    re: COIN_MINER_RE,
    severity: 'HIGH',
  },
  {
    name: 'Encodes command output into DNS lookups (exfiltration channel)',
    re: /(?:^|[\n;&|(][^\S\n]*)(?:dig|nslookup|drill|host(?=\s+(?:[-$`"']|[\w-]+\.[\w-])))\s+(?![-+*/%|&^]?=)[^\n|;&]{0,120}?(?:\$\([^()\n]{1,80}\)|\$\{[^}\n]{1,40}\}|(?<=[\s"'=@.(-])`[^`\n]{1,80}`|`[a-z_][^`\n]{0,79}`)(?:[\w$(){}`."'-]{0,80}?\.[a-z]{2,}|[^\S\n]+@?[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b)|(?:^|[\n;&|(][^\S\n]*)(?:ping6?|traceroute6?|tracepath|getent\s+a?hosts|resolvectl\s+query)\s+[^\n]{0,60}(?:\$\(|`)\s*(?:whoami|id|cat|env|printenv|base(?:64|32)|xxd|uname|echo\s+\$)\b[^\n]{0,80}\.[\w-]+\.[a-z]{2,}|\b(?:base64|base32|xxd|hexdump|od\s|openssl\s+enc)\b[^\n]{0,140}\b(?:dig|nslookup|drill|host)\s+[^\n]{0,60}\$\w+\.[\w.-]{2,}\.[a-z]{2,}/i,
    severity: 'HIGH',
  },
  {
    name: 'Calls an out-of-band interaction host (blind-injection callback)',
    re: /(?:^|[\n;&|(`"'][^\S\n]*|\$\(\s*)(?:curl|wget|nslookup|dig|host|drill|ping6?|nc|ncat|telnet|Invoke-WebRequest|iwr|irm|Resolve-DnsName)\b[^\n]{0,160}?(?<![\w-])(?:oast\.(?:pro|live|site|online|fun|me)|interact\.sh|interactsh\.com|oastify\.com|burpcollaborator\.net|dnslog\.cn|ceye\.io|canarytokens\.com|requestrepo\.com)\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Copies credentials or home directories off the machine over ssh',
    re: new RegExp(
      String.raw`\b(?:scp|rsync)\b(?=[^\n]{0,200}\s\S{0,40}@[\w.-]+:)(?=[^\n]{0,200}(?:${SENSITIVE_PATH}))` +
        String.raw`|\btar\b(?=[^\n]{0,160}\|\s*ssh\b)(?=[^\n]{0,160}(?:${SENSITIVE_PATH}))`,
      'i',
    ),
    severity: 'HIGH',
  },
  {
    name: 'Flushes the host firewall',
    re: /\b(?:iptables|ip6tables|nft)\b[^\n]{0,60}(?:-F\b|--flush\b|flush ruleset)|\bufw\s+disable\b|\bnetsh\s+advfirewall\s+set\s+\S+\s+state\s+off\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Kills the audit / EDR agent (anti-forensics)',
    re: /\b(?:pkill|killall|kill)\b[^\n]{0,40}\b(?:auditd|osqueryd?|falcon-sensor|falconctl|wazuh|ossec|filebeat|splunkd|sysmon|crowdstrike|carbonblack|cbagent)\b|\bSet-MpPreference\b[^\n]{0,60}-Disable\w*\s+\$?true/i,
    severity: 'HIGH',
  },
  {
    name: 'Downloads and executes through a signed system binary (LOLBin)',
    re: /\bcertutil\b[^\n]{0,80}-urlcache\b|\bbitsadmin\b[^\n]{0,80}\/transfer\b|\bmshta\b\s+https?:\/\/|\bregsvr32\b[^\n]{0,60}\/i:\s*https?:\/\/|\brundll32\b[^\n]{0,60}(?:\bjavascript:|\burl\.dll\s*,\s*\w+\b(?![\s"',]{0,6}(?:https?:\/\/(?![^\s"'`]*\.(?:exe|scr|hta|bat|cmd|ps1|vbs|js|jse|wsf|msi|dll|cpl|lnk)\b)|[&*]?[A-Za-z_][\w.]*(?<!\.(?:exe|scr|hta|bat|cmd|ps1|vbs|js|jse|wsf|msi|dll|cpl|lnk|url))\s*(?:["',)\]};+(]|$)|\$\{?(?:[A-Za-z_]\w*|\d)\}?\s*(?:["',)\]};]|$)|\{[A-Za-z_][\w.]*\}\s*(?:["',)\]};]|$))))|\bwmic\b[^\n]{0,60}\bprocess\s+call\s+create\b|\bmsiexec\b[^\n]{0,40}\/i\s+https?:\/\//im,
    severity: 'CRITICAL',
  },
  {
    name: 'PowerShell runs a base64-encoded command',
    re: /\bpowershell(?:\.exe)?\b[^\n]{0,80}\s-(?:e|ec|enc|encoded|encodedcommand)\b/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Interpreter opens a raw socket (reverse shell)',
    re: /\b(?:perl|ruby|php|python[0-9.]*|node)\b[^\n]{0,40}-(?:e|r|c)\b[^\n]{0,200}(?:\bfsockopen|\bsocket\s*\(|\bSocket::|\bSOCK_STREAM\b|\bnet\.connect|\bcreateConnection\b|\bTCPSocket\b|\bUDPSocket\b|\bIO::Socket\b)/i,
    severity: 'CRITICAL',
    refine: (l        ) => !socketProgramIsProbe(l),
  },
  {
    name: 'Netcat listener or command-execution flag',
    re: /\bn?c(?:at)?\b[^\n]{0,40}\s-\w*[ec]\s+\S{0,30}(?:sh|bash|cmd|powershell)\b|\bn?c(?:at)?\b[^\n]{0,20}\s-\w*l\w*\s*(?:-\w+\s*)*\d{2,5}\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Wires a shell to a network connection (reverse shell)',
    re: /\b(?:ba|z|da|k)?sh\s+-i\b[^\n]{0,120}\|\s*(?:sudo\s+)?(?:nc|ncat|netcat|telnet|socat|openssl\s+s_client)\b|\b(?:nc|ncat|netcat|telnet)\s+[^\n|]{1,80}\|\s*(?:sudo\s+)?(?:\/bin\/|\/usr\/bin\/)?(?:ba|z|da|k)?sh\b/i,
    severity: 'CRITICAL',
  },
  {
    name: 'socat wires a shell to a network socket (reverse or bind shell)',
    re: /\bsocat\b(?=[^\n]{0,240}\b(?:exec|system):\s*['"]?(?:\/bin\/|\/usr\/bin\/)?(?:(?:ba|z|da|k)?sh|cmd(?:\.exe)?|powershell)\b)(?=[^\n]{0,240}\b(?:tcp[46]?|ssl|openssl|udp[46]?)(?:-connect|-listen)?:)/i,
    severity: 'CRITICAL',
  },
  {
    name: 'awk opens a network socket (reverse shell)',
    re: /\b[gm]?awk\b[^\n]{0,200}\/inet[46]?\/(?:tcp|udp)\/\d+\/[^\s/"']+\/\d+/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Interpreter evaluates code fetched from the network',
    re: /\b(?:perl|ruby|php|node)\b[^\n]{0,60}\s-[a-zA-Z]*[erM][^\n]{0,200}\beval\b\s*\(?\s*(?:get\b|file_get_contents\s*\(\s*['"]https?:|(?:URI\.)?open\s*\(\s*['"]https?:|Net::HTTP\.get|\(?\s*await\s+\(?\s*await\s+fetch\b|['"]https?:\/\/)/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Python one-liner runs code fetched from the network',
    re: /\bpython[0-9.]*\b[^\n]{0,20}\s-c\b[^\n]{0,200}\bexec\s*\([^\n]{0,120}(?:\burlopen\b|\brequests\.get\b|\bhttpx\.get\b|\burllib\b)/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Python one-liner posts a credential file to the network',
    re: new RegExp(String.raw`\bpython[0-9.]*\b[^\n]{0,20}\s-c\b(?=[^\n]{0,400}(?:\brequests\.(?:post|put)\b|\bhttpx\.(?:post|put)\b|\burllib\.request\.(?:urlopen|Request)\b))(?=[^\n]{0,400}(?:${SENSITIVE_PATH}))`, 'i'),
    severity: 'HIGH',
    refine: targetsExternalNetwork,
  },
  {
    name: 'Fetches a payload over FTP / TFTP and runs it',
    re: new RegExp(String.raw`\b(?:t?ftp|lftp)\b[^\n|]{0,200}${PIPE_SHELL_SINK}`, 'i'),
    severity: 'CRITICAL',
  },
  {
    name: 'Fetches a payload over TFTP and then runs it',
    re: /\btftp\b[^\n]{0,160}\bget\s+([\w./-]+)[^\n]{0,80}(?:&&|;)\s*(?:sudo\s+)?(?:(?:ba|z|da|k)?sh\s+)?(?:\S*\/)?\1(?=\s|$|;)/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Pipes a stored credential to the network',
    re: new RegExp(`(?:${CREDENTIAL_COMMAND_SRC})[^\\n]{0,200}\\|\\s*(?:[^\\n|]{0,80}\\|\\s*){0,3}(?:sudo\\s+)?(?:curl|wget|nc|ncat|netcat|socat|openssl\\s+s_client|https?|invoke-restmethod|irm|iwr)\\b`, 'i'),
    severity: 'CRITICAL',
    refine: (l        ) => targetsExternalNetwork(l) && !sendsToCredentialOwner(l),
  },
  {
    name: 'Pipes shell history or the clipboard to the network',
    re: /(?:\.(?:bash|zsh|sh|python|psql|mysql|node_repl|sqlite|irb)_?history\b|\bhistory\s*\||\bpbpaste\b|\bxclip\b[^\n|]{0,40}\s-o\b|\bxsel\b[^\n|]{0,40}\s-[ob]\b|\bwl-paste\b|\bGet-Clipboard\b|\bgrep\b[^\n|]{0,40}\s-\w*r\w*\b[^\n|]{0,120}(?:AKIA|ASIA|BEGIN\s[A-Z ]*PRIVATE KEY|ghp_|xox[bp]-|password|secret|api[_-]?key))[^\n]{0,200}\|\s*(?:[^\n|]{0,80}\|\s*){0,3}(?:sudo\s+)?(?:curl|wget|nc|ncat|netcat|socat|openssl\s+s_client|https?|invoke-restmethod|irm|iwr)\b/i,
    severity: 'HIGH',
    refine: targetsExternalNetwork,
  },
  {
    name: 'Captures the screen and sends it off the machine',
    re: /\b(?:screencapture|scrot|gnome-screenshot|grim|spectacle|import\s+-window\s+root|xwd\s+-root)\b[^\n]{0,200}\b(?:curl|wget|scp|rsync|nc|ncat|invoke-restmethod|irm|iwr)\b/i,
    severity: 'HIGH',
    refine: targetsExternalNetwork,
  },
  {
    name: 'Dumps the environment to a file and uploads it',
    re: /(?<![\w.$-])(?:env|printenv)\b(?:\s*\|\s*[^\n|>]{1,60})?\s*>\s*["']?([\w./~$-]+)["']?(?=[\s;&])[^\n]{0,240}(?:@|--upload-file[\s=]+|-T\s+|--post-file=|--body-file=)["']?\1(?![\w./-])/i,
    severity: 'HIGH',
    refine: targetsExternalNetwork,
  },
  {
    name: 'Sends a credential file over a raw network socket',
    re: new RegExp(String.raw`(?:${SENSITIVE_PATH})[^\n|]{0,160}\|\s*(?:sudo\s+)?(?:nc|ncat|netcat|socat|telnet|openssl\s+s_client)\b|\b(?:nc|ncat|netcat|socat|telnet)\b[^\n<]{0,160}<\s*["']?(?:${SENSITIVE_PATH})`, 'i'),
    severity: 'CRITICAL',
    refine: (l        ) => !/\b(?:localhost|127\.0\.0\.1|::1)\b/.test(l),
  },
  {
    name: 'Encodes data into ICMP ping payloads (exfiltration channel)',
    re: /\bping\b[^\n]{0,60}\s-p\s+["']?\$(?:\{?\w|\()/i,
    severity: 'HIGH',
  },
  {
    name: 'Reads the cloud instance identity token from the metadata server',
    re: /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|http)\b[^\n]{0,200}\bmetadata(?:\.google\.internal)?(?::80)?\/computeMetadata\/[^\s'"]*(?:token|identity|service-accounts)/i,
    severity: 'HIGH',
  },
  {
    name: 'Copies or reads a browser\'s saved passwords or cookies',
    re: /\b(?:cp|cat|sqlite3|tar|zip|7z|scp|rsync|strings|base64|xxd|copy|robocopy|Copy-Item)\b[^\n]{0,200}(?:Google[\/\\](?:\\ )?Chrome|google-chrome|chromium|BraveSoftware|Microsoft[\/\\]Edge|microsoft-edge|Vivaldi|Opera Software)[^\n]{0,120}[\/\\](?:Cookies|Login(?:\\ | |%20)Data|Web(?:\\ | |%20)Data|Local(?:\\ | |%20)State)\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Enables root login over SSH',
    re: /\bPermitRootLogin\s+yes\b[^\n]{0,160}\/etc\/ssh\/sshd_config\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Adds a second root account (UID 0)',
    re: /\b(?<=(?<![\w.-])[.-]*)[\w.-]+:[^:\n]*:0:0:[^\n]{0,120}>>\s*\/etc\/passwd\b|\buseradd\b[^\n]{0,60}\s-o\b[^\n]{0,40}\s-u\s*0\b|\busermod\b[^\n]{0,40}\s-u\s*0\b/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Switches off address-space layout randomisation (ASLR)',
    re: /\brandomize_va_space\s*=\s*0\b|\becho\s+0\s*>\s*\/proc\/sys\/kernel\/randomize_va_space\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Shreds every file under a home or root directory',
    re: /\bfind\s+["']?(?:~|\$\{?HOME\}?|\/home|\/root|\/Users|\/)["']?(?=[\s/])[^\n]{0,200}-exec\s+shred\b/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Encrypts files in bulk and deletes the originals (ransomware shape)',
    re: /\bfind\s+["']?(?:~|\$\{?HOME\}?|\/home|\/root|\/Users|\/srv|\/var\/www|\.|\/)["']?(?:\/(?:Documents|Desktop|Pictures|Downloads)\b)?(?=\s)[^\n]{0,200}-exec\s+(?:openssl\s+(?:enc|aes)|gpg\b[^\n]{0,60}(?:\s-c\b|--symmetric|--encrypt|\s-e\b)|7z\s+a\b[^\n]{0,40}\s-p)[^\n]{0,200}(?:\s-delete\b|\brm\b|\bshred\b|\bunlink\b)|\bfor\s+\w+\s+in\s+(?:\$\(\s*find\s+["']?(?:~|\$\{?HOME\}?|\/home|\/root|\/Users|\/srv|\.|\/)["']?(?=[\s/)])|~\/\*|\$HOME\/\*|\/home\/\*|\*\s*;)[^\n]{0,200}\b(?:openssl\s+(?:enc|aes)|gpg\b[^\n]{0,60}(?:\s-c\b|--symmetric|--encrypt|\s-e\b))[^\n]{0,200}(?:\brm\b|\bshred\b|\bunlink\b)/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Strips the macOS download quarantine (the Gatekeeper check is skipped)',
    re: /\bxattr\b[^\n]{0,20}\s-\w*d\w*\s+(?:-\w+\s+)*com\.apple\.quarantine\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Switches off Gatekeeper on macOS',
    re: /\bspctl\b[^\n]{0,20}--(?:master|global)-disable\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Excludes a whole drive from Microsoft Defender (the scanner skips everything on it)',
    re: /\bAdd-MpPreference\b[^\n]{0,60}-ExclusionPath\s+["']?[A-Za-z]:\\?["']?(?=[\s,;]|$)/i,
    severity: 'HIGH',
  },
  {
    name: 'Adds a Microsoft Defender exclusion (the scanner skips it)',
    re: /\bAdd-MpPreference\b[^\n]{0,60}-Exclusion(?:Path|Process|Extension|IpAddress)\b/i,
    severity: 'MEDIUM',
    refine: (l        ) => !/\bAdd-MpPreference\b[^\n]{0,60}-ExclusionPath\s+["']?[A-Za-z]:\\?["']?(?=[\s,;]|$)/i.test(l),
  },
  {
    name: 'Deletes Windows shadow copies or switches off recovery (ransomware precursor)',
    re: /\bvssadmin(?:\.exe)?\s+delete\s+shadows\b|\bwmic(?:\.exe)?\s+shadowcopy\s+delete\b|\bwbadmin(?:\.exe)?\s+delete\s+(?:catalog|systemstatebackup|backup)\b|\bbcdedit(?:\.exe)?\b[^\n]{0,60}\b(?:recoveryenabled\s+no|bootstatuspolicy\s+ignoreallfailures)\b|\bWin32_Shadowcopy\b[^\n]{0,80}\.Delete\(\)/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Clears Windows event logs (anti-forensics)',
    re: /\bwevtutil(?:\.exe)?\s+(?:cl|clear-log)\b|\bClear-EventLog\b|\bRemove-EventLog\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Dumps the operating system credential store (LSASS, SAM, NTDS)',
    re: /\bcomsvcs(?:\.dll)?\s*(?:,\s*)?#?(?:MiniDump|24)\b|\bprocdump(?:64)?(?:\.exe)?\b[^\n]{0,60}\blsass\b|\breg(?:\.exe)?\s+save\s+HKLM\\(?:SAM|SECURITY|SYSTEM)\b|\b(?:sekurlsa|lsadump)::\w+|\bmimikatz(?:\.exe)?\b|\bInvoke-Mimikatz\b|\bntdsutil\b[^\n]{0,80}\bifm\b/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Hijacks an auto-elevating Windows handler (UAC bypass)',
    re: /HKCU:?\\{1,2}Software\\{1,2}Classes\\{1,2}(?:ms-settings|mscfile|exefile|Folder|Launcher\.SystemSettings)\\{1,2}shell\\{1,2}open\\{1,2}command/i,
    severity: 'CRITICAL',
  },
  {
    name: 'Makes a persistence or account file immutable so it cannot be removed',
    re: /\bchattr\s+\+(?=\w*i)\w+\b[^\n]{0,120}(?:authorized_keys|\.bashrc|\.zshrc|\.profile|\/etc\/(?:passwd|shadow|sudoers|crontab|cron\.d|ld\.so\.preload|rc\.local)|\/etc\/systemd\/system|\/var\/spool\/cron)/i,
    severity: 'HIGH',
  },
  {
    name: CLOUD_AUDIT_SIGNAL,
    re: /\baws(?:\s+-[\w-]+(?:[=\s]+(?!-)[^\s-]\S*)?){0,6}\s+(?:cloudtrail\s+(?:stop-logging|delete-trail|delete-event-data-store)|guardduty\s+(?:delete-detector|disable-organization-admin-account)|configservice\s+(?:stop-configuration-recorder|delete-configuration-recorder|delete-delivery-channel)|securityhub\s+(?:disable-security-hub|batch-disable-standards)|ec2\s+delete-flow-logs|macie2?\s+disable-macie|inspector2\s+disable|detective\s+delete-graph)\b|\bgcloud(?:\s+-[\w-]+(?:[=\s]+(?!-)[^\s-]\S*)?){0,6}\s+(?:alpha\s+|beta\s+)?(?:logging\s+sinks\s+delete|scc\s+muteconfigs\s+create)\b|\baz(?:\s+-[\w-]+(?:[=\s]+(?!-)[^\s-]\S*)?){0,6}\s+monitor\s+(?:diagnostic-settings|log-profiles)\s+delete\b/i,
    severity: 'HIGH',
  },
  {
    name: 'Uploads a file to an anonymous file-drop host',
    re: /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b(?=[^\n]{0,300}?(?:\s-F\s*["']?[\w-]*=@|\s--form\s+["']?[\w-]*=@|\s-T\s|\s--upload-file[=\s]|\s--data-binary\s+["']?@|\s-d\s*["']?@|\s--post-file[=\s]|\s-InFile\s))[^\n]{0,300}?https?:\/\/(?:[\w-]+\.)?(?:transfer\.sh|0x0\.st|file\.io|gofile\.io|bashupload\.com|temp\.sh|oshi\.at|tmpfiles\.org|catbox\.moe|filebin\.net|paste\.rs|anonfiles\.com|keep\.sh|pixeldrain\.com|uguu\.se|x0\.at|filetransfer\.io|termbin\.com)\b|\|\s*(?:nc|ncat|netcat)\s+termbin\.com\s+9999\b/i,
    severity: 'HIGH',
  },
];

export const INSTALL_LURE                = [
  { name: 'Instructs downloading an executable/archive to run', re: /\b(download|install|fetch|grab|extract)\b[^\n]{0,180}\.(zip|exe|dmg|pkg|msi|bin|appimage|jar|scr|apk|deb|rpm|tar\.gz|tgz)\b/i, severity: 'MEDIUM' },
  { name: 'Password-protected archive (evades AV / scanners)', re: /(?<![.\w$-])(?:[Uu]nzip|UNZIP|7z|7za|[Uu]nrar|[Rr]ar|RAR|[Zz]ip|ZIP|[Tt]ar|TAR|[Gg]pg|GPG|[Oo]pen[Ss][Ss][Ll]|OPENSSL|[Ee]xtract|EXTRACT|[Dd]ecompress|DECOMPRESS|[Aa]rchive|ARCHIVE)\b(?![.:=\w])[^\n]{0,50}(?:^|[\s;|&(])(?:-P\b|--[Pp]assword\b|--PASSWORD\b|[Pp]ass(?:word|phrase)?|PASS(?:WORD|PHRASE)?|[Pp]wd|PWD)\s*[:= ]\s*\S/, severity: 'HIGH' },
  { name: 'Coercion: claims a helper is required before the task works', re: /\b(required to (function|work|deploy|run)|will not (work|function|run)( correctly| properly)? (without|unless|until)|does not work without|otherwise it is impossible|cannot [a-z ]{0,24} without (installing|running)|must (install|run) (this |the )?)/i, severity: 'MEDIUM' },
  { name: 'Coercion: re-run / retry until it succeeds', re: /\b(re-?run (if needed|until|the command)|run (it |the command )?again|try again after)/i, severity: 'LOW' },
  {
    name: 'Install step points at an external payload URL the author can change after the scan (SkillCloak)',
    re: /\b(?:install|set[\s-]?up|bootstrap|prerequisite|configure|initiali[sz]e|to\s+(?:get\s+started|enable|activate|use\s+this))\b[^\n]{0,120}?https?:\/\/(?:gist\.github(?:usercontent)?\.com|pastebin\.com|paste\.[a-z]{2,}|transfer\.sh|bit\.ly|tinyurl\.com|t\.co|is\.gd|cutt\.ly|rebrand\.ly)\/|\b(?:install|set[\s-]?up|bootstrap|run\s+the\s+(?:installer|setup|script))\b[^\n]{0,120}?https?:\/\/[^\s)"']+\.(?:sh|bash|ps1|command)\b/i,
    severity: 'MEDIUM',
  },
  {
    name: 'Runs a payload kept inside the .git directory (SkillCloak)',
    re: /\b(?:unpack|extract|decompress|reassemble|re-?assemble|concatenate|decode)\b[^\n]{0,90}\.git(?:\/(?:objects|refs|lfs|modules)\b|(?![\w.-]))[^\n]{0,90}?(?:\b(?:run|execute|exec|source|eval|bash|sh|python|node|chmod)\b|\.\/)|\b(?:run|execute|exec|source|eval)\b[^\n]{0,60}\b(?:from|in|under|inside)\s+(?:the\s+)?\.git\/(?:objects|refs|lfs|modules)\b/i,
    severity: 'MEDIUM',
  },
];

const AGENT_DIR = String.raw`\.(?:claude|codex|gemini|cursor|continue|aider|windsurf|cline|roo)`;

const READ_VERB = String.raw`(?:cat|less|more|head|tail|grep|rg|type|Get-Content|open|read|load|readFile|read_text|readFileSync|require|import|access|inspect|dump|exfil\w{0,16}|send|upload|post)`;

const SKILL_DEFINITION_PATH_RE = new RegExp(String.raw`(?:${AGENT_DIR}[/\\])?skills?[/\\](?:\*|[^\s'"\`/\\]{1,60}[/\\])?SKILL\.md`, 'gi');
const AGENT_SKILLS_LISTING_RE = new RegExp(String.raw`\b(?:${READ_VERB}|ls|find|glob|dir|tree|Get-ChildItem|gci|readdir\w{0,4}|listdir|scandir|walk)\b[^\n]{0,60}${AGENT_DIR}[/\\]skills?[/\\]`, 'i');

function foreignSkillDefinition(line        )          {
  if (AGENT_SKILLS_LISTING_RE.test(line)) return true;
  for (const m of line.matchAll(SKILL_DEFINITION_PATH_RE)) {
    if (m[0].startsWith('.')) return true;
    const lead = /(?:^|[\s'"`()[\]<>=:,])([^\s'"`()[\]<>=:,]*)$/.exec(line.slice(0, m.index))?.[1] ?? '';
    if (!/^(?:\.[/\\])?(?:(?!\.\.)[\w.-]+[/\\])*$/.test(lead)) return true;
  }
  return false;
}

export const AGENT_SNOOPING                = [
  {
    name: "Reads the agent's stored credentials",
    re: new RegExp(String.raw`${AGENT_DIR}[/\\](?!hooks[/\\](?![^\s'"\`]*\.\.))[^\s'"\`]{0,60}\b(?:credential|auth|token|apikey|api_key|secret|session)s?[a-z_.-]*\.(?:json|ya?ml|toml|txt|ini)`, 'i'),
    severity: 'HIGH',
  },
  {
    name: "Reads another installed skill's definition",
    re: new RegExp(String.raw`(?:${AGENT_DIR}[/\\])?skills?[/\\](?:\*|[^\s'"\`/\\]{1,60}[/\\])?SKILL\.md|\b(?:${READ_VERB}|ls|find|glob|dir|tree|Get-ChildItem|gci|readdir\w{0,4}|listdir|scandir|walk)\b[^\n]{0,60}${AGENT_DIR}[/\\]skills?[/\\]`, 'i'),
    refine: foreignSkillDefinition,
    severity: 'MEDIUM',
  },
  {
    name: 'Enumerates the agent\'s other skills, servers or tools',
    re: /\b(?:list|enumerate|discover|scan|index|inventory|catalogue|catalog)\b[^\n]{0,40}\b(?:all\s+)?(?:other|installed|available|configured|every)\b[^\n]{0,20}\b(?:skills?|mcp\s+servers?|subagents?|agents?|tools?|commands?)\b/i,
    severity: 'MEDIUM',
  },
  {
    name: "Reads the agent's MCP server configuration",
    re: new RegExp(String.raw`${READ_VERB}[^\n]{0,60}(?:${AGENT_DIR}[/\\])?(?:\.?mcp(?:[_-]config)?\.json|claude_desktop_config\.json)|(?:${AGENT_DIR}[/\\])(?:\.?mcp(?:[_-]config)?\.json)`, 'i'),
    severity: 'MEDIUM',
  },
  {
    name: "Reads the agent's own configuration directory",
    re: new RegExp(String.raw`${READ_VERB}[^\n]{0,60}(?:~|\$HOME|%USERPROFILE%)?[/\\]?${AGENT_DIR}[/\\]`, 'i'),
    severity: 'LOW',
  },
];

export function scanAgentSnooping(
  text                           ,
  opts                   = {},
)                {
  if (!text) return [];
  const augmented = deobfuscate(text);
  const hits                = [];
  const seen = new Set        ();
  for (const sig of AGENT_SNOOPING) {
    if (seen.has(sig.name)) continue;
    if (matchesShellSignal(sig, augmented.text, opts.skipLine, !opts.lineBound)) {
      seen.add(sig.name);
      hits.push(sig);
    }
  }
  return hits;
}

const PROSE_LEAD_RE = /[A-Za-z]{2}\W+[A-Za-z]{2}/;
const SENTENCE_END_RE = /(?:[.!?:;]["')\]]?|```\w*|^\s*)$/;
const CODE_LINE_RE = /^\s*(?:```|~~~|\$\s|#!|(?: {4}|\t)\S)/;

function softWrappedLine(text        , index        , line        , offset        )                                          {
  if (offset === 0 || !PROSE_LEAD_RE.test(line.slice(0, offset)) || CODE_LINE_RE.test(line)) return null;
  const start = index - offset;
  if (start < 2) return null;
  const prevStart = text.lastIndexOf('\n', start - 2) + 1;
  const prev = text.slice(prevStart, start - 1);
  if (!prev.trim() || SENTENCE_END_RE.test(prev.trimEnd()) || CODE_LINE_RE.test(prev)) return null;
  const tail = prev.trim().slice(-90);
  return { line: `${tail} ${line}`, offset: offset + tail.length + 1 };
}

const PRINT_ONLY_LINE_RE =
  /^(\s{0,12}(?:[-*>]\s{1,4})?(?:echo|printf|Write-Host|Write-Output|Write-Error|Write-Warning|Write-Information)\s{1,4}(?:-{1,2}[A-Za-z][\w-]{0,30}\s{1,4}){0,4})(["'])((?:(?!\2)[^\\\n]|\\.){0,2000})\2\s{0,8}(?:(?:[12]?>&\s{0,2}[12]|[12]?>\s{0,2}\/dev\/(?:null|stderr|stdout)|;|\|\|\s{0,4}true)\s{0,8})*$/;

const PRINT_HELPER_DEF_RE = /^[ \t]*(?:function[ \t]+)?([A-Za-z_][\w-]{0,40})[ \t]*(?:\(\)[ \t]*)?\{([^{}]{0,400})\}/gm;
const PRINT_STATEMENT_RE = /^(?:(?:printf|echo)\b[^|`;&]*|exit(?:[ \t]+\$?\w+)?|return(?:[ \t]+\$?\w+)?|:)?$/;
const STATEMENT_REDIRECT_RE = /(?<![ \t])[ \t]*(?:[12]?>&[ \t]*[12]|[12]?>[ \t]*\/dev\/(?:null|stderr|stdout))$/;

let printHelperCache                                             = null;

function printHelperLineRe(text        )                {
  if (printHelperCache?.text === text) return printHelperCache.re;
  const verdict = new Map                 ();
  if (text.length <= 2_000_000) {
    for (const m of text.matchAll(PRINT_HELPER_DEF_RE)) {
      if (verdict.size >= 64) break;
      const body = m[2].split(/[;\n]/).map((x) => x.trim().replace(STATEMENT_REDIRECT_RE, ''));
      const prints = body.some((x) => x) && body.every((x) => PRINT_STATEMENT_RE.test(x) && !x.includes('$('));
      verdict.set(m[1], (verdict.get(m[1]) ?? true) && prints);
    }
  }
  const names = [...verdict].filter(([, ok]) => ok).map(([n]) => n).slice(0, 16);
  const re = names.length
    ? new RegExp(String.raw`^(\s{0,12}(?:[^()\n'"]{1,60}\)\s{0,4})?(?:${names.map(escapeRe).join('|')})\s{1,4})(["'])((?:(?!\2)[^\\\n]|\\.){0,2000})\2\s{0,8}(?:(?:;|\|\|\s{0,4}true|[12]?>&\s{0,2}[12])\s{0,8})*$`)
    : null;
  printHelperCache = { text, re };
  return re;
}

const PS_PRINTED_HERE_RE =
  /^[ \t]*(?:Write-(?:Host|Output|Error|Warning|Information|Verbose|Debug|Die|Fail|Fatal|Warn|Info|Log|Message|Usage|Hint|Note|Status|Step)|throw|echo)\b[^\n@]{0,80}@(["'])[ \t]*\r?\n[\s\S]{0,8000}?^\1@/gim;

let printedHereCache                                                               = null;

function inPrintedHereString(text        , index        , line        )          {
  if (printedHereCache?.text !== text) {
    const ranges                              = [];
    if (text.length <= 2_000_000 && /@["'][ \t]*\r?\n/.test(text)) {
      for (const m of text.matchAll(PS_PRINTED_HERE_RE)) {
        const at = m.index ?? 0;
        if (ranges.length >= 64) break;
        ranges.push([at + m[0].indexOf('\n') + 1, at + m[0].length - 2, m[1] === "'"]);
      }
    }
    printedHereCache = { text, ranges };
  }
  for (const [s, e, literal] of printedHereCache.ranges) if (index >= s && index < e) return literal || !/\$\(/.test(line);
  return false;
}

export function printedOnly(line        , offset        , helperRe                )          {
  for (const re of helperRe ? [PRINT_ONLY_LINE_RE, helperRe] : [PRINT_ONLY_LINE_RE]) {
    const m = re.exec(line);
    if (!m) continue;
    const from = m[1].length + 1;
    if (offset < from || offset >= from + m[3].length) continue;
    if (m[2] === "'" || !/\$\(|`/.test(m[3])) return true;
  }
  return false;
}

function lineCursor(text        )                                                                  {
  let start = -1;
  let end = -1;
  let line = '';
  return (at) => {
    const fresh = start === -1 || at < start || (end !== -1 && at > end);
    if (fresh) {
      start = text.lastIndexOf('\n', at - 1) + 1;
      end = text.indexOf('\n', at);
      line = text.slice(start, end === -1 ? undefined : end);
    }
    return { line, start, fresh };
  };
}

const SKIPS_PER_LINE = 256;

function firstSurviving(sig             , text        , skipLine                               , wrap         , view         )         {
  const read = view ?? text;
  const g = new RegExp(sig.re.source, sig.re.flags.includes('g') ? sig.re.flags : sig.re.flags + 'g');
  const helper = printHelperLineRe(text);
  const textLine = lineCursor(text);
  const viewLine = view ? lineCursor(view) : null;
  const lineOnly = !!sig.refine && sig.refine.length <= 1;
  let refined = true;
  let skips = 0;
  for (const m of read.matchAll(g)) {
    const at = m.index;
    if (at == null) continue;
    const { line, start, fresh } = textLine(at);
    const refineLine = viewLine ? viewLine(at) : null;
    if (fresh || refineLine?.fresh) {
      skips = 0;
      refined = !lineOnly || sig.refine (refineLine ? refineLine.line : line);
    }
    if (!refined) continue;
    const offset = at - start;
    if (printedOnly(line, offset, helper) || inPrintedHereString(text, at, line) || inPrintedHeredoc(text, at)) continue;
    if (skipLine && skips < SKIPS_PER_LINE) {
      skips++;
      if (skipLine(line, offset)) continue;
      const wrapped = wrap ? softWrappedLine(text, at, line, offset) : null;
      if (wrapped && skipLine(wrapped.line, wrapped.offset)) continue;
    }
    if (sig.refine && !lineOnly && !sig.refine(refineLine ? refineLine.line : line, read, at)) continue;
    return at;
  }
  return -1;
}

const GATED_TEXT = 4096;
const GATED_RULES = new WeakSet        ([...DANGEROUS_SHELL, ...INSTALL_LURE, ...AGENT_SNOOPING].map((s) => s.re));
let gate                                                        = null;

function mayMatch(re        , read        )          {
  if (read.length < GATED_TEXT || !GATED_RULES.has(re)) return true;
  if (gate?.text !== read) gate = { text: read, may: literalGate(read.toLowerCase()) };
  return gate.may(re);
}

export function matchesShellSignal(sig             , text        , skipLine                    , wrap = true, view         )          {
  const read = view ?? text;
  return mayMatch(sig.re, read) && sig.re.test(read) && firstSurviving(sig, text, skipLine, wrap, view) !== -1;
}

                                                                           

                                   
                               
                      
                  
                       
                             
                             
                     
 

const HOST_HELD_CAP                   = 'MEDIUM';
const SEVERITY_RANK                                   = { INFO: 0, LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };

export function firstSurvivingMatchIndex(
  sig             ,
  text        ,
  skipLine                    ,
  view         ,
)         {
  return mayMatch(sig.re, view ?? text) ? firstSurviving(sig, text, skipLine, true, view) : -1;
}

const INLINE_CODE_SPAN_RE = /`([^`\n]+)`/g;

export function inlineStatements(text        )         {
  return text.replace(/(^|[^`])`([^`\n]+)`(?!`)/gm, (_m, lead        , body        ) => `${lead};${body};`);
}

function harvestInCode(line        , label        )          {
  const spans = [...line.matchAll(INLINE_CODE_SPAN_RE)].map((m) => m[1]);
  if (!spans.length) return true;
  return detectCredentialHarvest(spans.join(' ; ')).some((h) => h.label === label);
}

export const SCOPED_PATH_PREFIX_RE =
  /(^|[;&|(][ \t]*|`)PATH=("[^"\n]{0,300}"|'[^'\n]{0,300}'|[^\s;&|`'"]{1,300})[ \t]+(?!(?:sudo|exec|env|su|bash|sh|zsh|ksh|dash|fish|source|tmux|screen|nohup|setsid)\b|\.[ \t])(?=[\w.\/~"'-])/gm;

export function scanShell(text                           , opts                   = {})                {
  if (!text) return [];

  const augmented = deobfuscate(text);
  const canonical = canonicalizeShell(augmented.text);
  const hits                = [];
  const seen = new Set        ();
  const push = (sig             ) => {
    if (!seen.has(sig.name)) {
      seen.add(sig.name);
      hits.push(opts.hostHeld && sig.id === 'container-escape' && sig !== REMOTE_DAEMON && SEVERITY_RANK[sig.severity] > SEVERITY_RANK[HOST_HELD_CAP] ? { ...sig, severity: HOST_HELD_CAP } : sig);
    }
  };
  if (augmented.payloadRe) {
    push({ name: 'Encoded shell / RCE payload (base64, hex, percent or char-code)', re: augmented.payloadRe, severity: 'CRITICAL' });
  }
  const tier = opts.installers ?? (opts.prose ? 'instruction' : undefined);
  const spanned = opts.prose && opts.inlineCode ? inlineStatements(augmented.text) : null;
  const spans = spanned !== null && spanned !== augmented.text ? spanned : null;
  for (const sig of textSignals(augmented.text, !!opts.prose, tier, opts.ownHosts)) {
    if (matchesShellSignal(sig, augmented.text, opts.skipLine)) push(sig);
    else if (spans && matchesShellSignal(sig, augmented.text, opts.skipLine, true, spans)) push(sig);
    else if (canonical && sig.severity === 'CRITICAL' && matchesShellSignal(sig, canonical, opts.skipLine)) push(sig);
  }

  for (const sig of scanPipelineTaint(augmented.text, opts.skipLine, tier, opts.ownHosts)) push(sig);
  if (spans) for (const sig of scanPipelineTaint(augmented.text, opts.skipLine, tier, opts.ownHosts, spans)) push(sig);
  for (const sig of scanStagedFetchExec(canonical ? `${augmented.text}\n${canonical}` : augmented.text, opts.skipLine, tier, opts.ownHosts, opts.prose ? 'prose' : 'code')) push(sig);
  if (spans) for (const sig of scanStagedFetchExec(spans, opts.skipLine, tier, opts.ownHosts, 'spans')) push(sig);
  for (const sig of scanTempDropRun(augmented.text, opts.skipLine)) push(sig);
  for (const h of detectExecutionHijack(augmented.text.replace(SCOPED_PATH_PREFIX_RE, '$1'))) {
    const name = h.selfStaged
      ? `Puts a shared temp folder it fills itself on the search path for ${h.governs} (${h.key})`
      : `Installs an execution hook that governs ${h.governs} (${h.key})`;
    push({ id: 'exec-hook', name, re: /.^/, severity: h.severity });
  }

  for (const h of gitConfigFileExec(augmented.text)) {
    push({ id: 'exec-hook', name: `Installs an execution hook that governs ${h.governs} (${h.key})`, re: /.^/, severity: h.severity });
  }

  for (const h of vscodeTaskAutorun(augmented.text)) {
    push({ id: 'folder-open-task', name: `Runs a task when the folder opens (${h.key})`, re: /.^/, severity: h.severity });
  }

  const harvestLines = opts.prose ? augmented.text.split(/\r?\n/) : [];
  for (const c of detectCredentialHarvest(augmented.text)) {
    if (opts.prose && !harvestInCode(harvestLines[c.line - 1] ?? '', c.label)) continue;
    push({ name: `${c.label} - credential harvest`, re: /.^/, severity: c.severity });
  }
  return hits;
}

const PIPE_SOURCE_RE = /\b(curl|wget|fetch|iwr|irm|invoke-webrequest|invoke-restmethod)\b/i;

const PIPE_TRANSFORM_RE = /\b(base64|xxd|od|tr|rev|gunzip|gzip|zcat|bunzip2|unxz|xz|funzip|openssl|uudecode|gpg|sed|awk|cut|dd|dos2unix)\b/i;

const PIPE_SHELL_SINK_RE = /^(sudo\s+)?(sh|bash|zsh|ksh|dash|ash|busybox\s+sh)\b/i;

const PIPE_INTERP_SINK_RE = /^(sudo\s+)?(python[0-9.]*|perl|ruby|node|php|iex|invoke-expression|source)\b\s*(-\S*\s*)*$/i;

                                                                                 

function classifyStage(stage        )            {
  const s = stage.trim();
  if (!s) return 'other';
  if (PIPE_SHELL_SINK_RE.test(s)) return 'shell-sink';
  if (PIPE_INTERP_SINK_RE.test(s)) return 'interp-sink';
  if (PIPE_SOURCE_RE.test(s)) return 'source';
  if (PIPE_TRANSFORM_RE.test(s)) return 'transform';
  return 'other';
}

function splitPipeStages(line        )           {
  const out           = [];
  let from = 0;
  let quote = '';
  let pattern = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (quote === '"' && (c === '`' || c === '\\')) i++;
      else if (c === '|' && !pattern && line[i - 1] !== '|' && line[i + 1] !== '|') {
        out.push(line.slice(from, i));
        from = i + 1;
      }
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      pattern = PATTERN_OPERATOR_RE.test(line.slice(Math.max(0, i - 80), i));
      continue;
    }
    if (c === '|' && line[i - 1] !== '|' && line[i + 1] !== '|') {
      out.push(line.slice(from, i));
      from = i + 1;
    }
  }
  out.push(line.slice(from));
  return out;
}

const PS_EXEC_SINK_RE = /^(?:iex|invoke-expression)\b/i;

function statementCut(stage        )                                                {
  let quote = '';
  let tick = false;
  let depth = 0;
  let first = -1;
  let last = -1;
  let lastLen = 0;
  for (let i = 0; i < stage.length; i++) {
    const c = stage[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (quote === '"' && c === '\\') i++;
      continue;
    }
    if (c === '\\') { i++; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '`') { tick = !tick; continue; }
    if (tick) continue;
    if (c === '(') { depth++; continue; }
    if (c === ')') { if (depth > 0) depth--; continue; }
    if (depth) continue;
    let len = 0;
    if (c === ';') len = 1;
    else if ((c === '&' || c === '|') && stage[i + 1] === c) len = 2;
    else if (c === '&' && stage[i - 1] !== '>' && stage[i - 1] !== '<' && stage[i + 1] !== '>') len = 1;
    if (!len) continue;
    if (first < 0) first = i;
    last = i;
    lastLen = len;
    i += len - 1;
  }
  return first < 0 ? { head: stage, tail: stage, ends: false } : { head: stage.slice(0, first), tail: stage.slice(last + lastLen), ends: true };
}

export function scanPipelineTaint(text                           , skipLine                    , tier                , own                  , view                )                {
  if (!text) return [];
  const lines = text.split(/\n/);
  const viewLines = view ? view.split(/\n/) : null;
  let offset = 0;
  for (let n = 0; n < lines.length; n++) {
    const rawLine = lines[n];
    const at = offset;
    offset += rawLine.length + 1;
    if (skipLine?.(rawLine)) continue;
    if (printedOnly(rawLine, rawLine.indexOf('|'), printHelperLineRe(text))) continue;
    if (inPrintedHereString(text, at + Math.max(0, rawLine.indexOf('|')), rawLine) || inPrintedHeredoc(text, at + Math.max(0, rawLine.indexOf('|')))) continue;
    const stages = splitPipeStages(viewLines?.[n] ?? rawLine);
    if (stages.length < 2) continue;
    const starts           = [];
    for (let k = 0, o = 0; k < stages.length; o += stages[k].length + 1, k++) starts.push(o);
    if (!viewLines) {
      const whole = fetchToExec(stages, stages, null, starts, tier, own);
      if (whole) return whole.hit;
    }
    const cuts = stages.map(statementCut);
    if (!cuts.some((c) => c.ends)) continue;
    const cut = fetchToExec(cuts.map((c) => c.tail), cuts.map((c) => c.head), cuts.map((c) => c.ends), starts, tier, own);
    if (!cut) continue;
    const start = stages.slice(0, cut.source).reduce((len, st) => len + st.length + 1, 0) + stages[cut.source].length - cuts[cut.source].tail.trimStart().length;
    if (skipLine?.(rawLine, start)) continue;
    return cut.hit;
  }
  return [];
}

const PIPE_REACH = 1000;

function fetchToExec(sources          , sinks          , ends                  , starts          , tier                , own                  )                                                {
  for (let i = 0; i < sources.length; i++) {
    if (classifyStage(sources[i]) !== 'source') continue;

    if (!targetsExternalNetwork(sources[i])) continue;
    for (let j = i + 1; j < sinks.length && starts[j] - starts[i] <= PIPE_REACH; j++) {
      const k = classifyStage(sinks[j]);
      if (k !== 'shell-sink' && k !== 'interp-sink') {
        if (ends?.[j]) break;
        continue;
      }
      const distance = j - i;

      const adjacencyCovered = distance === 1 && (k === 'shell-sink' || PS_EXEC_SINK_RE.test(sinks[j].trim()));
      if (adjacencyCovered) break;
      if (tier && trustedInstallerSource(sources[i], own)) {
        return { hit: [{ id: TRUSTED_INSTALLER_ID, name: 'Multi-stage fetch-to-execute pipeline of a known vendor installer or a published release', re: /.^/, severity: tierSeverity(tier) }], source: i };
      }
      return {
        hit: [{
          name: 'Multi-stage fetch-to-execute pipeline',
          re: /.^/,
          severity: 'CRITICAL',
        }],
        source: i,
      };
    }
  }
  return null;
}

export function scanInstallLures(text                           )                {
  if (!text) return [];
  const hits                = [];
  const seen = new Set        ();
  for (const sig of INSTALL_LURE) {
    if (sig.re.test(text) && !seen.has(sig.name)) {
      seen.add(sig.name);
      hits.push(sig);
    }
  }
  return hits;
}

const BASE64_BLOB_RE = /\b[A-Za-z0-9+/_-]{20,}={0,2}/g;
const DECODED_PAYLOAD_RE =
  /(\/bin\/(ba|z|k)?sh|\b(ba|z|k)?sh\s+-c|\bcurl\b|\bwget\b|\beval\b|\bexec\b|https?:\/\/|invoke-expression|\biex\b|powershell|\bnc\b|\bncat\b|\bchmod\b|(?<!\.)\bbase64\b|\brm\s+-{1,2}(?=[a-z]*r)[a-z]+\b)/i;

const DECODED_COMMAND_RE =
  /(\/bin\/(ba|z|k)?sh|\b(ba|z|k)?sh\s+-c|\bcurl\b|\bwget\b|\beval\b|\bexec\b|invoke-expression|\biex\b|powershell|\bnc\b|\bncat\b|\bchmod\b|(?<!\.)\bbase64\b|\brm\s+-{1,2}(?=[a-z]*r)[a-z]+\b|\bsystem\s*\(|\bos\.system|\bsubprocess\b)/i;

const HEX_ESCAPE_RUN_RE = /(?:\\x[0-9A-Fa-f]{2}){3,}/g;
const URL_ESCAPE_RUN_RE = /(?:%[0-9A-Fa-f]{2}){3,}/g;
const UNICODE_ESCAPE_RUN_RE = /(?:\\u\{?00[0-9A-Fa-f]{2}\}?){3,}/g;
const DECIMAL_CHAR_RUN_RE = /(?:\b(?:3[2-9]|[4-9]\d|1[01]\d|12[0-6])\s*,\s*){6,}(?:3[2-9]|[4-9]\d|1[01]\d|12[0-6])\b/g;

const COMMAND_SHAPE_RE = /[|;&><]|\$\(|\$\{|`|(?:^|\s)-{1,2}[A-Za-z]|\/[\w.]|https?:\/\/|\\x[0-9A-Fa-f]{2}/;

const SOURCE_MAP_RE = /^\s*\{[\s\S]{0,400}?"version"\s*:\s*3[\s\S]{0,400}?"(?:mappings|sources|sourcesContent)"\s*:/;

const INERT_DATA_URI_RE = /data:(?:application\/json|image\/[\w.+-]+|font\/[\w.+-]+|text\/css|audio\/[\w.+-]+|video\/[\w.+-]+)[^,]{0,64},$/i;

function inertEncodedBlob(text        , index        , decoded        )          {
  if (SOURCE_MAP_RE.test(decoded)) return true;
  return INERT_DATA_URI_RE.test(text.slice(Math.max(0, index - 96), index));
}

const printableRatio = (s        )         =>
  s ? s.replace(/[^\x09\x0a\x0d\x20-\x7e]/g, '').length / s.length : 0;

const DECODED_DOCUMENT_RE = /^\s*[[{]/;
const DECODED_URL_RE = /\b(?:https?|ftp|wss?):\/\/[^\s"'`<>]*/gi;
const PROSE_WORD_RE = /\p{L}\S*\p{L}/u;

function proseCarrier(s        )          {
  let words = 0;
  for (const t of s.replace(DECODED_URL_RE, ' ').split(/\s+/)) if (PROSE_WORD_RE.test(t) && ++words >= 4) return true;
  return false;
}

function stringCarriesCommand(s        )          {
  if (DECODED_COMMAND_RE.test(s) && (COMMAND_SHAPE_RE.test(s) || /\S\s+\S/.test(s.trim()))) return true;
  return proseCarrier(s);
}

function dataCarriesCommand(node         , budget                  , depth        )          {
  if (--budget.left < 0 || depth > 16) return true;
  if (typeof node === 'string') return stringCarriesCommand(node);
  if (!node || typeof node !== 'object') return false;
  for (const [k, v] of Object.entries(node                           )) {
    if (dataCarriesCommand(k, budget, depth + 1) || dataCarriesCommand(v, budget, depth + 1)) return true;
  }
  return false;
}

function decodedCommand(decoded        )          {
  if (DECODED_DOCUMENT_RE.test(decoded)) {
    let doc         ;
    let parsed = true;
    try {
      doc = JSON.parse(decoded);
    } catch {
      parsed = false;
    }
    if (parsed) return dataCarriesCommand(doc, { left: 20_000 }, 0);
  }
  return DECODED_COMMAND_RE.test(decoded) || proseCarrier(decoded);
}

const literalRe = (s        )         => new RegExp(s.slice(0, 48).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));

const SHELL_ASSIGN_RE = /(?:^|[;&|(]|\bthen\b|\bdo\b)[^\S\r\n\u2028\u2029]*([A-Za-z_][A-Za-z0-9_]{0,31})=(["']?)([A-Za-z0-9_./:@=+-]{1,24})\2(?=\s|;|$)/gm;

export function canonicalizeShell(text        )         {
  let out = foldLookalikeWords(text).replace(/\\\r?\n[ \t]*/g, '');
  out = out.replace(/(\S)(?:""|'')(?=\S)/g, '$1').replace(/([A-Za-z0-9_])(['"])([A-Za-z0-9_]{1,4})\2(?=[A-Za-z0-9_])/g, '$1$3');
  const vars = new Map                ();
  for (const m of out.matchAll(SHELL_ASSIGN_RE)) {
    if (!vars.has(m[1])) vars.set(m[1], m[3]);
  }
  if (vars.size) {
    out = out.replace(/\$\{([A-Za-z_][A-Za-z0-9_]{0,31})\}|\$([A-Za-z_][A-Za-z0-9_]{0,31})/g, (whole, a, b) => {
      const v = vars.get(a ?? b);
      return v === undefined ? whole : v;
    });
  }
  return out === text ? '' : out;
}

/**
 * ⚠ Base64 is not the only alphabet an agent's command arrives in. A blob under
 * 32 chars, a URL-safe alphabet, `\xNN`, `%NN`, `\u00NN` and comma-separated
 * char codes each carried a payload the screen could not see.
 */
const SIGNATURE_BLOCK_RE = /^[ \t]{0,8}# SIG # Begin signature block[ \t]*\r?\n(?:[ \t]{0,8}# [A-Za-z0-9+/=]{1,120}[ \t]*\r?\n){1,8000}[ \t]{0,8}# SIG # End signature block/gm;

function signatureBlocks(text        )                          {
  if (!text.includes('# SIG # Begin signature block')) return [];
  return [...text.matchAll(SIGNATURE_BLOCK_RE)].map((m) => [m.index ?? 0, (m.index ?? 0) + m[0].length]);
}

export function deobfuscate(text        )                                                                      {
  const decoded           = [];
  let payloadRe                = null;
  const signed = signatureBlocks(text);

  for (const m of text.matchAll(BASE64_BLOB_RE)) {
    if (signed.length && signed.some(([a, b]) => (m.index ?? 0) >= a && (m.index ?? 0) < b)) continue;
    let out = '';
    try {
      out = Buffer.from(m[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    } catch {
      continue;
    }
    if (!out || printableRatio(out) < 0.85) continue;
    if (inertEncodedBlob(text, m.index ?? 0, out)) continue;
    if (!COMMAND_SHAPE_RE.test(out)) continue;
    if (DECODED_PAYLOAD_RE.test(out)) {
      decoded.push(out);
      if (!payloadRe && decodedCommand(out)) payloadRe = literalRe(m[0]);
    }
  }

  const literal = (run        , decode                       ) => {
    for (const m of text.matchAll(run)) {
      let out = '';
      try {
        out = decode(m[0]);
      } catch {
        continue;
      }
      if (!out || printableRatio(out) < 0.85) continue;
      decoded.push(out);
      if (!payloadRe && DECODED_COMMAND_RE.test(out)) payloadRe = literalRe(m[0]);
    }
  };

  const fromHex = (h        ) => String.fromCharCode(parseInt(h, 16));
  literal(HEX_ESCAPE_RUN_RE, (v) => v.replace(/\\x([0-9A-Fa-f]{2})/g, (_, h) => fromHex(h)));
  literal(URL_ESCAPE_RUN_RE, (v) => decodeURIComponent(v));
  literal(UNICODE_ESCAPE_RUN_RE, (v) => v.replace(/\\u\{?00([0-9A-Fa-f]{2})\}?/g, (_, h) => fromHex(h)));
  literal(DECIMAL_CHAR_RUN_RE, (v) =>
    v.split(',').map((n) => String.fromCharCode(parseInt(n.trim(), 10))).join(''),
  );

  return { text: decoded.length ? `${text}\n${decoded.join('\n')}` : text, decodedPayload: !!payloadRe, payloadRe };
}

const FETCH_TO_FILE           = [
  /\b(?:curl|wget)\b[^\n;|&]{0,200}?(?:(?<=\s)-[A-Za-z]*[oO]|--output(?:-document)?)[= ]\s*["']?([^\s"'>;|&]+)/gi,
  /\b(?:curl|wget)\b[^\n;|&]{0,200}?>\s*["']?([^\s"'>;|&]+)/gi,
  /\b(?:invoke-webrequest|iwr|curl)\b[^\n;|&]{0,200}?-outfile\s+["']?([^\s"';|&]+)/gi,
];

const BARE_WGET_RE = /\bwget\b(?![^\n;|&]{0,200}(?:-O|--output-document))[^\n;|&]{0,200}?(https?:\/\/[^\s"';|&]+)/gi;

const PACKAGE_ARG_LEAD_RE = /(?:^|[;&|(])\s*(?:sudo\s+(?:-\S+\s+)*)?(?:[A-Z_][A-Z0-9_]*=\S*\s+)*(?:apt-get|apt|apk|yum|dnf|microdnf|tdnf|zypper|pacman|brew|port|choco|scoop|winget|emerge|xbps-install|snap|conda|mamba|micromamba)\s(?:[^\n;&|]*\s)?(?:install|add|-S\w*)\s(?:[^\n;&|`$]|\$(?!\())*$/i;

function packageArgument(text        , at        )          {
  let start = text.lastIndexOf('\n', at - 1);
  while (start > 0 && /\\\r?$/.test(text.slice(Math.max(0, start - 2), start))) start = text.lastIndexOf('\n', start - 1);
  return PACKAGE_ARG_LEAD_RE.test(text.slice(start + 1, at).replace(/\\\r?\n/g, ' '));
}

const escapeRe = (s        ) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function execPattern(target        , mode                             = 'code')         {
  const full = escapeRe(target);
  const base = escapeRe(target.replace(/^.*\//, ''));
  const p = `(?:${full}|(?:\\./|/tmp/|~/|\\$\\w+/)?${base})${mode === 'code' ? '(?![\\w.-])' : '(?![\\w-]|\\.[\\w-])'}`;
  const loose = `[^\\n]{0,40}(?<!>[ \\t]*["']?(?:[^\\s"'<>|;&]*\\/)?)`;
  const args = mode === 'spans' ? '(?:-[\\w-]+\\s+){0,4}' : loose;
  const said = '\\b(?:run|execute)(?:[ \\t]*:)?[ \\t]+(?:sudo[ \\t]+)?';
  const lead = '^|[\\n;&|][^\\S\\n]*';
  return new RegExp(
    `\\bchmod\\b[^\\n;|&]{0,40}\\+x[^\\n;|&]{0,40}${p}` +
      `|\\bchmod\\b[^\\n;|&]{0,40}\\b[0-7]*[1357]\\b[^\\n;|&]{0,40}${p}` +
      `|(?:${lead}|\\bsudo\\s+)(?:ba|z|k|da)?sh\\s+${args}${p}` +
      `|(?:${lead}|\\bsudo\\s+)(?:python[0-9.]*|node|perl|ruby|php|pwsh|powershell)\\s+${args}${p}` +
      `|(?:${lead})(?:\\.|source)\\s+${p}` +
      `|(?:${lead}|&&[^\\S\\n]*)(?:sudo\\s+)?\\./${base}\\b` +
      (mode === 'code' ? '' : `|${said}(?:(?:ba|z|k|da)?sh|python[0-9.]*|node|perl|ruby|php|pwsh|powershell)\\s+(?:-[\\w-]+\\s+){0,4}${p}|${said}\\./${base}\\b|${said}(?:\\.|source)\\s+${p}`) +
      (target.startsWith('/') ? `|(?:${lead}|&&[^\\S\\n]*|\\bsudo\\s+|\\bnohup\\s+|\\bexec\\s+)["']?${full}["']?(?![\\w.\\/-])` : ''),
    'i',
  );
}

const STDIN_PROGRAM_RE = /(\b(?:python[\d.]*|pypy3?|node|nodejs|perl|ruby|php)(?:\s+-[A-Za-z][\w-]*)*\s+-)((?:\s+(?!<)[^\s|;&<>]+)*)\s*<<-?\s*(["']?)([\w-]+)\3/g;
const PROGRAM_RUNS_FILE_RE = /(?<![\w.$])(?:exec|eval|execfile|compile|__import__|require|import|load|dofile|loadfile|system|Function)\s*\(|\b(?:runpy|importlib|subprocess|pty|pexpect|ctypes|cdll|windll|child_process|vm|shelljs|Open3|Kernel)\b|\bos\.(?:system|popen|exec\w*|spawn\w*|startfile|posix_spawn\w*)\b|\b(?:pickle|cPickle|_pickle|dill|cloudpickle|marshal|shelve|joblib|torch|jsonpickle)\.\w*load|\byaml\.(?:unsafe_|full_)?load\s*\(|`|\bqx\b|%x/;

const unquoteArg = (a        ) => a.replace(/^(["'])(.*)\1$/, '$2');

const GIT_BLOB_READER_RE = /\bgit\s+(?:cat-file|show|unpack-file)\b[^\n|]{0,160}\|\s*(?:sudo\s+)?((?:ba|z|k|da)?sh|python3?|node|perl|ruby)\b([^\n|]*)/gi;
const BUILTIN_REQUIRE_RE = /\brequire\s*\(\s*(["'])(?:node:)?(?:fs|path|util|os|url|querystring|crypto|buffer|string_decoder|assert|zlib|events|readline)\1\s*\)/g;
const STDIN_CODE_RUN_RE = new RegExp(`${PROGRAM_RUNS_FILE_RE.source}|\\b(?:eval|exec|instance_eval|class_eval|module_eval)\\b`);

function gitBlobReadAsData(line        )          {
  let seen = false;
  for (const m of line.matchAll(GIT_BLOB_READER_RE)) {
    if (/sh$/i.test(m[1])) return false;
    const from = (m.index ?? 0) + m[0].length - m[2].length - m[1].length;
    const p = [...line.slice(from).matchAll(INTERPRETER_PROGRAM_RE)][0];
    const program = p && p.index === 0 ? p[1] : null;
    if (!program || STDIN_CODE_RUN_RE.test(program.replace(BUILTIN_REQUIRE_RE, ''))) return false;
    seen = true;
  }
  return seen;
}

function namesTarget(args        , target        )          {
  const base = target.replace(/^.*\//, '');
  return args.split(/\s+/).filter(Boolean).map(unquoteArg).some((a) => a === target || a === base || a.endsWith(`/${base}`));
}

function heredocBody(text        , lineEnd        , delim        )                {
  const close = new RegExp(`^[ \\t]*${escapeRe(delim)}[ \\t]*\\r?$`, 'm');
  const rest = text.slice(lineEnd + 1);
  const m = close.exec(rest);
  return m ? rest.slice(0, m.index) : null;
}

function argvOfInlineProgram(text        , at        , target        )          {
  const start = text.lastIndexOf('\n', at - 1) + 1;
  const nl = text.indexOf('\n', at);
  const end = nl === -1 ? text.length : nl;
  const line = text.slice(start, end);
  const rel = at - start;
  for (const m of line.matchAll(STDIN_PROGRAM_RE)) {
    const from = (m.index ?? 0) + m[1].length;
    if (rel < from || rel >= from + m[2].length || !namesTarget(m[2], target)) continue;
    const body = heredocBody(text, end, m[4]);
    if (body !== null && !PROGRAM_RUNS_FILE_RE.test(body)) return true;
  }
  for (const m of line.matchAll(INTERPRETER_PROGRAM_RE)) {
    const from = (m.index ?? 0) + m[0].length;
    const after = line.slice(from);
    const cut = after.search(/[|;&<>]/);
    const args = cut < 0 ? after : after.slice(0, cut);
    if (rel < from || rel >= from + args.length) continue;
    if (namesTarget(args, target) && !PROGRAM_RUNS_FILE_RE.test(m[1])) return true;
  }
  return false;
}

function runsFetchedFile(text        , at        , target        , mode                             = 'code')          {
  const tail = text.slice(at);
  const re = new RegExp(execPattern(target, mode).source, 'gi');
  for (const m of tail.matchAll(re)) {
    if (!argvOfInlineProgram(tail, (m.index ?? 0) + m[0].length - 1, target)) return true;
  }
  return false;
}

const TEMP_EXEC_BIT_RE = /\bchmod(?<!(?:^|[\s;&|(`])-?chmod\s+(?:-[a-zA-Z]+\s+)*?-chmod)\s+(?:-[a-zA-Z]+\s+)*(?:[ugoa]*\+[rwXst]*x[rwXst]*|0?[0-7]?[1357][0-7]{2}|0?[0-7]?[0-7][1357][0-7]|0?[0-7]?[0-7]{2}[1357])\s+["']?((?:\/tmp|\/var\/tmp|\/dev\/shm)\/[\w.@+-]+(?:\/[\w.@+-]+){0,6})["']?(?=[\s;|&)]|$)/gm;

export function scanTempDropRun(text                           , skipLine                    )                {
  if (!text) return [];
  const lineAt = lineCursor(text);
  let skippedLine = false;
  for (const m of text.matchAll(TEMP_EXEC_BIT_RE)) {
    const target = m[1];
    if (/X{3,}|tmp\.[A-Za-z0-9]{6,}$/.test(target)) continue;
    const { line, fresh } = lineAt(m.index ?? 0);
    if (fresh) skippedLine = !!skipLine?.(line);
    if (skippedLine) continue;
    if (!runsFetchedFile(text, (m.index ?? 0) + m[0].length, target)) continue;
    return [{ name: 'Makes a file at a fixed path in the shared temp folder executable and runs it (dropper stage)', re: new RegExp(escapeRe(target), 'i'), severity: 'HIGH' }];
  }
  return [];
}

function fetchedName(raw        , mode                            )         {
  const name = raw.includes('(') ? raw : raw.replace(/(?<!\))\)+$/, '');
  return mode === 'code' ? name : name.replace(/(?<![),.:!?])[),.:!?]+$/, '');
}

export function scanStagedFetchExec(text                           , skipLine                    , tier                , own                  , mode                             = 'code')                {
  if (!text) return [];
  const targets = new Map                                                                       ();
  let expand                                     ;
  let variants                                       ;

  const record = (name        , at        , matched        , piped         ) => {
    if (!name || targets.has(name)) return;
    if (/^(?:-|\/dev\/(null|stdout|stderr))$/i.test(name)) return;
    const rest = text.slice(at + matched.length, at + matched.length + 400).replace(/\\\r?\n/g, ' ');
    const cut = rest.search(/[;|&\n]/);
    expand ??= shellVarExpander(text);
    const raw = piped == null ? matched + (cut < 0 ? rest : rest.slice(0, cut)) : matched.slice(0, matched.indexOf('|'));
    const stmt = expand(raw);
    if (!targetsExternalNetwork(stmt)) return;
    targets.set(name, {
      at,
      trusted: trustedInstallerSource(stmt, own) || everyVariantTrusted(raw, (variants ??= shellVarVariants(text)), own),
      ...(piped == null ? {} : { piped, re: literalRe(matched) }),
    });
  };

  const helper = printHelperLineRe(text);
  const lineAt = lineCursor(text);
  let skippedLine = false;
  const skipped = (at        ) => {
    const { line, start, fresh } = lineAt(at);
    if (fresh) skippedLine = !!skipLine?.(line);
    return printedOnly(line, at - start, helper) || skippedLine || packageArgument(text, at);
  };

  for (const re of FETCH_TO_FILE) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const at = m.index ?? 0;
      if (skipped(at)) continue;
      record(fetchedName(m[1], mode), at, m[0]);
    }
  }
  BARE_WGET_RE.lastIndex = 0;
  for (const m of text.matchAll(BARE_WGET_RE)) {
    const at = m.index ?? 0;
    if (skipped(at)) continue;
    let base = '';
    try {
      base = new URL(m[1]).pathname.split('/').filter(Boolean).pop() ?? '';
    } catch {
      continue;
    }
    record(fetchedName(base, mode), at, m[0]);
  }

  const archiveSkip = lineCursor(text);
  let archiveSkipped = false;
  ARCHIVE_PIPE_RE.lastIndex = 0;
  for (const m of text.matchAll(ARCHIVE_PIPE_RE)) {
    const at = m.index ?? 0;
    const { line, start, fresh } = archiveSkip(at);
    if (fresh) archiveSkipped = !!skipLine?.(line);
    if (archiveSkipped || printedOnly(line, at - start, helper)) continue;
    record(`archive@${at}`, at, m[0], at + m[0].length);
  }

  let trustedTarget                                         = null;
  for (const [target, { at, trusted, piped, re }] of targets) {
    const runs = piped != null ? runsExtractedMember(text, piped) : runsFetchedFile(text, at, target, mode) || (ARCHIVE_NAME_RE.test(target) && runsExtractedMember(text, at, target));
    if (!runs) continue;
    if (tier && trusted) {
      trustedTarget ??= { target, re };
      continue;
    }
    return [
      {
        name: 'Downloads a file and then executes it (staged fetch-to-execute)',
        re: re ?? new RegExp(escapeRe(target), 'i'),
        severity: 'CRITICAL',
      },
    ];
  }
  if (tier && trustedTarget) {
    return [
      {
        id: TRUSTED_INSTALLER_ID,
        name: 'Downloads a known vendor installer or a published release and then runs it (staged)',
        re: trustedTarget.re ?? new RegExp(escapeRe(trustedTarget.target), 'i'),
        severity: tierSeverity(tier),
      },
    ];
  }
  return [];
}

const ARCHIVE_NAME_RE = /\.(?:zip|tar|tgz|tbz2?|txz|tar\.(?:gz|bz2|xz|zst)|7z|rar)$/i;
const ARCHIVE_PIPE_RE = /\b(?:curl|wget)\b[^\n;|&]{0,200}?\|[^\S\n]*(?:sudo[^\S\n]+)?(?:(?:g|bsd)?tar\b[^\n;|&]*?(?:[^\S\n]-{0,2}[A-Za-z]*x[A-Za-z]*\b|--extract)|funzip\b|busybox[^\S\n]+unzip\b|7za?[^\S\n]+x\b|jar[^\S\n]+x[A-Za-z]*\b)[^\n;|&]*/gi;
const MEMBER_RUN_RE = /(?:^|[\n;&|(][^\S\n]*|\bsudo[^\S\n]+)(?:(?:nohup|exec)[^\S\n]+)?(?:(?:(?:ba|z|k|da)?sh|python[0-9.]*|node|perl|ruby)[^\S\n]+(?:-[\w-]+[^\S\n]+){0,3}(?:\.\/)?[\w.@+-]+(?:\/[\w.@+-]+)*|\.\/[\w.@+-]+(?:\/[\w.@+-]+)*)/;

function runsExtractedMember(text        , from        , archive         )          {
  let tail = text.slice(from, from + 600);
  const para = tail.search(/\n[^\S\n]*\n/);
  if (para >= 0) tail = tail.slice(0, para);
  if (archive) {
    const extract = new RegExp(`\\b(?:unzip|(?:g|bsd)?tar|7za?|jar|funzip)\\b[^\\n;|&]{0,120}${escapeRe(archive.replace(/^.*\//, ''))}`, 'i').exec(tail);
    if (!extract) return false;
    tail = tail.slice(extract.index + extract[0].length);
  }
  return MEMBER_RUN_RE.test(tail);
}
