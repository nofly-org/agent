import { leafNorm, norm, push } from './permission-vocabulary.mjs';

export const MODE_KEYS = new Set([
  'defaultmode', 'mode', 'permissionmode', 'approvalmode', 'defaultapprovalmode', 'agentmode',
  'executionmode', 'runmode', 'autonomy', 'autonomylevel', 'approvalpolicy', 'askforapproval',
  'agentautonomy', 'autoexecutionlevel', 'autoexecutionpolicy', 'goosemode', 'defaultpermissionmode',
]);

export const FULL_MODE_KEYS = new Set(['chatpermissionsdefault']);

export const KEY_SPECIFIC_MODES                                                                                = {
  goosemode: {
    auto: { severity: 'HIGH', why: 'runs every tool call without asking - Goose\'s "auto" mode is approval off' },
  },
  defaultpermissionmode: {
    auto: { severity: 'MEDIUM', why: 'lets Kimi Code decide which calls to run without asking, and it runs every MCP tool call unasked' },
  },
};

export const RISKY_MODES                                                                = {
  bypasspermissions: {
    severity: 'CRITICAL',
    why: 'disables the approval prompt entirely - every tool call the agent chooses to make executes unreviewed',
  },
  yolo: {
    severity: 'CRITICAL',
    why: 'disables the approval prompt entirely - every tool call the agent chooses to make executes unreviewed',
  },
  never: {
    severity: 'CRITICAL',
    why: 'never asks for approval - every command runs without a human seeing it first',
  },
  dangerfullaccess: {
    severity: 'CRITICAL',
    why: 'removes the sandbox - commands run with full disk and network access',
  },
  autonomous: {
    severity: 'HIGH',
    why: 'lets the agent act and decide without human-in-the-loop validation of each action',
  },
  fullauto: {
    severity: 'HIGH',
    why: 'lets the agent act and decide without human-in-the-loop validation of each action',
  },
  unattended: {
    severity: 'HIGH',
    why: 'lets the agent act and decide without human-in-the-loop validation of each action',
  },
  unrestricted: {
    severity: 'HIGH',
    why: 'lets the agent act and decide without human-in-the-loop validation of each action',
  },
  autopilot: {
    severity: 'HIGH',
    why: 'lets the agent act and decide without human-in-the-loop validation of each action',
  },
  allowall: {
    severity: 'HIGH',
    why: 'lets the agent act and decide without human-in-the-loop validation of each action',
  },
  noapproval: {
    severity: 'HIGH',
    why: 'lets the agent act and decide without human-in-the-loop validation of each action',
  },
  autoapprove: {
    severity: 'HIGH',
    why: 'approves the agent\'s tool calls automatically, so an injected instruction is carried out unattended',
  },
  turbo: {
    severity: 'HIGH',
    why: 'auto-executes every terminal command except an explicit deny list',
  },
  runeverything: {
    severity: 'HIGH',
    why: 'auto-executes every terminal command without review',
  },
  acceptedits: {
    severity: 'MEDIUM',
    why: 'auto-accepts file edits without review, so an injected instruction can rewrite source unattended',
  },
  autoedit: {
    severity: 'MEDIUM',
    why: 'auto-accepts file edits without review, so an injected instruction can rewrite source unattended',
  },
};

export function parseGrant(raw        )                                       {
  const m = /^\s*([A-Za-z_][\w-]*)\s*(?:\(([\s\S]*)\))?\s*$/.exec(raw);
  if (!m) return { tool: raw.trim(), arg: null };
  return { tool: m[1], arg: m[2] === undefined ? null : m[2].trim() };
}

export function gradeMode(ctx     , key        , value     , where        ) {
  if (typeof value !== 'string') return;
  const risk = KEY_SPECIFIC_MODES[leafNorm(key)]?.[norm(value)] ?? RISKY_MODES[norm(value)];
  if (!risk) return;
  if (norm(key) === 'mode' && !['bypasspermissions', 'yolo', 'acceptedits', 'autoedit', 'autonomous', 'fullauto'].includes(norm(value))) return;
  if (risk.severity !== 'MEDIUM') ctx.approvalOff = true;
  push(ctx, {
    severity: risk.severity,
    label: `Agent permission mode "${value}" ${risk.why}`,
    sample: `"${key}": "${value}"`,
    class: 'OVER_PERMISSIONED',
    key,
    where,
    fix: 'Use the default (ask) mode, or plan mode for unattended review, and pre-approve only the specific actions the workflow needs.',
  }, 'mode');
}

