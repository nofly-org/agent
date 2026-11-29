export const IDENTITY_REFUSAL_CODES = Object.freeze(['agent-stopped', 'agent-awaiting-approval', 'credential-expired', 'credential-revoked']);

export async function rejectionDetail(response) {
  try {
    const body = await response.json();
    const msg = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
    const reason = typeof msg === 'string' && msg.trim() ? msg.trim().slice(0, 300) : null;
    const code = typeof body?.code === 'string' && IDENTITY_REFUSAL_CODES.includes(body.code) ? body.code : null;
    return { reason, code };
  } catch {
    return { reason: null, code: null };
  }
}

export function refusalText(detail) {
  return `Blocked by NoFly: ${detail?.reason ?? 'this agent identity was refused'}`;
}
