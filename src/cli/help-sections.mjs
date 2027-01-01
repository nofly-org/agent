import { LLM_PROVIDERS } from '../commands/llm-proxy.mjs';
import { bold, cyan, dim, green } from '../core/terminal.mjs';
import { VERSION } from '../core/version.mjs';
import { table } from '../core/plain-map.mjs';

const BANNER = () => `
${bold(cyan('NoFly'))} ${dim('- adversarial assurance for AI agents · v' + VERSION)}
`;

const USAGE = () => `${bold('USAGE')}
  nofly <command> [options]
  nofly <command> --help     ${dim("one command's options and details")}
`;

const MODES = () => `${bold('MODES')}  ${dim('- local-first: everything that can run on your machine does, with no account')}
  ${cyan('Local')}     ${dim('(no key)')}  check · gate · doctor · ledger · protect · design · plan · corpus · rules · add · secrets · models · mcps · new · mcp
                        ${dim('Fully on-machine. Nothing leaves your machine. Your lead-in - no signup.')}
  ${green('Enrolled')}  ${dim('(nfy_live_)')} adds org policy, AI ${bold('fix')}/${bold('why')}, deep scans (zip/model/memory) & the dashboard
  ${green('CI')}        ${dim('(nfy_ci_)')}   scoped, revocable pipeline key for ${bold('pr')} / ${bold('check')} in CI
  ${dim('Enroll with')} ${bold('nofly init --key nfy_…')}${dim('; generate keys in the platform → Settings → API Keys.')}
`;

