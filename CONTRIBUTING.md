# Contributing to NoFly Agent

Thanks for helping make AI tooling safer. This package is the **local-first**
engine behind NoFly: the CLI, the editor extension, the CI gate, and the
runtime firewall all run these same analyzers on-machine.

Everyone taking part is expected to follow the
[Code of Conduct](./CODE_OF_CONDUCT.md).

## Ways to help

You do not need to write code to make NoFly better:

- **Report a false positive.** A scanner that cries wolf gets switched off, so
  an exact snippet of something NoFly wrongly flagged is one of the most useful
  reports there is. Use the
  [False positive form](https://github.com/nofly-org/agent/issues/new?template=false_positive.yml).
- **Point us at an attack we miss.** A public CVE, advisory or write-up for a
  pattern NoFly has no rule for goes in the
  [Missed attack form](https://github.com/nofly-org/agent/issues/new?template=detection_request.yml).
  A way past a rule NoFly *already has* is a vulnerability: report it
  privately (see [SECURITY.md](./SECURITY.md)).
- **Try it on your agent.** `nofly selftest --agent all` reports any tool call
  that reaches no screen on your machine; a gap it finds in an agent's hooks is
  a good bug report.
- **Pick up a small fix.** Issues labelled
  [good first issue](https://github.com/nofly-org/agent/contribute) are scoped
  for a first pull request and name the files involved. Working with a coding
  agent? Point it at [AGENTS.md](./AGENTS.md).
- **Ship a detection for a new advisory.** Once a day the advisory watch
  (`.github/workflows/advisory-watch.yml`) opens a
  [detection issue](https://github.com/nofly-org/agent/issues?q=is%3Aissue+is%3Aopen+label%3Adetection)
  for each new GitHub advisory that affects an MCP server or a coding agent. Each
  one names the package and the affected versions and asks for a test both ways.

## Ground rules

- **Zero runtime dependencies.** The CLI must run with nothing but Node's
  standard library. Do not add anything to `dependencies`. If you reach for a
  package, we almost certainly want a small vendored helper instead - open an
  issue first.
- **Node 18+**, ES modules (`.mjs`).
- **Local-first.** Detection must work fully offline. Network calls (to a NoFly
  backend) are strictly optional enrichment and must degrade gracefully when the
  backend is absent, slow, or down - never hang or fail closed by default.
- **Low false positives.** A noisy scanner gets turned off. New rules must be
  justified against real attack patterns and must not fire on benign code.

## Project layout

`nofly.mjs` at the repo root is only the executable entrypoint. Everything else
lives under `src/`, grouped by what it is responsible for:

| Directory | What it holds |
|-----------|---------------|
| `src/cli/` | Argument parsing, the command registry, help text, `main()` |
| `src/commands/` | One module per user-facing command (`check`, `gate`, `fix`, …) |
| `src/core/` | Config, terminal colours, exit codes, backend client, circuit breaker |
| `src/detect/` | The analyzers. `signals/` is the local gate; `sast/` is source scanning |
| `src/gate/` | Turning analyzer output into a gate result: policy, suppression, SARIF |
| `src/guard/` | The runtime firewall hook handlers (`tool-guard`, `result-guard`, …) |
| `src/agents/` | Per-agent hook installation (Claude Code, Cursor, Gemini, …). `settings-fix/` plans, applies and undoes what `nofly doctor --fix` changes in an agent's settings |
| `src/inventory/` | Discovering AI tooling, artifacts and keys on a machine |
| `src/mcp/` | The MCP server NoFly exposes, and the stdio shim that guards others |
| `src/models/` | Model reference collection and Model Index lookup |
| `src/rules/` | Generating the agent rules block written into `CLAUDE.md` etc. |
| `src/ledger/` | The ladder behind `nofly ledger`: what each control on this machine has actually been shown to do (`ladder.mjs`) |
| `src/selftest/` | Proving the firewall is really in path for `nofly selftest`: canaries, static hook checks, spawning the hook, assessing results (`assess.mjs`, `canaries.mjs`, `spawn-hook.mjs`, `static-checks.mjs`) |
| `src/corpus/`, `src/artifacts/`, `src/scaffold/` | RAG screening, artifact walking, `nofly new` templates |
| `tests/` | `node --test` suites (zero-dep) |
| `scripts/` | Maintainer scripts, not shipped to npm: `readme-demo.mjs` redraws the README's terminal demo from a real run |

Two conventions worth knowing before you move code:

- The path to the CLI entrypoint is baked into installed agent hooks. Take it
  from `src/core/package-root.mjs` (`CLI_ENTRY_PATH`), never from
  `import.meta.url` in a nested module.
- `src/detect/guard-signals.mjs`, `code-sast.mjs` and `src/inventory/*.mjs` are
  facades that re-export a directory of focused modules. Add new rules to the
  focused module and export them through the facade so importers stay stable.

## Development

```bash
node --test                # run the test suite
node nofly.mjs help       # run the CLI from source
node --check nofly.mjs    # syntax check
```

## Adding or changing a detection rule

1. Add the rule to the right module: `src/detect/signals/` for gate signals
   (shell, injection, secrets, egress, memory), `src/detect/sast/` for source
   scanning, `src/detect/model-refs.mjs` for model loads.
2. **Add a test both ways:** a positive case (a payload it must catch) *and* a
   negative case (benign code it must NOT flag). False-positive tests are as
   important as detections here.
3. Name the rule so the reference is obvious from the code, and cite the CWE,
   CVE, advisory or write-up in the PR description so reviewers can verify it.

## Pull requests

- Keep PRs focused; one rule family or one fix per PR.
- Run the tests and `node --check` before pushing.
- Describe the attack the change defends against and the false-positive risk.
- By contributing, you agree your contribution is licensed under
  [Apache-2.0](./LICENSE).

## Security issues

Please **do not** file security problems as public issues - see
[SECURITY.md](./SECURITY.md) for private reporting.
