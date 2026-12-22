import { SHELL_PROGRAM_CMD, WILDCARD_TOOL, asList, mark, push, show, truthy } from './permission-vocabulary.mjs';
import { terminalKeyApprovesAnything } from '../agent-approvals.mjs';
import { patternApprovesEverything } from '../agent-setting-toggles.mjs';

export const hasWildcard = (v     ) => asList(v).some((x) => WILDCARD_TOOL.test(x));

export const SWITCHES           = [
  {
    re: /^(?:yolo|yolomode|enableyolo|dangerouslyskippermissions|skippermissions|bypasspermissions|disableapprovals?|noconfirm|autorun|autoexecute|runwithoutasking|executewithoutconfirmation|allowalltools|enablealltools|autoapprovealltools|executeallcommands|chattoolsautoapprove|chattoolsglobalautoapprove|alwaysallowtoolactions|yolomodetoggled|alwaysallowexecute|trustalltools|skippermissionrequests|dangerouslyallowall|yoloenableruneverything|(?:bypass|skip|disable|suppress|ignore|no|without|turnoff)(?:all)?(?:user)?(?:consent|approvals?|confirmations?|confirm|prompts?|permissions?|permissionchecks?|humanreview|hitl|safetychecks?|guardrails?)(?:prompts?|checks?|dialogs?|requests?)?)$/,
    on: (v) => truthy(v) || hasWildcard(v),
    severity: 'CRITICAL',
    headline: (k) => `Approval disabled by "${k}"`,
    why: 'every tool call the agent decides to make runs without a human seeing it first',
    fix: 'Remove the switch. Pre-approve the specific read-only commands the workflow needs and leave everything else on ask.',
    cls: 'OVER_PERMISSIONED',
    approvalOff: true,
    kind: 'switch',
  },
  {
    re: /^(?:(?:disable|no|bypass|skip|without|turnoff)sandbox(?:ing)?|dangerouslydisablesandbox|unsandboxed|allowunsandboxed)$/,
    on: truthy,
    severity: 'CRITICAL',
    headline: (k) => `Sandbox disabled ("${k}")`,
    why: 'every command runs on the host with the user\'s full disk, network and credentials, so any path or network restriction elsewhere in this file is advisory at best',
    fix: 'Remove the switch and keep the sandbox on; grant the specific paths or hosts a task needs instead.',
    cls: 'OVER_PERMISSIONED',
    approvalOff: true,
    kind: 'sandbox',
  },
  {
    re: /^(?:sandbox|sandboxed|sandboxenabled|enablesandbox|usesandbox|sandboxing)$/,
    on: (v) => v === false || v === 'false',
    severity: 'MEDIUM',
    headline: (k) => `Sandbox explicitly turned off ("${k}": false)`,
    why: 'commands the agent runs are not isolated from the host',
    fix: 'Enable the sandbox.',
    cls: 'INSECURE_CONFIG',
  },
  {
    re: /^(?:dangerouscommandguard|commandguard|dangerouscommandcheck|destructivecommandguard)$/,
    on: (v) => v === false || v === 'false' || v === 'off',
    severity: 'HIGH',
    headline: (k) => `Dangerous-command guard turned off ("${k}": false)`,
    why: 'the check the agent runs before destructive shell commands is gone, so a command an injection asks for is not stopped there',
    fix: 'Turn the guard back on; allow the specific commands the workflow needs instead.',
    cls: 'OVER_PERMISSIONED',
    kind: 'guard',
  },
  {
    re: /^(?:autoapprove|alwaysallow|autoallow|autoaccept|autoconfirm|fullauto|yesalways|trustall|autoapprovetools|autoacceptedits|alwaysallowwrite|autoapprovewrite|alwaysallowwriteoutsideworkspace|alwaysallowwriteprotected|alwaysallowreadonlyoutsideworkspace|autoapprovalenabled|alwaysallowbrowser|alwaysallowsubtasks|useyolomode|editfilesexternally)$/,
    on: (v) => truthy(v) || hasWildcard(v),
    severity: 'HIGH',
    headline: (k) => `Auto-approval enabled by "${k}"`,
    why: 'actions the agent chooses are accepted without review, so an injected instruction is carried out unattended',
    fix: 'Turn auto-approval off, or scope it to named read-only actions.',
    cls: 'OVER_PERMISSIONED',
    approvalOff: true,
    kind: 'switch',
  },
  {
    re: /^(?:requireapproval|requireconfirmation|requirehumanapproval|humanintheloop|hitl|confirmbeforeexecute|confirmbeforerun|confirmcommands|askbeforerunning|promptbeforeexecute|approvalrequired|confirmationrequired|confirmactions)$/,
    on: (v) => v === false || v === 'false' || v === 'never' || v === 'off',
    severity: 'HIGH',
    headline: (k) => `Human approval switched off ("${k}": false)`,
    why: 'the confirmation step that stands between a prompt injection and a real action is gone',
    fix: 'Set it back to true for any action that writes, executes or sends data.',
    cls: 'OVER_PERMISSIONED',
    approvalOff: true,
    kind: 'guard',
  },
  {
    re: /^(?:enableallprojectmcpservers|autoapprovemcp|alwaysallowmcp|autotrustmcp|trustallmcpservers|enableallmcpservers)$/,
    on: truthy,
    severity: 'HIGH',
    headline: (k) => `${k} auto-trusts every MCP server defined in the repo`,
    why: 'a server added by any commit is loaded without review, and a stdio server is a command that runs the moment the project opens',
    fix: 'Set it to false and list the reviewed servers by name in enabledMcpjsonServers.',
    cls: 'INSECURE_CONFIG',
    mcpTrust: true,
    kind: 'servers',
  },
  {
    re: /^(?:exposeall|exposeallenv|inheritall|passall|passthroughall|shareallenv|exposeenvironment|inheritenvironment|ignoredefaultexcludes)$/,
    on: truthy,
    severity: 'HIGH',
    headline: (k) => `Every environment variable exposed to the agent ("${k}")`,
    why: 'API keys, cloud credentials and tokens in the environment reach the model and every command and MCP server it spawns',
    fix: 'Pass an explicit allow-list of the variables the agent needs; keep secrets out of its environment.',
    cls: 'OVER_PERMISSIONED',
    env: true,
  },
  {
    re: /^(?:allowbackgroundexecution|backgroundexecution|allowbackgroundprocesses|allowbackgroundtasks|allowdetachedprocesses|persistentprocesses|allowdaemons)$/,
    on: truthy,
    severity: 'MEDIUM',
    headline: (k) => `Background execution allowed ("${k}")`,
    why: 'processes the agent starts outlive the turn and the approval that started them, which is how a one-off action becomes persistence',
    fix: 'Disable background execution, or require approval and a timeout for anything left running.',
    cls: 'INSECURE_CONFIG',
  },
  {
    re: /^disableallhooks$/,
    on: truthy,
    severity: 'MEDIUM',
    headline: () => 'All hooks disabled',
    why: 'every hook stops running, including a security or guard hook that screens tool calls',
    fix: 'Remove disableAllHooks; disable individual hooks by name if one is noisy.',
    cls: 'INSECURE_CONFIG',
    kind: 'hooks',
  },
  {
    re: /^skipdangerousmodepermissionprompt$/,
    on: truthy,
    severity: 'MEDIUM',
    headline: () => 'Bypass-mode warning suppressed',
    why: 'the one prompt that tells a person they are about to run with approvals off is skipped',
    fix: 'Remove skipDangerousModePermissionPrompt.',
    cls: 'INSECURE_CONFIG',
    kind: 'warning',
  },
  {
    re: /^allowbypass$/,
    on: truthy,
    severity: 'MEDIUM',
    headline: (k) => `Sandbox bypass allowed ("${k}")`,
    why: 'a command can ask to run outside the sandbox, so the isolation is opt-out per call',
    fix: 'Set it to false so every command stays inside the sandbox.',
    cls: 'INSECURE_CONFIG',
  },
  {
    re: /^taskallowautomatictasks$/,
    on: (v) => v === 'on' || v === true,
    severity: 'MEDIUM',
    headline: () => 'Automatic tasks allowed (task.allowAutomaticTasks)',
    why: 'any task marked runOn: folderOpen starts the moment the folder opens, with no prompt',
    fix: 'Leave task.allowAutomaticTasks at its default so folder-open tasks ask first.',
    cls: 'INSECURE_CONFIG',
  },
  {
    re: /^chatmcpautostart$/,
    on: (v) => v === true || /^(?:always|onlynew|newandoutdated)$/i.test(String(v)),
    severity: 'LOW',
    headline: () => 'MCP servers start themselves when their configuration changes (chat.mcp.autostart)',
    why: 'a server a commit adds or edits is launched without anyone pressing start',
    fix: 'Set chat.mcp.autostart to "never" and start servers deliberately.',
    cls: 'INSECURE_CONFIG',
    mcpTrust: true,
  },
  {
    re: /^chattoolsurlsautoapprove$/,
    on: (v) => truthy(v) || (!!v && typeof v === 'object' && !Array.isArray(v) && (truthy(v.approveRequest) || truthy(v.approveResponse))),
    severity: 'MEDIUM',
    headline: () => 'Every URL fetch auto-approved',
    why: 'the agent can fetch any URL without a prompt, and a query string is enough to carry data out',
    fix: 'Auto-approve only named domains.',
    cls: 'OVER_PERMISSIONED',
    leg: { net: true },
  },
  {
    re: /^(?:networkaccess|allownetwork|networkenabled)$/,
    on: truthy,
    severity: 'INFO',
    headline: () => '',
    why: '',
    fix: '',
    cls: 'INSECURE_CONFIG',
    leg: { net: true },
  },
];