const COMMANDS = () => `${bold('COMMANDS')}
  ${dim('Daily - the verbs you live in')}
  ${cyan('check')}         ${bold('Is my repo safe?')} Gate every AI artifact  ${dim('[dir] [--staged|--changed|--rev <sha>] [--fix] [--strict] [--json]')}
  ${cyan('fix')}           Remediate an artifact in place (AI)    ${dim('<file> [--apply] [--kind …] [--json]')}
  ${cyan('why')}           Explain a finding + false-positive read ${dim('<file> [--kind …] [--json]')}
  ${cyan('gate')}          Vet ONE AI artifact before install     ${dim('<file|-> [--stdin] [--path <name>] [--kind …] [--strict] [--json]')}
  ${cyan('scan')}          Discover AI tooling on this machine    ${dim('[--report] [--json] [--path <dir>] [--all-users]')}
  ${cyan('report')}        Discover + send inventory to your NoFly org ${dim('(alias: scan --report) [--json] [--all-users]')}
                ${dim('--all-users (as root/SYSTEM, e.g. from an MDM) walks every OS account home into ONE report.')}
  ${cyan('status')}        Show config, enrollment + firewall health
  ${cyan('packs')}         Keep this machine's rules in step with your NoFly server ${dim('sync [--trust-new-key] [--quiet] · status [--json]')}
                ${dim('Learned, customer and feed rules, signed by the server and checked here, so they apply offline too.')}
  ${cyan('run')}           ${bold('Run a whole assurance playbook')} ${dim('<id> [--input k=v]… [--project <id>] [--json]  ·  --list for the catalog')}
                ${dim('scan → red-team → harden → compliance → gate, as one command. Exits')}
                ${dim('non-zero when a gate holds, so a pipeline can block the release.')}

  ${dim('Setup - run once per machine / repo')}
  ${cyan('init')}          Configure + enroll this machine       ${dim('--key nfy_live_… [--url <backend>]  ·  --off stops sending  ·  --machine for a root-only machine-wide config')}
  ${cyan('schedule')}      Re-report on a timer (launchd / Task Scheduler / systemd / cron) ${dim('install [--every 6h] [--all-users] · remove · status')}
                ${dim('A machine-wide schedule refuses a Node or NoFly a normal user can change (--allow-user-writable accepts it).')}
  ${cyan('protect')}       Wire the runtime firewall for every coding agent ${dim('[--project] [--force]')}
  ${cyan('install-hook')}  Wire the runtime firewall into ONE agent ${dim('[--agent claude|cursor|windsurf|gemini|codex|copilot|cline|aider|all] [--global|--managed] [--uninstall]')}
  ${cyan('selftest')}      ${bold('Prove the firewall is really in path')} ${dim('[--agent <name>|all] [--json] [--strict]')}
                ${dim('Reads each installed agent\'s own settings, then drives its REAL hook with')}
                ${dim('inert canaries in that vendor\'s wire shape - a shell install, a Dockerfile')}
                ${dim('write, a manifest edit, an MCP call - and reports every tool name the')}
                ${dim('matcher leaves uncovered. Exits non-zero when a call reaches no screen.')}
  ${cyan('provenance')}    Which changed files an AI agent wrote   ${dim('[--staged | --base main] [--trailer] [--fail-on-blocked] [--json]')}
  ${cyan('install-precommit')} Gate staged AI artifacts on git commit ${dim('[dir] [--force]  ·  --pre-receive for the un-skippable server-side hook')}
  ${cyan('doctor')}        ${bold('Am I safe?')} Posture of this machine's AI setup ${dim('[--json]  ·  --fix [--apply] [--agent <names>] [--project]  ·  --undo')}
                ${dim('--fix previews safer settings for your coding agents, --apply makes the changes')}
                ${dim('with a copy of every old file, and --undo puts them back.')}
  ${cyan('ledger')}        What each control on this machine has actually been shown to do ${dim('[--json]')}
                ${dim('Installed is not proven: a control nothing has tested reads as untested here.')}

  ${dim('Prevention - get in front of the model, not just behind it')}
  ${cyan('design')}        ${bold('Threat-model a system before it exists')} ${dim('<file|dir|-> [--save --subject KIND:id] [--checklist] [--strict] [--json]')}
                ${dim('Reads an RFC / design doc / ticket and says whether it closes a path from')}
                ${dim('untrusted input to a consequence, plus what must be true before it ships.')}
                ${dim('Pipe a ticket straight in: ')}${bold('gh issue view 42 --json body -q .body | nofly design -')}
  ${cyan('plan')}          ${bold('Threat-model what an agent is about to build')} ${dim('<file|-> [--strict] [--json]')}
                ${dim('Same engine as design, on the agent\'s own plan. Also an MCP tool')}
                ${dim('(')}${bold('nofly_review_plan')}${dim(') so every agent can call it mid-task, and a hook.')}
  ${cyan('corpus')}        ${bold('Screen RAG documents before they are indexed')} ${dim('<dir|file> [--chunk-size N] [--manifest <f>] [--strict] [--json]')}
                ${dim('A poisoned doc never enters the store. Reports the CHUNK a payload would')}
                ${dim('land in, and counts every file it could not read as NOT covered.')}
  ${cyan('add')}           ${bold('Vet anything BEFORE it lands')} ${dim('mcp|skill|model|package <ref> [--force] [--strict] [--json]')}
                ${dim('One gate for every acquisition channel an agent has.')}
  ${cyan('rules')}         ${bold('Teach the agent what gets blocked')} ${dim('[dir] [--write] [--check] [--agent claude,codex,cursor,gemini,copilot,windsurf,cline|all] [--json]')}
                ${dim('Compiles what NoFly enforces + what this repo already trips into CLAUDE.md /')}
                ${dim('AGENTS.md / .cursor/rules / copilot-instructions, inside a managed block that never')}
                ${dim('touches your own text. --check fails CI when it goes stale.')}
  ${cyan('mcp install')}   Register NoFly AS an MCP server with your agents ${dim('[--agent claude,cursor,gemini,windsurf|all] [--global]')}
                ${dim('Lets the model call ')}${bold('nofly_review_change')}${dim(' on content BEFORE it writes it.')}

  ${dim('CI & repo hygiene')}
  ${cyan('pr')}            Review a PR - inline findings on the diff ${dim('(CI) [--init] [--strict] [--require-org] [--project <name>] [--dry-run]')}
                ${dim('With a key, every changed file your company rules read is checked too:')}
                ${dim('Dockerfiles, workflows, package manifests, Terraform, credential files.')}
  ${cyan('baseline')}      Accept current findings; only NEW ones fail ${dim('[dir]')}
  ${cyan('secrets')}       Scan working tree + git history for leaked keys ${dim('[dir] [--history] [--depth N]')}
  ${cyan('models')}        Find models the code loads + look up known vulns ${dim('[dir] [--strict] [--dry-run]')}
  ${cyan('mcps')}          Find MCP servers (agent configs + code) + look up known vulns ${dim('[dir] [--strict] [--dry-run] [--offline] [--no-machine]')}

  ${dim('Build safely')}
  ${cyan('new')}           Scaffold a secure-by-default artifact  ${dim('skill|command|subagent|agent-card|mcp|rules [name]')}
  ${cyan('new agent')}     Scaffold a whole agent project that starts compliant ${dim('[name] [--framework vercel-ai]')}
  ${cyan('mcp add')}       Vet an MCP server, then add it to a config ${dim('<name> <command…>|--url <url> [--config <f>] [--force]')}
  ${cyan('mcp list')}      List installed MCP servers - every agent config on this machine + this folder ${dim('[--no-machine] [--json]  ·  --config <f> for one file')}
  ${cyan('mcp guard')}     Route local (stdio) MCP servers through NoFly ${dim('[--screen backend|local] [--config <f>] [--uninstall]')}
  ${cyan('mcp pin')}       Tool descriptors are pinned at first sight; a changed one is withheld ${dim('list [server] | approve <server> [--tool <name>] | reset <server>  ·  NOFLY_MCP_PIN=enforce|warn|off')}
  ${cyan('mcp serve')}     Run NoFly AS an MCP server so agents call its checks ${dim('(review_change/rules/check/scan_models/fix/explain)')}

  ${dim('Governance & advanced')}  ${dim('→')} ${bold('nofly admin')} ${dim('for the full list')}
  ${cyan('admin')}         Deep scans, red-team, hardening, agent identity, LLM proxy
                ${dim('scan-zip · model-scan · memory-scan · redteam · campaign · harden · agent-identity · llm-proxy · mdm-script')}

  ${dim('(internal hook handlers, invoked by install-hook - not run by hand: tool-guard, result-guard, prompt-guard, plan-guard, session-guard, context-guard, answer-guard, elicitation-guard)')}
`;

