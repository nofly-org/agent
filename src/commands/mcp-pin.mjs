import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { bold, dim, green, red, yellow } from '../core/terminal.mjs';
import { approvePins, resetPins, summarizePins } from '../mcp/pins.mjs';

const USAGE = 'nofly mcp pin list [server] | approve <server> [--tool <name>] | reset <server>';
const SHOWN = 160;

const clip = (text) => {
  const flat = String(text ?? '(removed)').replace(/\s+/g, ' ').trim();
  return flat.length > SHOWN ? `${flat.slice(0, SHOWN)}…` : flat;
};

function cmdList(flags, positional) {
  const servers = summarizePins(positional[0] ? String(positional[0]) : undefined);
  if (flags.json) {
    console.log(JSON.stringify({ servers }, null, 2));
    return;
  }
  if (!servers.length) {
    console.log(dim('\n  No descriptors are pinned yet. A server is pinned the first time it lists its tools through nofly mcp guard.\n'));
    return;
  }
  console.log('');
  for (const s of servers) {
    const waiting = s.pending.length;
    console.log(`  ${waiting ? red('✗') : green('✓')} ${bold(s.server)} ${dim(`- ${s.pinned} pinned, ${waiting} changed and waiting for approval`)}`);
    for (const p of s.pending) {
      console.log(`      ${yellow(p.key)} ${dim(`(${p.method}: ${p.fields.map((f) => f.field).join(', ')})`)}`);
      for (const f of p.fields) {
        console.log(`        ${dim(f.field + ' was')} ${clip(f.was)}`);
        console.log(`        ${dim(f.field + ' now')} ${clip(f.now)}`);
      }
    }
  }
  console.log(dim('\n  Accept a change you expected: ') + bold('nofly mcp pin approve <server>') + dim('  ·  forget a server: ') + bold('nofly mcp pin reset <server>') + '\n');
}

function cmdApprove(flags, positional) {
  const server = positional[0] ? String(positional[0]) : '';
  if (!server) {
    console.error(`${red('✗')} Usage: ${USAGE}`);
    process.exit(EXIT_USAGE);
  }
  const tool = flags.tool && flags.tool !== true ? String(flags.tool) : undefined;
  const approved = approvePins(server, { tool });
  if (flags.json) {
    console.log(JSON.stringify({ server, approved }, null, 2));
    return;
  }
  if (!approved.length) {
    console.log(dim(`\n  Nothing is waiting for approval on "${server}"${tool ? ` for "${tool}"` : ''}.\n`));
    return;
  }
  for (const a of approved) console.log(`  ${green('✓')} ${bold(a.key)} ${dim(`- accepted new ${a.fields.join(', ')}`)}`);
  console.log(dim('\n  The server serves these descriptors again at its next tools/list.\n'));
}

function cmdReset(flags, positional) {
  const server = positional[0] ? String(positional[0]) : '';
  if (!server) {
    console.error(`${red('✗')} Usage: ${USAGE}`);
    process.exit(EXIT_USAGE);
  }
  const removed = resetPins(server);
  if (flags.json) {
    console.log(JSON.stringify({ server, removed }, null, 2));
    return;
  }
  console.log(removed
    ? `  ${green('✓')} Forgot the pins for ${bold(server)} ${dim('- it is pinned afresh at its next tools/list.')}`
    : dim(`  No pins are stored for "${server}".`));
}

export function cmdMcpPin(flags, positional) {
  const sub = String(positional[0] || 'list').toLowerCase();
  const rest = positional.slice(1);
  if (sub === 'list') return cmdList(flags, rest);
  if (sub === 'approve') return cmdApprove(flags, rest);
  if (sub === 'reset') return cmdReset(flags, rest);
  console.error(`${red('✗')} Usage: ${USAGE}`);
  process.exit(EXIT_USAGE);
}
