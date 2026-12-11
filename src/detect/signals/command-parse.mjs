export const SEPARATORS = new Set(['&&', '||', ';', '|', '&', '\n', '(', ')', '|&']);

export function tokenize(cmd        )           {
  const out           = [];
  let cur = '';
  let has = false;
  let quote                   = null;
  const push = () => {
    if (has) out.push(cur);
    cur = '';
    has = false;
  };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"' && i + 1 < cmd.length) cur += cmd[++i];
      else cur += c;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      has = true;
      continue;
    }
    if (c === '\\' && i + 1 < cmd.length && cmd[i + 1] !== '\n') {
      cur += cmd[++i];
      has = true;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      push();
      continue;
    }
    const two = cmd.slice(i, i + 2);
    if (two === '&&' || two === '||' || two === '|&' || two === '>>') {
      push();
      out.push(two);
      i++;
      continue;
    }
    if (c === '\n' || c === ';' || c === '|' || c === '&' || c === '(' || c === ')' || c === '>' || c === '<') {
      push();
      out.push(c);
      continue;
    }
    cur += c;
    has = true;
  }
  push();
  return out;
}

export const WRAPPERS = new Set(['sudo', 'doas', 'env', 'nohup', 'time', 'command', 'exec', 'nice', 'runas', 'xargs', 'timeout', 'stdbuf']);

export const ELEVATORS = new Set(['sudo', 'doas', 'runas']);

export const WRAPPER_VALUE_FLAGS                              = {
  sudo: new Set(['-u', '-g', '-p', '-C', '-U', '-r', '-t', '-h', '--user', '--group', '--prompt', '--close-from', '--host']),
  doas: new Set(['-u', '-C']),
  nice: new Set(['-n', '--adjustment']),
  runas: new Set([]),
  stdbuf: new Set(['-i', '-o', '-e']),
  timeout: new Set(['-s', '--signal', '-k', '--kill-after']),
  xargs: new Set(['-I', '-n', '-P', '-L', '-s', '-d', '-E']),
};

export const basename = (p        ) => p.replace(/\\/g, '/').split('/').pop() .toLowerCase().replace(/\.(exe|cmd|bat)$/, '');

export function parseCommand(cmd        , depth = 0)            {
  const tokens = tokenize(String(cmd ?? '').slice(0, 20_000));
  const segments            = [];
  let buf           = [];
  const flush = () => {
    if (!buf.length) return;
    let argv = buf;
    buf = [];
    let elevated = false;
    let i = 0;
    while (i < argv.length) {
      const t = argv[i];
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t)) {
        i++;
        continue;
      }
      const b = basename(t);
      if (WRAPPERS.has(b)) {
        if (ELEVATORS.has(b)) elevated = true;
        i++;
        while (i < argv.length && argv[i].startsWith('-')) {
          if (WRAPPER_VALUE_FLAGS[b]?.has(argv[i])) i += 2;
          else i++;
        }
        if (b === 'timeout' && i < argv.length && /^\d/.test(argv[i])) i++;
        continue;
      }
      break;
    }
    argv = argv.slice(i);
    if (!argv.length) {
      if (elevated) segments.push({ argv: [], exe: '', elevated });
      return;
    }
    const exe = basename(argv[0]);
    if (depth < 2 && ['bash', 'sh', 'zsh', 'dash', 'ksh', 'pwsh', 'powershell', 'cmd'].includes(exe)) {
      const ci = argv.findIndex((a, j) => j > 0 && /^(-c|-lc|-ic|\/c|\/k|-command|-Command)$/i.test(a));
      if (ci > 0 && argv[ci + 1] !== undefined) {
        segments.push({ argv, exe, elevated });
        for (const inner of parseCommand(argv.slice(ci + 1).join(' '), depth + 1)) segments.push({ ...inner, elevated: inner.elevated || elevated });
        return;
      }
    }
    segments.push({ argv, exe, elevated });
  };
  for (const t of tokens) {
    if (SEPARATORS.has(t)) flush();
    else buf.push(t);
  }
  flush();
  return segments;
}

export function flagValues(argv          , names          )           {
  const out           = [];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    for (const n of names) {
      if (a === n && argv[i + 1] !== undefined && !SEPARATORS.has(argv[i + 1])) out.push(argv[i + 1]);
      else if (n.startsWith('--') && a.startsWith(n + '=')) out.push(a.slice(n.length + 1));
      else if (/^-[A-Za-z]$/.test(n) && a.startsWith(n) && a.length > 2 && !a.startsWith('--')) out.push(a.slice(2));
    }
  }
  return out;
}

export const GIT_GLOBAL_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env']);

export function gitCall(seg         )                                         {
  if (seg.exe !== 'git') return null;
  let i = 1;
  while (i < seg.argv.length && seg.argv[i].startsWith('-')) {
    i += GIT_GLOBAL_VALUE.has(seg.argv[i]) ? 2 : 1;
  }
  if (i >= seg.argv.length) return null;
  return { sub: seg.argv[i].toLowerCase(), args: seg.argv.slice(i + 1) };
}

