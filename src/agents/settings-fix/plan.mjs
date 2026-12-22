import fs from 'node:fs';
import path from 'node:path';
import { settingsFiles } from '../../inventory/agent-posture.mjs';
import { INTERPRETERS, readStateKeys } from '../../inventory/vscode-state.mjs';
import { AGENT_INSTALLERS, noHookNote } from '../installers.mjs';
import { decide } from './decisions.mjs';
import { missingHook, planHook } from './hook-plan.mjs';
import { isLeftAsIs, isRuleKind, riskySettings, valueAt } from './risky-settings.mjs';
import { ruleLists } from './rule-lists.mjs';
import { openSettings, parseSettings, rewriteSettings, writeObstacle } from './settings-docs.mjs';
import { withEdits } from './settings-edits.mjs';
import { masked, outcomeOf, reasonFor, riskOf, settingName } from './wording.mjs';

const PROXY_AGENTS = new Set(['aider']);
const HOOK = { setting: 'hooks', value: 'NoFly Firewall Hook' };

const untouched = (file, keys) => readStateKeys(file, keys, { touch: false });

function realPath(file) {
  try {
    return fs.realpathSync(file);
  } catch {
    return path.resolve(file);
  }
}

const named = (end) => end && { setting: settingName(end.at), value: masked(end.value) };

function settingAt({ doc }, { kind, at, value, rule }) {
  const holder = at.slice(0, -1);
  const inRule = rule || (typeof holder[holder.length - 1] === 'number' && (isRuleKind(kind) || kind === 'broad'));
  if (inRule) return named({ at: holder, value: valueAt(doc, holder) });
  return named({ at: typeof at[at.length - 1] === 'number' ? holder : at, value });
}

class FixPlan {
  constructor({ home, own, project, projects, readState }) {
    const { uid, gid } = own ? {} : fs.statSync(home);
    Object.assign(this, { home, own, person: own ? null : { uid, gid }, project, projects, readState, drafts: new Map(), byHand: [], unread: [], risky: [], notes: [] });
  }

  rootOf(scope) {
    return scope === 'project' ? this.project : this.home;
  }

  leave(agent, source, spot, reason, details = {}) {
    const { file, scope = 'user' } = source;
    const what = spot?.at ? settingAt(source, spot) : { setting: null, value: null };
    const why = [spot && riskOf(spot), reasonFor(reason, { name: agent.name, ...details })].filter(Boolean).join(' ');
    this.byHand.push({ agent: agent.key, file, scope, kind: spot?.kind ?? null, ...what, reason, why });
  }

  draft(agent, { file, scope = 'user' }, start) {
    const place = realPath(file);
    if (!this.drafts.has(place)) this.drafts.set(place, { file, scope, agents: [], changes: [], parts: [], seen: new Set(), ...start });
    const draft = this.drafts.get(place);
    if (!draft.agents.includes(agent.key)) draft.agents.push(agent.key);
    return draft;
  }

  openDatabase(agent, src) {
    const read = this.readState(src.file, src.dbKeys);
    if (read.state === 'absent') return null;
    if (read.state !== 'read') {
      this.unread.push({ agent: agent.key, file: src.file, scope: src.scope, partly: true, why: `NoFly could not read the settings ${agent.name} keeps in this database, so it did not check them.` });
      return null;
    }
    const spots = read.values.flatMap(({ json }) => riskySettings(agent.vendor, { file: src.file }, INTERPRETERS[src.interpret](json)).spots);
    return { ...src, spots, editMode: null, fixed: { reason: 'database' } };
  }

  open(agent, src) {
    if (src.stateDb) return this.openDatabase(agent, src);
    const managed = src.scope === 'managed';
    const read = openSettings(src.file);
    if (read.state === 'absent') return null;
    if (read.state === 'unread') {
      this.unread.push({ agent: agent.key, file: src.file, scope: src.scope, partly: managed, why: reasonFor('unread', read) });
      return null;
    }
    if (read.state === 'unparsed') {
      this.leave(agent, src, null, managed ? 'managed' : 'unparsed', read);
      return null;
    }
    const risky = riskySettings(agent.vendor, src, read.doc);
    const partial = read.state === 'partial';
    if (partial && !risky.spots.length && !managed) this.leave(agent, src, null, 'partial', read);
    if (!risky.complete) this.unread.push({ agent: agent.key, file: src.file, scope: src.scope, partly: true, why: 'It holds more settings than NoFly checks, so some in it were not checked.' });
    const fixed = managed ? { reason: 'managed' } : partial ? { reason: 'partial', format: read.format } : risky.spots.length ? writeObstacle(src.file, this.rootOf(src.scope), this) : null;
    return { ...src, ...read, ...risky, fixed };
  }

