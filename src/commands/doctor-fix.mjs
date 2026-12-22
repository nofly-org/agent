import os from 'node:os';
import path from 'node:path';
import { requestedAgents, agentKey } from '../agents/agent-names.mjs';
import { AGENT_KEYS, AGENT_LABELS, NO_HOOK_AGENTS } from '../agents/installers.mjs';
import { applyFix } from '../agents/settings-fix/apply.mjs';
import { fixCounts, planSettingsFix } from '../agents/settings-fix/plan.mjs';
import { undoLastFix } from '../agents/settings-fix/undo.mjs';
import { shortPath, shown, shownText } from '../agents/settings-fix/wording.mjs';
import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { bold, cyan, dim, green, red, yellow } from '../core/terminal.mjs';
import { ownsHome } from '../core/user-homes.mjs';
import { installedCodingAgents } from '../inventory/discovery/agent-table.mjs';
import { projectRoots } from '../inventory/project-roots.mjs';
import { printSendingNotice } from './install-hook.mjs';

const FIXABLE = [...AGENT_KEYS, ...Object.keys(NO_HOOK_AGENTS)];
const SUPPORTED = `Supported: ${FIXABLE.join(', ')}, all.`;
const labelOf = (key) => AGENT_LABELS[key] ?? NO_HOOK_AGENTS[key]?.label ?? key;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const home = () => os.homedir();
const place = (file) => shortPath(file, home());

function stop(message) {
  console.error(`${red('✗')} ${message}`);
  process.exit(EXIT_USAGE);
}

function checkFlags(flags, words) {
  if (words.length) stop(`${bold('nofly doctor')} does not take ${shown(words[0])} here. Name an agent with ${bold('--agent')}, and run it in the folder you mean with ${bold('--project')}.`);
  if (flags['all-users']) stop(`${bold('nofly doctor --fix')} changes only your own files, so it does not take ${bold('--all-users')}.`);
  if (flags.undo && (flags.fix || flags.apply || flags.agent || flags.project)) stop(`${bold('--undo')} stands on its own: ${bold('nofly doctor --undo')}`);
  if (flags.apply && !flags.fix) stop(`${bold('--apply')} goes with ${bold('--fix')}: ${bold('nofly doctor --fix --apply')}`);
  if (flags.agent !== undefined && !/[^\s,]/.test(flags.agent)) stop(`${bold('--agent')} needs the name of an agent. ${SUPPORTED}`);
  if (!ownsHome(home())) stop(`The home folder ${bold(home())} belongs to another account, so NoFly changes nothing in it. Run this as the person who owns it, without sudo.`);
}

function chosenAgents(flags) {
  const installed = installedCodingAgents().map(({ vendor, name }) => ({ vendor, name, key: agentKey(vendor) }));
  if (flags.agent === undefined) return { agents: installed, missing: [] };
  const { keys, unknown, all } = requestedAgents(flags.agent, (key) => FIXABLE.includes(key));
  if (unknown.length) stop(`Unknown agent(s): ${unknown.join(', ')}. ${SUPPORTED}`);
  if (all) return { agents: installed, missing: [] };
  return { agents: installed.filter(({ key }) => keys.includes(key)), missing: keys.filter((key) => !installed.some((agent) => agent.key === key)) };
}

function makePlan(flags) {
  const { agents, missing } = chosenAgents(flags);
  const cwd = process.cwd();
  const plan = planSettingsFix({
    agents,
    home: home(),
    project: flags.project ? cwd : null,
    projects: () => [cwd, ...projectRoots(cwd, [], { home: home() })],
  });
  return { ...plan, missing };
}

const namesOf = (plan, keys) => keys.map((key) => plan.agents.find((agent) => agent.key === key)?.name ?? labelOf(key)).join(', ');

function printFileHead(plan, { file, agents, scope, created }) {
  const tags = [namesOf(plan, agents), created && 'New File', scope === 'project' && 'Project File', scope === 'managed' && 'Managed File'].filter(Boolean);
  console.log(`\n  ${bold(place(file))}  ${dim(tags.join(' · '))}`);
}

const settingLine = ({ setting, value }) => (value === 'NoFly Firewall Hook' ? value : `${setting}: ${shown(value)}`);

