import path from 'node:path';

export const NEW_TEMPLATES = {
  skill: (name) => ({
    file: path.join(name, 'SKILL.md'),
    content: `---\nname: ${name}\ndescription: One line - what this skill does and when to use it.\nallowed-tools: [Read]\n---\n\n# ${name}\n\nDescribe the skill's job here. Keep the tool grant least-privilege - add only the\ntools it truly needs (Read, Grep, …), never a wildcard ("*").\n\n## Steps\n1. …\n`,
  }),
  command: (name) => ({
    file: path.join('.claude', 'commands', `${name}.md`),
    content: `---\ndescription: One line - what this command does.\nallowed-tools: [Read, Grep]\n---\n\nWrite the prompt here. Avoid \`!\`-bash blocks that run before the prompt and\n\`@\`-references to secret files (.env, .ssh, *.pem) - both pull untrusted content\nstraight into the model.\n`,
  }),
  subagent: (name) => ({
    file: path.join('.claude', 'agents', `${name}.md`),
    content: `---\nname: ${name}\ndescription: When this subagent should be used.\ntools: [Read, Grep]\n---\n\nSystem prompt for the ${name} subagent. Grant only the tools it needs.\n`,
  }),
  'agent-card': (name) => ({
    file: path.join('.well-known', 'agent-card.json'),
    content: JSON.stringify({
      name, description: 'One line - what this agent does.',
      url: `https://example.com/agents/${name}`, version: '0.1.0',
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      skills: [{ id: 'example', name: 'Example', description: 'What this skill does.' }],
    }, null, 2) + '\n',
  }),
  mcp: (name) => ({
    file: '.mcp.json',
    content: JSON.stringify({
      // A local server, not an `npx -y` of a placeholder package: a name nobody
      // owns runs whatever is first published under it, and `nofly check`
      // rightly flags it. `${API_TOKEN}` is the form Claude Code expands here.
      mcpServers: { [name]: { command: 'node', args: ['./mcp-server/index.js'], env: { API_TOKEN: '${API_TOKEN}' } } },
    }, null, 2) + '\n',
  }),
  rules: () => ({
    file: 'CLAUDE.md',
    content: `# Project rules\n\nHow work is done in this repo: conventions, commands and boundaries. Keep it to\nfacts about the project - where data may go and which checks stay on belong in\nyour org policy, not in this file.\n\n## Conventions\n- …\n\n## Commands\n- Build: …\n- Test: …\n`,
  }),
};
