<!--
Thanks for contributing to NoFly. Keep a PR to one rule family or one fix.
Closing a detection bypass? Report it privately first (SECURITY.md), then send the fix.
-->

## What this changes


## Why

<!-- The attack it defends against, or the bug it fixes. For a detection change, cite the CVE, CWE, advisory or write-up. -->


## False-positive risk

<!-- What benign code or commands look like this, and how the change leaves them alone. -->


## Checklist

- [ ] `node --test` passes, and `node --check` on every changed module
- [ ] A detection change has a test both ways: a payload it must catch **and** benign code it must not flag
- [ ] No new runtime dependency; it still works offline and degrades gracefully without a backend
- [ ] A user-facing change is noted in `CHANGELOG.md` under **[Unreleased]**
