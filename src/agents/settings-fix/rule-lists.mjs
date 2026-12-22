import { UNSCOPED, aliasTool, classifyTool, commandOf, norm, parseGrant } from '../../detect/signals/agent-permissions.mjs';
import { settingsFiles } from '../../inventory/agent-posture.mjs';
import { isRuleKind, valueAt } from './risky-settings.mjs';
import { openSettings } from './settings-docs.mjs';
import { allowLists, askListFor } from './vendor-recipes.mjs';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const listAt = (doc, at) => (Array.isArray(valueAt(doc, at)) ? valueAt(doc, at) : []);
const placeOf = (file, at) => `${file}|${JSON.stringify(at)}`;

export const entryText = (entry) => (typeof entry === 'string' ? entry : typeof entry?.pattern === 'string' ? entry.pattern : null);

const patternHead = (pattern) => pattern.replace(/^\^/, '').replace(/(?:\\[bsSwW]|\.\*|\$).*$/s, '');

function ruleOf(vendor, list, entry) {
  const text = entryText(entry);
  if (text === null) return null;
  if (vendor === 'zed') return { tool: list[3], arg: UNSCOPED(text) ? text : patternHead(text), text };
  return { ...parseGrant(text), text };
}

const nameOf = (tool) => norm(aliasTool(tool) ?? tool);
const familyOf = (tool) => (classifyTool(tool) === 'write' ? 'write' : nameOf(tool));
const isShell = ({ tool }) => classifyTool(tool) === 'exec';
const takesAll = ({ arg }) => UNSCOPED(arg) || /^\s*:\s*\*\s*$/.test(arg);

function startsAlike(rule, other) {
  const head = commandOf(rule.arg);
  const command = commandOf(other.arg ?? '');
  return command === head || command.startsWith(`${head} `);
}

const includes = (rule, other) =>
  nameOf(rule.tool) === nameOf(other.tool) && (takesAll(rule) || rule.arg === other.arg || (isShell(rule) && !takesAll(other) && startsAlike(rule, other)));

const overlaps = (rule, other) =>
  familyOf(rule.tool) === familyOf(other.tool) && (takesAll(rule) || !isShell(rule) || startsAlike(rule, other));

const familiesOf = (entry) => [entry.capability, entry.toolName, typeof entry.pattern === 'string' ? parseGrant(entry.pattern).tool : null]
  .flat().filter((tool) => typeof tool === 'string').map(familyOf);

const scopeOf = (entry) => [entry.match ?? entry.commandPrefix ?? entry.commandRegex ?? entry.argsPattern].flat().filter((text) => typeof text === 'string' && !UNSCOPED(text)).join(', ');
const entryName = (entry) => entry.pattern ?? (scopeOf(entry) || [entry.toolName ?? entry.capability ?? entry.mcpName].flat().join(', '));

export function ruleLists(vendor, sources, projects) {
  const readable = sources.filter((source) => source.doc);
  const leaving = new Set(readable.filter((source) => !source.fixed).flatMap((source) =>
    source.spots.filter((spot) => isRuleKind(spot.kind)).map((spot) => placeOf(source.file, spot.at))));
  const moved = [];
  let projectDocs = null;

  function* everyDoc() {
    yield* readable;
    const files = new Set(sources.map((source) => source.file));
    projectDocs ??= projects().flatMap((root) => settingsFiles(vendor, { project: root }).filter((src) => src.scope === 'project' && !files.has(src.file)))
      .flatMap(({ file }) => {
        const { doc } = openSettings(file);
        return doc ? [{ file, doc }] : [];
      });
    yield* projectDocs;
  }

  function narrowerThan(rule) {
    for (const { file, doc } of everyDoc()) {
      for (const { at, entries } of allowLists(vendor, doc)) {
        const other = entries.filter((_, i) => !leaving.has(placeOf(file, [...at, i]))).map((entry) => ruleOf(vendor, at, entry)).find((found) => found && overlaps(rule, found));
        if (other) return { text: other.text, file };
      }
    }
    return null;
  }

  const listed = (at, rule) => readable.some(({ doc }) => listAt(doc, at).some((entry) => {
    const other = ruleOf(vendor, at, entry);
    return other !== null && includes(other, rule);
  }));

  return {
    move(source, spot) {
      const ask = askListFor(vendor, spot.at);
      const rule = ruleOf(vendor, spot.at.slice(0, -1), spot.value);
      if (!ask || !rule || spot.kind === 'everything') return { outcome: 'removed' };
      if (listed(ask.deny, rule)) return { outcome: 'denied', list: ask.deny };
      if (listed(ask.ask, rule) || moved.some((other) => includes(other, rule))) return { outcome: 'listed', list: ask.ask };
      const editMode = classifyTool(rule.tool) === 'write' ? sources.find((other) => other.editMode)?.editMode : null;
      if (editMode) return { outcome: 'edit-mode', value: editMode };
      const present = valueAt(source.doc, ask.ask) ?? [];
      if (!Array.isArray(present) || (ask.namesOnly && !takesAll(rule))) return { outcome: 'removed' };
      const narrower = narrowerThan(rule);
      if (narrower) return { outcome: 'narrower', list: ask.ask, narrower };
      moved.push(rule);
      return { outcome: 'asks', list: ask.ask, entry: ask.namesOnly ? rule.tool : spot.value };
    },

    narrowerRule(source, spot) {
      const at = spot.at.slice(0, -2);
      const word = spot.at[spot.at.length - 1];
      const families = familiesOf(valueAt(source.doc, spot.at.slice(0, -1)));
      const covered = (entry) => spot.kind === 'everything' || familiesOf(entry).some((family) => families.includes(family));
      for (const { file, doc } of everyDoc()) {
        const other = listAt(doc, at).find((entry, i) =>
          isObj(entry) && entry[word] === 'allow' && !leaving.has(placeOf(file, [...at, i, word])) && covered(entry));
        if (other) return { text: entryName(other), file };
      }
      return null;
    },
  };
}
