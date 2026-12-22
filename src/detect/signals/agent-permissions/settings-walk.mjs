import { gradeSwitch, gradeTerminalAutoApprove } from './auto-approve-switches.mjs';
import { PRIORITY_CHILD, gradeExec, gradeGrant, gradePermissionMap, gradeRuleNode, gradeSandbox, gradeZedToolPermissions } from './grant-graders.mjs';
import { ANYWHERE_FS_KEYS, COMMAND_LIST_KEYS, DIRECTORY_KEYS, ENV_LIST_KEYS, ENV_PARENT, EXEC_LIST_KEYS, FS_KEYS, FS_PARENT, INBOUND_KEYS, NET_PARENT, OUTBOUND_KEYS, PATH_LIST_PARENTS, TOOLS_EXEC_KEYS, TOOLS_PARENT, gradeDirectories, gradeEnvList, gradeFsList, gradeNetList, gradeVendorKey } from './list-graders.mjs';
import { SKIP_SUBTREES, commandOf, eachEntry, leafNorm, norm, truthy } from './permission-vocabulary.mjs';

import { FULL_MODE_KEYS, MODE_KEYS, gradeMode } from './risky-modes.mjs';
import { MAX_ARRAY_OBJECTS, MAX_DEPTH, MAX_NODES } from './settings-json.mjs';

export const TOGGLE_CONTAINER =/^(?:autoapprovalsettings|autoapprove|autorun|autoexecute|yolo|yolomode|fullauto|autoaccept)$/;

const CONTROL_CONTAINER = /^(?:\w*sandbox\w*|\w*guard\w*|\w*firewall\w*|filesystem|fs|network\w*|security\w*|safety\w*|protection\w*|permissions?|approvals?|confirmations?|policy|policies)$/;

const TERMINAL_APPROVE_KEYS = new Set(['chattoolsterminalautoapprove', 'terminalautoapprove', 'chatagentterminalautoapprove', 'chatagentterminalallowlist', 'githubcopilotchatagentterminalallowlist']);

export function ordered(node                     )                  {
  const rank = ([k, v]               ) => (!v || typeof v !== 'object' ? 0 : PRIORITY_CHILD.test(leafNorm(k)) ? 1 : 2);
  return Object.entries(node).sort((a, b) => rank(a) - rank(b));
}

export function walk(ctx     , node     , depth        , trail          , budget               , inert = false, path = trail) {
  if (!node || typeof node !== 'object') return;
  if (depth > MAX_DEPTH || budget.n >= MAX_NODES) {
    ctx.truncated = true;
    return;
  }
  budget.n++;
  if (Array.isArray(node)) {
    if (node.length > MAX_ARRAY_OBJECTS) ctx.truncated = true;
    node.slice(0, MAX_ARRAY_OBJECTS).forEach((el, index) => {
      if (el && typeof el === 'object' && !Array.isArray(el)) walk(ctx, el, depth + 1, trail, budget, inert, [...path, index]);
    });
    return;
  }
  const parent = leafNorm(trail[trail.length - 1] ?? '');
  if ((node.enabled === false || node.enable === false) && TOGGLE_CONTAINER.test(parent)) return;
  const off = inert || ((node.enabled === false || node.enable === false) && !!parent && !CONTROL_CONTAINER.test(parent));
  const inFs = FS_PARENT.test(parent);
  const inNet = NET_PARENT.test(parent);
  const inPerms = parent === 'permissions';

  gradeRuleNode(ctx, node, trail, path);
  const rootAllowList = depth === 0 && ['ask', 'exclude', 'deny'].some((s) => Object.prototype.hasOwnProperty.call(node, s));

  for (const [rawKey, value] of ordered(node)) {
    const kFull = norm(rawKey);
    const k = leafNorm(rawKey);
    const where = [...trail, rawKey].join('.');
    ctx.at = [...path, rawKey];

    if (MODE_KEYS.has(k) || FULL_MODE_KEYS.has(kFull)) gradeMode(ctx, rawKey, value, where);
    if (k === 'sandboxmode' || k === 'sandbox' || k === 'defaultpermissions' || k === 'type') gradeSandbox(ctx, rawKey, value, where);

    if (k === 'permission' && !(value && typeof value === 'object' && 'type' in value)) gradePermissionMap(ctx, value, where);
    if (parent === 'toolpermissions') gradeZedToolPermissions(ctx, k, value, where);

    if (ANYWHERE_FS_KEYS[k]) gradeFsList(ctx, rawKey, ANYWHERE_FS_KEYS[k], value, where);
    if (PATH_LIST_PARENTS[parent] && /^(?:allowedpaths|allowpaths|paths)$/.test(k)) gradeFsList(ctx, rawKey, PATH_LIST_PARENTS[parent], value, where);
    if (inFs && typeof value === 'string' && /^(?:read|write)$/i.test(value) && /[\\/~*]|^\.{1,2}$/.test(rawKey)) {
      gradeFsList(ctx, rawKey, value.toLowerCase()                    , rawKey, where);
    }

    if (inNet && k === 'default' && /^allow$/i.test(String(value))) gradeNetList(ctx, rawKey, 'out', ['*'], where);
    if (inNet && k === 'enabled' && truthy(value)) ctx.granted.net = true;
    gradeVendorKey(ctx, parent, k, kFull, rawKey, value, where);

    if ((k === 'allow' && (inPerms || rootAllowList)) || k === 'allowedtools' || (k === 'allowed' && parent === 'tools')) {
      eachEntry(ctx, value, (g) => {
        ctx.allowSample.push(g);
        gradeGrant(ctx, g, where);
      });
    }

    const listy = Array.isArray(value) || typeof value === 'string' || value === true;
    if (inFs && FS_KEYS[k]) gradeFsList(ctx, rawKey, FS_KEYS[k], value, where);
    else if (/^(?:readpaths|writepaths|executepaths|allowread|allowwrite|allowexecute)$/.test(k)) gradeFsList(ctx, rawKey, FS_KEYS[k], value, where);

    if (inNet && OUTBOUND_KEYS.test(k)) gradeNetList(ctx, rawKey, 'out', value, where);
    else if (inNet && INBOUND_KEYS.test(k)) gradeNetList(ctx, rawKey, 'in', value, where);
    else if (listy && /^(?:egress|outbound|alloweddomains|networkallowlist|allowedurls)$/.test(k)) gradeNetList(ctx, rawKey, 'out', value, where);
    else if (listy && /^(?:inbound|ingress)$/.test(k)) gradeNetList(ctx, rawKey, 'in', value, where);
    if (k === 'network' && truthy(value)) ctx.granted.net = true;

    if (ENV_PARENT.test(parent) && ENV_LIST_KEYS.test(k)) gradeEnvList(ctx, rawKey, value, where);

    if ((TOOLS_PARENT.test(parent) && (parent === 'tools' ? TOOLS_EXEC_KEYS : EXEC_LIST_KEYS).test(k)) || COMMAND_LIST_KEYS.test(k) || COMMAND_LIST_KEYS.test(kFull)) {
      eachEntry(ctx, value, (cmd) => gradeExec(ctx, `${where}: ${cmd}`, commandOf(cmd), where, rawKey));
    }

    if (DIRECTORY_KEYS.test(k)) gradeDirectories(ctx, rawKey, value, where);
    if (k === 'projects' && value && typeof value === 'object' && !Array.isArray(value)) {
      const trusted = Object.entries(value                       )
        .filter(([, v]) => norm(v?.trust_level ?? v?.trustLevel ?? '') === 'trusted')
        .map(([p]) => p);
      if (trusted.length) gradeDirectories(ctx, 'trusted_projects', trusted, where);
    }

    if (!off) gradeSwitch(ctx, k, kFull, rawKey, value, where);

    if (value && typeof value === 'object' && !SKIP_SUBTREES.has(k)) {
      if (!Array.isArray(value) && TERMINAL_APPROVE_KEYS.has(kFull)) {
        gradeTerminalAutoApprove(ctx, rawKey, value, where);
        continue;
      }
      walk(ctx, value, depth + 1, [...trail, rawKey], budget, off, [...path, rawKey]);
    }
  }
}

