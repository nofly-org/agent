const BOOLEAN_FLAGS = new Set([
  'strict', 'json', 'sarif', 'fix', 'staged', 'changed', 'all', 'history', 'force',
  'apply', 'dry-run', 'global', 'local', 'trailer', 'evolve', 'report', 'init',
  'no-suppress', 'no-baseline', 'no-policy', 'no-index', 'adaptive', 'offline',
  'fail-on-regression', 'fail-on-blocked', 'write', 'yes', 'stdin', 'quiet', 'help',
  'check', 'checklist', 'pre-receive', 'uninstall', 'save', 'list', 'machine',
  'all-users', 'no-owner', 'static', 'no-save', 'print-credential', 'managed', 'guard',
  'allow-user-writable', 'trust-new-key', 'hash-only', 'no-machine', 'off', 'undo', 'require-org',
]);

const VALUE_FLAGS = new Set([
  'key', 'url', 'path', 'kind', 'name', 'project', 'agent', 'agent-id', 'min',
  'scenarios', 'objectives', 'turns', 'target', 'run', 'port', 'config', 'env',
  'command', 'base', 'repo', 'pr', 'token', 'sha', 'session', 'since', 'depth', 'rev', 'base-rev',
  'scope', 'writer', 'type', 'slug', 'framework', 'chunk-size', 'manifest',
  'fail-on',
  'subject', 'title', 'note', 'actor',
  'input',
  'screen', 'pin', 'tool',
  'every', 'os',
  'owner', 'purpose', 'workload', 'audience', 'for', 'role',
]);

export const KNOWN_FLAGS = new Set([...BOOLEAN_FLAGS, ...VALUE_FLAGS]);

const TRUE_WORDS = new Set(['', 'true', '1', 'yes', 'on']);
const FALSE_WORDS = new Set(['false', '0', 'no', 'off']);
const OPTIONAL_VALUE_FLAGS = new Set(['sarif', 'all']);

const REPEATABLE_FLAGS = new Set(['input']);

function setFlag(flags, name, value) {
  if (!REPEATABLE_FLAGS.has(name)) {
    flags[name] = value;
    return;
  }
  const prev = flags[name];
  flags[name] = prev === undefined ? value : [].concat(prev, value);
}

// check and gate take one path. A second path used to be dropped without a word, so a run could
// pass without looking at a folder the user named. Name the paths that would be skipped, and when
// --sarif was given without a value, say how to write SARIF to a file: a file name after a bare
// --sarif is read as the path to check, which is how the extra path usually got there.
export function extraPathMessage(command, extra, { sarif = false } = {}) {
  if (!extra.length) return null;
  const hint = sarif ? ' --sarif=<file> writes SARIF to a file.' : '';
  return `${command} takes one path - these would not be checked: ${extra.join(', ')}. Run it once per path.${hint}`;
}

export function parseFlags(argv, { switches = [] } = {}) {
  const asSwitch = new Set(switches);
  const flags = {};
  const positional = [];
  const unknown = [];
  const invalid = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      positional.push(a);
      continue;
    }
    const body = a.slice(2);
    const eq = body.indexOf('=');
    if (eq !== -1) {
      const name = body.slice(0, eq);
      const value = body.slice(eq + 1);
      if (!KNOWN_FLAGS.has(name)) {
        unknown.push(name);
        setFlag(flags, name, value);
      } else if (BOOLEAN_FLAGS.has(name)) {
        const word = value.trim().toLowerCase();
        if (TRUE_WORDS.has(word)) flags[name] = true;
        else if (FALSE_WORDS.has(word)) flags[name] = false;
        else if (OPTIONAL_VALUE_FLAGS.has(name)) flags[name] = value;
        else {
          flags[name] = true;
          invalid.push(`--${name} is on or off - use --${name} or --${name}=false, not "${value}"`);
        }
      } else if (value === '') {
        flags[name] = true;
        invalid.push(`--${name} needs a value`);
      } else setFlag(flags, name, value);
      continue;
    }
    if (!KNOWN_FLAGS.has(body)) {
      unknown.push(body);
      flags[body] = true;
      continue;
    }
    if (BOOLEAN_FLAGS.has(body) || asSwitch.has(body)) {
      const next = argv[i + 1];
      if (body === 'sarif' && next !== undefined && !next.startsWith('-') && next.toLowerCase().endsWith('.sarif')) {
        flags.sarif = next;
        i++;
      } else {
        flags[body] = true;
      }
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      setFlag(flags, body, next);
      i++;
    } else {
      flags[body] = true;
      invalid.push(`--${body} needs a value`);
    }
  }
  return { flags, positional, unknown, invalid };
}
