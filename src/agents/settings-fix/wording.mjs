import path from 'node:path';
import { maskDeep, maskSecrets } from '../../detect/secret-mask.mjs';
import { commandOf } from '../../detect/signals/agent-permissions.mjs';
import { INVISIBLE_CHARS_RE } from '../../detect/signals/invisible-chars.mjs';

const MAX_SHOWN = 160;
const MAX_MESSAGE = 600;
const HIDDEN = new RegExp(`[\\u007f-\\u009f\\u2028\\u2029]|${INVISIBLE_CHARS_RE.source}`, 'gu');
const PLAIN_PART = /^[A-Za-z_$][\w$.-]*$/;
const PROGRAM = /^[\w.-]+$/;

export const masked = (value) => (typeof value === 'string' ? maskSecrets(value).text : maskDeep(value));

export function shown(value, max = MAX_SHOWN) {
  const text = (JSON.stringify(value) ?? String(value)).replace(HIDDEN, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

export const shownText = (text, max) => shown(String(text), max).replace(/^"|"$/g, '').replace(/\\(["\\])/g, '$1');

export function settingName(at) {
  return maskSecrets(at.reduce((name, part) => {
    if (!PLAIN_PART.test(part)) return `${name}[${JSON.stringify(part)}]`;
    return name ? `${name}.${part}` : part;
  }, '')).text;
}

export function shortPath(file, home) {
  const rel = path.relative(home, file);
  const inside = rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
  return shownText(inside ? path.join('~', rel) : file);
}

function infrastructure({ value, rule }) {
  const scope = [value, rule?.tool].map((text) => /\(([\s\S]*)\)\s*$/.exec(String(text))?.[1]).find(Boolean) ?? rule?.pattern;
  const command = typeof scope === 'string' ? commandOf(scope) : '';
  return `It lets ${PROGRAM.test(command) ? `every ${command} command` : 'every call of a cloud or cluster tool'} run without asking.`;
}

const RISKS = {
  everything: () => 'It lets every tool run without asking.',
  shell: () => 'It lets any shell command run without asking.',
  write: () => 'It lets any file be changed without asking.',
  infrastructure,
  mode: () => 'It turns the approval prompt off.',
  switch: () => 'It approves actions without asking.',
  guard: () => 'It turns off a check that asks before a risky step.',
  warning: () => 'It skips the warning you get before approvals are switched off.',
  servers: () => 'It starts every MCP server a repository defines without asking.',
  trust: () => 'It lets every tool of this MCP server run without asking.',
  sandbox: () => 'It lets commands run outside the sandbox.',
  'sandbox-path': () => 'It lets commands inside the sandbox write anywhere.',
  hooks: () => 'It switches every hook off, the NoFly firewall included.',
  hook: () => 'No NoFly hook checks what this agent does.',
};

export const riskOf = (spot) => RISKS[spot.kind](spot);

const narrowerName = ({ narrower, file, home }) =>
  `${shownText(masked(narrower.text))}${narrower.file === file ? '' : ` in ${shortPath(narrower.file, home)}`}`;

const OUTCOMES = {
  asks: ({ list }) => `On the ${settingName(list)} list, a person is asked first.`,
  listed: ({ list }) => `It is on the ${settingName(list)} list already, so a person is asked first.`,
  denied: ({ list }) => `It is on the ${settingName(list)} list already, so it stays refused.`,
  removed: () => 'Off the list, the agent asks by default.',
  editor: () => 'Off the list, the editor falls back to its own list of files.',
  mode: ({ value }) => `With ${shown(value)}, it asks again.`,
  decision: ({ value }) => `With ${shown(value)}, a person is asked first.`,
  'edit-mode': ({ value }) => `Off the list, your ${shownText(value)} mode decides which edits run.`,
  narrower: (details) => `It is not moved to ${settingName(details.list)}, because ${narrowerName(details)} would then ask as well.`,
  'narrower-rule': (details) => `It is taken out, not set to ${shown(details.value)}, because the rule for ${narrowerName(details)} could then ask as well.`,
};

export const outcomeOf = (details) => (details ? OUTCOMES[details.outcome](details) : '');

const REASONS = {
  managed: () => 'Your organization manages this file, so ask the person who runs it.',
  database: ({ name }) => `${name} keeps this in its own database, so change it in the settings of ${name}.`,
  unparsed: ({ format }) => `NoFly could not read this file as ${format}, so it checked and changed nothing in it. Fix the file, then run this again.`,
  'managed-unparsed': ({ format }) => `NoFly could not read this file as ${format}, so it checked nothing in it. Your organization manages it.`,
  'database-unread': ({ name }) => `NoFly could not read the settings ${name} keeps in this database, so it did not check them.`,
  incomplete: () => 'It holds more settings than NoFly checks, so some in it were not checked.',
  partial: ({ format }) => `NoFly could not read all of this file as ${format}, so it changes nothing in it. Fix the file, then run this again.`,
  unread: ({ why }) => `NoFly could not open this file (${why}), so it checked nothing in it.`,
  link: ({ target }) => `This file leads through a link to ${shownText(target)}, outside the folder NoFly may change.`,
  'broken-link': () => 'It is a link that leads nowhere, so mend the link first.',
  'read-only': () => 'You may not write this file or its folder.',
  unconfirmed: () => 'NoFly has no confirmed value that asks first, so choose it yourself.',
  sandbox: () => 'A tighter sandbox can stop work that needs it open, so decide this one yourself.',
  hooks: () => 'Turning hooks on also starts every other hook you have, so decide this one yourself.',
  mixed: () => 'The same rule also covers narrower tools or commands, so split it yourself.',
  layout: () => 'NoFly cannot edit this setting in place the way it is written here.',
  installer: ({ why }) => `NoFly could not add its hook: ${shownText(why, MAX_MESSAGE)}.`,
  proxy: () => 'Aider has no tool hook. Run nofly install-hook --agent aider --global, and keep nofly llm-proxy running.',
  changed: () => 'It changed while NoFly was working, so NoFly left it alone. Run the command again.',
  group: () => 'Another file this hook needs could not be changed.',
  failed: ({ why }) => `NoFly could not write it (${shownText(why, MAX_MESSAGE)}).`,
  edited: () => 'It was changed or removed since, so NoFly left it alone.',
  held: () => 'It belongs to the same hook as a file that was left alone, so NoFly left it as well.',
  copy: () => 'The copy NoFly kept is gone or was changed, so NoFly left the file alone.',
  record: () => 'NoFly could not read its own record of this change, so it put nothing back from it.',
};

export const reasonFor = (reason, details = {}) => REASONS[reason](details);