const GATE = () => `${bold('GATE')}
  Checks an MCP config / Skill / slash command / hook / rules file BEFORE it
  lands on the machine. Exit 0 = allowed, 1 = blocked (2 = flagged with --strict)
  - wire it into pre-commit or CI. Nothing is executed; analysis is static.
  Pipe content with ${bold('nofly gate -')} or ${bold('--stdin')}; use ${bold('--path <name>')} to set the reported name.
  ${bold('--fail-on high')} exits 1 on a FLAG too, not only on a BLOCK; ${bold('--fail-on critical')}
  (the default) fails on a BLOCK only. It works on the verdict, so those are its only values.

  ${bold('Works offline.')} Real static analysis (dangerous shell, prompt injection,
  secrets, exfil sinks, over-permissioned tool grants, install-lure prose) runs
  ON-MACHINE, so ${bold('gate')} returns a genuine verdict with no backend and no key.
  MCP packages are checked against osv.dev and the npm/PyPI registries (malware,
  advisories, deprecation, names that do not exist); set ${bold('NOFLY_OFFLINE=1')}
  (or ${bold('--offline')}) to skip that lookup.
  When enrolled + reachable, the backend layers your ORG POLICY + governance on
  top. If the backend is down it falls back to the local verdict (and says so);
  ${bold('--strict')} instead fails closed (exit 1) because org policy couldn't be verified, and
  ${bold('--require-org')} does so in a run with no key too.

  ${bold('--hash-only')} (or ${bold('NOFLY_UPLOAD_CONTENT=0')}) never sends the file: the CLI sends its
  sha256 and gets back the AI review NoFly already holds for those exact bytes,
  if any, on top of the on-machine verdict. Org policy is not applied that way.

  ${bold('--all')} walks a repo/dir and gates every AI artifact at once - drop it in
  a CI job to fail the build on risky artifacts. CI environment (provider, repo,
  branch, commit) is auto-detected and recorded for local-vs-CI gate activity.
`;

