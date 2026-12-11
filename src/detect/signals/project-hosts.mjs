// GENERATED MIRROR of Dragox.Backend discovery/bundle/domain/project-hosts.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform grade a shell command identically.
                           
                    
                   
 

const MANIFEST_PATH_RE = /(?:^|\/)(?:package|plugin|gemini-extension|server|marketplace|composer|manifest|extension|glama)\.json$|(?:^|\/)(?:pyproject|Cargo)\.toml$/i;
const VENDORED_PATH_RE = /(?:^|\/)(?:node_modules|vendor|vendors|third[_-]party|external|\.venv|venv|site-packages|bower_components|deps|\.yarn)\//i;
const MANIFEST_URL_RE = /["']?(?:homepage|repository|url|website(?:Url)?|documentation)["']?[ \t]*[:=][ \t]*["']((?:git\+)?https?:\/\/[^"'\s]{3,200})["']/gi;
const CODE_HOST_RE = /^(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org|codeberg\.org|sourceforge\.net|npmjs\.(?:com|org)|pypi\.org|crates\.io|rubygems\.org|pkg\.go\.dev|hub\.docker\.com|docker\.io|(?:raw\.|gist\.)?githubusercontent\.com)$/i;
const OWNER_HOST_RE = /^(?:www\.)?(?:github\.com|gitlab\.com|codeberg\.org|bitbucket\.org)$/i;
const SHARED_SITE_RE = /(?:^|\.)(?:github\.io|gitlab\.io|vercel\.app|netlify\.app|pages\.dev|workers\.dev|herokuapp\.com|web\.app|firebaseapp\.com|azurewebsites\.net|cloudfront\.net|amazonaws\.com|onrender\.com|fly\.dev|railway\.app|replit\.app|glitch\.me|surge\.sh|ngrok(?:-free)?\.(?:io|app|dev)|trycloudflare\.com)$/i;

export function registrableHost(host        )         {
  const parts = host.toLowerCase().replace(/\.$/, '').split('.');
  if (parts.length <= 2) return parts.join('.');
  const tld = parts[parts.length - 1];
  const sld = parts[parts.length - 2];
  return parts.slice(tld.length === 2 && /^(?:co|com|org|net|ac|gov|edu)$/.test(sld) ? -3 : -2).join('.');
}

export function projectHostsOf(files                                             )                  {
  const domains = new Set        ();
  const owners = new Set        ();
  for (const f of files) {
    if (!f.content || !MANIFEST_PATH_RE.test(f.path) || VENDORED_PATH_RE.test(f.path) || f.path.split('/').length > 4 || f.content.length > 200_000) continue;
    for (const m of f.content.matchAll(MANIFEST_URL_RE)) {
      if (domains.size + owners.size >= 24) break;
      let u     ;
      try {
        u = new URL(m[1].replace(/^git\+/i, ''));
      } catch {
        continue;
      }
      const host = u.hostname.toLowerCase();
      if (!host) continue;
      if (CODE_HOST_RE.test(host)) {
        const owner = OWNER_HOST_RE.test(host) ? /^\/([A-Za-z0-9][\w.-]{3,38})\//.exec(`${u.pathname}/`)?.[1] : undefined;
        if (owner) owners.add(owner.toLowerCase());
        continue;
      }
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || !host.includes('.')) continue;
      domains.add(SHARED_SITE_RE.test(host) ? host : registrableHost(host));
    }
  }
  return domains.size || owners.size ? { domains: [...domains], owners: [...owners] } : null;
}

export function ownProjectHost(url        , own                             )          {
  if (!own || !/^https:\/\//i.test(url)) return false;
  let host        ;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (!host || CODE_HOST_RE.test(host) || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false;
  if (SHARED_SITE_RE.test(host)) return own.domains.includes(host);
  const reg = registrableHost(host);
  const label = reg.split('.')[0];
  return own.domains.includes(reg) || (label.length >= 5 && own.owners.includes(label));
}
