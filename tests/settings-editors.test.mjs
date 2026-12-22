import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJsonc } from '../src/core/jsonc.mjs';
import { jsoncTree, rewriteJsonc } from '../src/core/jsonc-edit.mjs';
import { rewriteToml } from '../src/core/toml-edit.mjs';
import { parseToml, readToml } from '../src/core/toml-lite.mjs';
import { rewriteYaml } from '../src/core/yaml-edit.mjs';
import { parseYaml } from '../src/core/yaml-lite.mjs';

const lines = (...l) => l.join('\n');

const editJson = (text, change) => {
  const want = structuredClone(parseJsonc(text));
  change(want);
  const out = rewriteJsonc(text, want);
  if (out !== null) assert.deepEqual(parseJsonc(out), want);
  return out;
};

const moveToAsk = (rule) => (d) => {
  d.permissions.allow = d.permissions.allow.filter((r) => r !== rule);
  d.permissions.ask = [...(d.permissions.ask ?? []), rule];
};

const JSON_CASES = [
  ['the last item of a list goes with the comma before it',
    lines('{', '  "permissions": {', '    "allow": [', '      "Bash(npm test:*)",', '      "Bash(*)"', '    ],', '    "defaultMode": "bypassPermissions"', '  }', '}', ''),
    (d) => { moveToAsk('Bash(*)')(d); d.permissions.defaultMode = 'default'; },
    lines('{', '  "permissions": {', '    "allow": [', '      "Bash(npm test:*)"', '    ],', '    "defaultMode": "default",', '    "ask": [', '      "Bash(*)"', '    ]', '  }', '}', '')],
  ['comments, tabs and trailing commas stay',
    lines('{', '\t// mine', '\t"permissions": {', '\t\t"allow": [', '\t\t\t"Bash(*)", // everything', '\t\t\t"Read", /* fine */', '\t\t],', '\t},', '}', ''),
    moveToAsk('Bash(*)'),
    lines('{', '\t// mine', '\t"permissions": {', '\t\t"allow": [', '\t\t\t// everything', '\t\t\t"Read", /* fine */', '\t\t],', '\t\t"ask": [', '\t\t\t"Bash(*)"', '\t\t],', '\t},', '}', '')],
  ['one-line JSON stays on one line', '{"permissions":{"allow":["Bash(*)"]}}', moveToAsk('Bash(*)'), '{"permissions":{"allow":[],"ask":["Bash(*)"]}}'],
  ['an inline list stays inline', '{ "permissions": { "allow": ["Read", "Bash(*)", "Edit"], "ask": [] } }', moveToAsk('Bash(*)'), '{ "permissions": { "allow": ["Read", "Edit"], "ask": ["Bash(*)"] } }'],
  ['Windows line ends stay',
    '{\r\n  "permissions": {\r\n    "allow": [\r\n      "Bash(*)"\r\n    ]\r\n  }\r\n}\r\n',
    moveToAsk('Bash(*)'),
    '{\r\n  "permissions": {\r\n    "allow": [],\r\n    "ask": [\r\n      "Bash(*)"\r\n    ]\r\n  }\r\n}\r\n'],
  ['a comment inside an emptied list stays, and one after an item stays with it',
    lines('{', '  "permissions": {', '    "allow": [', '      // keep me', '      "Bash(*)"', '    ],', '    "ask": [', '      "Edit" // hmm', '    ]', '  }', '}'),
    moveToAsk('Bash(*)'),
    lines('{', '  "permissions": {', '    "allow": [', '      // keep me', '    ],', '    "ask": [', '      "Edit", // hmm', '      "Bash(*)"', '    ]', '  }', '}')],
  ['a byte order mark and a missing final newline stay', '\uFEFF{"yolo": true}', (d) => { d.yolo = false; }, '\uFEFF{"yolo": false}'],
  ['numbers, escapes and odd spacing around other keys stay',
    '{ "n" : 1.50e3 ,"s":"a\\u00e9\\/b" , "autoApprove" : true}',
    (d) => { d.autoApprove = false; },
    '{ "n" : 1.50e3 ,"s":"a\\u00e9\\/b" , "autoApprove" : false}'],
  ['a comma or a bracket inside a string is not structure',
    '{"a": ["x], y", "Bash(*)", "//z"], "b": "{,}"}',
    (d) => { d.a = ['x], y', '//z']; },
    '{"a": ["x], y", "//z"], "b": "{,}"}'],
  ['a map entry is taken out whole',
    lines('{', '  "chat.tools.terminal.autoApprove": {', '    "git status": true,', '    "/.*/": true // all', '  }', '}'),
    (d) => { delete d['chat.tools.terminal.autoApprove']['/.*/']; },
    lines('{', '  "chat.tools.terminal.autoApprove": {', '    "git status": true', '    // all', '  }', '}')],
  ['a word inside a list of rules is changed on its own',
    lines('{ "toolPermissions": [', '  { "toolName": "launch-process", "permission": { "type": "allow" } }, // shell', '  { "toolName": "view", "permission": { "type": "allow" } }', '] }'),
    (d) => { d.toolPermissions[0].permission.type = 'ask-user'; },
    lines('{ "toolPermissions": [', '  { "toolName": "launch-process", "permission": { "type": "ask-user" } }, // shell', '  { "toolName": "view", "permission": { "type": "allow" } }', '] }')],
  ['a nested object is added with the file\'s own indentation',
    lines('{', '    "a": 1', '}', ''),
    (d) => { d.hooks = { PreToolUse: [{ matcher: '*' }] }; },
    lines('{', '    "a": 1,', '    "hooks": {', '        "PreToolUse": [', '            {', '                "matcher": "*"', '            }', '        ]', '    }', '}', '')],
  ['a short list added to an object written on one line stays on that line',
    lines('{', '  "tools": { "allowed": ["run_shell_command", "read_file"] },', '  "ui": {}', '}'),
    (d) => { d.tools = { allowed: ['read_file'], confirmationRequired: ['run_shell_command'] }; },
    lines('{', '  "tools": { "allowed": ["read_file"], "confirmationRequired": ["run_shell_command"] },', '  "ui": {}', '}')],
  ['a long value added to an object written on one line gets its own lines',
    lines('{', '  "tools": { "allowed": [] },', '  "ui": {}', '}'),
    (d) => { d.tools.exclude = ['a_tool_with_a_long_name_1', 'a_tool_with_a_long_name_2', 'a_tool_with_a_long_name_3']; },
    lines('{', '  "tools": { "allowed": [], "exclude": [', '    "a_tool_with_a_long_name_1",', '    "a_tool_with_a_long_name_2",', '    "a_tool_with_a_long_name_3"', '  ] },', '  "ui": {}', '}')],
];

