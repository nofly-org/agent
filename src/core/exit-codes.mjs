import { bold, dim, red } from './terminal.mjs';

export const EXIT_USAGE = 3;

const SUBCOMMAND_PARENTS = new Set(['admin', 'packs', 'mcp', 'schedule']);

function invokedCommand(argv = process.argv.slice(2)) {
  const [first, second] = argv;
  if (!first || first.startsWith('-')) return null;
  return SUBCOMMAND_PARENTS.has(first) && second && !second.startsWith('-') ? `${first} ${second}` : first;
}

export function exitNotConfigured() {
  const name = invokedCommand();
  const what = name ? bold(`nofly ${name}`) + ' runs on the NoFly platform, so it needs an org key.' : 'This runs on the NoFly platform, so it needs an org key.';
  console.error('\n' + red('✗') + ' ' + what + ' Run ' + bold('nofly init --key nfy_live_…') + ' first.');
  console.error('  ' + dim('Get a key in the NoFly app → Settings → API Keys. check, gate, scan, doctor and the hooks work without one.'));
  process.exit(EXIT_USAGE);
}
