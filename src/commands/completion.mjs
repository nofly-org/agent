import { KNOWN_FLAGS, VALUE_FLAGS } from '../cli/flags.mjs';
import { COMMANDS } from '../cli/registry.mjs';
import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { dim, red } from '../core/terminal.mjs';

// The *-guard commands are hook handlers agents call; nobody types them.
export const completionCommands = () => [...Object.keys(COMMANDS).filter((name) => !name.endsWith('-guard')), 'admin', 'help', 'version'].sort();
const flags = () => [...KNOWN_FLAGS].sort();

function bash() {
  return `# nofly bash completion. Install: eval "$(nofly completion bash)" in ~/.bashrc
_nofly() {
  local cur=\${COMP_WORDS[COMP_CWORD]} prev=\${COMP_WORDS[COMP_CWORD-1]}
  COMPREPLY=()
  if [[ $COMP_CWORD -eq 1 ]]; then
    COMPREPLY=($(compgen -W "${completionCommands().join(' ')}" -- "$cur"))
    return
  fi
  case $prev in
    ${[...VALUE_FLAGS].sort().map((f) => `--${f}`).join('|')}) return ;;
  esac
  if [[ $cur == --* ]]; then
    COMPREPLY=($(compgen -W "${flags().map((f) => `--${f}`).join(' ')}" -- "$cur"))
  fi
}
complete -o default -F _nofly nofly
`;
}

function zsh() {
  return `#compdef nofly
# nofly zsh completion. Install: nofly completion zsh > "\${fpath[1]}/_nofly"
_nofly() {
  local -a commands flags
  commands=(${completionCommands().join(' ')})
  flags=(${flags().map((f) => `--${f}`).join(' ')})
  if (( CURRENT == 2 )); then
    compadd -a commands
  elif [[ $PREFIX == --* ]]; then
    compadd -a flags
  else
    _files
  fi
}
if [[ $funcstack[1] == _nofly ]]; then _nofly "$@"; else compdef _nofly nofly; fi
`;
}

function fish() {
  const lines = flags().map((f) => `complete -c nofly -l ${f}${VALUE_FLAGS.has(f) ? ' -r' : ''}`);
  return `# nofly fish completion. Install: nofly completion fish > ~/.config/fish/completions/nofly.fish
complete -c nofly -f -n __fish_use_subcommand -a '${completionCommands().join(' ')}'
${lines.join('\n')}
`;
}

export const SHELLS = { bash, zsh, fish };

export function cmdCompletion(_flags, positional) {
  const script = SHELLS[positional[0]];
  if (!script) {
    console.error(red(`✗ Usage: nofly completion <${Object.keys(SHELLS).join('|')}>`));
    console.error(dim('  bash: eval "$(nofly completion bash)" in ~/.bashrc'));
    process.exit(EXIT_USAGE);
  }
  process.stdout.write(script());
}