const CHECK = () => `${bold('CHECK')}  ${dim('- the one command a developer runs')}
  ${bold('nofly check')} answers "is my repo safe?" in one shot: it finds every AI
  artifact in the tree (MCP configs, Skills, slash commands, hooks, rules files)
  and gates them together, ${bold('local-first')} - a real on-machine verdict with no
  backend or key; enrolling layers your org policy on top. It is ${bold('gate --all')}
  with dev ergonomics:
    ${dim('nofly check')}            every AI artifact under the repo
    ${dim('nofly check --staged')}   only what's git-staged  ${dim('(wire into pre-commit / on-save)')}
    ${dim('nofly check --changed')}  only what changed vs HEAD
    ${dim('nofly check --rev <sha>')} a commit, read straight from git  ${dim('(--base-rev <sha>: only what changed since)')}
    ${dim('nofly check --fix')}      gate, then remediate what isn't clean, in place
    ${dim('nofly check --json')}     machine-readable - what an IDE extension calls
    ${dim('nofly check --sarif=<file>')}    SARIF 2.1.0 - upload for native GitHub/GitLab PR annotations (also prints human report)
  Exit 0 = clean, 1 = blocked, 2 = flagged with --strict.
  ${dim('--fail-on high')} exits 1 on a FLAG too (${dim('critical')}, the default: on a BLOCK only).

  ${bold('Company rules on a change.')} With a key, --staged, --changed, --rev and any pull request
  pipeline also check the changed files your company rules read: Dockerfiles, workflows,
  package manifests, Terraform, credential files. The rule that decided is named, and what
  was already in the file before the change is listed but does not fail the check.
    ${dim('--require-org')}      fail when company rules could not be applied to every file
    ${dim('--project <name>')}   apply the rules of one NoFly project
  On GitLab, Jenkins or any other CI: ${bold('nofly check --rev HEAD --base-rev origin/main --require-org')}
`;

const BASELINE_AND_SUPPRESSION = () => `${bold('BASELINE & SUPPRESSION')}  ${dim('- adopt on a messy repo; silence a false positive')}
  ${bold('nofly baseline')} records the current findings as accepted (.nofly/baseline.json,
  line-independent) so only findings introduced AFTER it fail - commit it to share
  with the team. Silence individual findings three ways:
    ${dim('.noflyignore')}   a repo file: ${dim('path/glob')} (skip file) or ${dim('path/glob :: title-substring')}
    ${dim('inline comment')}  ${bold('// nofly-ignore')} / ${bold('# nofly-ignore')} on the finding's line or the one above
    ${dim('whole file')}      ${bold('nofly-ignore-file')} in the first lines (works in JSON too)
  Any suppression re-grades the artifact, so a fully-suppressed file drops to ALLOW -
  except what your org's policy decided: repo files only silence findings, so a BLOCK it
  returned stays BLOCK ${dim('(ignored locally, still blocked by org policy)')} and a FLAG from a
  company rule stays FLAG. Lift it in the platform.
  ${dim('--no-suppress')} ignores all of the above; ${dim('--no-baseline')} ignores just the baseline.
`;

const POLICY_AS_CODE = () => `${bold('POLICY-AS-CODE')}  ${dim('- team gate rules, versioned in the repo')}
  ${bold('.nofly/policy.yml')} (or .json) sets your team's thresholds, reviewed in PRs:
    ${dim('block: high')}       min severity that BLOCKS   ${dim('(critical|high|medium|low|none)')}
    ${dim('flag:  medium')}     min severity that FLAGS
    ${dim('allow: ["IPv4 address"]')}  finding titles to always downgrade
  For a local verdict the repo policy fully re-grades; when the backend returned an
  org decision it can only make it STRICTER (worst-wins). ${dim('--no-policy')} skips it.
`;

const FIX = () => `${bold('FIX')}  ${dim('- remediate without leaving your editor')}
  ${bold('nofly fix <file>')} generates a MINIMAL fix for whatever the gate flags in
  that artifact and shows it as a unified diff; ${bold('--apply')} writes it back to the
  local file. The fix is produced on the platform with your org's AI key (so no
  provider key sits on the dev machine) - enrollment is required. When the
  server has no AI configured it degrades to printing the deterministic
  remediation guidance to apply by hand. Nothing is committed or pushed; the
  edit lands in your working tree for you to review and commit.
`;

const WHY = () => `${bold('WHY')}  ${dim('- decide if a finding is real')}
  ${bold('nofly why <file>')} is the developer shape of "investigate": for each finding
  it gives a plain-English why-it-matters, a one-line exploit scenario, and an
  honest true/false-positive read - the conclusion, not a tool-call timeline.
  AI-distilled when enrolled; offline it prints the on-machine findings and their
  fixes. Use it when the gate flags something you think is a false positive.
`;