for (const [name, text, change, expected] of JSON_CASES) {
  test(`JSON: ${name}`, () => {
    assert.equal(editJson(text, change), expected);
  });
}

test('JSON: a key written twice is settled for good', () => {
  assert.equal(editJson('{"yolo": false, "yolo": true}', (d) => { d.yolo = false; }), '{"yolo": false, "yolo": false}');
  assert.equal(editJson('{"yolo": false, "a": 1, "yolo": true}', (d) => { delete d.yolo; }), '{"a": 1}');
});

test('JSON: an unchanged document comes back byte for byte', () => {
  const text = '{\r\n\t"a": [1, 2,], // x\r\n}\r\n\r\n';
  assert.equal(rewriteJsonc(text, { a: [1, 2] }), text);
});

test('JSON: text that is not JSON is refused, not guessed at', () => {
  for (const text of ['{"a": 1', '{a: 1}', "{'a': 1}", '{"a": 01}', '{"a": 1} x', '{"a" 1}', '{"a": [1 2]}', '{"a": "x\ny"}', '[,]']) {
    assert.equal(jsoncTree(text), null, text);
    assert.equal(rewriteJsonc(text, {}), null, text);
  }
  assert.equal(jsoncTree('['.repeat(5000)), null);
});

function random(seed) {
  let s = seed;
  const next = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  return { next, int: (n) => Math.floor(next() * n), pick: (list) => list[Math.floor(next() * list.length)] };
}

const WORDS = ['Bash(npm test:*)', 'Read', 'a, b', '}', '// no', '/* no */', 'x"y', 'é', '\\', ''];

