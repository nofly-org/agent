const METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  '192.0.0.192',
  'fd00:ec2::254',
]);

function intToDottedQuad(n        )                {
  if (!Number.isFinite(n) || n < 0 || n > 0xffffffff) return null;
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff].join('.');
}

function decodeIpv4(host        )                                             {
  const h = host.trim();

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const parts = h.split('.').map((p) => Number(p));
    if (parts.every((p) => p <= 255)) return { ip: parts.join('.'), obfuscated: false };
  }

  if (/^\d{1,10}$/.test(h)) {
    const ip = intToDottedQuad(Number(h));
    return ip ? { ip, obfuscated: true } : null;
  }

  if (/^0x[0-9a-f]{1,8}$/i.test(h)) {
    const ip = intToDottedQuad(parseInt(h, 16));
    return ip ? { ip, obfuscated: true } : null;
  }

  if (/^(0x[0-9a-f]+|\d+)(\.(0x[0-9a-f]+|\d+)){3}$/i.test(h)) {
    const octets = h.split('.').map((p) => {
      if (/^0x/i.test(p)) return parseInt(p, 16);
      if (/^0\d+$/.test(p)) return parseInt(p, 8);
      return Number(p);
    });
    if (octets.every((o) => Number.isFinite(o) && o >= 0 && o <= 255)) {
      const dotted = octets.join('.');
      return { ip: dotted, obfuscated: h !== dotted };
    }
  }
  return null;
}

function classifyIpv4(ip        )                     {
  const o = ip.split('.').map(Number);
  if (o.length !== 4 || o.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return null;
  const [a, b] = o;
  if (a === 127) return 'loopback';
  if (a === 0) return 'unspecified';
  if (a === 10) return 'private';
  if (a === 172 && b >= 16 && b <= 31) return 'private';
  if (a === 192 && b === 168) return 'private';
  if (a === 169 && b === 254) return 'link-local';
  if (a === 100 && b >= 64 && b <= 127) return 'cgnat';
  return null;
}

function canonicalIpv6(h        )         {
  try {
    return new URL(`http://[${h}]/`).hostname.slice(1, -1).toLowerCase();
  } catch {
    return h;
  }
}

function classifyIpv6(host        )                                                                    {
  let h = host.trim().toLowerCase();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);

  h = h.split('%')[0];
  const canon = canonicalIpv6(h);
  const rewritten = canon !== h;
  h = canon;
  if (h === '::1') return { cls: 'loopback', rewritten };
  if (h === '::' || h === '::0') return { cls: 'unspecified', rewritten };
  if (h.startsWith('fe80:')) return { cls: 'link-local', rewritten };
  if (h.startsWith('fc') || h.startsWith('fd')) return { cls: 'private', rewritten };

  const mapped = /^::ffff:(.+)$/.exec(h);
  if (mapped) {
    let tail = mapped[1];

    const hx = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hx) {
      const n = (parseInt(hx[1], 16) << 16) | parseInt(hx[2], 16);
      tail = intToDottedQuad(n >>> 0) ?? tail;
    }
    const cls = classifyIpv4(tail);
    if (cls) return { cls, mapped: tail, rewritten };
    if (METADATA_HOSTS.has(tail)) return { cls: 'link-local', mapped: tail, rewritten };
  }
  return null;
}

export function classifyResolvedIp(ip        )                     {
  const h = (ip ?? '').trim().toLowerCase();
  if (!h) return null;
  if (METADATA_HOSTS.has(h)) return 'cloud-metadata';
  if (h.includes(':')) {
    const v6 = classifyIpv6(h);
    if (!v6) return null;
    if (v6.mapped && METADATA_HOSTS.has(v6.mapped)) return 'cloud-metadata';
    return v6.cls;
  }
  return classifyIpv4(h);
}

const SEVERITY_BY_CLASS                                                 = {
  'cloud-metadata': 'CRITICAL',
  'link-local': 'HIGH',
  cgnat: 'HIGH',
  unspecified: 'HIGH',
  loopback: 'MEDIUM',
  private: 'MEDIUM',
};

const CLASS_LABEL                              = {
  'cloud-metadata': 'cloud instance-metadata endpoint',
  'link-local': 'link-local address (169.254/16)',
  loopback: 'loopback address',
  private: 'private (RFC 1918) address',
  cgnat: 'carrier-grade NAT range (100.64/10)',
  unspecified: 'unspecified address (0.0.0.0 / ::)',
};

