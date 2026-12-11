import path from 'node:path';
import { GATE_KINDS } from '../gate/environment.mjs';

const ENROLLED_SENDS = (what) => `If this machine is enrolled (nofly init), ${what} also sent to the NoFly server, secrets masked.`;

export const MCP_TOOLS = [
  {
    name: 'nofly_check',
    description: `Check the AI agent files under a path (MCP configs, skills, commands, hooks, rules, memory) for security problems. Returns findings with file, line, severity and an ALLOW/FLAG/BLOCK verdict. ${ENROLLED_SENDS('each file is')}`,
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'File or folder to check (default: the workspace).' } },
    },
  },
  {
    name: 'nofly_scan_models',
    description: 'Find the AI models the code loads (from_pretrained, hf_hub_download and similar) and look each up in the NoFly Model Index. Returns each model\'s verdict, findings and the load arguments that make it safe. The model names are sent to the NoFly server; on a machine not enrolled (nofly init), only on-machine checks run.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'File or folder to scan (default: the workspace).' } },
    },
  },
  {
    name: 'nofly_fix',
    description: 'Return a minimal security fix for one AI agent file; apply=true also saves it over the file. The NoFly server makes the fix, so the file is sent there, secrets masked; a machine not enrolled (nofly init) gets on-machine guidance instead.',
    inputSchema: {
      type: 'object',
      properties: {
        file: { type: 'string', description: 'Path of the file to fix.' },
        apply: { type: 'boolean', description: 'Save the fix over the file (default: false, return it only).' },
      },
      required: ['file'],
    },
  },
  {
    name: 'nofly_explain',
    description: `Explain the findings in one AI agent file: why each matters, how it could be exploited, and whether it is likely a false positive. ${ENROLLED_SENDS('the file is')}`,
    inputSchema: {
      type: 'object',
      properties: { file: { type: 'string', description: 'Path of the file to explain.' } },
      required: ['file'],
    },
  },
  {
    name: 'nofly_review_change',
    description: `Review content before writing it: pass the proposed content and its target path, get an ALLOW/FLAG/BLOCK verdict with findings and line numbers; nothing is written. Use it before writing any AI agent file (MCP config, skill, command, hook, rules, memory). ${ENROLLED_SENDS('the content is')}`,
    inputSchema: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'The full proposed file content.' },
        path: { type: 'string', description: 'The path it will be written to; it decides which checks apply.' },
        kind: { type: 'string', enum: GATE_KINDS, description: 'What the file is, when the path does not say (workflow: a CI file that runs an agent; framework: a CrewAI, ADK, AutoGen, Langflow, Flowise or Dify file).' },
      },
      required: ['content', 'path'],
    },
  },
  {
    name: 'nofly_rules',
    description: 'List what NoFly\'s runtime firewall will refuse in this workspace, from what the repo contains plus any org policy. Read it before writing commands, configs or agent files. If this machine is enrolled (nofly init), the org policy comes from the NoFly server, which receives the workspace path.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Workspace folder (default: the workspace).' } },
    },
  },
  {
    name: 'nofly_review_plan',
    description: 'Threat-model a plan before building it: returns the attack paths it would open (untrusted input reaching a command, secrets reaching the network, and so on) and the safeguards to build in. Use it for plans touching untrusted input, credentials, agent tools or side effects. Runs locally; nothing is sent.',
    inputSchema: {
      type: 'object',
      properties: { plan: { type: 'string', description: 'The plan as prose: the steps, and what each reads and does.' } },
      required: ['plan'],
    },
  },
];

const workspacePath = (value, cwd) => path.resolve(cwd, String(value ?? '') || '.');

export function mcpToolInvocation(name, rawArguments, cwd = process.cwd()) {
  const args = rawArguments && typeof rawArguments === 'object' ? rawArguments : {};
  if (name === 'nofly_check') return { args: ['check', workspacePath(args.path, cwd)] };
  if (name === 'nofly_scan_models') return { args: ['models', workspacePath(args.path, cwd)] };
  if (name === 'nofly_fix') {
    if (!args.file) return { error: 'nofly_fix requires `file`.' };
    return { args: ['fix', workspacePath(args.file, cwd), ...(args.apply === true ? ['--apply'] : [])] };
  }
  if (name === 'nofly_explain') {
    if (!args.file) return { error: 'nofly_explain requires `file`.' };
    return { args: ['why', workspacePath(args.file, cwd)] };
  }
  if (name === 'nofly_review_change') {
    if (typeof args.content !== 'string' || !args.path) {
      return { error: 'nofly_review_change requires `content` and `path`.' };
    }
    if (args.kind !== undefined && !GATE_KINDS.includes(String(args.kind))) {
      return { error: `nofly_review_change: unknown kind "${String(args.kind)}". Use one of: ${GATE_KINDS.join(', ')}.` };
    }
    return {
      args: ['gate', '--stdin', `--path=${String(args.path).replace(/^-+/, '')}`, ...(args.kind ? [`--kind=${String(args.kind)}`] : [])],
      stdin: args.content,
    };
  }
  if (name === 'nofly_rules') return { args: ['rules', workspacePath(args.path, cwd)] };
  if (name === 'nofly_review_plan') {
    if (typeof args.plan !== 'string' || !args.plan.trim()) {
      return { error: 'nofly_review_plan requires `plan` text.' };
    }
    return { args: ['plan', '-'], stdin: args.plan };
  }
  return { error: `Unknown tool: ${name}` };
}
