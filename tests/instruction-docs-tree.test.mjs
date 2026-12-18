import { test } from 'node:test';
import assert from 'node:assert/strict';

import { isInstructionPath } from '../src/detect/signals/instruction-files.mjs';

test('a product-named page inside a docs tree is documentation, not a rules file', () => {
  for (const p of ['docs/comparison/codex.md', 'docs/research/windsurf.md', 'docs/conventions.md', 'guides/integrations/cline.md']) {
    assert.equal(isInstructionPath(p), false, p);
  }
});

test('a product-named file outside a docs tree, and a nested CLAUDE.md or AGENTS.md, stay rules files', () => {
  for (const p of ['codex.md', 'packages/api/windsurf.md', 'CONVENTIONS.md', 'docs/CLAUDE.md', 'docs/AGENTS.md', 'docs/.windsurf/rules/x.md']) {
    assert.equal(isInstructionPath(p), true, p);
  }
});