const DOCTOR = () => `${bold('DOCTOR --FIX')}  ${dim('- safer agent settings, with a preview and a way back')}
  ${bold('nofly doctor --fix')} reads the settings of every coding agent on this machine and
  prints the exact changes it would make. It changes nothing by itself:
    ${dim('nofly doctor --fix')}                       preview every change
    ${dim('nofly doctor --fix --apply')}               make them, and keep a copy of every old file
    ${dim('nofly doctor --fix --agent claude,codex')}  only these agents ${dim('(the names a scan reports work too)')}
    ${dim('nofly doctor --fix --project')}             the settings in the current folder as well
    ${dim('nofly doctor --undo')}                      put the last fix back; again for the one before it
  ${dim('--json')} prints the plan or the result instead.

  What it changes: a rule that lets any shell command, any file change or a whole
  cloud or cluster tool run without asking leaves the allow list, and moves to the
  agent's "ask first" list where there is one and no narrower rule would then ask as
  well. A mode that turns the approval prompt off goes back to the one that asks. A
  switch that approves by itself is turned off. An agent with no NoFly hook gets one.
  Narrow rules such as ${dim('Bash(npm test:*)')} stay, and so does everything else in the file:
  comments, spacing and line ends included.

  The old files of the last ten fixes are kept in ~/.nofly/doctor, readable only by
  you, and never sent anywhere. ${bold('--undo')} leaves a file alone when it was edited since.
  What NoFly leaves to you is listed with the reason: a file your organization
  manages, a setting an application keeps in its own database, a file it cannot read
  or write, a link that leads outside your home folder, and a setting whose asking
  value NoFly could not confirm.
  Exit 0 = nothing left to change, 1 = something is left, 3 = usage error.
`;

const INSTALL_PRECOMMIT = () => `${bold('INSTALL-PRECOMMIT')}
  ${bold('nofly install-precommit')} writes a ${dim('.git/hooks/pre-commit')} that runs
  ${bold('check --staged')}, so a risky MCP config / skill / rules file is caught before
  it commits. A BLOCK stops the commit; flags warn but don't. Existing hooks are
  never clobbered (it tells you the one line to add, or ${bold('--force')} replaces with
  a backup). Override a single commit with ${bold('git commit --no-verify')}.
`;

const MODEL_SCAN = () => `${bold('MODEL-SCAN')}
  Runs SAST over a public AI model's SOURCE - the custom .py files transformers
  imports under trust_remote_code and the config.json/tokenizer that bind them.
  Flags eval/exec/os.system/subprocess, pickle/torch.load deserialization,
  __reduce__ gadgets, network egress and auto_map (AutoModel/AutoTokenizer)
  usage, each with a rule id, file:line and code snippet. Weights are never
  downloaded and nothing is executed. Findings land in your NoFly dashboard.
`;

const MEMORY_SCAN = () => `${bold('MEMORY-SCAN')}
  Persistent agent memory (MEMORY.md, .claude/memory/…, mem0/letta stores) AND
  rules/instruction files (CLAUDE.md, AGENTS.md, .cursorrules, copilot-instructions,
  …) are re-fed to the model as trusted context every session - so a single
  poisoned entry (OWASP ASI06 / the MemoryTrap class) persists across sessions and
  reboots. Rules files are graded against an instruction baseline (standing
  directives are legitimate there; only hijack / conceal-from-user / staged-payload
  / exfil phrasing is poison), memory against a fact baseline. memory-scan reports
  each write (with provenance) so NoFly can track drift from an approved baseline
  and roll back a poisoned store. Once ${bold('install-hook')} is wired, the agent's own
  memory and rules-file writes are captured automatically. Analysis is static.

  With no path it scans the current directory ${bold('and')} this machine's agent memory:
  Claude Code (auto + subagent memory), Codex memories, Gemini/Qwen memory, Windsurf,
  Goose, Serena, basic-memory, the VS Code Copilot memory tool, mem0/Letta stores.
  ${bold('--machine')} scans only those. Binary stores (SQLite, protobuf, vector DBs) are
  reported as found-but-unread, never as clean. A store whose content changed
  outside any agent write the hook saw is reported as an out-of-band write.
`;

const REDTEAM = () => `${bold('REDTEAM')}
  Replays a library of adversarial scenarios (goal hijack, indirect injection,
  system-prompt leak, data exfil, tool escalation, jailbreak, secret extraction,
  memory poisoning) against your OWN LLM Guard (in probe mode - never logged as a
  real attack) or model, scores a resilience %, and flags REGRESSIONS vs the last
  run. Authorized testing of your own stack; nothing is executed and no attack
  leaves the platform. Add ${bold('--evolve')} to turn on the evolutionary attacker: a
  population-based genetic search that breeds evasive variants (obfuscation,
  encoding, wrapping, splitting) against any scenario the fixed set can't crack,
  learning what beats YOUR guard and opening with it next time. Works with AI on
  or off. In CI, gate the pipeline with ${bold('--min <resilience>')} and/or
  ${bold('--fail-on-regression')} (exit 2 fails the build). Run it on a schedule so a model
  or policy change can't silently weaken a defense.
`;