function printFile(plan, file) {
  printFileHead(plan, file);
  for (const { from, to, why } of file.changes) {
    if (from) console.log(red(`    - ${settingLine(from)}`));
    if (to) console.log(green(`    + ${settingLine(to)}`));
    console.log(dim(`      ${why}`));
  }
  if (!file.changes.length) for (const text of new Set(file.parts.map((part) => part.text))) console.log(dim(`      ${text}`));
}

function printGrouped(plan, title, entries, print) {
  if (!entries.length) return;
  console.log(bold(yellow(`\n  ${title}`)));
  for (const file of new Set(entries.map((entry) => entry.file))) {
    const own = entries.filter((entry) => entry.file === file);
    printFileHead(plan, { file, scope: own[0].scope, agents: [...new Set(own.flatMap((entry) => entry.agents ?? entry.agent))] });
    own.forEach(print);
  }
}

function printRest(plan) {
  printGrouped(plan, 'Change It By Hand', plan.byHand, ({ setting, value, why }) => {
    if (setting) console.log(`    ${setting}: ${shown(value)}`);
    console.log(dim(`      ${why}`));
  });
  printGrouped(plan, 'Not Read', plan.unread, ({ why }) => console.log(dim(`      ${why}`)));
  printGrouped(plan, 'Worth A Second Look', plan.risky, ({ setting, value }) => console.log(`    ${setting}: ${shown(value)}`));
  if (plan.risky.length) console.log(dim('\n      These are risky as well, but NoFly cannot tell which of them you rely on, so it leaves them to you.'));
  if (!plan.notes.length) return;
  console.log(bold('\n  Good To Know'));
  for (const { text } of plan.notes) console.log(dim(`    ${text}`));
}

const againWith = (flags, extra) => bold(['nofly doctor --fix', extra, flags.agent && `--agent ${shownText(flags.agent)}`, flags.project && '--project'].filter(Boolean).join(' '));

function printNothing(plan) {
  if (!plan.agents.length) {
    console.log(plan.missing.length ? '' : `\n  No coding agent was found on this machine, so there is nothing to change.\n  ${dim('That is not a clean result: an agent this scan does not recognise is not counted.')}\n`);
    return;
  }
  const checked = plan.agents.map((agent) => agent.name).join(', ');
  const partly = plan.unread.length ? ' in what NoFly could read' : '';
  console.log(`\n  ${green('✓')} Nothing To Fix${partly} ${dim(`- checked ${checked}`)}\n`);
}

function printMissing({ missing }) {
  for (const key of missing) console.log(`\n  ${yellow('•')} ${labelOf(key)} was not found on this machine, so there is nothing to change for it.`);
}

const publicFile = ({ file, agents, scope, created, changes, parts }) => ({ file, agents, scope, created, changes, parts });

function jsonOf(plan, { changes, left }, result) {
  return {
    applied: !!result,
    agents: plan.agents.map(({ key, name }) => ({ agent: key, name })),
    changes,
    left,
    files: (result ?? plan).files.map(publicFile),
    ...(result ? { refused: result.refused, backup: result.backup } : {}),
    byHand: plan.byHand,
    unread: plan.unread.map(({ partly, ...entry }) => ({ ...entry, counted: !partly })),
    secondLook: plan.risky,
    notes: plan.notes,
    notInstalled: plan.missing,
  };
}

function preview(flags) {
  const plan = makePlan(flags);
  const { changes, left } = fixCounts(plan);
  if (changes + left) process.exitCode = 1;
  if (flags.json) {
    console.log(JSON.stringify(jsonOf(plan, { changes, left }), null, 2));
    return;
  }
  console.log(bold(cyan('\n  NoFly Doctor')) + dim(' - Fix Plan'));
  printMissing(plan);
  for (const file of plan.files) printFile(plan, file);
  printRest(plan);
  if (!changes && !left) {
    printNothing(plan);
    return;
  }
  if (changes) console.log(`\n  NoFly can make ${bold(count(changes, 'change'))} in ${count(plan.files.length, 'file')}${left ? `, and ${bold(String(left))} ${left === 1 ? 'is' : 'are'} left for you` : ''}.`);
  else console.log(`\n  ${bold(count(left, 'setting'))} ${left === 1 ? 'is' : 'are'} left for you. NoFly has nothing to change by itself.`);
  console.log(changes ? `  Nothing was changed yet. Make ${changes === 1 ? 'it' : 'them'} with ${againWith(flags, '--apply')}\n` : '');
}