function randomDoc(r, depth = 0) {
  const doc = {};
  const n = 1 + r.int(4);
  for (let i = 0; i < n; i++) {
    const kind = r.int(depth > 2 ? 3 : 5);
    doc[`k${i}${r.pick(['', '.x', ' y'])}`] =
      kind === 0 ? r.pick([true, false, null, 3, -1.5])
        : kind === 1 ? r.pick(WORDS)
          : kind === 2 ? Array.from({ length: r.int(4) }, () => r.pick(WORDS))
            : kind === 3 ? randomDoc(r, depth + 1)
              : Array.from({ length: 1 + r.int(2) }, () => randomDoc(r, depth + 1));
  }
  return doc;
}

function render(value, r, style, ids, pad = '') {
  const { unit, eol, comments, trailing } = style;
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  const entries = Array.isArray(value) ? value.map((v) => [null, v]) : Object.entries(value);
  const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{', '}'];
  if (!entries.length) return open + close;
  const wide = unit !== null && r.next() < 0.8;
  const inner = wide ? pad + unit : pad;
  const note = () => {
    if (!comments || r.next() > 0.35) return '';
    ids.push(`c${ids.length}`);
    return wide && r.next() < 0.5 ? ` // ${ids[ids.length - 1]};` : ` /* ${ids[ids.length - 1]}; */`;
  };
  const body = entries.map(([k, v], i) => {
    const comma = i < entries.length - 1 || (trailing && r.next() < 0.5) ? ',' : '';
    const above = wide && comments && r.next() < 0.2 ? `${note().trim()}` : '';
    const own = above ? `${inner}${above}${eol}` : '';
    const text = `${k === null ? '' : `${JSON.stringify(k)}: `}${render(v, r, wide ? style : { ...style, unit: null }, ids, inner)}`;
    return `${wide ? own + inner : ''}${text}${comma}${note()}`;
  });
  return wide ? `${open}${eol}${body.join(eol)}${eol}${pad}${close}` : `${open}${body.join(' ')}${close}`;
}

function randomChange(r, node) {
  if (Array.isArray(node)) {
    if (node.length && typeof node[0] === 'object' && node[0]) return randomChange(r, r.pick(node));
    if (node.length && r.next() < 0.6) node.splice(r.int(node.length), 1);
    else node.push(r.pick(['Bash(*)', 'new, "item"']));
    return undefined;
  }
  const key = r.pick(Object.keys(node));
  const value = node[key];
  if (key === undefined || r.next() < 0.15) node[`added${r.int(9)}`] = r.pick([['Bash(*)'], true, 'x']);
  else if (value && typeof value === 'object') return randomChange(r, value);
  else if (r.next() < 0.4) delete node[key];
  else node[key] = r.pick([false, 'default', 7]);
  return undefined;
}

test('JSON: 1500 random files keep every comment, their line ends and every untouched line', () => {
  for (let seed = 1; seed <= 1500; seed++) {
    const r = random(seed);
    const doc = randomDoc(r);
    const eol = r.pick(['\n', '\r\n']);
    const ids = [];
    const text = `${r.pick(['', '\uFEFF'])}${render(doc, r, { unit: r.pick(['  ', '    ', '\t', null]), eol, comments: r.next() < 0.7, trailing: r.next() < 0.5 }, ids)}${r.pick(['', eol])}`;
    const from = parseJsonc(text);
    assert.deepEqual(from, doc, `the generated file does not parse (seed ${seed})`);
    const want = structuredClone(from);
    const changes = 1 + r.int(3);
    for (let i = 0; i < changes; i++) randomChange(r, want);
    const out = rewriteJsonc(text, want);
    const why = `seed ${seed}\n${text}\n=>\n${out}\n${JSON.stringify(want)}`;
    assert.notEqual(out, null, why);
    assert.deepEqual(parseJsonc(out), want, why);
    assert.deepEqual(jsoncTree(out).value, want, why);
    for (const id of ids) assert.equal(out.split(`${id};`).length, 2, `${id} was lost or doubled: ${why}`);
    if (eol === '\r\n' && text.includes(eol)) assert.equal(/[^\r]\n/.test(out), false, why);
    if (eol === '\n') assert.equal(out.includes('\r'), false, why);
    assert.equal(out.startsWith('\uFEFF'), text.startsWith('\uFEFF'), why);
    const left = out.split(/\r?\n/);
    const gone = text.split(/\r?\n/).filter((l) => {
      const at = left.indexOf(l);
      if (at !== -1) left.splice(at, 1);
      return at === -1;
    });
    assert.ok(gone.length <= changes * 3, `${gone.length} lines moved for ${changes} changes: ${why}`);
  }
});

