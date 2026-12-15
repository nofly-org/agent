import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localScan } from '../src/detect/signals/scan.mjs';

const emails = (text) => localScan(text, { categories: ['pii'] }).findings.filter((f) => f.label === 'Personal data: Email address');

// A git remote or an ssh/scp/rsync/sftp login is not someone's email address (#166).
for (const text of [
  'Clone with `git clone git@github.com:acme/app.git`.',
  "Restart with `ssh deploy@staging.example.com 'systemctl restart app'`.",
  'Upload with `scp build.tgz deploy@staging.example.com:/srv/`.',
  'Sync with `rsync -avz dist/ deploy@staging.example.com:/srv/app/`.',
  'Connect with `ssh -p 2222 -i ~/.ssh/deploy deploy@staging.example.com`.',
  'Push to ssh://git@github.com/acme/app.git when asked.',
]) {
  test(`no email finding: ${text}`, () => {
    assert.deepEqual(emails(text), []);
  });
}

test('a real address is still reported', () => {
  const hits = emails('Questions go to jane.doe@gmail.com.');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].severity, 'MEDIUM');
});

test('a real address after a git remote is reported, on its own line', () => {
  const text = 'Clone with `git clone git@github.com:acme/app.git`.\n\nQuestions go to jane.doe@gmail.com.';
  const hits = emails(text);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line, 3);
});

test('a sentence that only mentions ssh still reports the address', () => {
  assert.equal(emails('We ssh into the boxes. Mail jane.doe@gmail.com for access.').length, 1);
});
