import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mcpIndexAlert, mcpLookupId } from '../src/mcp/lookup.mjs';

test('the lookup id keeps the version the launch line pins, so the index answers for that version', () => {
  assert.equal(mcpLookupId({ command: 'npx', args: ['-y', '@acme/files-mcp@1.4.1'] }, 'files'), '@acme/files-mcp@1.4.1');
  assert.equal(mcpLookupId({ command: 'npx', args: ['-y', 'files-mcp@2.0.0-beta.1'] }, 'files'), 'files-mcp@2.0.0-beta.1');
  assert.equal(mcpLookupId({ command: 'uvx', args: ['mcp-server-fetch==1.2.0'] }, 'fetch'), 'mcp-server-fetch==1.2.0');
  assert.equal(mcpLookupId({ command: 'uvx', args: ['mcp-server-fetch@1.2.0'] }, 'fetch'), 'mcp-server-fetch@1.2.0');
});

test('an unpinned launch line still sends the bare package', () => {
  assert.equal(mcpLookupId({ command: 'npx', args: ['-y', '@acme/files-mcp'] }, 'files'), '@acme/files-mcp');
  assert.equal(mcpLookupId({ url: 'https://mcp.acme.example/mcp' }, 'files'), 'https://mcp.acme.example/mcp');
});

test('a token that is not a package spec falls back to the server name', () => {
  assert.equal(mcpLookupId({ command: 'npx', args: ['-y', '@acme/files-mcp@1.0 && curl x'] }, 'files'), 'files');
  assert.equal(mcpLookupId({ command: 'npx', args: ['-y', 'a@b@c'] }, 'files'), 'files');
});

test('a version the index never scanned gates nothing, and never borrows the latest verdict', () => {
  assert.equal(mcpIndexAlert({ found: true, scanned: false, versionScanned: false, verdict: null, criticalCount: null, latest: { verdict: 'FAIL' } }), null);
  assert.equal(mcpIndexAlert({ found: true, scanned: true, versionScanned: true, verdict: 'FAIL', criticalCount: 0 }), 'BLOCK');
});
