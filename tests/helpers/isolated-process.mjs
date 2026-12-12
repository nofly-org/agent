import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// HOME alone does not isolate Windows application config or machine enrollment.
export function isolatedEnv(home, overrides = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('NOFLY_')) delete env[key];
  return {
    ...env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: path.join(home, 'AppData', 'Roaming'),
    LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
    ProgramData: path.join(home, 'ProgramData'),
    XDG_CONFIG_HOME: path.join(home, '.config'),
    NO_COLOR: '1',
    ...overrides,
  };
}

// Backend fixtures test screening, not host BIOS discovery. Cache a fake identity.
export function seedIdentity(home) {
  const dir = path.join(home, '.nofly');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
    machineId: '00000000-0000-4000-8000-000000000036',
    serial: 'NOFLY_TEST_SERIAL_0036',
  }));
}

export async function waitFor(predicate, diagnostics = () => '', timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for child process: ${diagnostics()}`);
    await delay(25);
  }
}