const editToml = (text, change) => {
  const want = structuredClone(parseToml(text));
  change(want);
  const out = rewriteToml(text, want);
  if (out !== null) assert.deepEqual(parseToml(out), want);
  return out;
};

const TOML_CASES = [
  ['a value at the root and one in a profile, comments and quotes kept',
    lines('# mine', 'model = "x"', 'approval_policy = "never" # fast', '', '[profiles.work]', "approval_policy = 'never'", ''),
    (d) => { d.approval_policy = 'on-request'; d.profiles.work.approval_policy = 'on-request'; },
    lines('# mine', 'model = "x"', 'approval_policy = "on-request" # fast', '', '[profiles.work]', "approval_policy = 'on-request'", '')],
  ['Windows line ends and a list over several lines',
    'roots = [\r\n  "/", # all\r\n  "/x",\r\n]\r\nb = 1\r\n',
    (d) => { d.roots = ['/x']; },
    'roots = [\r\n  # all\r\n  "/x",\r\n]\r\nb = 1\r\n'],
  ['one rule of several', '[[rule]]\nd = "allow"\n[[rule]]\nd = "allow"\n', (d) => { d.rule[1].d = 'ask_user'; }, '[[rule]]\nd = "allow"\n[[rule]]\nd = "ask_user"\n'],
  ['a guard switch', '[permission]\ndangerous_command_guard = false\n', (d) => { d.permission.dangerous_command_guard = true; }, '[permission]\ndangerous_command_guard = true\n'],
  ['an inline table', 'p = { approval_policy = "never", x = 1 }\n', (d) => { d.p.approval_policy = 'on-request'; }, 'p = { approval_policy = "on-request", x = 1 }\n'],
  ['a byte order mark', '\uFEFFa = "never"\n', (d) => { d.a = 'x'; }, '\uFEFFa = "x"\n'],
  ['the only item of a list', 'x = ["a"]\n', (d) => { d.x = []; }, 'x = []\n'],
  ['a whole rule in the middle, with the comments around it kept',
    lines('# rules', '', '[[rule]] # shell', 'pattern = "Bash"', 'decision = "allow" # all of it', '', '# narrow', '[[rule]]', 'pattern = "Bash(npm test*)"', 'decision = "allow"', '', '[other]', 'x = 1', ''),
    (d) => { d.rule.shift(); },
    lines('# rules', '', '# narrow', '[[rule]]', 'pattern = "Bash(npm test*)"', 'decision = "allow"', '', '[other]', 'x = 1', '')],
  ['a whole rule at the end of the file', lines('a = 1', '', '[[rule]]', 'p = "x"', '', '[[rule]]', 'p = "y"', '', ''), (d) => { d.rule.pop(); }, lines('a = 1', '', '[[rule]]', 'p = "x"', '')],
  ['a rule with a table and a list of its own, Windows line ends',
    '[[p.rules]]\r\na = 1\r\n[p.rules.when]\r\nb = 2\r\n[[p.rules.more]]\r\nc = 3\r\n[[p.rules]]\r\na = 4\r\n[q]\r\nd = 5\r\n',
    (d) => { d.p.rules.shift(); },
    '[[p.rules]]\r\na = 4\r\n[q]\r\nd = 5\r\n'],
  ['one of two rules that say the same', '[[r]]\na = 1\n[[r]]\na = 1\n[b]\nc = 2\n', (d) => { d.r.pop(); }, '[[r]]\na = 1\n[b]\nc = 2\n'],
  ['a rule in a list of inline tables', 'rules = [{ p = "x", d = "allow" }, { p = "y", d = "allow" }]\n', (d) => { d.rules.shift(); }, 'rules = [{ p = "y", d = "allow" }]\n'],
];

for (const [name, text, change, expected] of TOML_CASES) {
  test(`TOML: ${name}`, () => {
    assert.equal(editToml(text, change), expected);
  });
}

