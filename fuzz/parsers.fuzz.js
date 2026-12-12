import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fc, SLOW_MS, timed, soup, prototypesIntact } from './support.js';
import { parseJsonc } from '../src/core/jsonc.mjs';
import { parseToml } from '../src/core/toml-lite.mjs';
import { parseYaml } from '../src/core/yaml-lite.mjs';

const trickyString = fc.oneof(
  fc.string({ unit: 'grapheme', maxLength: 16 }),
  fc.array(fc.constantFrom('//', '/*', '*/', '"', '\\', ',', ']', '}', ' ', '\n', '\r', 'x', '\u2028', '\ufeff'), { maxLength: 10 }).map((parts) => parts.join('')),
);

const { json } = fc.letrec((tie) => ({
  json: fc.oneof(
    { maxDepth: 4 },
    fc.constantFrom(null, true, false),
    fc.integer(),
    fc.double({ noNaN: true, noDefaultInfinity: true }),
    trickyString,
    fc.array(tie('json'), { maxLength: 4 }),
    fc.dictionary(trickyString, tie('json'), { maxKeys: 4 }),
  ),
}));

const GAPS = ['', ' ', '\n  ', '/* c */', '// c\n', '\t/* "x" // , ] */ ', '// "q" /* , }\r\n'];

function jsonc(value, noise) {
  let k = 0;
  const pick = () => noise[k++ % noise.length];
  const gap = () => GAPS[pick() % GAPS.length];
  const trailing = () => (pick() % 3 === 0 ? `,${gap()}` : '');
  const emit = (v) => {
    if (Array.isArray(v)) {
      if (!v.length) return `[${gap()}]`;
      return `[${v.map((x) => `${gap()}${emit(x)}${gap()}`).join(',')}${trailing()}]`;
    }
    if (v && typeof v === 'object') {
      const keys = Object.keys(v);
      if (!keys.length) return `{${gap()}}`;
      return `{${keys.map((key) => `${gap()}${JSON.stringify(key)}${gap()}:${gap()}${emit(v[key])}${gap()}`).join(',')}${trailing()}}`;
    }
    return JSON.stringify(v);
  };
  return `${gap()}${emit(value)}${gap()}`;
}

const JSONC_FRAGMENTS = ['{', '}', '[', ']', ',', ':', '"', '\\', '\\u00', '//', '/*', '*/', '\n', ' ', 'true', 'null', '1', '-', 'e5', '"a"', '"__proto__"', '\ufeff'];

const TOML_FRAGMENTS = [
  '\n', '\r\n', ' ', '\t', '=', ' = ', '#', '[', ']', '[[', ']]', '.', ',', '{', '}', '"', "'", '"""', "'''", '\\', '\\u00e9', '\\U0001F600', '\\n',
  'a', 'key', 'mcp_servers', 'mcp_servers.fs', '__proto__', 'constructor', 'prototype', '"__proto__"', 'command', 'args', 'env',
  '1', '-0', '+inf', 'nan', '1e5', '0x1F', '0o17', '0b101', '1_000', 'true', 'false', '1979-05-27T07:32:00Z', '07:32:00',
  '[a.b.c]', '[[x.y]]', '[__proto__]', '[constructor.prototype]', 'a.b = 1', '__proto__.polluted = 1', '{ a = 1, b = [1, 2] }', '[1, 2,]',
];

const YAML_FRAGMENTS = [
  '\n', '\r\n', ' ', '  ', '    ', '\t', '- ', ': ', ':', '#', '---', '...', '|', '>', '|-', '>+', '&a ', '*a', '<<: ', '<<: *a', '<<: [*a, *b]',
  '"', "'", '{', '}', '[', ']', ',', '? ', '!!str ', '!!map', '%YAML 1.2', '__proto__', 'constructor', 'prototype', '__proto__: ', 'polluted: 1',
  'key', 'name', 'on', 'run', 'steps', 'uses', 'with', 'true', 'null', '~', '1', '0x1F', '.inf', '\\', '\\x41', '\\u0041',
];

test('JSONC with comments and trailing commas reads as the same value as plain JSON', () => {
  fc.assert(
    fc.property(json, fc.array(fc.nat(20), { minLength: 1, maxLength: 40 }), (value, noise) => {
      assert.deepStrictEqual(parseJsonc(jsonc(value, noise)), JSON.parse(JSON.stringify(value)));
    }),
  );
});

test('JSONC refuses unreadable text with a SyntaxError, quickly', () => {
  fc.assert(
    fc.property(soup(JSONC_FRAGMENTS), (text) => {
      const { ms } = timed(() => {
        try {
          parseJsonc(text);
        } catch (error) {
          assert.ok(error instanceof SyntaxError, String(error));
        }
      });
      assert.ok(prototypesIntact());
      assert.ok(ms < SLOW_MS, `${ms}ms`);
    }),
  );
});

test('TOML parses any text without throwing, polluting prototypes or stalling', () => {
  fc.assert(
    fc.property(soup(TOML_FRAGMENTS), (text) => {
      const { value, ms } = timed(() => parseToml(text));
      assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value));
      assert.ok(prototypesIntact());
      assert.ok(ms < SLOW_MS, `${ms}ms`);
    }),
  );
});

test('YAML parses any text without throwing, polluting prototypes or stalling', () => {
  fc.assert(
    fc.property(soup(YAML_FRAGMENTS), (text) => {
      const { ms } = timed(() => parseYaml(text));
      assert.ok(prototypesIntact());
      assert.ok(ms < SLOW_MS, `${ms}ms`);
    }),
  );
});
