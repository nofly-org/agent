import { WILDCARD_TOOL } from '../../detect/signals/agent-permissions.mjs';
import { entryText } from './rule-lists.mjs';
import { isRuleKind, valueAt } from './risky-settings.mjs';
import { askingDecision, askingMode } from './vendor-recipes.mjs';

const BY_HAND = { sandbox: 'sandbox', 'sandbox-path': 'sandbox', hooks: 'hooks' };
const DECISION_WORD = /^(?:allow|approve|always\w*|auto\w*)$/i;
const TURNED_ON = /^(?:true|yes|on|enabled?)$/i;
const TURNED_OFF = /^(?:false|no|off|disabled?)$/i;
const EDITOR_FILES = /^chat\.tools\.edits\.autoApprove$/;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

const setTo = (at, value, to, outcome = null) => ({ edits: [{ set: at, value: to }], from: { at, value }, to: { at, value: to }, outcome });
const takeOut = (at, value, outcome) => ({ edits: [{ drop: at }], from: { at: at.slice(0, -1), value }, to: null, outcome });

function flipped(kind, value) {
  if (typeof value === 'boolean') return !value;
  if (typeof value !== 'string') return undefined;
  if (kind === 'guard') return TURNED_OFF.test(value.trim()) ? true : undefined;
  return TURNED_ON.test(value.trim()) ? false : undefined;
}

function turnedOff({ kind, at, value }) {
  if (Array.isArray(value)) return value.flatMap((item, i) => (typeof item === 'string' && WILDCARD_TOOL.test(item) ? [takeOut([...at, i], item, { outcome: 'removed' })] : []));
  const to = flipped(kind, value);
  return [to === undefined ? { hand: 'layout' } : setTo(at, value, to)];
}

function serverTrust(vendor, { at, value }) {
  if (typeof at[at.length - 1] === 'number') return takeOut(at, value, { outcome: 'removed' });
  if (value === true) return setTo(at, value, false);
  return vendor === 'codex' ? setTo(at, value, 'prompt') : { hand: 'unconfirmed' };
}

function askInstead(recipe, source, { at, value, ...spot }, lists) {
  const narrower = recipe.rules ? lists.narrowerRule(source, { at, value, ...spot }) : null;
  if (!narrower) return setTo(at, value, recipe.asks, { outcome: 'decision', value: recipe.asks });
  const rule = at.slice(0, -1);
  return takeOut(rule, valueAt(source.doc, rule), { outcome: 'narrower-rule', value: recipe.asks, narrower });
}

function movedRule(source, spot, lists) {
  const { entry, ...outcome } = lists.move(source, spot);
  const step = takeOut(spot.at, entryText(spot.value) ?? spot.value, outcome);
  if (entry === undefined) return step;
  return { ...step, edits: [...step.edits, { add: outcome.list, value: entry }], to: { at: outcome.list, value: entryText(entry) } };
}

export function decide(vendor, source, spot, lists) {
  const { kind, at, value } = spot;
  if (BY_HAND[kind]) return [{ hand: BY_HAND[kind] }];
  if (kind === 'trust') return [serverTrust(vendor, spot)];
  if (kind === 'mode') {
    const asks = askingMode(vendor, at, source.file);
    return [asks === null ? { hand: 'unconfirmed' } : setTo(at, value, asks, { outcome: 'mode', value: asks })];
  }
  if (!isRuleKind(kind)) return turnedOff(spot);
  if (spot.rule && spot.graded < spot.rule.parts) return [{ hand: 'mixed' }];
  const recipe = askingDecision(vendor, at);
  if (recipe) return [askInstead(recipe, source, spot, lists)];
  if (typeof at[at.length - 1] === 'number') return [movedRule(source, spot, lists)];
  if (value === true || (isObj(value) && value.approve === true)) {
    const list = at[at.length - 2];
    return [{ edits: [{ drop: at }], from: { at, value }, to: null, outcome: { outcome: EDITOR_FILES.test(String(list)) ? 'editor' : 'removed' } }];
  }
  return [{ hand: typeof value === 'string' && DECISION_WORD.test(value) ? 'unconfirmed' : 'layout' }];
}