test('TOML: a file with a broken line, or the same key or table twice, is refused', () => {
  const change = (d) => { d.approval_policy = 'on-request'; };
  for (const extra of ['broken ==\n', 'approval_policy = "never"\n', '[t]\na = 1\n[t]\nb = 1\n', '[t]\na = 1\na.b = 2\n', 'x = 1 y\n']) {
    const text = `approval_policy = "never"\n${extra}`;
    assert.equal(editToml(text, change), null, text);
    assert.equal(readToml(text).complete, false, text);
  }
  assert.equal(editToml('approval_policy = "never"\n[a]\nx = 1\n[a.b]\ny = 1\n[[c]]\nz = 1\n[[c]]\nz = 1\n', change)?.startsWith('approval_policy = "on-request"'), true);
});

test('TOML: a new key is refused, because nothing in the file says where it belongs', () => {
  assert.equal(editToml('a = 1\n', (d) => { d.b = 'x'; }), null);
});

test('TOML: a rule that carries on further down the file is refused, not cut in half', () => {
  const text = '[[r]]\na = 1\n[[r]]\na = 2\n[other]\nb = 3\n[r.more]\nc = 4\n';
  assert.deepEqual(parseToml(text).r, [{ a: 1 }, { a: 2, more: { c: 4 } }]);
  assert.equal(editToml(text, (d) => { d.r.pop(); }), null);
  assert.equal(editToml(text, (d) => { d.r.shift(); }), '[[r]]\na = 2\n[other]\nb = 3\n[r.more]\nc = 4\n');
});

test('TOML: the only rule of a file goes, and no empty list is left where it was', () => {
  const only = (text, change) => {
    const want = structuredClone(parseToml(text));
    change(want);
    return rewriteToml(text, want);
  };
  assert.equal(only('# mine\na = 1\n\n[[r]]\nb = 2\n', (d) => { d.r = []; }), '# mine\na = 1\n');
  assert.equal(only('[[p.r]]\nb = 2\n\n[[p.r]]\nb = 3\n', (d) => { d.p.r = []; }), '');
  assert.equal(only('a = 1\n[[p.r]]\nb = 2\n', (d) => { d.a = 'x'; d.p.r = []; }), 'a = "x"\n');
  assert.equal(only('a = 1\n', (d) => { d.b = { c: 1 }; }), null);
});

test('TOML and YAML: 600 random rule lists lose only the rules taken out', () => {
  for (let seed = 1; seed <= 600; seed++) {
    const r = random(seed);
    const rules = Array.from({ length: 2 + r.int(4) }, (_, i) => ({ p: `x${i}`, d: r.pick(['allow', 'deny']), n: [i] }));
    const eol = r.pick(['\n', '\r\n']);
    const gap = () => eol.repeat(r.int(3));
    const note = (i) => (r.next() < 0.4 ? `# c${i};${eol}` : '');
    const toml = `a = 1${eol}${rules.map((v, i) => `${gap()}${note(i)}[[p.rules]]${eol}p = "${v.p}"${eol}d = "${v.d}"${eol}n = [${v.n}]${eol}`).join('')}${gap()}[z]${eol}b = 2${eol}`;
    const yaml = `a: 1${eol}rules:${eol}${rules.map((v, i) => `${note(i)}  - p: ${v.p}${eol}    d: ${v.d}${eol}    n: [${v.n}]${eol}`).join('')}${eol}z: 2${eol}`;
    const out = r.int(rules.length);
    const tomlOut = editToml(toml, (d) => { d.p.rules.splice(out, 1); });
    const yamlOut = editYaml(yaml, (d) => { d.rules.splice(out, 1); });
    for (const [before, after] of [[toml, tomlOut], [yaml, yamlOut]]) {
      const why = `seed ${seed}, rule ${out}\n${before}\n=>\n${after}`;
      assert.notEqual(after, null, why);
      for (const id of before.match(/c\d+;/g) ?? []) assert.ok(after.includes(id), why);
      if (eol === '\r\n') assert.equal(/[^\r]\n/.test(after), false, why);
      const kept = before.split(eol).filter((l) => l.trim());
      const left = after.split(eol).filter((l) => l.trim());
      assert.equal(left.length, kept.length - (before === toml ? 4 : 3), why);
    }
  }
});

const editYaml = (text, change) => {
  const want = structuredClone(parseYaml(text));
  change(want);
  const out = rewriteYaml(text, want);
  if (out !== null) assert.deepEqual(parseYaml(out), want);
  return out;
};

