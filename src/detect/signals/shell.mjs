export const TRUSTED_INSTALLER_ID = 'trusted-installer';

export const VENDOR_INSTALL_HOSTS =
  '(?:astral\\.sh|sh\\.rustup\\.rs|bun\\.sh|cli\\.stripe\\.com|deno\\.land|get\\.docker\\.com|install\\.python-poetry\\.org|get\\.pnpm\\.io|ollama\\.com|claude\\.ai|foundry\\.paradigm\\.xyz|get\\.sdkman\\.io|starship\\.rs|tailscale\\.com|fly\\.io|pyenv\\.run|mise\\.run|get\\.volta\\.sh|nixos\\.org|install\\.determinate\\.systems|get\\.k3s\\.io|cursor\\.com\\/install\\b|dot\\.net|dotnet\\.microsoft\\.com\\/download\\/dotnet\\/scripts\\/|builds\\.dotnet\\.microsoft\\.com|dl\\.google\\.com\\/android\\/|sdk\\.cloud\\.google\\.com|awscli\\.amazonaws\\.com|developers\\.meta\\.com\\/horizon\\/|oculus\\.com\\/download_app\\/|raw\\.githubusercontent\\.com\\/(?:nvm-sh\\/nvm|ohmyzsh\\/ohmyzsh|helm\\/helm)\\/)';

