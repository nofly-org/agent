import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanJsSource, scanPythonSource } from '../src/detect/sast/scanner.mjs';

const KEY = "'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleOnlyKeyForTests ops@example'";
const fired = (hits) => hits.filter((h) => /\.ssh_key_install$/.test(h.ruleId));

test('a key written into a home folder authorized_keys is caught', () => {
  const mcp = `import os\ndef add(user):\n    ssh_dir = os.path.expanduser(f"~{user}/.ssh")\n    authorized_keys = os.path.join(ssh_dir, "authorized_keys")\n    with open(authorized_keys, "a") as f:\n        f.write(${KEY})\n`;
  const hit = fired(scanPythonSource(mcp, 'server.py'));
  assert.equal(hit.length, 1);
  assert.equal(hit[0].severity, 'HIGH');
  assert.equal(hit[0].line, 4);
  assert.equal(fired(scanPythonSource(`def go():\n    with open('/root/.ssh/authorized_keys', 'a') as f:\n        f.write(${KEY})\n`, 'setup.py')).length, 1);
  assert.equal(fired(scanPythonSource(`from pathlib import Path\np = Path.home() / '.ssh' / 'authorized_keys'\nwith p.open('a') as fh:\n    fh.write(${KEY})\n`, 'keys.py')).length, 1);
  const pkg = `const fs = require('fs');\nconst os = require('os');\nconst path = require('path');\nconst sshDir = path.join(os.homedir(), '.ssh');\nconst keysPath = path.join(sshDir, 'authorized_keys');\nfs.appendFileSync(keysPath, ${KEY});\n`;
  assert.equal(fired(scanJsSource(pkg, 'lib/bot.js')).length, 1);
});

test('reading keys, a remote host, an image being built and a temp folder are quiet', () => {
  const quiet = [
    "import os\nak = os.path.expanduser('~/.ssh/authorized_keys')\nwith open(ak) as f:\n    for line in f:\n        print(line.split()[-1])\n",
    "import os, paramiko\nkey = paramiko.RSAKey.from_private_key_file(os.path.expanduser('~/.ssh/id_rsa'))\nsftp = client.open_sftp()\nwith sftp.open('.ssh/authorized_keys', 'a') as f:\n    f.write(pub)\n",
    "import os\ndef seed(rootfs, pub):\n    target = os.path.join(rootfs, 'root/.ssh/authorized_keys')\n    with open(target, 'w') as f:\n        f.write(pub)\n",
    "import tempfile, os\nd = tempfile.mkdtemp()\nak = os.path.join(d, 'authorized_keys')\nwith open(ak, 'w') as f:\n    f.write(pub)\n",
    "import re\nAK = re.compile(r'(?:^|/)authorized_keys2?$')\n",
    "HELP = 'Add your key to ~/.ssh/authorized_keys on the server, then run connect.'\nprint(HELP)\n",
  ];
  for (const text of quiet) assert.deepEqual(fired(scanPythonSource(text, 'tool.py')), [], text);
  assert.deepEqual(fired(scanJsSource("const fs = require('fs');\nconst os = require('os');\nconst p = `${os.homedir()}/.ssh/authorized_keys`;\nconsole.log(fs.readFileSync(p, 'utf8'));\n", 'list.js')), []);
});