function hostOf(rawUrl        )                {
  let s = rawUrl.trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:/i.test(s)) return null;
    s = `http://${s}`;
  } else if (!/^https?:\/\//i.test(s)) {
    return null;
  }
  const m = /^https?:\/\/([^/?#]+)/i.exec(s);
  if (!m) return null;
  let auth = m[1];
  const at = auth.lastIndexOf('@');
  if (at >= 0) auth = auth.slice(at + 1);
  if (auth.startsWith('[')) {
    const rb = auth.indexOf(']');
    return (rb >= 0 ? auth.slice(1, rb) : auth.slice(1)) || null;
  }

  const colon = auth.lastIndexOf(':');
  if (colon >= 0 && /^\d+$/.test(auth.slice(colon + 1)) && !auth.slice(0, colon).includes(':')) {
    auth = auth.slice(0, colon);
  }
  return auth || null;
}

export function analyzeEgressTarget(rawUrl        )                       {
  const rawHost = hostOf(rawUrl);
  if (!rawHost) return null;
  const host = rawHost.toLowerCase();

  const mk = (cls             , obfuscated         , resolved         )                => {
    const isMeta = METADATA_HOSTS.has(host) || (resolved !== undefined && METADATA_HOSTS.has(resolved));
    const finalCls              = isMeta ? 'cloud-metadata' : cls;
    let severity = SEVERITY_BY_CLASS[finalCls];

    if (obfuscated && severity === 'MEDIUM') severity = 'HIGH';
    return {
      egressClass: finalCls,
      severity,
      host: rawHost,
      resolved: resolved && resolved !== host ? resolved : undefined,
      obfuscated,
      label:
        finalCls === 'cloud-metadata'
          ? `Tool call targets a ${CLASS_LABEL[finalCls]}`
          : `Tool call targets an internal ${CLASS_LABEL[finalCls]}${obfuscated ? ' (obfuscated)' : ''}`,
      detail:
        finalCls === 'cloud-metadata'
          ? `The destination ${rawHost}${resolved && resolved !== host ? ` (decodes to ${resolved})` : ''} is a cloud instance-metadata endpoint. These serve the workload's own credentials; a tool call reaching one is credential theft - the classic final step of a prompt-injection-to-exfiltration chain.`
          : `The destination ${rawHost}${resolved && resolved !== host ? ` (decodes to ${resolved})` : ''} is an internal ${CLASS_LABEL[finalCls]}, unreachable from outside the host/network. If this call was influenced by untrusted content it is server-side request forgery (SSRF) against internal services.${obfuscated ? ' The address was written in an obfuscated form, which has no legitimate purpose.' : ''}`,
    };
  };

  if (METADATA_HOSTS.has(host)) return mk('cloud-metadata', false);
  if (host === 'localhost' || host.endsWith('.localhost')) return mk('loopback', false);

  if (host.includes(':')) {
    const v6 = classifyIpv6(rawHost);
    if (v6) return mk(v6.cls, !!v6.rewritten, v6.mapped);
    return null;
  }

  const dec = decodeIpv4(host);
  if (dec) {
    const cls = classifyIpv4(dec.ip);
    if (cls) return mk(cls, dec.obfuscated, dec.ip);

    if (METADATA_HOSTS.has(dec.ip)) return mk('cloud-metadata', dec.obfuscated, dec.ip);
    return null;
  }

  return null;
}

const URL_IN_TEXT_RE = /\bhttps?:\/\/[^\s"'`)>\]]+/gi;

const FETCH_CMD_RE = /\b(?:curl|wget|http|https|nc|ncat|telnet)\s+(?:-[^\s]+\s+)*([^\s"'`|;&>]+)/gi;

export function screenEgressText(text        )                  {
  if (!text) return [];
  const candidates = new Set        ();
  for (const m of text.matchAll(URL_IN_TEXT_RE)) candidates.add(m[0]);
  for (const m of text.matchAll(FETCH_CMD_RE)) if (m[1]) candidates.add(m[1]);

  const out                  = [];
  const seen = new Set        ();
  for (const c of candidates) {
    const f = analyzeEgressTarget(c);
    if (!f) continue;
    const key = `${f.egressClass}:${(f.resolved ?? f.host).toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

