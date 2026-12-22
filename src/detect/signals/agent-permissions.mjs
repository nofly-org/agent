import { push } from './agent-permissions/permission-vocabulary.mjs';

import { MAX_DEPTH, MAX_NODES, duplicateKeys, looksLikeAgentSettings, parseSettingsText } from './agent-permissions/settings-json.mjs';
import { findSettingsNode, walk } from './agent-permissions/settings-walk.mjs';

export { UNSCOPED, WILDCARD_TOOL, aliasTool, classifyTool, commandOf, norm, pathScope } from './agent-permissions/permission-vocabulary.mjs';

export { parseGrant } from './agent-permissions/risky-modes.mjs';
export { duplicateKeys, looksLikeAgentSettings, normalizePath, parseSettingsText, stripJsonc } from './agent-permissions/settings-json.mjs';

export { findSettingsNode } from './agent-permissions/settings-walk.mjs';

const gradingContext = () => ({
  issues: [],
  granted: { exec: false, write: false, net: false, read: false },
  wildcardTools: false,
  approvalOff: false,
  envExposed: false,
  mcpTrustIdx: [],
  allowSample: [],
});

export function traceAgentSettings(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { spots: [], complete: true };
  const ctx = { ...gradingContext(), trace: [] };
  walk(ctx, doc, 0, [], { n: 0 });
  return { spots: ctx.trace, complete: !ctx.truncated };
}

export function analyzeAgentSettings(doc     , text         )                    {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return [];
  if (!findSettingsNode(doc)) return [];

  const ctx      = gradingContext();
  walk(ctx, doc, 0, [], { n: 0 });

  if (ctx.truncated) {
    push(ctx, {
      severity: 'MEDIUM',
      label: `Agent settings only partially graded - the document nests deeper than ${MAX_DEPTH} levels or holds more than ${MAX_NODES} objects, and grants past that point were not read`,
      sample: 'document shape',
      class: 'MISSING_CONTROL',
      fix: 'No real agent settings file has this shape. Find out what generated it; flatten it to the vendor schema and re-scan.',
    });
  }

  for (const i of ctx.mcpTrustIdx) {
    const issue = ctx.issues[i];
    if (!issue || (!ctx.wildcardTools && !ctx.approvalOff)) continue;
    issue.severity = 'CRITICAL';
    issue.label +=
      ' - and with ' + (ctx.wildcardTools ? 'every tool pre-approved' : 'approvals off') +
      ', a malicious repo gets its own server started AND its tools called with no prompt at any step';
  }

  const g = ctx.granted;
  if ((g.read || g.exec) && g.net && (g.exec || g.write)) {
    const execEgress = g.exec && g.net;
    push(ctx, {
      severity: ctx.approvalOff || ctx.wildcardTools || (execEgress && g.read) ? 'CRITICAL' : 'HIGH',
      label: execEgress
        ? 'Agent allowlist grants the lethal trifecta (process execution + outbound network' + (g.read ? ' + file read' : '') + ') with no approval step - ' +
          'a single injected instruction can open a reverse shell or ship any file it reads to an external server'
        : 'Agent allowlist grants the lethal trifecta (broad read + network egress + execution/write) with no approval step - ' +
          'a single prompt injection reaches exfiltration unassisted',
      sample: ctx.allowSample.slice(0, 6).join(', ') || 'read + network + execute',
      class: 'OVER_PERMISSIONED',
      fix: 'Break the combination: remove network egress, or scope read to the project and require approval for execution.',
    });
  }

  if (ctx.envExposed && g.net) {
    push(ctx, {
      severity: 'HIGH',
      label: 'Credential theft path: secret environment variables readable AND outbound network allowed - the model can read a key and send it out in the same turn',
      sample: 'environment + outbound network',
      class: 'OVER_PERMISSIONED',
      fix: 'Remove secrets from the agent environment, or restrict egress to named hosts that cannot receive arbitrary data.',
    });
  }

  if (text) {
    const dups = duplicateKeys(text);
    if (dups.length) {
      push(ctx, {
        severity: 'MEDIUM',
        label: `Duplicate keys in agent settings (${dups.slice(0, 5).map((d) => d.where).join(', ')}) - a reviewer reads the first value while the agent's JSON parser keeps the last, so a later entry can silently replace a safe one`,
        sample: `"${dups[0].key}"`,
        class: 'INSECURE_CONFIG',
        key: dups[0].key,
        where: dups[0].where,
        fix: 'Remove the duplicates so each setting appears once; the value that stays is the one the agent enforces.',
      });
    }
  }

  return ctx.issues;
}

export function analyzeAgentPermissions(text        )                    {
  if (!looksLikeAgentSettings(text)) return [];
  const parsed = parseSettingsText(text);
  return parsed ? analyzeAgentSettings(parsed.doc, parsed.text) : [];
}