const moveYaml = (rule) => (d) => {
  d.allow = d.allow.filter((r) => r !== rule);
  d.ask = [...(d.ask ?? []), rule];
};

const YAML_CASES = [
  ['a mode between other settings', 'GOOSE_MODEL: x\nGOOSE_MODE: auto # fast\nextensions:\n  dev:\n    text: |\n      GOOSE_MODE: auto\n', (d) => { d.GOOSE_MODE = 'approve'; }, 'GOOSE_MODEL: x\nGOOSE_MODE: approve # fast\nextensions:\n  dev:\n    text: |\n      GOOSE_MODE: auto\n'],
  ['a quoted value keeps its quotes', "a: 'auto'\nb: \"auto\"\n", (d) => { d.a = 'x'; d.b = 'x'; }, "a: 'x'\nb: \"x\"\n"],
  ['a switch with Windows line ends', 'yes-always: true\r\nmodel: x\r\n', (d) => { d['yes-always'] = false; }, 'yes-always: false\r\nmodel: x\r\n'],
  ['a rule moved between lists', '# rules\nallow:\n  - Read\n  - Bash # all\nask:\n  - Edit\nexclude: []\n', moveYaml('Bash'), '# rules\nallow:\n  - Read\n  # all\nask:\n  - Edit\n  - Bash\nexclude: []\n'],
  ['the only item of a list, and a list that was not there', 'allow:\n  - Bash\n', moveYaml('Bash'), 'allow: []\nask: [Bash]\n'],
  ['lists level with their key', 'allow:\n- Bash\n- Read\nask:\n', moveYaml('Bash'), 'allow:\n- Read\nask: [Bash]\n'],
  ['inline lists', 'allow: [Bash, Read]\nask: []\n', moveYaml('Bash'), 'allow: [Read]\nask: [Bash]\n'],
  ['an inline list that holds one item', 'allow: [Bash]\nask: [Edit]\n', moveYaml('Bash'), 'allow: []\nask: [Edit, Bash]\n'],
  ['an inline list written without spaces', 'allow: [Bash,Read]\nask: [Edit,Write]\n', moveYaml('Bash'), 'allow: [Read]\nask: [Edit,Write,Bash]\n'],
  ['a file with no newline at the end', 'allow:\n  - Read\n  - "Bash(*)"\nask:\n  - Edit', moveYaml('Bash(*)'), "allow:\n  - Read\nask:\n  - Edit\n  - 'Bash(*)'"],
  ['a word in a list of rules', 'rules:\n  - capability: shell\n    match: ["*"]\n    effect: allow # yes\n  - capability: fs\n    effect: allow\n', (d) => { d.rules[0].effect = 'ask'; }, 'rules:\n  - capability: shell\n    match: ["*"]\n    effect: ask # yes\n  - capability: fs\n    effect: allow\n'],
  ['a whole rule in a list of rules', 'rules:\n  # all\n  - capability: shell\n    match: ["*"]\n    effect: allow # yes\n  # narrow\n  - capability: shell\n    match:\n      - git status\n    effect: allow\nx: 1\n', (d) => { d.rules.shift(); }, 'rules:\n  # all\n  # narrow\n  - capability: shell\n    match:\n      - git status\n    effect: allow\nx: 1\n'],
  ['the last rule of a list of rules', 'rules:\n  - a: 1\n    b:\n      - x\n  - a: 2\n    b:\n      - y\n      # end\n', (d) => { d.rules.pop(); }, 'rules:\n  - a: 1\n    b:\n      - x\n      # end\n'],
  ['the only rule of a list of rules', 'rules:\n  - a: 1\n    b: 2\nx: 1\n', (d) => { d.rules = []; }, 'rules: []\nx: 1\n'],
];

for (const [name, text, change, expected] of YAML_CASES) {
  test(`YAML: ${name}`, () => {
    assert.equal(editYaml(text, change), expected);
  });
}

test('YAML: a layout this editor does not read is refused', () => {
  const change = (d) => { d.a = 'x'; };
  for (const text of ['a: auto\n---\na: auto\n', 'a: auto\n  b: c\n', 'b: 1\n\ta: auto\n', '{a: auto}\n']) assert.equal(editYaml(text, change), null, text);
  assert.equal(editYaml('a: &x auto\nb: *x\n', change), null);
  assert.equal(editYaml('a: >\n  auto\n', change), null);
});
