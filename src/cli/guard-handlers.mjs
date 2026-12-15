// The hook handlers an agent runs. `nofly protect` / `nofly install-hook` wire them up; they are
// not run by hand. Each entry says what it screens and which Claude Code event runs it.
export const GUARD_HANDLERS = {
  'tool-guard': ['each tool call before it runs (shell commands, file writes, MCP calls), and can block it', 'PreToolUse'],
  'result-guard': ['what a tool returned before the agent reads it (injected instructions, leaked credentials)', 'PostToolUse'],
  'prompt-guard': ['each prompt before the agent sees it', 'UserPromptSubmit'],
  'plan-guard': ['a plan when the agent asks to leave plan mode', 'PreToolUse on ExitPlanMode'],
  'session-guard': ['the session at its start, and tells the agent how much protection is running', 'SessionStart'],
  'context-guard': ['instruction and memory files as they are loaded into the session', 'InstructionsLoaded'],
  'answer-guard': ["the agent's final answer, for credentials it printed", 'Stop'],
  'elicitation-guard': ['requests for input that an MCP server sends to the person', 'Elicitation'],
};

export const GUARD_COMMANDS = new Set(Object.keys(GUARD_HANDLERS));