function applyNow(flags) {
  const plan = makePlan(flags);
  const planned = fixCounts(plan);
  let result;
  try {
    result = applyFix(plan);
  } catch (error) {
    console.error(`${red('✗')} Nothing was changed: ${shownText(error.message)}`);
    process.exitCode = 1;
    return;
  }
  const changes = result.files.flatMap((file) => file.changes).length;
  const left = planned.left + planned.changes - changes;
  if (left || result.refused.length) process.exitCode = 1;
  if (flags.json) {
    console.log(JSON.stringify(jsonOf(plan, { changes, left }, result), null, 2));
    return;
  }
  console.log(bold(cyan('\n  NoFly Doctor')) + dim(' - Fix'));
  printMissing(plan);
  for (const file of result.files) printFile(plan, file);
  printGrouped(plan, 'Not Changed', result.refused, ({ why }) => console.log(dim(`      ${why}`)));
  printRest(plan);
  if (!changes && !left) {
    printNothing(plan);
    return;
  }
  if (changes) console.log(`\n  ${green('✓')} NoFly made ${bold(count(changes, 'change'))} in ${count(result.files.length, 'file')}${left ? `, and ${bold(String(left))} ${left === 1 ? 'is' : 'are'} left for you` : ''}.`);
  else console.log(`\n  ${yellow('•')} NoFly changed nothing. ${bold(count(left, 'setting'))} ${left === 1 ? 'is' : 'are'} left for you.`);
  if (!result.backup) {
    console.log('');
    return;
  }
  console.log(dim(`  The old files are kept in ${place(result.backup)}, readable only by you.`));
  console.log(`  Put them back with ${bold('nofly doctor --undo')}`);
  console.log(dim('  Restart the agents that are open, so they read the change.'));
  if (result.files.some((file) => file.changes.some((change) => change.kind === 'hook'))) printSendingNotice();
  console.log('');
}

function undo(flags) {
  let result;
  try {
    result = undoLastFix(home());
  } catch (error) {
    console.error(`${red('✗')} Nothing was put back: ${shownText(error.message)}`);
    process.exitCode = 1;
    return;
  }
  const { files, refused, older } = result;
  if (refused.length) process.exitCode = 1;
  if (flags.json) {
    console.log(JSON.stringify({ putBack: files, refused, older }, null, 2));
    return;
  }
  const plan = { agents: installedCodingAgents().map(({ vendor, name }) => ({ name, key: agentKey(vendor) })) };
  console.log(bold(cyan('\n  NoFly Doctor')) + dim(' - Undo'));
  if (!files.length && !refused.length) {
    console.log(`\n  There is no change of ${bold('nofly doctor --fix --apply')} to put back.\n`);
    return;
  }
  for (const file of files) {
    printFileHead(plan, file);
    console.log(dim(`      ${file.removed ? 'Removed, because NoFly had added it.' : 'Put back as it was before.'}`));
  }
  printGrouped(plan, 'Left Alone', refused, ({ why, copy }) => {
    console.log(dim(`      ${why}`));
    if (copy) console.log(dim(`      The file from before is kept in ${place(copy)}`));
  });
  console.log(`\n  ${files.length ? green('✓') : yellow('•')} ${bold(count(files.length, 'file'))} put back, ${bold(String(refused.length))} left alone.`);
  if (older) console.log(dim(`  ${count(older, 'earlier fix', 'earlier fixes')} can still be put back with `) + bold('nofly doctor --undo'));
  if (files.length) console.log(dim('  Restart the agents that are open, so they read the change.'));
  console.log('');
}

export function cmdDoctorFix(flags, words = []) {
  checkFlags(flags, words);
  if (flags.undo) return undo(flags);
  return flags.apply ? applyNow(flags) : preview(flags);
}
