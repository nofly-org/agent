import fs from 'node:fs';


export function selftestSession(env = process.env) {
  const nonce = String(env.NOFLY_SELFTEST_NONCE ?? '').trim();
  if (!nonce || nonce.length > 200) return null;
  return {
    nonce,
    canary: String(env.NOFLY_SELFTEST_CANARY ?? '').trim() || null,
    out: String(env.NOFLY_SELFTEST_OUT ?? '').trim() || null,
  };
}

export function selftestField(env = process.env) {
  const s = selftestSession(env);
  if (!s) return {};
  return { selftest: { nonce: s.nonce, ...(s.canary ? { canary: s.canary } : {}) } };
}


export function recordSelftest(row, env = process.env) {
  const s = selftestSession(env);
  if (!s?.out) return;
  try {
    fs.appendFileSync(s.out, `${JSON.stringify({ at: new Date().toISOString(), canary: s.canary, ...row })}\n`);
  } catch {
  }
}