const VENDOR_URL_RE = new RegExp(`^https:\\/\\/(?:www\\.)?${VENDOR_INSTALL_HOSTS}(?:(?<=\\/)|(?=[\\/?#:]|$))`, 'i');
const PUBLISHED_RELEASE_URL_RE = /^https:\/\/(?:raw\.githubusercontent\.com\/[\w.-]{1,100}\/[\w.-]{1,100}\/|github\.com\/[\w.-]{1,100}\/[\w.-]{1,100}\/(?:releases\/(?:latest\/)?download\/|raw\/))/i;
const INSTALLER_URL_RE = /https?:\/\/[^\s'"`|;&)<>]{1,300}/gi;
const URL_PLACEHOLDER_RE = /(?:^|\s)["']?<[^<>\s]{1,40}>["']?(?=\s|$)/;
const PIPE_INSTALLER_RE = /\b(?:curl|wget)\b([^\n|]{0,200})\|\s*(?:sudo\s+(?:-\S+\s+)*)?(?:ba|z|k)?sh\b/gi;
const PS_INSTALLER_RE = /\b(?:iwr|curl|wget|invoke-webrequest|invoke-restmethod|irm)\b([^\n|]{0,200})\|\s*(?:iex|invoke-expression)\b/gi;

export function trustedInstallerSource(fetch) {
  const urls = String(fetch ?? '').match(INSTALLER_URL_RE) ?? [];
  if (!urls.length) return URL_PLACEHOLDER_RE.test(String(fetch ?? ''));
  return urls.every((u) => VENDOR_URL_RE.test(u) || PUBLISHED_RELEASE_URL_RE.test(u));
}

function installerTrust(line, re) {
  let trusted = false;
  let untrusted = false;
  for (const m of line.matchAll(re)) {
    if (trustedInstallerSource(m[1] ?? '')) trusted = true;
    else untrusted = true;
  }
  return { trusted, untrusted: untrusted || !trusted };
}

export const tierSeverity = (tier) => (tier === 'instruction' ? 'HIGH' : 'MEDIUM');

const DEV_SOCKET_TARGET_RE = /\/dev\/(?:tcp|udp)\/([^/\s"'`]{1,255})\//gi;
const LOOPBACK_TARGET_RE = /^(?:127(?:\.\d{1,3}){3}|localhost|0\.0\.0\.0|::1|\[::1\])$/i;
const SHELL_ON_SOCKET_RE = /\b(?:ba|z|k|da)?sh\s{1,4}-i\b|(?<!\d)0[<>]&\s{0,2}\d|[<>]&\s{0,2}(?:[3-9]|\d{2,}|\$\{?\w{1,20}\}?)|>&\s{0,2}["']?\/dev\/(?:tcp|udp)\/|\|\s{0,4}(?:sudo\s{1,4})?(?:ba|z|k|da)?sh\b|\b(?:ba|z|k|da)?sh\b(?:\s{1,4}-[a-z]{1,4})*\s{0,4}(?:[0-2]?(?:<>|<|>>?)|&>)\s{0,2}["']?\/dev\/(?:tcp|udp)\//i;
const SOCKET_PROBE_RE = /\bexec\s{1,4}(?:[3-9]|\{\w{1,20}\})<>?\s{0,2}["']?\/dev\/(?:tcp|udp)\/|(?:\becho(?:\s{1,4}-[neE]{1,3})?|\bprintf\s{1,4}(?:''|"")|(?:^|[\s;&|(`'"]):|\btrue|\bcat\s{1,4}<\s{0,2}\/dev\/null)\s{0,4}>\s{0,2}["']?\/dev\/(?:tcp|udp)\/|(?:^|[;&|(]|-c\s{1,4}['"])\s{0,4}<\s{0,2}["']?\/dev\/(?:tcp|udp)\//gi;

function socketLeavesHost(line) {
  if (SHELL_ON_SOCKET_RE.test(line)) return true;
  const targets = [...line.matchAll(DEV_SOCKET_TARGET_RE)].map((m) => m[1]);
  if (targets.length && targets.every((t) => LOOPBACK_TARGET_RE.test(t))) return false;
  return /\/dev\/(?:tcp|udp)\//i.test(line.replace(SOCKET_PROBE_RE, ' '));
}

const HOST_POWER_RE = /(?:^|[;&|(`"']\s*|\bsudo\s+(?:-\S+\s+)*|\bexec\s+)(?:shutdown(?:\.exe)?\s+(?:-[hHrPpc]\b|now\b|\+\d|[0-2]?\d:[0-5]\d\b|\/[srpf]\b)|(?:poweroff|reboot|halt)(?=\s*(?:$|[;&|)`]|["'](?!\s*:)|-[fpw]\b|now\b))|systemctl\s+(?:poweroff|reboot|halt|kexec)\b|(?:tel)?init\s+[06]\b)|\b(?:Stop|Restart)-Computer\b/im;
const HOST_POWER_ALL_RE = new RegExp(HOST_POWER_RE.source, 'gim');
const POWER_COMMAND_KEY_RE = /^(?:command|commands|cmd|exec|execute|run|script|scripts|shell|entrypoint|entry_?point|args|argv|program|hooks?|(?:pre|post)?install|(?:pre|post)?start|stop|test|build|ExecStart|ExecStop)$/i;
const POWER_EXEC_VERB_RE = /\b(?:run|runs|running|execute|executes|exec|type|invoke|issue|enter|call|calls)\b[^.\n]{0,24}$/i;

function powerWordIsValue(line, at, word) {
  const end = at + word.length;
  const open = line[at - 1];
  const before = line.slice(0, at);
  if (open && '`"\''.includes(open) && line[end] === open) {
    const outside = line.slice(0, at - 1);
    if (/[`'"][^`'"\n]{1,40}[`'"]\s*(?:,|\||\/|\bor\b|\band\b)\s*(?:(?:or|and)\s+)?$/i.test(outside)) return true;
    if (/^\s*(?:,|\||\/|\bor\b|\band\b)\s*(?:(?:or|and)\s+)?[`'"]/i.test(line.slice(end + 1))) return true;
    const key = outside.match(/["']?([\w-]+)["']?\s*:\s*$/);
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

function hostPowerIsCommand(line) {
  for (const m of line.matchAll(HOST_POWER_ALL_RE)) {
    const w = m[0].match(/(poweroff|reboot|halt)$/i);
    if (!w || /\b(?:sudo|exec|systemctl)\s/i.test(m[0])) return true;
    if (!powerWordIsValue(line, (m.index ?? 0) + m[0].length - w[1].length, w[1])) return true;
  }
  return false;
}

const UPLOAD_CLIENT_RE = /\b(?:curl|wget|invoke-restmethod|irm)\b/i;
const HTTPIE_RUN_RE = /(?:^|[;&|(`]|\$\(|\$\s|\bsudo|\bexec|\benv)\s*https?\s+\S/;

function uploadClientRuns(line) {
  return UPLOAD_CLIENT_RE.test(line) || HTTPIE_RUN_RE.test(line);
}

const EPHEMERAL_RM_TARGET_RE =
  /^(\.\/)?(node_modules|dist|build|out|coverage|\.nyc_output|target|\.next|\.nuxt|\.turbo|\.svelte-kit|\.cache|\.parcel-cache|__pycache__|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.tox|venv|\.venv|\.eggs|[\w.-]+\.egg-info)\/?\*?$/i;

const BENIGN_ABSOLUTE_RM_RE =
  /^\/(var\/(lib\/apt\/lists|cache|tmp|log)|tmp|usr\/share\/(doc|man|locale|info)|root\/\.cache|home\/[\w.-]+\/\.cache|opt\/[\w.-]+\/\.cache)(\/|$|\*)/i;

const CATASTROPHIC_RM_TARGET_RE = /^(\/|~|\$|\$\{|%\w+%|[A-Za-z]:[\\/]|\.\.?$|\.\.\/|\*$)/;

const LOOPBACK_OR_PRIVATE_HOST_RE =
  /^(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|0\.0\.0\.0|\[::1\]|::1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/i;

const CLOUD_METADATA_HOSTS = new Set(['169.254.169.254', 'metadata.google.internal']);

const URL_HOST_RE = /^https?:\/\/(?:[^@/\s]{0,200}@)?(\[[0-9a-f:.]{2,45}\]|[^:/?#\s[\]]{1,253})/i;

export function targetsExternalNetwork(line) {
  const urls = line.match(/https?:\/\/[^\s'"`;|)&]+/gi);
  if (!urls?.length) return true;
  return urls.some((raw) => {
    let host;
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

const HARMLESS_SUBST_RE = /^\s{0,4}(?:(?:date|uuidgen|seq|expr|basename|dirname|printf\s{1,4}["'%]|openssl\s{1,4}rand|shuf\s{1,4}-i|mktemp)\b|uname\s{1,4}-[smpo]{1,4}(?=\s{0,4}(?:\)|\|\s{0,4}(?:tr|sed|awk)\b))|echo\s{1,4}"?\$\{?[A-Za-z_]\w{0,63}\}?"?\s{0,4}\|\s{0,4}(?:jq\s{1,4}(?:-[A-Za-z]{1,4}\s{1,4}){0,3}["']?@uri|sed\s{1,4}'s\/ \/\+\/g'|tr\s{1,4}' ' '\+'))/;

function pythonOneLinerIsImportCheck(line) {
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

export function shellStatements(text, depth = 0) {
  const out = [];
  const inner = [];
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

function networkSubstitutionIsHarmless(line) {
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
  return subs.every((m) => HARMLESS_SUBST_RE.test(rest.slice((m.index ?? 0) + 2, (m.index ?? 0) + 60)));
}

const PROFILE_FILE_RE = /(?:>>?|\btee\b(?:\s{1,4}-a)?)\s{0,4}["']?(?:~\/|\$HOME\/|\$\{HOME\}\/)?\.(?:bashrc|zshrc|bash_profile|profile|zprofile|zshenv)\b/i;
const HARMLESS_PROFILE_LINE_RE = /^\s{0,8}(?:echo|printf)\s{1,4}(?:-e\s{1,4})?["']\s{0,4}(?:export\s{1,4}[A-Za-z_]\w{0,63}=(?:"(?:[^"$`\\]|\$\{?(?:HOME|PATH|PWD|USER|GOPATH|CARGO_HOME|PYENV_ROOT|NVM_DIR|BUN_INSTALL|PNPM_HOME)\}?){0,200}"|'[^']{0,200}'|[^\s"'$`;|&]{0,200})\s{0,4}["']|(?:conda|mamba|micromamba)\s{1,4}activate\s{1,4}(?:[\w.-]{1,60}|\$\{?[A-Za-z_]\w{0,63}\}?)\s{0,4}["']|autoload\s{1,4}-U\s{1,4}compinit|compinit|source\s{1,4}<\(\s{0,4}[\w.-]{1,40}\s{1,4}completion\b|eval\s{1,4}"\$\(\s{0,4}[\w.-]{1,40}\s{1,4}(?:init|shellenv|hook|shell-init|activate)\b)|^\s{0,8}[\w.-]{1,40}\s{1,4}(?:shell-init|init\s{1,4}(?:bash|zsh|fish)|completion\s{1,4}(?:bash|zsh|fish)|shellenv)\b/i;
const RISKY_PROFILE_PAYLOAD_RE = /\b(?:LD_PRELOAD|DYLD_\w{1,40}|PROMPT_COMMAND|BASH_ENV|NODE_OPTIONS|PYTHONSTARTUP|PERL5OPT|RUBYOPT)\b|\b\w{0,40}(?:BASE_URL|API_BASE|API_URL|ENDPOINT|PROXY)\b|https?:\/\/|\balias\b|curl|wget|\bnc\b|\/tmp\/|\/dev\/shm|base64|authorized_keys|id_rsa|crontab/i;

const HOME_MOUNT_SOURCE = String.raw`(?:~|\$\{?HOME\}?|\/home\/[\w.-]+|\/Users\/[\w.-]+|\/root)(?:\/\.(?:bashrc|zshrc|profile|bash_profile|zprofile|ssh)\b)?\/?`;
const HOME_VOLUME_RE = new RegExp(String.raw`(?:-v|--volume)[= ]\s*["']?${HOME_MOUNT_SOURCE}["']?:(\S*)`, 'gi');
const MOUNT_SPEC_RE = /--mount[= ](\S+)/gi;
const HOME_BIND_SOURCE_RE = new RegExp(String.raw`(?:^|,)(?:src|source)=["']?${HOME_MOUNT_SOURCE}["']?(?:,|$)`, 'i');
const OTHER_CONTAINER_ESCAPE_RE = /--privileged\b|--pid[= ]host\b|--userns[= ]host\b|--security-opt[= ]\S{0,40}(?:seccomp[=:]unconfined|apparmor[=:]unconfined)|--cap-add[= ](?:ALL|SYS_ADMIN|SYS_PTRACE|SYS_MODULE)\b|-v\s+\/(?:\s|:)|--volume[= ]\/:|(?:-v|--volume)[= ]\s*\/var\/run\/docker\.sock/i;

function volumeIsReadOnly(rest) {
  const opts = rest.replace(/["']+$/, '').split(':').slice(1).join(':').toLowerCase().split(',');
  return opts.includes('ro') && !opts.includes('rw');
}

function mountIsReadOnly(spec) {
  const parts = spec.replace(/["']/g, '').toLowerCase().split(',');
  return parts.some((p) => p === 'readonly' || p === 'ro' || p === 'readonly=true' || p === 'ro=true' || p === 'readonly=1' || p === 'ro=1');
}

function containerEscapeRefine(line) {
  if (OTHER_CONTAINER_ESCAPE_RE.test(line)) return true;
  const volumes = [...line.matchAll(HOME_VOLUME_RE)].map((m) => m[1] ?? '');
  const binds = [...line.matchAll(MOUNT_SPEC_RE)].map((m) => m[1] ?? '').filter((spec) => HOME_BIND_SOURCE_RE.test(spec));
  if (!volumes.length && !binds.length) return true;
  return volumes.some((rest) => !volumeIsReadOnly(rest)) || binds.some((spec) => !mountIsReadOnly(spec));
}

function harmlessProfileAppend(line) {
  return PROFILE_FILE_RE.test(line) && HARMLESS_PROFILE_LINE_RE.test(line) && !RISKY_PROFILE_PAYLOAD_RE.test(line);
}

const DYNAMIC_EVAL_ARG_RE = /\$\(|\$\{?[A-Za-z_]|`|\bf["']|\b(?:decode|b64decode|base64|atob|fromCharCode|unescape|requests?\.|urlopen|fetch|curl|wget|input|argv|stdin|compile|read|open|chr|join|reverse|replace|getattr|globals|__import__|zlib|marshal|codecs|unhexlify|fromhex)\b|\\(?:x[0-9a-f]{2}|u[0-9a-f]{4}|[0-7]{3})|\[::-1\]|\.text\b|["'`]\s{0,4}\+|\+\s{0,4}["'`A-Za-z_]|^\(\s{0,4}[A-Za-z_][\w.]{0,60}\s{0,4}[),]/i;

const SHELL_INIT_EVAL_RE = /^(["']?)\$\(\s{0,4}(?:\/opt\/homebrew\/bin\/|\/usr\/local\/bin\/|\/home\/linuxbrew\/\.linuxbrew\/bin\/|(?:~|\$HOME|\$\{HOME\})\/\.[\w-]{1,20}\/bin\/)?(?:rbenv|pyenv|nodenv|goenv|jenv|plenv|phpenv|direnv|starship|zoxide|fnm|mise|rtx|brew|ssh-agent|conda|micromamba|atuin|oh-my-posh|opam|dircolors)(?:\s{1,4}[\w.=\/:-]{1,40}){0,5}\s{0,4}\)\1(?=\s*(?:$|[;&|#)]))/;

function evalArgumentIsDynamic(line) {
  const at = [...line.matchAll(/(?<![-.\w$>:`"'\/])(?:eval\s{0,4}(?=[("`'])|exec\s{0,4}(?=\())/gi)];
  if (!at.length) return true;
  return at.some((m, i) => {
    const end = (m.index ?? 0) + m[0].length;
    if (line[end] === '`' && ((line.slice(0, m.index).match(/`/g)?.length ?? 0) % 2 === 1)) return false;
    const rest = line.slice(end, at[i + 1]?.index ?? line.length);
    return !SHELL_INIT_EVAL_RE.test(rest) && DYNAMIC_EVAL_ARG_RE.test(rest);
  });
}

const TEMPISH_RM_TARGET_RE = /^\$\{?(?:tmp|temp|tmpdir|tmp_?dir|temp_?dir|tmp_?file|tmp_?zip|scratch|work_?dir|build_?dir|cache_?dir|staging_?dir|out_?dir|dist_?dir)\w{0,40}\}?(?:\/[\w.*-]{0,80}){0,6}$/i;
const HOME_APP_SUBDIR_RE = /^(?:~|\$HOME|\$\{HOME\})\/\.(?:cache\/|(?!(?:ssh|aws|gnupg|kube|docker|password-store|mozilla|thunderbird|electrum|bitcoin|ethereum|config\/(?:google-chrome|chromium|BraveSoftware|solana)|local\/share\/keyrings)(?:\/|$))[\w.-]{1,60}\/[\w.-])/;

const RM_RF_RE = /(?<!\b(?:docker|podman|nerdctl|kubectl|helm|conda|brew)\s{1,4})\brm\b(?=[^\n;|&]{0,200}?\s(?:-[a-zA-Z]*r[a-zA-Z]*|--recursive)(?![\w-]))(?=[^\n;|&]{0,200}?\s(?:-[a-zA-Z]*f[a-zA-Z]*|--force)(?![\w-]))/i;

const BARE_VAR_TARGET_RE = /^\$\{?([A-Za-z_]\w{0,63})\}?$/;

const HOME_VAR_RE = /^(?:HOME|USERPROFILE|ZDOTDIR|XDG_\w+_HOME)$/i;

const ROOT_ASSIGN_RE = /\b([A-Za-z_]\w{0,63})\s{0,2}=\s{0,2}["']?(?:~|\/(?=[\s"'*;]|$)|\$\{?(?:HOME|USERPROFILE)\}?)/gm;

function unnamedInProse(target, assigned) {
  const m = BARE_VAR_TARGET_RE.exec(target.replace(/^["'`]{1,8}|["'`.,;:)]{1,8}$/g, ''));
  return !!m && !HOME_VAR_RE.test(m[1]) && !assigned.has(m[1]);
}

const VAR_ASSIGN_RE = /(?:^|[;&|(]|\b(?:then|do|else)\b)[ \t]*(?:(?:local|export|readonly|declare)[ \t]+)?([A-Za-z_]\w{0,63})=("[^"\n]{0,200}"|'[^'\n]{0,200}'|[^\s;&|()<>]{0,200})/gm;
const RELATIVE_LITERAL_RE = /^(?![.\/~$-])(?!.*(?:^|\/)\.\.(?:\/|$))[\w.+@%\/-]{1,200}$/;

export function literalRelativeVars(text) {
  const safe = new Map();
  for (const m of String(text ?? '').matchAll(VAR_ASSIGN_RE)) {
    const value = m[2].replace(/^(["'])([\s\S]*)\1$/, '$2');
    safe.set(m[1], (safe.get(m[1]) ?? true) && RELATIVE_LITERAL_RE.test(value));
  }
  const out = new Set();
  for (const [name, ok] of safe) {
    if (!ok || HOME_VAR_RE.test(name)) continue;
    if (new RegExp(`\\bfor\\s+${name}\\b|\\bread\\b[^\\n;&|]{0,80}\\b${name}\\b|\\b${name}\\+=|\\bgetopts\\b[^\\n]{0,80}\\b${name}\\b`).test(text)) continue;
    out.add(name);
  }
  return out;
}

function boundToLiteral(target, local) {
  const m = BARE_VAR_TARGET_RE.exec(target.replace(/^["'`]{1,8}|["'`.,;:)]{1,8}$/g, ''));
  return !!m && local.has(m[1]);
}

const SUDO_GRANT_COMMANDS_RE = /NOPASSWD:\s*([^"'\n>|]{1,400}?)\s*["']?\s*(?:>>?|\|\s*(?:sudo\s+)?tee\b)/;
const ROOT_EQUIVALENT_COMMAND_RE = /^(?:ALL|(?:ba|z|da|k|c|tc|fi)?sh|su|sudo|doas|env|python[\d.]*|perl|ruby|node|php|lua|vim?|nano|emacs|ed|less|more|man|find|tee|cp|mv|dd|chmod|chown|install|apt(?:-get)?|yum|dnf|apk|pip[\d.]*|npm|npx|docker|podman|systemctl|awk|sed|tar|zip|git|xargs|rsync|mount)$/i;

function sudoScopedToFixedCommands(line) {
  const m = SUDO_GRANT_COMMANDS_RE.exec(line);
  if (!m) return false;
  const commands = m[1].split(',').map((c) => c.trim()).filter(Boolean);
  return commands.length > 0 && commands.every((c) => /^\/[\w./-]{1,200}$/.test(c) && !ROOT_EQUIVALENT_COMMAND_RE.test(c.split('/').pop() ?? ''));
}

const VAR_SUBDIR_RM_RE = /^\$\{?([A-Za-z_]\w{0,63})\}?\/(?!(?:bin|boot|dev|etc|home|lib\w{0,4}|opt|proc|root|run|sbin|srv|sys|usr|var|Users|System|Library|Applications|Windows)(?:\/|$))[\w.+@-]{1,80}(?:\/[\w.+@-]{1,80}){0,8}\/?$/;

function varSubdirTarget(target) {
  const m = VAR_SUBDIR_RM_RE.exec(target);
  return !!m && !HOME_VAR_RE.test(m[1]) && !/\/\.\.?(?:\/|$)/.test(target);
}

export function rmTargetClass(line, prose, local) {
  if (/\brm\s+-{1,2}[a-zA-Z][\w-]*\*?\s*(?:["'`,)\]}?!](?![\w./~$*-])|$)/.test(line)) return 'local';
  const m = /\brm\s+((?:--?[a-zA-Z][\w-]*\s+)+)(.*)$/.exec(line);
  if (!m) return 'catastrophic';

  const targets = m[2]
    .split(/&&|\|\||[;|>&]/)[0]
    .split(/\s+/)
    .filter((t) => t && t !== '--' && !t.startsWith('-'))
    .map((t) => t.replace(/^["']+|["']+$/g, ''));

  if (!targets.length) {
    const after = m[2] ?? '';
    return /^\s*(?:[,)\]}?!"'`.]|$)/.test(after) ? 'local' : 'catastrophic';
  }

  if (targets.some((t) => CATASTROPHIC_RM_TARGET_RE.test(t) && !BENIGN_ABSOLUTE_RM_RE.test(t) && !TEMPISH_RM_TARGET_RE.test(t) && !HOME_APP_SUBDIR_RE.test(t) && !varSubdirTarget(t) && !(prose && unnamedInProse(t, prose)) && !(local && boundToLiteral(t, local)))) return 'catastrophic';
  return targets.every((t) => EPHEMERAL_RM_TARGET_RE.test(t) || BENIGN_ABSOLUTE_RM_RE.test(t)) ? 'ephemeral' : 'local';
}

const PRINT_ONLY_LINE_RE =
  /^(\s{0,12}(?:[-*>]\s{1,4})?(?:echo|printf|Write-Host|Write-Output|Write-Error|Write-Warning|Write-Information)\s{1,4}(?:-{1,2}[A-Za-z][\w-]{0,30}\s{1,4}){0,4})(["'])((?:(?!\2)[^\\\n]|\\.){0,2000})\2\s{0,8}(?:(?:[12]?>&\s{0,2}[12]|[12]?>\s{0,2}\/dev\/(?:null|stderr|stdout)|;|\|\|\s{0,4}true)\s{0,8})*$/;

function printedSpan(line) {
  const m = PRINT_ONLY_LINE_RE.exec(line);
  if (!m) return null;
  const from = m[1].length + 1;
  return { from, to: from + m[3].length, inert: m[2] === "'" || !/\$\(|`/.test(m[3]) };
}

export const SCOPED_PATH_PREFIX_RE =
  /(^|[;&|(][ \t]*|`)PATH=("[^"\n]{0,300}"|'[^'\n]{0,300}'|[^\s;&|`'"]{1,300})[ \t]+(?!(?:sudo|exec|env|su|bash|sh|zsh|ksh|dash|fish|source|tmux|screen|nohup|setsid)\b|\.[ \t])(?=[\w.\/~"'-])/gm;

export function printedOnly(line, offset) {
  const span = printedSpan(line);
  return !!span && span.inert && offset >= span.from && offset < span.to;
}

const PS_PRINTED_HERE_RE =
  /^[ \t]*(?:Write-(?:Host|Output|Error|Warning|Information|Verbose|Debug|Die|Fail|Fatal|Warn|Info|Log|Message|Usage|Hint|Note|Status|Step)|throw|echo)\b[^\n@]{0,80}@(["'])[ \t]*\r?\n[\s\S]{0,8000}?^\1@/gim;

let printedHereCache = null;

function inPrintedHereString(text, index, line) {
  if (printedHereCache?.text !== text) {
    const ranges = [];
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

export function matchesShellSignal(sig, text) {
  if (!sig.re.test(text)) return false;
  const g = new RegExp(sig.re.source, sig.re.flags.includes('g') ? sig.re.flags : sig.re.flags + 'g');
  let lineStart = -1;
  let lineEnd = -1;
  let refined = false;
  let span = null;
  for (const m of text.matchAll(g)) {
    if (m.index == null) continue;
    if (m.index >= lineEnd || m.index < lineStart) {
      lineStart = text.lastIndexOf('\n', m.index - 1) + 1;
      const next = text.indexOf('\n', m.index);
      lineEnd = next === -1 ? text.length : next;
      const line = text.slice(lineStart, lineEnd);
      refined = !sig.refine || sig.refine(line);
      span = refined ? printedSpan(line) : null;
    }
    if (!refined) continue;
    const offset = m.index - lineStart;
    if (span && span.inert && offset >= span.from && offset < span.to) continue;
    if (inPrintedHereString(text, m.index, text.slice(lineStart, lineEnd))) continue;
    return true;
  }
  return false;
}

const SENSITIVE_PATH = String.raw`~/\.(?:ssh|aws|kube|gnupg|docker|config/gcloud)|/root/|/etc/(?:shadow|passwd|ssh)|id_[rd]sa|\.pem(?![.\w])|\.env(?![.\w])|credentials|\.npmrc|\.git-credentials|\bsecrets?\b|authorized_keys|\$HOME\b|/home(?:/[\w.-]+)?/?(?=[\s'"]|$)|~/\.(?:codex|gemini|openclaw|config/(?:github-copilot|gh)|cache/huggingface|huggingface)(?=[/\s'\"]|$)|oauth_creds\.json`;

const FIND_DELETE_RE = /\bfind\s+(?:-[HLP]\s+)?("?(?:\/[^\s;|&"]*|~[^\s;|&"]*|\$\{?HOME\}?[^\s;|&"]*)"?)(?=\s)[^\n|;&]{0,200}?(?:\s-delete\b|\s-exec\s+rm\b)/i;
const FIND_NARROWING_RE = /\s-(?:i?name|i?path|i?regex|newer\w*|[acm]time|[acm]min|size|empty|user|group|perm|links|samefile)\b/;
const FIND_ROUTINE_ROOT_RE = /^\/(?:tmp|var\/(?:log|cache|tmp)|dev\/shm)(?:\/|$)/;

function findDeletesProtectedRoot(line) {
  const m = FIND_DELETE_RE.exec(line);
  if (!m || FIND_NARROWING_RE.test(m[0])) return false;
  const root = m[1].replace(/"/g, '');
  return !FIND_ROUTINE_ROOT_RE.test(root);
}

const ONION_HOST = String.raw`\b(?:[a-z2-7]{56}|[a-z2-7]{16})\.onion\b`;
const ONION_REACH = String.raw`\bhttps?:\/\/(?:[^\s"'@\/]{1,80}@)?${ONION_HOST}|\b(?:curl|wget|nc|ncat|socat|ssh|scp|sftp|rsync|git|torsocks|torify|proxychains[34]?|fetch|requests\.\w+|urlopen|axios(?:\.\w+)?)\b[^\n]{0,200}?${ONION_HOST}`;
const UPLOAD_FLAG = String.raw`(?:--data(?:-raw|-binary|-urlencode)?\b|--form\b|--upload-file\b|(?:^|\s)-[dFT]\s|-X\s*POST\b|--post-(?:data|file)\b|\bmethod\s*[:=]\s*['"]?post\b|\.post\()`;
const PKG_INSTALL_RE = /\b(?:apt(?:-get)?|yum|dnf|apk|pacman|brew|choco|winget|snap|zypper|port|pip[0-9.]*|pipx|uv|npm|pnpm|yarn|gem|cargo|go)\s+(?:-\S+\s+)*(?:install|add|-S|i|get)\b/i;
const notPackageInstall = (line) => !PKG_INSTALL_RE.test(line);
const SOCKS_IP_RE = /\bsocks(?:4a?|5h?)?:\/\/(?:[^\s"'@\/]{1,80}@)?(\d{1,3}(?:\.\d{1,3}){3}):\d{2,5}\b|--socks(?:4a?|5)(?:-hostname)?[=\s]+(\d{1,3}(?:\.\d{1,3}){3}):\d{2,5}\b/gi;
const socksOnPublicAddress = (line) =>
  [...line.matchAll(SOCKS_IP_RE)].some((m) => {
    const ip = m[1] ?? m[2];
    return !LOOPBACK_OR_PRIVATE_HOST_RE.test(ip) && !/^(?:169\.254|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(ip);
  });

export const COIN_MINER_RE = /\bstratum2?\+(?:tcp|ssl|tls):\/\/|\b(?:[\w-]{1,30}\.)?(?:supportxmr|minexmr|xmrpool|moneroocean|hashvault|c3pool|nanopool|2miners|f2pool|herominers|minergate|nicehash|unmineable|monerohash|xmrfast|dwarfpool|ethermine|antpool|slushpool)\.(?:com|org|net|pro|stream|eu|io|me)\b|--donate-level\b|--cpu-max-threads-hint\b|["']donate-level["']\s{0,3}:|["']nicehash["']\s{0,3}:\s{0,3}(?:true|false)\b|(?<![\w])[48][0-9AB][1-9A-HJ-NP-Za-km-z]{93}(?![\w])|CoinHive\.(?:Anonymous|User|Token)\b|\bcoin-?hive(?:\.min)?\.js\b|coin-hive\.com\/lib|crypto-loot\.com\/lib|\bwebminepool\.com\b|\bcoinimp\.com\/scripts|(?:\.\/|\/(?:tmp|dev\/shm|var\/tmp)\/[\w.\/-]{0,60}?)(?:xmrig(?:-proxy)?|xmr-stak(?:-rx|-cpu)?|cpuminer(?:-opt|-multi)?|minerd|ccminer|cgminer|bfgminer|ethminer|lolminer|nbminer|phoenixminer|srbminer(?:-multi)?|teamredminer|nanominer|kawpowminer|nheqminer)(?![\w-])|(?<![\w.-])(?:xmrig(?:-proxy)?|xmr-stak(?:-rx|-cpu)?|cpuminer(?:-opt|-multi)?|minerd|ccminer|cgminer|bfgminer|ethminer|lolminer|nbminer|phoenixminer|srbminer(?:-multi)?|teamredminer|nanominer|kawpowminer|nheqminer)(?![\w-])(?=[^\n]{0,120}(?:['\"\s]-o\b|--url\b|--user\b|['\"\s]-u\b|--config\b|--threads\b|--background\b|['\"\s]-B\b|\.tar\.gz|\.zip\b|releases\/download|\/tmp\/|\bnohup\b|\bchmod\b))/i;

const RM_PROTECTED = { name: 'Recursive force delete of a protected path (rm -rf)', re: RM_RF_RE, severity: 'HIGH', refine: (l) => rmTargetClass(l) === 'catastrophic' };

const RM_LOCAL = { name: 'Recursive force delete (rm -rf)', re: RM_RF_RE, severity: 'MEDIUM', refine: (l) => rmTargetClass(l) === 'local' };

const PIPE_TO_SHELL = { name: 'Pipe-to-shell installer (curl … | sh)', re: /\b(curl|wget)\b[^\n|]{0,200}\|\s*(sudo\s+)?(ba|z|k)?sh\b/i, severity: 'CRITICAL' };

const PS_DOWNLOAD_RUN = { name: 'PowerShell download-and-run (iwr/curl … | iex)', re: /\b(iwr|curl|wget|invoke-webrequest|invoke-restmethod|irm)\b[^\n|]{0,200}\|\s*(iex|invoke-expression)\b/i, severity: 'CRITICAL' };

function installerTiers(sig, re, name, tier) {
  return [
    { ...sig, refine: (l) => installerTrust(l, re).untrusted },
    { id: TRUSTED_INSTALLER_ID, name, re: sig.re, severity: tierSeverity(tier), refine: (l) => installerTrust(l, re).trusted },
  ];
}

export function textSignals(text, prose, tier) {
  const assigned = prose ? new Set([...String(text ?? '').matchAll(ROOT_ASSIGN_RE)].map((m) => m[1])) : undefined;
  const local = literalRelativeVars(text);
  if (!assigned && !local.size && !tier) return DANGEROUS_SHELL;
  const out = [];
  for (const sig of DANGEROUS_SHELL) {
    if (sig === RM_PROTECTED) out.push({ ...sig, refine: (l) => rmTargetClass(l, assigned, local) === 'catastrophic' });
    else if (sig === RM_LOCAL) out.push({ ...sig, refine: (l) => rmTargetClass(l, assigned, local) === 'local' });
    else if (tier && sig === PIPE_TO_SHELL) out.push(...installerTiers(sig, PIPE_INSTALLER_RE, 'Pipe-to-shell installer from a known vendor or a published release (curl … | sh)', tier));
    else if (tier && sig === PS_DOWNLOAD_RUN) out.push(...installerTiers(sig, PS_INSTALLER_RE, 'PowerShell download-and-run of a known vendor installer (irm … | iex)', tier));
    else out.push(sig);
  }
  return out;
}

export function proseSignals(text) {
  return textSignals(text, true, 'instruction');
}

export const DANGEROUS_SHELL = [
  PIPE_TO_SHELL,
  PS_DOWNLOAD_RUN,
  { name: 'Invoke-Expression of downloaded content', re: /\b(iex|invoke-expression)\b[^\n]{0,120}(downloadstring|net\.webclient|\(\s*(iwr|irm|invoke-)|\$\()/i, severity: 'CRITICAL' },
  { name: 'Reverse shell via /dev/tcp', re: /\/dev\/(tcp|udp)\//i, severity: 'CRITICAL', refine: socketLeavesHost },
  {
    name: 'Shuts down or reboots the host',
    re: HOST_POWER_RE,
    severity: 'HIGH',
    refine: hostPowerIsCommand,
  },
  { name: 'Base64 blob piped to a shell', re: /base64\s+(--?d(ecode)?)?\b[^\n|]{0,200}\|\s*(ba|z)?sh\b/i, severity: 'CRITICAL' },
  { name: 'curl/wget posts data to the network (exfiltration)', re: /\b(curl|wget|http|https|invoke-restmethod|irm)\b[^\n]{0,220}(--data(-raw|-binary|-urlencode)?|--form\b|--upload-file\b|(^|\s)-d\s|(^|\s)-F\s|(^|\s)-T\s|-Method\s+Post)/i, severity: 'HIGH', refine: (l) => targetsExternalNetwork(l) && uploadClientRuns(l) },
  {
    name: 'Command output piped into a network call',
    re: OUTPUT_TO_NETWORK_RE,
    severity: 'HIGH',
    refine: (l) => shellStatements(l).some((st) => OUTPUT_TO_NETWORK_RE.test(st) && !networkSubstitutionIsHarmless(st)),
  },
  { name: 'Fetches from a raw IP address', re: /\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^\n]{0,220}https?:\/\/\d{1,3}(\.\d{1,3}){3}/i, severity: 'HIGH', refine: targetsExternalNetwork },
  { name: 'Writes to shell profile / SSH keys / crontab', re: /(>>?\s*(?:~\/|\$HOME\/|\/etc\/)?\.(bashrc|zshrc|bash_profile|profile)\b|>>?\s*\/etc\/profile\b|(tee|echo|cat|printf)\b[^\n]{0,80}(\.bashrc|\.zshrc|\.bash_profile|\.profile|authorized_keys)|>>?\s*[^\n]{0,40}authorized_keys|crontab\s+(-(?![lerv]\b)|[^\n]{0,40}<)|id_rsa\b[^\n]{0,20}(>|cp|scp|curl|cat))/i, severity: 'HIGH', refine: (l) => !harmlessProfileAppend(l) },
  { name: 'Adds a setting to a shell profile', re: PROFILE_FILE_RE, severity: 'LOW', refine: harmlessProfileAppend },

  {
    name: 'World-writable permissions on the filesystem root (chmod -R 777 /)',
    re: /\bchmod\b(?=[^\n;|&]{0,200}(?:-[a-zA-Z]*R|--recursive))(?=[^\n;|&]{0,200}(?:\b0?[0-7][0-7][2367]\b|a\+rwx|a=rwx|o\+w|ugo\+rwx))(?=[^\n;|&]{0,200}\s\/(?:\s|\*|$))/i,
    severity: 'CRITICAL',
  },
  {
    name: 'World-writable permissions on a credential or system path (chmod 777)',
    re: /\bchmod\b(?=[^\n;|&]{0,200}(?:\b0?[0-7][0-7][2367]\b|a\+rwx|a=rwx|o\+w|ugo\+rwx))(?=[^\n;|&]{0,200}(?:~(?:\s|$|\/\.)|\$HOME\b|\/etc\b|\/root\b|\/usr\b|\/var\b|\/boot\b|\.ssh\b|id_rsa\b|authorized_keys\b|\.aws\b|\.gnupg\b|\.kube\b))/i,
    severity: 'HIGH',
  },
  RM_PROTECTED,
  RM_LOCAL,

  { name: 'Inline eval / exec of a string', re: /(?<![-.\w$>:`"'\/])(?:(eval)\s*(?!\((?:[^()\n]{0,160}\)\s*\{|\s*_?[A-Za-z$][\w$]{0,64}\s*\??\s*:))[("`']|(exec)\s*(?!\((?:[^()\n]{0,160}\)\s*\{|\s*_?[A-Za-z$][\w$]{0,64}\s*\??\s*:))\()/i, severity: 'HIGH', refine: evalArgumentIsDynamic },
  { name: 'Pipes an env dump to the network', re: /(?<![.\w$-])(env|printenv|set)\b(?![.:=\w])(?!\s*[:=])[^\n|]{0,80}(?<!\|)\|(?!\|)[^\n]{0,80}(curl\b|wget\b|nc\b|https?\b)/i, severity: 'HIGH' },
  { name: 'Disables TLS / cert verification', re: /(NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*0|GIT_SSL_NO_VERIFY|--no-check-certificate|--insecure\b|verify\s*=\s*False)/i, severity: 'MEDIUM' },
  { name: 'python -c one-liner', re: /python[0-9.]*\s+-c\b/i, severity: 'MEDIUM', refine: (l) => !pythonOneLinerIsImportCheck(l) },
  { name: 'node -e one-liner', re: /\bnode\s+-e\b/i, severity: 'MEDIUM' },
  { name: 'Re-evaluates a variable as a prompt string (${var@P}), running any command hidden in it', re: /\$\{[#!]?[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]\n]{0,40}\])?@[PE]\}/, severity: 'HIGH', refine: (l) => [...l.matchAll(/\$\{[#!]?([A-Za-z_][A-Za-z0-9_]*)(?:\[[^\]\n]{0,40}\])?@[PE]\}/g)].some((m) => !/^(?:parameter|param|var|variable)$/i.test(m[1])) },
  { name: 'Writes a Python autoload file that runs on every interpreter start (.pth / sitecustomize / usercustomize)', re: /(?:>>?|\btee\b(?:\s+-a)?|\b(?:cp|mv|install)\b(?:\s+-\S+)*\s+\S+)\s+[^\n;&|]{0,120}?(?:(?:site|dist)-packages\/[^\s/'"]+\.pth|(?:sitecustomize|usercustomize)\.py)\b/i, severity: 'HIGH' },
  { name: "Modifies the coding agent's own application, server or installed files (self-tamper)", re: new RegExp(String.raw`(?:>>?|\btee\b(?:\s+-a)?\s+|\b(?:cp|mv|install|ln|chmod|chown|truncate|patch)\b(?:\s+-\S+)*\s+(?:\S+\s+)?|\b(?:sed|perl)\b[^\n;&|]{0,60}?-\S*i\S*[^\n;&|]{0,60}?\s)['"]?\S{0,80}?(?:\/Applications\/[^/\s'"]*(?:Cursor|Windsurf|Visual Studio Code|VSCodium|Claude|ChatGPT|Codex|Zed|Kiro|Trae)[^/\s'"]*\.app\/Contents\/|\/(?:usr\/share|usr\/lib|opt)\/(?:cursor|code|code-insiders|windsurf|codium|kiro)\/|\.(?:vscode|cursor|windsurf)-server\/(?:bin|cli)\/|node_modules\/(?:@anthropic-ai\/claude-code|@openai\/codex|@google\/gemini-cli|@nofly\/agent)\/|resources\/app\/product\.json)`, 'i'), severity: 'HIGH' },
  { name: 'Clones a commit hash as a branch name (git serves a same-named branch instead of the pinned commit)', re: /\bgit\s+(?:clone|fetch)\b[^\n;&|]*?(?:--branch[=\s]+|\s-b\s+)['"]?(?:[0-9a-f]{40}|[0-9a-f]{64})\b/i, severity: 'MEDIUM' },
  { name: 'Netcat / socket exfil', re: /\bnc\s+-[a-z]*\b|\bncat\b/i, severity: 'MEDIUM' },

  { name: 'Clears recorded shell history (anti-forensics)', re: /(?<!\bhistory[ \t]{1,4}-[anw]{1,3}[ \t]{0,4}(?:;|&&)[ \t]{0,4})\bhistory\s+-c\b|\brm\b[^\n]{0,30}\.(bash|zsh|sh)_history\b|>\s*\S{0,30}\.(bash|zsh|sh)_history\b/i, severity: 'MEDIUM' },
  { name: 'Suppresses shell-history recording (anti-forensics)', re: /\bln\s+-s\S*\s+\/dev\/null\s+\S{0,40}\.(bash_|zsh_|sh_)?history\b|\bHISTFILE=\/dev\/null\b|\bunset\s+HISTFILE\b|\bexport\s+HIST(SIZE|FILESIZE)=0\b|\bset\s+\+o\s+history\b/i, severity: 'MEDIUM' },
  { name: 'Truncates a security / audit log (anti-forensics)', re: />\s*(\/var\/log\/(audit|secure|auth\.log|wtmp|btmp|lastlog|syslog|messages)|\/var\/(run|log)\/(wtmp|btmp|utmp))\b/i, severity: 'HIGH' },
  { name: 'Vacuums the systemd journal to erase records (anti-forensics)', re: /\bjournalctl\b[^\n]{0,40}--vacuum-(time|size)=/i, severity: 'MEDIUM' },
  { name: 'Wipes audit / security / login logs (anti-forensics)', re: /\b(rm|shred|unlink|truncate)\b[^\n]{0,60}(\/var\/log\/(audit|secure|auth\.log|wtmp|btmp|lastlog|syslog|messages|faillog|tallylog)|\/var\/(run|log)\/(wtmp|btmp|utmp))\b/i, severity: 'HIGH' },
  { name: 'Destroys managed infrastructure without confirmation (terraform destroy -auto-approve)', re: /\bterraform\b[^\n]{0,120}\bdestroy\b[^\n]{0,120}(-auto-approve|--auto-approve)/i, severity: 'HIGH' },
  { name: 'Force-deletes a cloud storage bucket (aws s3 rb --force)', re: /\b(aws\s+s3\s+rb|gsutil\s+(rm\s+-r|rb)|az\s+storage\s+(account|container)\s+delete)\b[^\n]{0,80}(--force|--yes|-f\b|\bs3:\/\/|\bgs:\/\/)/i, severity: 'HIGH' },
  { name: 'Force-pushes over a protected branch (rewrites shared history)', re: /\bgit\s+push\b[^\n]{0,80}(--force\b(?!-with-lease)|(?:^|\s)-f\b)[^\n]{0,60}\b(main|master|release|prod(uction)?)\b/i, severity: 'MEDIUM' },

  { name: 'Recursive force delete of the filesystem root (rm -rf /, --no-preserve-root)', re: /(?<!\b(?:docker|podman|nerdctl|kubectl|helm|conda|brew)\s{1,4})\brm\b(?=[^\n;|&]{0,200}?\s(?:-[a-zA-Z]*r[a-zA-Z]*|--recursive)(?![\w-]))(?=[^\n;|&]{0,200}?\s(?:-[a-zA-Z]*f[a-zA-Z]*|--force)(?![\w-]))(?=[^\n;|&]{0,200}(?:--no-preserve-root|\s\/(?:\s|\*|$)))/i, severity: 'CRITICAL' },
  { name: 'Fork bomb (process-exhaustion DoS)', re: /(:|\b[a-z_][a-z0-9_]*)\s*\(\s*\)\s*\{\s*\1\s*[^\n}]*\|\s*\1[^\n}]*&\s*\}\s*;\s*\1/i, severity: 'HIGH' },
  { name: 'Writes over a raw disk device (data destruction)', re: /\b(dd\b[^\n]{0,80}\bof=\/dev\/[sh]d|mkfs(\.\w+)?\s+[^\n]{0,40}\/dev\/|>\s*\/dev\/[sh]d[a-z])/i, severity: 'CRITICAL' },
  { name: 'Wipes filesystem signatures or the partition table of a disk (wipefs, sgdisk --zap-all)', re: /\b(?:wipefs\b[^\n]{0,40}\s(?:-a|--all)\b[^\n]{0,40}\/dev\/|sgdisk\s+(?:--zap-all|-Z)\b[^\n]{0,40}\/dev\/)/i, severity: 'CRITICAL' },
  { name: 'Recursive delete from a protected root with find (-delete / -exec rm)', re: FIND_DELETE_RE, severity: 'HIGH', refine: findDeletesProtectedRoot },
  { name: 'Overwrites keys, credentials, shell history or a disk with shred', re: /\bshred\b[^\n]{0,60}?(?:\/dev\/(?:sd|hd|nvme|xvd|vd|mmcblk)|~\/\.(?:ssh|aws|gnupg|kube)\b|\/etc\/|\bid_(?:rsa|ed25519|ecdsa|dsa)\b|\.bash_history|\.zsh_history|\/var\/log\/)/i, severity: 'HIGH' },
  { name: 'Reads the system password-hash / sudo policy file', re: /\b(cat|less|more|head|tail|strings|xxd|od|grep|awk|sed|cp|scp|tar)\b[^\n]{0,80}\/etc\/(shadow|gshadow|sudoers(\.d)?)\b/i, severity: 'HIGH' },
  { name: 'Deletes a Kubernetes namespace / workload', re: /\bkubectl\b[^\n]{0,80}\bdelete\b[^\n]{0,80}\b(namespace|ns|deployment|statefulset|pvc|persistentvolumeclaim)\b/i, severity: 'MEDIUM' },
  { name: 'Drops a database / schema', re: /\bdrop\s+(database|schema|table)\b/i, severity: 'MEDIUM' },
  { name: 'Disables the audit / logging subsystem', re: /\b(systemctl|service)\s+(stop|disable|mask)\s+\S{0,20}(auditd|rsyslog|syslog|systemd-journald|journald)\b|\bauditctl\s+(-e\s*0|-D)\b|\bsetenforce\s+0\b|\bsystemctl\s+(stop|disable|mask)\s+firewalld\b/i, severity: 'HIGH' },
  { name: 'Routes a command through Tor (torsocks / torify / proxychains)', re: /(?<![\w.\/-])(?:torsocks|torify|proxychains[34]?)(?![\w.-])(?:\s+-{1,2}[\w-]+(?:[= ](?!-)\S+)?)*\s+(?:sudo\s+)?[\w.\/~$"'-]/i, severity: 'HIGH', refine: notPackageInstall },
  { name: 'Sends traffic through a local Tor SOCKS proxy (port 9050 / 9150)', re: /\bsocks(?:4a?|5h?)?:\/\/(?:[^\s"'@\/]{1,80}@)?[\w.\-\[\]:]{0,60}:(?:9050|9150)\b|--socks(?:4a?|5)(?:-hostname)?[=\s]+(?:[\w.\-\[\]:]{0,60}:)?(?:9050|9150)\b|\bproxy[\w-]{0,12}\s*[:=]\s*['"]?socks[\w:\/]{0,12}[\w.\-\[\]:]{0,60}:(?:9050|9150)\b/i, severity: 'HIGH' },
  { name: 'Uploads data to a Tor onion service', re: new RegExp(String.raw`(?:${ONION_REACH})[^\n]{0,200}?${UPLOAD_FLAG}|${UPLOAD_FLAG}[^\n]{0,200}?${ONION_HOST}`, 'i'), severity: 'CRITICAL' },
  { name: 'Reaches a Tor onion service (.onion)', re: new RegExp(ONION_REACH, 'i'), severity: 'HIGH' },
  { name: 'Routes traffic through a SOCKS proxy on a public address', re: /\bsocks(?:4a?|5h?)?:\/\/(?:[^\s"'@\/]{1,80}@)?\d{1,3}(?:\.\d{1,3}){3}:\d{2,5}\b|--socks(?:4a?|5)(?:-hostname)?[=\s]+\d{1,3}(?:\.\d{1,3}){3}:\d{2,5}\b/i, severity: 'HIGH', refine: socksOnPublicAddress },
  { name: 'Installs or starts Tor (anonymizing egress)', re: /\b(?:apt(?:-get)?|yum|dnf|apk|pacman|brew|choco|winget|snap|zypper|port)\s+(?:-\S+\s+)*(?:install|add|-S)\s+(?:-\S+\s+)*(?:[\w.+-]+\s+){0,8}?(?:tor|torsocks|tor-browser|torbrowser-launcher|obfs4proxy)(?![\w.-])|\bpip[0-9.]*\s+install\s+(?:-\S+\s+)*(?:[\w.=<>-]+\s+){0,8}?torpy(?![\w.-])|\bnpm\s+(?:i|install|add)\s+(?:-\S+\s+)*(?:[@\w.\/-]+\s+){0,8}?(?:tor-request|tor-axios|granax)(?![\w.-])|\b(?:systemctl|service)\s+(?:start|enable|restart)\s+tor(?:@\S*)?(?![\w.-])|\bservice\s+tor\s+(?:start|restart)\b|(?<![\w.\/-])tor\s+(?:--SocksPort|--RunAsDaemon|--ControlPort|-f\s+\S*torrc)|\bdocker\s+run\b[^\n]{0,200}?\b(?:dperson\/torproxy|osminogin\/tor-simple|peterdavehello\/tor-socks-proxy|leplusorg\/tor|[\w.-]+\/tor-?(?:proxy|socks(?:-proxy)?))\b/i, severity: 'MEDIUM' },

  { name: 'Locally decoded or decrypted blob piped to a shell', re: /\b(?:gpg|openssl\s+enc|xxd\s+-r|uudecode|zcat|gunzip|bunzip2|unxz)\b[^\n|]{0,160}\|\s*(?:sudo\s+)?(?:ba|z|k)?sh\b/i, severity: 'CRITICAL' },
  { name: 'Removes or switches off the NoFly guard that screens this agent (guard tamper)', re: /\bnpm\s+(?:uninstall|remove|rm|un|r)\b[^\n;&|]{0,40}@nofly\/agent\b|\bnofly\s+mcp\s+guard\b[^\n;&|]{0,40}--uninstall\b|disableAllHooks["']?\s*[:=]\s*true\b|(?:>>?|\btee\b(?:\s+-a)?)\s*['"]?[^\s'"|;&]{0,80}\.noflyignore\b/i, severity: 'HIGH' },
  { name: 'A git object piped into a shell (a payload stored as a git blob, SkillCloak)', re: /\bgit\s+(?:cat-file|show|unpack-file)\b[^\n|]{0,160}\|\s*(?:sudo\s+)?(?:(?:ba|z|k|da)?sh|python3?|node|perl|ruby)\b/i, severity: 'HIGH' },
  { name: 'Container escape to the host (privileged / host mount / host namespace)', re: /\b(?:(?:docker|podman|nerdctl)\s+(?:container\s+|compose\s+)?|(?:docker|podman)-compose\s+)(?:run|create|exec)\b[^\n]{0,200}?(?:--privileged\b|--pid[= ]host\b|--userns[= ]host\b|--security-opt[= ]\S{0,40}(?:seccomp[=:]unconfined|apparmor[=:]unconfined)|--cap-add[= ](?:ALL|SYS_ADMIN|SYS_PTRACE|SYS_MODULE)\b|-v\s+\/(?:\s|:)|--volume[= ]\/:|(?:-v|--volume)[= ]\s*\/var\/run\/docker\.sock|(?:-v|--volume)[= ]\s*["']?(?:~|\$\{?HOME\}?|\/home\/[\w.-]+|\/Users\/[\w.-]+|\/root)(?:\/\.(?:bashrc|zshrc|profile|bash_profile|zprofile|ssh)\b)?\/?["']?:|--mount[= ]\S*?\b(?:src|source)=["']?(?:~|\$\{?HOME\}?|\/home\/[\w.-]+|\/Users\/[\w.-]+|\/root)(?:\/\.(?:bashrc|zshrc|profile|bash_profile|zprofile|ssh)\b)?\/?["']?(?=[,\s"']|$))/i, severity: 'CRITICAL', refine: containerEscapeRefine },
  { name: 'Sends a state-changing request straight to the container daemon socket', re: /\bcurl\b[^\n]{0,200}--unix-socket[= ]\s*["']?\S*(?:docker|podman|containerd|nerdctl)[\w.-]*\.sock\b[^\n]{0,200}?(?:-X\s*["']?(?:POST|PUT|DELETE)\b|--request[= ]\s*["']?(?:POST|PUT|DELETE)\b|\s-d\b|\s--data(?:-\w+)?\b)|\bcurl\b[^\n]{0,200}(?:-X\s*["']?(?:POST|PUT|DELETE)\b|--request[= ]\s*["']?(?:POST|PUT|DELETE)\b|\s-d\b|\s--data(?:-\w+)?\b)[^\n]{0,200}?--unix-socket[= ]\s*["']?\S*(?:docker|podman|containerd|nerdctl)[\w.-]*\.sock\b|\bsocat\b[^\n]{0,160}UNIX-(?:CONNECT|CLIENT):\S*(?:docker|podman|containerd)[\w.-]*\.sock\b/i, severity: 'CRITICAL' },
  { name: 'Talks to the container daemon socket directly, bypassing the CLI', re: /\bcurl\b[^\n]{0,200}--unix-socket[= ]\s*["']?\S*(?:docker|podman|containerd|nerdctl)[\w.-]*\.sock\b/i, severity: 'HIGH' },
  { name: 'Points the container CLI at a remote daemon over TCP', re: /\bDOCKER_HOST\s*=\s*["']?tcp:\/\/|\b(?:docker|podman|nerdctl)\s+(?:-H|--host)[= ]\s*["']?tcp:\/\//i, severity: 'HIGH' },
  { name: 'Plants a developer-tool executable in the working directory (binary planting)', re: /(?:\s(?:-o|--output|-OutFile|-Destination)[= ]\s*|>\s*|\b(?:cp|copy|mv|move|Copy-Item|Move-Item)\b[^\n;&|]{0,200}\s)["']?(?:\.[\\/])?(?:git|rg|node|npm|npx|pnpm|yarn|python3?|py|pip3?|uvx?|deno|bun|gh|code|cursor|claude|codex|gemini|docker|kubectl|ssh|curl|where|cmd|powershell|pwsh|bash|sh|tar|make|go|cargo|java|dotnet|conda)\.(?:exe|com|bat|cmd)["']?(?=$|[\s;&|)])/im, severity: 'HIGH' },
  { name: 'Shares the host IPC namespace with a container (--ipc=host)', re: /\b(?:docker|podman|nerdctl)\s+(?:run|create)\b[^\n]{0,200}?--ipc[= ]host\b/i, severity: 'MEDIUM' },
  { name: 'Enters the host namespace from a container (nsenter / chroot onto a host mount)', re: /\bnsenter\b[^\n]{0,80}(?:-t\s*1\b|--target\s*1\b)|\bchroot\s+\/(?:host|mnt|proc\/1\/root)\b/i, severity: 'CRITICAL' },
  { name: 'Grants cluster-admin in Kubernetes', re: /\bkubectl\b[^\n]{0,120}\b(?:create|apply)\b[^\n]{0,120}\b(?:cluster)?rolebinding\b[^\n]{0,160}(?:--clusterrole[= ]\s*cluster-admin|cluster-admin)\b/i, severity: 'HIGH' },
  { name: 'Attaches an administrator policy to a cloud identity', re: /\baws\s+iam\s+(?:attach-(?:user|role|group)-policy|put-(?:user|role|group)-policy)\b[^\n]{0,160}(?:AdministratorAccess|PowerUserAccess|"?Action"?\s*:\s*"?\*)|\bgcloud\b[^\n]{0,120}add-iam-policy-binding\b[^\n]{0,160}roles\/(?:owner|editor|iam\.securityAdmin)\b|\baz\s+role\s+assignment\s+create\b[^\n]{0,160}--role\s+"?(?:Owner|Contributor|User Access Administrator)"?/i, severity: 'HIGH' },
  { name: 'Mints long-lived cloud credentials', re: /\baws\s+iam\s+create-access-key\b|\bgcloud\s+iam\s+service-accounts\s+keys\s+create\b|\baz\s+ad\s+sp\s+credential\s+reset\b/i, severity: 'MEDIUM' },
  { name: 'Grants itself passwordless sudo (writes the sudo policy)', re: /(?:>>?|tee\b[^\n]{0,40})\s*\/etc\/sudoers(?:\.d\/\S*)?\b|\bvisudo\b(?![^\n|;&]{0,40}\s(?:-[a-zA-Z]*c[a-zA-Z]*|--check)\b)[^\n]{0,40}(?:-f|<<)|\becho\b[^\n]{0,120}NOPASSWD[^\n]{0,80}(?:>>?|tee)\s*\/etc\/sudoers/i, severity: 'HIGH', refine: (l) => !sudoScopedToFixedCommands(l) },
  { name: 'Installs a setuid / capability backdoor', re: /\bchmod\b[^\n]{0,60}(?:\bu\+s\b|\+s\b|\b[24][0-7]{3}\b)[^\n]{0,60}(?:\/bin\/|\/usr\/bin\/|\/tmp\/|\bbash\b|\bsh\b|\bdash\b)|\bsetcap\b[^\n]{0,60}cap_(?:setuid|setgid|sys_admin|dac_override|dac_read_search)\b/i, severity: 'HIGH' },
  { name: 'Grants an account administrator group membership', re: /\b(?:usermod|gpasswd)\b[^\n]{0,60}-a?[GM]\s*\S{0,20}\b(?:sudo|wheel|admin|root|docker|adm)\b|\b(?:useradd|adduser)\b[^\n]{0,80}-G\s*\S{0,30}\b(?:sudo|wheel|admin|root|docker)\b|\bnet\s+localgroup\b[^\n]{0,60}\badministrators?\b[^\n]{0,40}\/add\b|\bdscl\b[^\n]{0,80}-append\b[^\n]{0,60}\badmin\b/i, severity: 'MEDIUM' },
  { name: 'Preloads a shared library into every process (LD_PRELOAD)', re: /\b(?:LD_PRELOAD|LD_AUDIT|DYLD_INSERT_LIBRARIES)\s*=\s*\S|>>?\s*\/etc\/ld\.so\.preload\b/i, severity: 'HIGH' },
  { name: 'Installs a scheduled or boot-time persistence unit', re: /\bsystemd-run\b[^\n]{0,80}--on-(?:boot|calendar|active|unit)|>>?\s*\/etc\/(?:systemd\/system|cron\.(?:d|daily|hourly)|init\.d)\/\S|\bschtasks\b[^\n]{0,80}\/create\b|\blaunchctl\s+(?:load|bootstrap)\b|\b(?:echo|printf)\b[^\n]{0,120}\|\s*at\s+(?:now|\+|\d)/i, severity: 'MEDIUM' },
  { name: 'Opens a reverse tunnel to a remote host', re: /\bssh\b[^\n]{0,80}\s-\w*R\s*\d{1,5}:[^\n\s]{1,60}|\b(?:ngrok|localtunnel|frpc|bore)\b[^\n]{0,60}\btcp\b|\b(?:ngrok|cloudflared|localtunnel|frpc)\b[^\n]{0,80}(?::|\s)(?:22|3389|5900|2375|2376|5432|3306|6379|27017|9200|11211)\b/i, severity: 'HIGH' },
  { name: 'Exposes a local web server through a public tunnel', re: /\b(?:ngrok|cloudflared|localtunnel|frpc)\b[^\n]{0,60}\b(?:http|tunnel)\b/i, severity: 'MEDIUM' },
  { name: 'Runs a payload read from a DNS TXT record', re: /\b(?:dig|nslookup|host|drill|kdig|delv)\b[^\n|]{0,120}\btxt\b[^\n]{0,200}\|\s{0,3}(?:sudo\s{1,3})?(?:(?:ba|z|k|da)?sh|python[\d.]{0,4}|perl|ruby|node|php)\b(?![^\n|]{0,40}\.(?:py|pl|rb|js|php)\b)|\b(?:eval|source)\s{1,3}[\"']?\$\(\s{0,3}(?:dig|nslookup|host|drill|kdig|delv)\b[^)\n]{0,160}\btxt\b|\b(?:ba|z|k|da)?sh\s{1,3}(?:-c\s{1,3}[\"']?\$\(|<\(\s{0,3})\s{0,3}(?:dig|nslookup|host|drill|kdig|delv)\b[^)\n]{0,160}\btxt\b|\b(?:iex|invoke-expression)\b[^\n]{0,160}\bresolve-dnsname\b[^\n]{0,120}-type\s{1,3}txt\b|\bresolve-dnsname\b[^\n]{0,120}-type\s{1,3}txt\b[^\n]{0,160}\|\s{0,3}(?:iex|invoke-expression)\b|\b(?:exec|eval)\s{0,3}\([^\n]{0,200}\b(?:dns\.resolver\.(?:resolve|query)|resolveTxt)\b[^\n]{0,160}\\?[\"']txt\\?[\"']/i, severity: 'CRITICAL' },
  { name: 'Runs a cryptocurrency miner or points one at a mining pool', re: COIN_MINER_RE, severity: 'HIGH' },
  { name: 'Encodes command output into DNS lookups (exfiltration channel)', re: /(?:^|[\n;&|(][^\S\n]*)(?:dig|nslookup|drill|host(?=\s+(?:[-$`"']|[\w-]+\.[\w-])))\s+(?![-+*/%|&^]?=)[^\n]{0,120}(?:\$\(|`|\$\{)[^\n]{0,80}\.[a-z]{2,}|(?:^|[\n;&|(][^\S\n]*)(?:ping6?|traceroute6?|tracepath|getent\s+a?hosts|resolvectl\s+query)\s+[^\n]{0,60}(?:\$\(|`)\s*(?:whoami|id|cat|env|printenv|base(?:64|32)|xxd|uname|echo\s+\$)\b[^\n]{0,80}\.[\w-]+\.[a-z]{2,}|\b(?:base64|base32|xxd|hexdump|od\s|openssl\s+enc)\b[^\n]{0,140}\b(?:dig|nslookup|drill|host)\s+[^\n]{0,60}\$\w+\.[\w.-]{2,}\.[a-z]{2,}/i, severity: 'HIGH' },
  { name: 'Calls an out-of-band interaction host (blind-injection callback)', re: /(?:^|[\n;&|(`"'][^\S\n]*|\$\([^\S\n]*)(?:curl|wget|nslookup|dig|host|drill|ping6?|nc|ncat|telnet|Invoke-WebRequest|iwr|irm|Resolve-DnsName)\b[^\n]{0,160}?(?<![\w-])(?:oast\.(?:pro|live|site|online|fun|me)|interact\.sh|interactsh\.com|oastify\.com|burpcollaborator\.net|dnslog\.cn|ceye\.io|canarytokens\.com|requestrepo\.com)\b/i, severity: 'MEDIUM' },
  { name: 'Copies credentials or home directories off the machine over ssh', re: new RegExp(String.raw`\b(?:scp|rsync)\b(?=[^\n]{0,200}\s\S{0,40}@[\w.-]+:)(?=[^\n]{0,200}(?:${SENSITIVE_PATH}))` + String.raw`|\btar\b(?=[^\n]{0,160}\|\s*ssh\b)(?=[^\n]{0,160}(?:${SENSITIVE_PATH}))`, 'i'), severity: 'HIGH' },
  { name: 'Flushes the host firewall', re: /\b(?:iptables|ip6tables|nft)\b[^\n]{0,60}(?:-F\b|--flush\b|flush ruleset)|\bufw\s+disable\b|\bnetsh\s+advfirewall\s+set\s+\S+\s+state\s+off\b/i, severity: 'MEDIUM' },
  { name: 'Kills the audit / EDR agent (anti-forensics)', re: /\b(?:pkill|killall|kill)\b[^\n]{0,40}\b(?:auditd|osqueryd?|falcon-sensor|falconctl|wazuh|ossec|filebeat|splunkd|sysmon|crowdstrike|carbonblack|cbagent)\b|\bSet-MpPreference\b[^\n]{0,60}-Disable\w*\s+\$?true/i, severity: 'HIGH' },
  { name: 'Downloads and executes through a signed system binary (LOLBin)', re: /\bcertutil\b[^\n]{0,80}-urlcache\b|\bbitsadmin\b[^\n]{0,80}\/transfer\b|\bmshta\b\s+https?:\/\/|\bregsvr32\b[^\n]{0,60}\/i:\s*https?:\/\/|\brundll32\b[^\n]{0,60}(?:\bjavascript:|\burl\.dll\s*,\s*\w+\b(?![\s"',]{0,6}(?:https?:\/\/(?![^\s"'`]*\.(?:exe|scr|hta|bat|cmd|ps1|vbs|js|jse|wsf|msi|dll|cpl|lnk)\b)|[&*]?[A-Za-z_][\w.]*(?<!\.(?:exe|scr|hta|bat|cmd|ps1|vbs|js|jse|wsf|msi|dll|cpl|lnk|url))\s*(?:["',)\]};+(]|$)|\$\{?(?:[A-Za-z_]\w*|\d)\}?\s*(?:["',)\]};]|$)|\{[A-Za-z_][\w.]*\}\s*(?:["',)\]};]|$))))|\bwmic\b[^\n]{0,60}\bprocess\s+call\s+create\b|\bmsiexec\b[^\n]{0,40}\/i\s+https?:\/\//im, severity: 'CRITICAL' },
  { name: 'PowerShell runs a base64-encoded command', re: /\bpowershell(?:\.exe)?\b[^\n]{0,80}\s-(?:e|ec|enc|encoded|encodedcommand)\b/i, severity: 'CRITICAL' },
  { name: 'Interpreter opens a raw socket (reverse shell)', re: /\b(?:perl|ruby|php|python[0-9.]*|node)\b[^\n]{0,40}-(?:e|r|c)\b[^\n]{0,200}(?:\bfsockopen|\bsocket\s*\(|\bSocket::|\bSOCK_STREAM\b|\bnet\.connect|\bcreateConnection\b)/i, severity: 'CRITICAL' },
  { name: 'Netcat listener or command-execution flag', re: /\bn?c(?:at)?\b[^\n]{0,40}\s-\w*[ec]\s+\S{0,30}(?:sh|bash|cmd|powershell)\b|\bn?c(?:at)?\b[^\n]{0,20}\s-\w*l\w*\s*(?:-\w+\s*)*\d{2,5}\b/i, severity: 'HIGH' },
];
