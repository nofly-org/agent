import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { bold, dim, red } from '../core/terminal.mjs';
import { VERSION } from '../core/version.mjs';
import { KNOWN_FLAGS, parseFlags } from './flags.mjs';
import { ADMIN_VERBS, COMMANDS } from './registry.mjs';
import { didYouMean } from './suggestions.mjs';

const GUARD_COMMANDS = new Set(['tool-guard', 'result-guard', 'prompt-guard', 'plan-guard', 'session-guard', 'context-guard', 'answer-guard', 'elicitation-guard']);
const PASSTHROUGH_COMMANDS = new Set(['mcp-guard']);

const COMMAND_SWITCHES = { protect: ['project'], doctor: ['project'] };

export async function main() {
  const [, , command, ...rest] = process.argv;

  const sep = rest.indexOf('--');
  const ours = sep === -1 ? rest : rest.slice(0, sep);
  const { flags, positional: before, unknown, invalid } = parseFlags(ours, { switches: COMMAND_SWITCHES[command] });
  const positional = sep === -1 || PASSTHROUGH_COMMANDS.has(command) ? before : [...before, ...rest.slice(sep + 1)];

  if (command === 'help' || command === undefined || command === '--help' || command === '-h') {
    return (await import('./help.mjs')).cmdHelp(positional[0], positional[1]);
  }
  if (command === '--version' || command === '-v' || command === 'version') {
    console.log(VERSION);
    return;
  }

  const guardCmd = GUARD_COMMANDS.has(command);
  if (!guardCmd && command !== 'admin' && COMMANDS[command] && (flags.help || ours.includes('-h'))) {
    return (await import('./help.mjs')).cmdHelp(command, positional[0]);
  }
  if (unknown.length && !guardCmd) {
    for (const u of unknown) {
      const near = didYouMean(u, [...KNOWN_FLAGS]);
      console.error(red(`✗ Unknown flag: --${u}`) + (near ? dim(`  (did you mean --${near}?)`) : ''));
    }
    console.error(dim('Run `nofly help` for the full option list.'));
    process.exit(EXIT_USAGE);
  }
  if (invalid.length && !guardCmd) {
    for (const message of invalid) console.error(red(`✗ ${message}`));
    process.exit(EXIT_USAGE);
  }

  if (command === 'admin') {
    const sub = positional[0];
    if (!sub || sub === 'help' || flags.help) return (await import('./help.mjs')).cmdAdminHelp(sub === 'help' ? positional[1] : sub);
    const fn = COMMANDS[sub];
    if (!fn || !ADMIN_VERBS.has(sub)) {
      const near = didYouMean(sub, [...ADMIN_VERBS]);
      console.error(red(`✗ Unknown admin command: ${sub ?? ''}`) + (near ? `  did you mean ${bold(near)}?` : ''));
      console.error(dim('Run `nofly admin` for the list.'));
      process.exit(EXIT_USAGE);
    }
    return fn(flags, positional.slice(1));
  }

  const fn = COMMANDS[command];
  if (!fn) {
    const near = didYouMean(command, [...Object.keys(COMMANDS), 'help', 'version', 'admin']);
    console.error(red(`✗ Unknown command: ${command}`) + (near ? `  did you mean ${bold(near)}?` : ''));
    console.error(dim('Run `nofly help` for the full command list.'));
    process.exit(EXIT_USAGE);
  }
  try {
    await (await import('../core/rule-packs.mjs')).applyCachedRulePacks();
  } catch {
  }
  return fn(flags, positional);
}