  addSettings(agent) {
    const seen = new Set();
    const sources = settingsFiles(agent.vendor, { home: this.home, project: this.project }).flatMap((src) => {
      const place = realPath(src.file);
      if (seen.has(place)) return [];
      seen.add(place);
      const source = this.open(agent, src);
      return source ? [source] : [];
    });
    const lists = ruleLists(agent.vendor, sources, this.projects);
    for (const source of sources) {
      for (const spot of source.spots) {
        if (isLeftAsIs(spot)) this.noteRisky(agent, source, spot);
        else if (source.fixed) this.leave(agent, source, spot, source.fixed.reason, source.fixed);
        else {
          for (const step of decide(agent.vendor, source, spot, lists)) {
            if (step.hand) this.leave(agent, source, spot, step.hand);
            else this.change(agent, source, spot, step);
          }
        }
      }
    }
  }

  noteRisky(agent, source, spot) {
    if (spot.severity !== 'CRITICAL' && spot.severity !== 'HIGH') return;
    this.risky.push({ agent: agent.key, file: source.file, scope: source.scope, ...settingAt(source, spot) });
  }

  change(agent, source, spot, { edits, from, to, outcome }) {
    const draft = this.draft(agent, source, { format: source.format, before: source.text, base: source.text });
    const place = JSON.stringify(edits[0].set ?? edits[0].drop);
    if (draft.seen.has(place)) return;
    draft.seen.add(place);
    const why = [riskOf(spot), outcomeOf(outcome && { ...outcome, file: source.file, home: this.home })].filter(Boolean).join(' ');
    draft.changes.push({ agent: agent.key, kind: spot.kind, from: named(from), to: named(to), why, edits, refuse: () => this.leave(agent, source, spot, 'layout') });
  }

  addHook(agent) {
    const without = noHookNote(agent.key);
    if (without) this.notes.push({ agent: agent.key, text: without });
    const missing = AGENT_INSTALLERS[agent.key] ? missingHook(agent.key, this) : null;
    if (!missing) return;
    const plan = PROXY_AGENTS.has(agent.key) ? { refused: { file: missing, reason: 'proxy' } } : planHook(agent.key, missing, this);
    if (!plan) return;
    if (plan.refused) {
      const { file, reason, ...details } = plan.refused;
      this.leave(agent, { file }, { kind: 'hook' }, reason, details);
      return;
    }
    if (plan.note) this.notes.push({ agent: agent.key, text: plan.note });
    for (const { file, before, text, mode } of plan.writes) {
      const draft = this.draft(agent, { file }, { before });
      Object.assign(draft, { base: text, after: text, mode });
      if (file === plan.main) draft.changes.push({ agent: agent.key, kind: 'hook', from: null, to: HOOK, why: riskOf({ kind: 'hook' }) });
      else draft.parts.push({ agent: agent.key, text: text === null ? 'The old NoFly hook file is removed.' : 'It belongs to the NoFly firewall hook.' });
    }
  }

  write(draft) {
    const wanted = draft.changes.filter((change) => change.edits);
    if (!wanted.length) return;
    const { doc } = parseSettings(draft.base, draft.format);
    const rewritten = (changes) => rewriteSettings(draft.base, draft.format, withEdits(doc, changes.flatMap((change) => change.edits)));
    let kept = wanted;
    let text = rewritten(wanted);
    if (text === null) {
      kept = [];
      for (const change of wanted) {
        const next = rewritten([...kept, change]);
        if (next === null) change.refuse();
        else {
          kept.push(change);
          text = next;
        }
      }
      draft.changes = draft.changes.filter((change) => !change.edits || kept.includes(change));
    }
    if (kept.length) draft.after = text;
  }

  finish(agents) {
    const drafts = [...this.drafts.values()];
    for (const draft of drafts) this.write(draft);
    const { home, own, project, byHand, unread, risky, notes } = this;
    return {
      home, own, project, agents, byHand, unread, risky, notes,
      files: drafts.filter(({ before, after }) => after !== undefined && after !== before).map(({ file, scope, agents: keys, before, after, mode, changes, parts }) => ({
        file, scope, agents: keys, created: before === null, before, after, mode, parts,
        changes: changes.map(({ agent, kind, from, to, why }) => ({ agent, kind, from, to, why })),
      })),
    };
  }
}

export function planSettingsFix({ agents, home, own = true, project = null, projects = () => [], readState = untouched }) {
  const plan = new FixPlan({ home, own, project, projects, readState });
  for (const agent of agents) {
    plan.addSettings(agent);
    plan.addHook(agent);
  }
  return plan.finish(agents);
}

export function fixCounts(plan, agent = null) {
  const mine = (entry) => agent === null || entry.agent === agent;
  return {
    changes: plan.files.flatMap((file) => file.changes).filter(mine).length,
    left: plan.byHand.filter(mine).length + plan.unread.filter((entry) => mine(entry) && !entry.partly).length,
  };
}