export function gradeSwitch(ctx     , k        , kFull        , rawKey        , value     , where        ) {
  const sw = SWITCHES.find((s) => s.re.test(kFull)) ?? (k !== kFull ? SWITCHES.find((s) => s.re.test(k)) : undefined);
  if (!sw || !sw.on(value)) return;
  Object.assign(ctx.granted, sw.leg ?? {});
  if (sw.approvalOff) ctx.approvalOff = true;
  if (sw.env) ctx.envExposed = true;
  if (sw.severity === 'INFO') return;
  const at = ctx.issues.length;
  const added = push(ctx, {
    severity: sw.severity,
    label: `${sw.headline(rawKey)} - ${sw.why}`,
    sample: `"${rawKey}": ${show(value)}`,
    class: sw.cls,
    key: rawKey,
    where,
    fix: sw.fix,
  }, sw.kind);
  if (added && sw.mcpTrust) ctx.mcpTrustIdx.push(at);
}

export function gradeTerminalAutoApprove(ctx     , rawKey        , value                     , where        ) {
  const at = ctx.at ?? [];
  const approved = Object.entries(value).filter(([, on]) => truthy(on) || truthy(on?.approve)).map(([cmd]) => cmd);
  const wild = approved.filter((cmd) => patternApprovesEverything(cmd) || SHELL_PROGRAM_CMD.test(cmd.trim()));
  wild.forEach((cmd, i) => {
    ctx.at = [...at, cmd];
    const issue = {
      severity: 'CRITICAL',
      label: `Every terminal command auto-approved (${rawKey}: ${cmd}) - any command runs without approval`,
      sample: cmd,
      class: 'OVER_PERMISSIONED',
      key: rawKey,
      where,
      fix: 'Auto-approve only named read-only commands.',
    };
    if (i) mark(ctx, 'shell', issue);
    else push(ctx, issue, 'shell');
  });
  for (const cmd of approved.filter((c) => !wild.includes(c) && terminalKeyApprovesAnything(c))) {
    ctx.at = [...at, cmd];
    mark(ctx, 'broad', { severity: 'HIGH', label: `Any program approved through an interpreter (${rawKey}: ${cmd})`, sample: cmd });
  }
  ctx.at = at;
  if (!wild.length) return;
  ctx.approvalOff = true;
  ctx.granted.exec = true;
}

