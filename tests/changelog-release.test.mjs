import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseChangelog } from '../scripts/changelog-release.mjs';

const version = '0.3.60';
const date = '2026-12-12';
const prior = '## [0.3.0] - 2026-07-27\n\n- Older entry\n\n[0.3.0]: https://example.com/release\n';
const heading = '# Changelog\n\n## [Unreleased]\n\n';
const notes = '### Docs\n- A new entry\n  with a continuation.\n\n### Fixed\n- Another entry\n';
const released = '## [0.3.60] - 2026-12-12\n\n';

test('moves all unreleased entries into a dated section and keeps previous content intact', () => {
  const input = heading + notes + '\n' + prior;
  assert.equal(releaseChangelog(input, version, date), heading + released + notes + '\n' + prior);
});

test('leaves an empty unreleased section unchanged, including on repeated runs', () => {
  const input = heading + prior;
  assert.equal(releaseChangelog(input, version, date), input);
  const alreadyReleased = heading + released + notes + '\n' + prior;
  assert.equal(releaseChangelog(alreadyReleased, version, date), alreadyReleased);
});

test('preserves CRLF line endings', () => {
  const crlf = (value) => value.replace(/\n/g, '\r\n');
  assert.equal(
    releaseChangelog(crlf(heading + notes + '\n' + prior), version, date),
    crlf(heading + released + notes + '\n' + prior)
  );
});

test('handles a changelog with no earlier releases', () => {
  assert.equal(releaseChangelog(heading + notes, version, date), heading + released + notes);
});

test('rejects a missing unreleased heading and a duplicate release with notes pending', () => {
  assert.throws(() => releaseChangelog(prior, version, date), /missing its/);
  assert.throws(() => releaseChangelog(heading + notes + '\n' + released + prior, version, date), /already has/);
});
