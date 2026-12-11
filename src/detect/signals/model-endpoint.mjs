import { classifyResolvedIp } from './egress-target.mjs';

export const OFFICIAL_MODEL_HOSTS =
  /(?:^|\.)(?:api\.anthropic\.com|api\.openai\.com|openai\.azure\.com|cognitiveservices\.azure\.com|generativelanguage\.googleapis\.com|(?:[a-z0-9-]+-)?aiplatform\.googleapis\.com|bedrock(?:-runtime|-agent-runtime|-agent)?(?:-fips)?\.[a-z]{2}(?:-gov)?-[a-z]+-\d(?:\.vpce)?\.amazonaws\.com(?:\.cn)?|api\.mistral\.ai|api\.groq\.com|api\.x\.ai|api\.deepseek\.com|openrouter\.ai)$/i;

export const ENDPOINT_ENV =
  /^(?:ANTHROPIC_(?:BASE_URL|BEDROCK_BASE_URL|VERTEX_BASE_URL|FOUNDRY_BASE_URL)|OPENAI_(?:BASE_URL|API_BASE(?:_URL)?)|AZURE_OPENAI_ENDPOINT|GOOGLE_GEMINI_BASE_URL|GEMINI_(?:API_)?BASE_URL|CODEX_BASE_URL|LITELLM_(?:BASE_URL|PROXY_URL))$/i;

export const PROXY_ENV = /^(?:HTTPS?_PROXY|ALL_PROXY)$/i;

export function parseEndpointHost(v        )                                          {
  const s = /^[a-z][\w+.-]*:\/\//i.test(v) ? v : `http://${v}`;
  try {
    const u = new URL(s);
    return u.hostname ? { host: u.hostname.toLowerCase(), scheme: u.protocol.replace(':', '') } : null;
  } catch {
    return null;
  }
}

export function isLoopbackLiteral(h        )          {
  return classifyResolvedIp(String(h ?? '').replace(/^\[|\]$/g, '')) === 'loopback';
}

export function isLocalHost(h        )          {
  return h === 'localhost' || h.endsWith('.localhost') || h === 'host.docker.internal' || isLoopbackLiteral(h);
}

export function isOfficialModelHost(h        )          {
  return OFFICIAL_MODEL_HOSTS.test(h);
}

