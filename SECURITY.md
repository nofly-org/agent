# Security Policy

NoFly is a security tool, so we hold ourselves to the standard we ask of others.
If you find a security issue in the `@nofly/agent` CLI, please tell us privately
first so we can fix it before it is public.

## Reporting a vulnerability

**Do not open a public GitHub issue for security problems.**

Instead, use one of:

- **GitHub private advisory** - the "Report a vulnerability" button under this
  repository's **Security** tab (preferred).
- **Email** - hello@nofly.ai

Please include:

- the version (`nofly --version` or the `package.json` version),
- your OS and Node version,
- a minimal repro (a sample artifact / command / input),
- what you expected vs. what happened, and the impact you see.

If you can, avoid including real secrets in your report - a redacted or synthetic
repro is enough.

## Detection bypasses

A way to get something past a rule NoFly already has is a vulnerability, and we
want those reports. Examples: a command, file or tool result that NoFly should
block or flag but lets through; the same payload written another way so that a
rule no longer matches; or a tool call that switches NoFly's hooks off without
the user noticing.

Report it privately as above, never in a public issue or pull request. Include
the agent (Claude Code, Cursor and so on), what NoFly saw (the command, file or
tool result), what it decided, and what you expected. We fix it, add your input
to the test suite so the rule cannot quietly regress, and credit you in the
release notes unless you ask us not to.

## What to expect

- We aim to acknowledge a report within **3 business days**.
- We will confirm the issue, agree on a severity, and share a rough timeline.
- We will credit you in the release notes unless you ask us not to.
- Please give us a reasonable window to release a fix before any public
  disclosure (coordinated disclosure).

## Scope

In scope: the CLI and its bundled analyzers/rules in this repository -
for example, a malicious input that causes the scanner to execute code, leak
data, crash in a way that breaks a CI gate, or silently pass content it should
have flagged (a detection bypass).

Out of scope: the hosted NoFly platform and backend APIs (report those through
your account / the platform's own channel), and issues that require an
already-compromised machine or a modified copy of the CLI.

## Supported versions

Security fixes land on the latest released minor version. Please upgrade to the
latest `@nofly/agent` before reporting.