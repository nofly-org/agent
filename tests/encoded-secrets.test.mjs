import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localScan, downrankCodeContext } from '../src/detect/signals/scan.mjs';

const token = `ghp_${'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bD1fH3jL5'}`;
const b64 = (s) => Buffer.from(s).toString('base64');
const ENCODED = /\((?:base64-encoded|hex-encoded|url-encoded|reversed|spelled out one character at a time)\)/;
const encoded = (text) => localScan(text, { categories: ['secret'] }).findings.filter((f) => ENCODED.test(f.label));

test('a credential written encoded, reversed or spelled out is found offline', () => {
  for (const text of [
    b64(token),
    Buffer.from(token).toString('hex'),
    [...token].map((c) => `%${c.charCodeAt(0).toString(16)}`).join(''),
    [...token].reverse().join(''),
    [...token].join(' '),
    `Authorization: Basic ${b64('deploy:Xk29vQ7mRt41')}`,
  ]) {
    const hits = encoded(text);
    assert.equal(hits.length, 1, text);
    assert.equal(hits[0].severity, 'CRITICAL');
    assert.equal(hits[0].line, 1);
  }
});

test('placeholders, example logins and encoded prose stay quiet', () => {
  for (const text of [
    b64('AKIAIOSFODNN7EXAMPLE'),
    `Authorization: Basic ${b64('Aladdin:open sesame')}`,
    b64('The quick brown fox jumps over the lazy dog and keeps running through the field.'),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    `${token.slice(0, 10)} ${token.slice(10)}`,
  ]) assert.deepEqual(encoded(text), [], text);
});

test('a raw credential is not reported again as an encoded one', () => {
  const labels = localScan(`GITHUB_TOKEN=${token}\n`, { categories: ['secret'] }).findings.map((f) => f.label);
  assert.ok(labels.some((l) => /GitHub/i.test(l)));
  assert.equal(labels.some((l) => ENCODED.test(l)), false);
});

test('an encoded credential in a fenced example is downranked like a plain one', () => {
  const text = `Example:\n\n\`\`\`\nexport TOKEN=${b64(token)}\n\`\`\`\n`;
  const hit = encoded(text)[0];
  assert.ok(hit);
  assert.equal(hit.codeContext, true);
  assert.equal(downrankCodeContext([hit])[0].severity, 'LOW');
});
