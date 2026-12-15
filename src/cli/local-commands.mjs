// Commands that run fully on-machine with no key. `nofly help` and `nofly status` both list
// these, so the two can't disagree again (#96).
export const LOCAL_COMMANDS = [
  'check', 'gate', 'doctor', 'ledger', 'protect', 'design', 'plan', 'corpus', 'rules', 'add',
  'secrets', 'models', 'mcps', 'memory-scan', 'new', 'mcp',
];