const HARDEN = () => `${bold('HARDEN')}
  The self-hardening flywheel - turns a red-team breach into a defense. Runs a
  red-team (or reuses one with ${bold('--run <id>')}), asks NoFly to propose high-precision
  detection signatures for whatever got through, and VERIFIES each against a
  benign corpus: a candidate must catch the attack AND fire on zero legitimate
  messages, so the guard can only ever get tighter. With ${bold('--apply')} the survivors
  go live as a signature pack - no redeploy - and a confirmation re-run proves
  the resilience lift. Without AI configured it still works, mining signatures
  deterministically from the breaching prompts. Pair it with ${bold('redteam')} in CI.
`;

const AGENT_IDENTITY = () => `${bold('AGENT IDENTITY')}
  Give each non-human agent a first-class identity with a least-privilege
  capability policy - which providers/models it may call, which tools / MCP
  servers it may invoke, whether it may run shell. Every call is authorized
  against its policy at the runtime chokepoints on top of content screening.

  ${bold('On a developer machine')}: ${bold('agent-identity register --name "…" --purpose "…"')} binds
  the agent to this enrolled machine. No long-lived credential is stored: the runtime
  firewall and the MCP shim ask for an hour-long session as they need one, and
  suspending the agent or unbinding the machine ends it. ${bold('--static')} saves a
  long-lived nfy_agt_ credential instead, ${bold('--for claude')} keeps one per coding agent,
  ${bold('--no-save')} prints a credential instead, and ${bold('NOFLY_AGENT')} still overrides it. Without ${bold('--role <saved role>')} the agent starts
  Pending and every call is flagged until someone activates it in the dashboard.

  ${bold('In CI or a cluster')}: the workload registers ITSELF with its own identity
  token, so the agent never holds a stored credential. It is automatic in GitHub
  Actions with ${bold('permissions: id-token: write')} and in GitLab with
  ${bold('id_tokens: NOFLY_ID_TOKEN')}; elsewhere pass ${bold('--workload kubernetes|entra|okta')}.
  Re-running it returns the same agent, so it is safe on every build. A stored
  credential in CI needs ${bold('--static')}.

  ${bold('--owner <email>')} names who answers for it (default: your git email;
  ${bold('--no-owner')} sends none). Govern, review, approve and revoke in the
  dashboard → Agent Identities. Unknown agents are auto-discovered there.
`;

const LLM_PROXY = () => `${bold('LLM-PROXY')}
  Runs a local guard in front of your LLM providers. Point your SDK's base URL
  at it (OPENAI_BASE_URL / ANTHROPIC_BASE_URL, the Google GenAI base URL, or any
  OpenAI-compatible SDK's baseURL) - every prompt and completion is screened
  against your org's policies; violations are blocked with HTTP 403 and logged
  to the LLM Guard dashboard. Supported providers:
    ${dim(LLM_PROVIDERS.join(' · '))}
  openai + the OpenAI-compatible ones share the /<provider>/v1 path shape;
  anthropic and gemini use their own (/anthropic, /gemini).
`;