export const SETTINGS_MARKER = /^(?:permissions|permission|defaultmode|defaultpermissionmode|allowedtools|disallowedtools|enableallprojectmcpservers|enabledmcpjsonservers|taskallowautomatictasks|chatmcpautostart|approvalpolicy|approvalmode|defaultapprovalmode|sandboxmode|defaultpermissions|autoapprovalsettings|dangerouslyskippermissions|skipdangerousmodepermissionprompt|filesystem|network|networkpolicy|allowbackgroundexecution|environmentvariables|chattoolsautoapprove|chattoolsglobalautoapprove|chattoolsterminalautoapprove|chatpermissionsdefault|yolo|yolomodetoggled|autoapprove|alwaysallow|alwaysallowexecute|alwaysallowtoolactions|autoapprovalenabled|additionaldirectories|additionalreadwritepaths|writableroots|trustedfolders|shellenvironmentpolicy|toolpermissions|goosemode|yesalways|rule|terminalallowlist|mcpallowlist|allowedcommands|cascadecommandsallowlist|agentautonomy|skippermissionrequests|foldertrust|dangerouslyallowall|ampcommandsallowlist|useyolomode|yoloenableruneverything|yolocommandallowlist)$/;

export function isSettingsNode(node     )          {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return false;
  if (Array.isArray(node.allow) && ['ask', 'exclude', 'deny'].some((k) => Array.isArray(node[k]))) return true;
  if ((node.decision ?? node.effect) !== undefined && (node.toolName ?? node.capability ?? node.tool ?? node.mcpName) !== undefined) return true;
  if (Array.isArray(node.instructions) && node.instructions.some((v         ) => typeof v === 'string' && /^\s*https?:\/\//i.test(v))) return true;
  return Object.entries(node).some(([k, v]) => {
    const n = norm(k);
    if (n === 'permissions') return !!v && typeof v === 'object';
    return SETTINGS_MARKER.test(n) || SETTINGS_MARKER.test(leafNorm(k));
  });
}

export function findSettingsNode(doc     )                                        {
  const queue                                                  = [{ node: doc, trail: [], depth: 0 }];
  let seen = 0;
  while (queue.length && seen++ < MAX_NODES) {
    const { node, trail, depth } = queue.shift() ;
    if (isSettingsNode(node)) return { node, trail };
    if (depth >= 5 || !node || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      for (const el of node.slice(0, MAX_ARRAY_OBJECTS)) if (el && typeof el === 'object' && !Array.isArray(el)) queue.push({ node: el, trail, depth: depth + 1 });
      continue;
    }
    for (const [k, v] of Object.entries(node)) {
      if (v && typeof v === 'object' && !SKIP_SUBTREES.has(leafNorm(k))) queue.push({ node: v, trail: [...trail, k], depth: depth + 1 });
    }
  }
  return null;
}