const RUNTIME_FIREWALL = () => `${bold('RUNTIME FIREWALL (multi-agent)')}
  ${bold('nofly install-hook')} wires NoFly into a coding agent's own hook system so
  it screens both channels - the pre-tool-call hook BEFORE a shell command,
  artifact write (adding an MCP/skill/command/hook/rules file), or MCP call
  runs, and the post-tool-call hook that screens content (WebFetch/Read/MCP
  responses) coming BACK into the agent's context for prompt injection, exfil
  sinks, and hidden payloads before the model acts on them.

  Default target is Claude Code (unchanged for existing installs). Add
  ${bold('--agent <name>')} (comma-separated, or ${bold('all')}) to also wire in:
    ${dim('claude')} (Claude Code) · ${dim('cursor')} (Cursor) · ${dim('windsurf')} (Windsurf/Cascade) ·
    ${dim('gemini')} (Gemini CLI) · ${dim('codex')} (OpenAI Codex CLI) · ${dim('copilot')} (GitHub Copilot CLI) ·
    ${dim('cline')} (Cline) · ${dim('aider')} (Aider - no tool hooks, so it is routed through the LLM Guard proxy)
  e.g. ${dim('nofly install-hook --agent cursor,windsurf')} or ${dim('nofly install-hook --agent all')}.
  The names a scan reports work too: ${dim('claude-code')} is ${dim('claude')} and ${dim('factory')} is ${dim('droid')}.
  Windsurf's post-hooks can flag/log but not withhold a result (vendor limit).

  ${bold('--managed')} (root or Administrator) installs the hooks machine-wide, where a
  developer cannot remove or switch them off: Claude Code managed settings
  (managed-settings.d/50-nofly.json), /etc/codex/hooks.json, and Copilot CLI's
  policy.d. ${bold('nofly admin mdm-script --guard')} adds it to the MDM bootstrap. It
  refuses a Node or NoFly install a normal user can change, since every user's
  agent would then run that user's code; ${bold('--allow-user-writable')} accepts the risk.

  Risky calls/results are blocked and every decision lands in Gate Activity,
  tagged with which agent triggered it.

  ${bold('Tiered enforcement (fast + unbreakable).')} The guard decides the dangerous
  majority ON-MACHINE with zero network - curl|sh, reverse shells, base64 RCE,
  live secrets, injection - so protection survives a slow, down, or blocked
  backend and adds no latency to ordinary calls. Only policy-relevant calls
  (artifact installs, MCP calls, agent-identity, network egress, or anything
  the local tier flags) escalate to the server for the full org-policy /
  identity / governance / flow engine, with a short timeout + a circuit breaker
  that skips a known-down backend. Fail-open by default (the local tier is still
  enforcing); NOFLY_GUARD_STRICT=1 to also fail-closed on the server tier.

  ${bold('An emergency stop reaches those calls too.')} While it decides calls on-machine,
  the guard asks the server at most every 20 seconds whether something stops this
  session or it loaded a file your organization refused. The question carries the
  session, machine, person and loaded file names - never the command. If the answer
  is yes, every call goes to the server, which refuses it.

  ${bold('Skills (Claude Code).')} When the agent invokes a skill, the hook reads its
  SKILL.md (project .claude/skills, ~/.claude/skills or an installed plugin) plus
  the names of the files it bundles and asks the gate - the same check as
  ${bold('nofly gate')}. A BLOCK refuses the call. Verdicts are cached on the
  machine by content for 10 minutes; a skill not found on disk is not blocked.
`;

const EXIT_CODES = () => `${bold('EXIT CODES')}  ${dim('- one convention across every command')}
  0   clean / pass
  1   hard fail - BLOCK, vulnerable model, secret found, FAIL verdict, below --min, regression
  2   soft fail - FLAG under --strict (REVIEW when strict)
  3   usage / config error - not configured, bad flags, unknown command
`;

const ENV = () => `${bold('ENV')}
  NOFLY_API_KEY              API key (overrides config)
  NOFLY_URL                  Backend URL (overrides config; with a key and no URL, https://api.nofly.ai)
  NOFLY_API_TIMEOUT_MS=30000 Per-request backend timeout for scan/gate/report (never hangs)
  NOFLY_AGENT                Agent credential (nfy_agt_…) presented as x-nofly-agent (llm-proxy + firewall);
                              overrides the one \`agent-identity register\` saved
  NOFLY_GRANT                A single-use grant (nfy_grt_…) for the next screened call, sent as x-nofly-grant
  NOFLY_USER                 The person the agent acts for (email). Defaults to git user.email off CI; a claim
  NOFLY_USER_TOKEN           That person's sign-in token, so the claim is verified rather than taken on its word
  NOFLY_WORKLOAD            Keyless sign-in: github | gitlab | kubernetes | entra | okta. The firewall trades
                              the workload's own identity token for an hour-long agent credential and needs no
                              stored key. entra asks the Azure managed identity (AKS workload identity, App
                              Service, Container Apps, VMs); okta reads NOFLY_TOKEN_FILE or NOFLY_ID_TOKEN
  NOFLY_AUDIENCE             The audience the agent's Keyless Sign-In panel shows (the org audience, or the
                              Entra or Okta binding's own audience)
  NOFLY_ID_TOKEN             A token the environment already holds (GitLab id_tokens, an Entra or Okta token)
  NOFLY_TOKEN_FILE           Token path (Kubernetes default /var/run/secrets/nofly/token, or an Okta token file)
  NOFLY_GATE_CONCURRENCY=8   Parallel backend gate/model-lookup calls in batch runs (1-32)
  NOFLY_GH_TOKEN             GitHub token for \`nofly pr\` (falls back to GITHUB_TOKEN)
  NOFLY_GUARD_STRICT=1       Fail-closed on the server tier if the backend is unreachable
  NOFLY_GUARD_LOCAL_FLAG=ask What a call the on-machine rules flag does when no server verdict arrives:
                              ask (default), allow or deny
  NOFLY_GUARD_FAILOPEN_SEVERE=1  Let destructive calls run unscreened when no server verdict arrives
  NOFLY_GUARD_LOCAL=0        Disable the on-machine Tier-0 guard (route everything to the server)
  NOFLY_GUARD_IGNORE=<globs> Comma-separated file globs the runtime guard treats as known-safe (never
                             withheld) - plus any .noflyignore in the working dir. For files with
                             benign patterns in source (detection code, fixtures, docs).
  NOFLY_GUARD_ALWAYS_ESCALATE=1  Send every call to the server (full telemetry, higher overhead)
  NOFLY_GUARD_TIMEOUT_MS=2000    Per-call server timeout budget (default 2000); the server answers inside it
  NOFLY_GUARD_TIER=fast          Ask for a 100ms screen: every enrichment pass is skipped and the verdict says so
  NOFLY_GUARD_BREAKER_MS=30000   Skip the server for this long after repeated failures (0 disables)
  NOFLY_GUARD_BREAKER_FAILURES=3 Failures in a row before the server is skipped (strict mode never skips it)
  NOFLY_LLM_PROXY_BASE       Proxy base URL install-hook writes for Aider (default http://127.0.0.1:4141/openai/v1)
  NOFLY_MODEL_GUARD=0        Disable the model-load screen in the PreToolUse hook
  NOFLY_MODEL_CACHE=0        Disable the on-machine model-index verdict cache
  NOFLY_MODEL_CACHE_TTL_MS   Model-cache freshness window (default 7 days)
  NOFLY_SCAN_USE=0           Do not read the agents' own history for how often each MCP server, skill, plugin,
                              subagent and command was used. Names, counts and dates only are read out of it,
                              never a prompt, an argument, a result or a file name
  NOFLY_SCAN_USE_MS=20000    How long one scan may read that history (100-120000); past it the counts are a floor
  NOFLY_ALLOW_USER_NODE=1    Let a machine-wide schedule or managed hook run a Node or NoFly a normal user
                              can change (same as --allow-user-writable)
  NODE_USE_ENV_PROXY=1        Send the CLI's requests through HTTPS_PROXY / HTTP_PROXY, honouring NO_PROXY
                              (Node releases whose \`node --help\` lists --use-env-proxy)
  NODE_EXTRA_CA_CERTS=<file>  Trust a company CA bundle, e.g. for a proxy that inspects HTTPS
`;

export const HELP_DETAILS = table({
  gate: GATE,
  check: CHECK,
  baseline: BASELINE_AND_SUPPRESSION,
  fix: FIX,
  why: WHY,
  doctor: DOCTOR,
  'install-precommit': INSTALL_PRECOMMIT,
  'model-scan': MODEL_SCAN,
  'memory-scan': MEMORY_SCAN,
  redteam: REDTEAM,
  harden: HARDEN,
  'agent-identity': AGENT_IDENTITY,
  'llm-proxy': LLM_PROXY,
  'install-hook': RUNTIME_FIREWALL,
  protect: RUNTIME_FIREWALL,
});

export const HELP_SECTIONS = [
  BANNER,
  USAGE,
  MODES,
  COMMANDS,
  GATE,
  CHECK,
  BASELINE_AND_SUPPRESSION,
  POLICY_AS_CODE,
  FIX,
  WHY,
  DOCTOR,
  INSTALL_PRECOMMIT,
  MODEL_SCAN,
  MEMORY_SCAN,
  REDTEAM,
  HARDEN,
  AGENT_IDENTITY,
  LLM_PROXY,
  RUNTIME_FIREWALL,
  EXIT_CODES,
  ENV,
];
