export const SECRET_PATTERNS                                 = [
  { name: 'Stripe live key', re: /\bsk_live_[0-9a-zA-Z]{16,}/ },
  { name: 'OpenAI admin / service-account key', re: /\bsk-(?:svcacct|admin)-[A-Za-z0-9_-]{20,}/ },
  { name: 'OpenAI key', re: /\bsk-[A-Za-z0-9]{20,}/ },
  { name: 'AWS access key id', re: /\bAKIA[0-9A-Z]{16}(?![0-9A-Z])/ },
  { name: 'AWS temporary key id (STS)', re: /\bASIA[0-9A-Z]{16}(?![0-9A-Z])/ },
  { name: 'GitHub token', re: /ghp_[0-9A-Za-z]{20,}/ },
  { name: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: 'OpenAI project key', re: /\bsk-proj-[A-Za-z0-9_-]{20,}/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'Hugging Face token', re: /\bhf_[A-Za-z0-9]{30,}/ },
  { name: 'GitLab PAT', re: /\bglpat-[A-Za-z0-9_-]{20,}/ },
  { name: 'npm token', re: /\bnpm_[A-Za-z0-9]{30,}/ },
  { name: 'Slack token', re: /xox[baprs]-[0-9A-Za-z-]{10,}/ },
  { name: 'AWS secret access key (keyed)', re: /\bAWS_SECRET_ACCESS_KEY\s*[=:]\s*['"]?[A-Za-z0-9/+=]{40}\b/ },
  {
    name: 'Database URL with password',
    re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql|sqlserver|oracle|clickhouse|cockroachdb|snowflake|neo4j(?:\+s)?|couchbases?):\/\/(?!(?:user|username|admin|root|myuser|dbuser):(?:pass|password|passwd|secret|changeme|mypassword|yourpassword|xxx+|123456)@)(?!([^\s:@/]+):\1@)(?!(?:some|my|your|our|the|test|demo|example|dummy|fake|sample|foo|bar|placeholder)[\w-]*:(?:some|my|your|our|the|test|demo|example|dummy|fake|sample|foo|bar|placeholder)[\w-]*@)[^\s:@/]+:(?![$<[{])[^\s:@/]{4,}@/i,
  },
  { name: 'Generic bearer', re: /\bbearer\s+(?=[A-Za-z._-]{0,200}\d)[A-Za-z0-9._-]{20,}/i },
  { name: 'Encrypted private key block', re: /-----BEGIN ENCRYPTED PRIVATE KEY-----(?:\r?\n|\\r?\\n)[ \t]{0,8}[A-Za-z0-9+/]{12,}|-----BEGIN [A-Z ]{2,20}PRIVATE KEY-----\r?\nProc-Type: ?4, ?ENCRYPTED|PuTTY-User-Key-File-\d{1,2}:[^\r\n]{1,80}\r?\nEncryption: ?(?!none\b)[\w-]{2,40}/ },
  { name: 'PuTTY private key', re: /PuTTY-User-Key-File-\d{1,2}:[^\r\n]{1,80}\r?\nEncryption: ?none\b/ },
  { name: 'Private key block', re: /-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----\r?\n(?:[\w-]{1,40}: [^\r\n]{1,200}\r?\n){0,4}(?:\r?\n)?[ \t]{0,8}[A-Za-z0-9+/]{12,}/ },
  { name: 'Groq API key', re: /\bgsk_[A-Za-z0-9]{40,}/ },
  { name: 'Replicate API token', re: /\br8_[A-Za-z0-9]{30,}/ },
  { name: 'Perplexity API key', re: /\bpplx-[A-Za-z0-9]{32,}/ },
  { name: 'Fireworks API key', re: /\bfw_[A-Za-z0-9]{20,}/ },
  { name: 'xAI API key', re: /\bxai-[A-Za-z0-9]{40,}/ },
  { name: 'LangSmith API key', re: /\blsv2_(?:pt|sk)_[A-Za-z0-9]{24,}_[A-Za-z0-9]{8,}/ },
  { name: 'Langfuse secret key', re: /\bsk-lf-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/ },
  { name: 'Helicone API key', re: /\bsk-helicone-(?:[a-z]{2}-)?[a-z0-9]{7}(?:-[a-z0-9]{7}){3}\b/ },
  {
    name: 'LLM observability key (named env var)',
    re: /\b(?:LANGFUSE_SECRET_KEY|HELICONE_API_KEY|WANDB_API_KEY|PORTKEY_API_KEY|ARIZE_API_KEY|TRACELOOP_API_KEY|BRAINTRUST_API_KEY|COMET_API_KEY|OPIK_API_KEY|PROMPTLAYER_API_KEY|HUMANLOOP_API_KEY|LUNARY_SECRET_KEY|LANGWATCH_API_KEY|GALILEO_API_KEY|AGENTOPS_API_KEY)\s*[=:]\s*["']?[A-Za-z0-9_-]{24,}\b/,
  },
  { name: 'Pinecone API key', re: /\bpcsk_[A-Za-z0-9_]{30,}/ },
  { name: 'OpenRouter API key', re: /\bsk-or-v1-[A-Za-z0-9]{32,}/ },
  { name: 'Jina AI API key', re: /\bjina_(?=[A-Za-z0-9_-]{0,80}[0-9])(?=[A-Za-z0-9_-]{0,80}[A-Z])[A-Za-z0-9_-]{40,}/ },
  { name: 'Mixedbread API key', re: /\bmxb_(?=[A-Za-z0-9]{0,80}[0-9])(?=[A-Za-z0-9]{0,80}[A-Za-z])[A-Za-z0-9]{24,}/ },
  { name: 'Discord webhook', re: /\bdiscord(?:app)?\.com\/api\/webhooks\/\d{17,}\/[A-Za-z0-9_-]{40,}/ },
  { name: 'Telegram bot token', re: /\b\d{8,12}:AA[A-Za-z0-9_-]{30,}/ },
  { name: 'Sentry DSN with secret', re: /\bhttps:\/\/[a-f0-9]{32}:[a-f0-9]{32}@[\w.-]*(?:sentry\.io|ingest\.[\w.-]+)\/\d+/ },
  { name: 'Registry auth blob (docker config)', re: /"auth"\s*:\s*"[A-Za-z0-9+/]{24,}={0,2}"/ },
  {
    name: 'Provider API key (named env var)',
    re: /\b(?:AZURE_OPENAI_API_KEY|MISTRAL_API_KEY|COHERE_API_KEY|CO_API_KEY|TOGETHER_API_KEY|DEEPSEEK_API_KEY|DD_API_KEY|DATADOG_API_KEY|TWILIO_AUTH_TOKEN|VERCEL_TOKEN|CLOUDFLARE_API_TOKEN|WEAVIATE_API_KEY|VOYAGE_API_KEY|JINA_API_KEY|JINAAI_API_KEY|MXBAI_API_KEY|MIXEDBREAD_API_KEY|NVIDIA_API_KEY|CEREBRAS_API_KEY|SAMBANOVA_API_KEY)\s*[=:]\s*["']?[A-Za-z0-9_-]{24,}\b/,
  },
];

export const ENTERPRISE_SECRET_PATTERNS                                 = [
  { name: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{24,}/ },
  { name: 'OpenAI key', re: /\bsk-(?:proj-)?[A-Za-z0-9]{20,}/ },
  { name: 'OpenAI project/org', re: /\b(?:org|proj)-[A-Za-z0-9]{20,}/ },
  { name: 'Hugging Face token', re: /\bhf_[A-Za-z0-9]{30,}/ },
  { name: 'Cohere key', re: /\bco-[A-Za-z0-9]{40,}/ },
  { name: 'Google AI / API key', re: /\bAIza[0-9A-Za-z_-]{35}/ },
  { name: 'AWS access key id', re: /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}(?![0-9A-Z])/ },
  { name: 'AWS secret access key (keyed)', re: /aws_secret_access_key\s*[=:]\s*["']?[A-Za-z0-9/+]{40}/i },
  { name: 'GCP service-account private key id', re: /"private_key_id"\s*:\s*"[0-9a-f]{40}"/ },
  { name: 'GCP API key', re: /\bAIza[0-9A-Za-z_-]{35}/ },
  { name: 'Azure storage key', re: /AccountKey\s*=\s*[A-Za-z0-9+/]{80,}==/ },
  { name: 'GitHub personal token (classic)', re: /\bghp_[0-9A-Za-z]{36}/ },
  { name: 'GitHub fine-grained token', re: /\bgithub_pat_[0-9A-Za-z_]{60,}/ },
  { name: 'GitHub OAuth/app token', re: /\bgh[osur]_[0-9A-Za-z]{36}/ },
  { name: 'GitLab personal token', re: /\bglpat-[0-9A-Za-z_-]{20,}/ },
  { name: 'npm token', re: /\bnpm_[0-9A-Za-z]{36}/ },
  { name: 'PyPI upload token', re: /\bpypi-AgEIcHlwaS[A-Za-z0-9_-]{50,}/ },
  { name: 'Stripe live secret key', re: /\b[rs]k_(?:live|prod)_[0-9a-zA-Z]{20,247}/ },
  { name: 'Stripe webhook secret', re: /\bwhsec_[A-Za-z0-9+/=]{32,}/ },
  { name: 'Slack token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}/ },
  { name: 'Slack webhook', re: /https:\/\/hooks\.slack\.com\/services\/T[0-9A-Z]{6,12}\/B[0-9A-Z]{6,12}\/[0-9A-Za-z]{16,40}/ },
  { name: 'SendGrid key', re: /\bSG\.[0-9A-Za-z_-]{22}\.[0-9A-Za-z_-]{43}/ },
  { name: 'Twilio account SID', re: /\bAC[0-9a-f]{32}/ },
  { name: 'Twilio API key', re: /\bSK[0-9a-f]{32}/ },
  { name: 'Mailgun key', re: /\bkey-[0-9a-f]{32}/ },
  { name: 'Datadog API key', re: /\bdd[ap]i_[0-9a-f]{32,}/i },
  { name: 'Shopify access token', re: /\bshp(?:at|ca|pa|ss)_[0-9a-fA-F]{32}/ },
  { name: 'Square access token', re: /\bsq0(?:atp|csp|idp)-[0-9A-Za-z_-]{22,}/ },
  { name: 'DigitalOcean token', re: /\bdop_v1_[0-9a-f]{64}/ },
  { name: 'Cloudflare API token', re: /\b(?=[A-Za-z0-9_-]{0,39}\d)(?=[A-Za-z0-9_-]{0,39}[A-Z])(?=[A-Za-z0-9_-]{0,39}[a-z])[A-Za-z0-9_-]{40}\b(?=[^\n]{0,40}[Cc][Ll][Oo][Uu][Dd][Ff][Ll][Aa][Rr][Ee])/ },
  { name: 'Azure AD client secret', re: /(?<![\w~.-])[a-zA-Z0-9_~.]{3}\dQ~[a-zA-Z0-9_~.-]{31,34}(?![\w~.-])/ },
  { name: 'Azure SAS token', re: /[?&]sig=[A-Za-z0-9%+/]{40,120}(?:%3D|=){0,2}/ },
  { name: 'Azure Service Bus / Event Hub key', re: /\bSharedAccessKey=[A-Za-z0-9+/]{42,44}=/ },
  { name: 'AWS Bedrock API key', re: /\bABSK[A-Za-z0-9+/]{109,269}={0,2}|\bbedrock-api-key-YmVkcm9jay5hbWF6b25hd3MuY29t[A-Za-z0-9+/=%]{20,}/ },
  { name: 'Databricks token', re: /\bdapi[a-f0-9]{32}(?:-\d)?\b/ },
  { name: 'Google OAuth client secret', re: /\bGOCSPX-[A-Za-z0-9_-]{28}\b/ },
  { name: 'Google OAuth access token', re: /\bya29\.[0-9A-Za-z_-]{50,}/ },
  { name: 'GitLab CI / deploy / runner token', re: /\b(?:gldt|glrt|glsoat|glft|glimt|glagent|gloas)-[0-9A-Za-z_-]{20,}|\bglptt-[0-9a-f]{40}\b|\bglcbt-[0-9A-Za-z]{1,5}_[0-9A-Za-z_-]{20,}|\bGR1348941[\w-]{20,}/ },
  { name: 'Slack app token', re: /\bxapp-\d-[A-Z0-9]{8,}-\d{6,}-[a-z0-9]{32,}/i },
  { name: 'Mailchimp API key', re: /\b[a-f0-9]{32}-us\d{1,2}\b/ },
  { name: 'HashiCorp Vault token', re: /\bhvs\.[\w-]{90,120}|\bhvb\.[\w-]{138,300}/ },
  { name: 'Terraform Cloud token', re: /\b[a-z0-9]{14}\.atlasv1\.[a-z0-9_=-]{60,70}/i },
  { name: 'Doppler token', re: /\bdp\.(?:pt|st|sa|scim|audit|ct)\.[A-Za-z0-9]{40,44}\b/ },
  { name: '1Password service-account token', re: /\bops_eyJ[A-Za-z0-9+/]{250,}={0,3}/ },
  { name: '1Password secret key', re: /\bA3-[A-Z0-9]{6}-(?:[A-Z0-9]{11}|[A-Z0-9]{6}-[A-Z0-9]{5})-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}\b/ },
  { name: 'age secret key', re: /\bAGE-SECRET-KEY-1[QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L]{58}\b/ },
  { name: 'Grafana token', re: /\bglc_[A-Za-z0-9+/]{32,400}={0,3}|\bglsa_[A-Za-z0-9]{32}_[A-Fa-f0-9]{8}\b/ },
  { name: 'Sentry auth token', re: /\bsntryu_[a-f0-9]{64}\b|\bsntrys_eyJ[A-Za-z0-9+/=_-]{60,}/ },
  { name: 'Linear API key', re: /\blin_api_[A-Za-z0-9]{40}\b/ },
  { name: 'Notion token', re: /\bntn_\d{11}[A-Za-z0-9]{35}\b|\bsecret_[A-Za-z0-9]{43}\b/ },
  { name: 'Postman API key', re: /\bPMAK-[a-f0-9]{24}-[a-f0-9]{34}\b/i },
  { name: 'Pulumi token', re: /\bpul-[a-f0-9]{40}\b/ },
  { name: 'Heroku API key', re: /\bHRKU-AA[0-9A-Za-z_-]{58}\b/ },
  { name: 'Hugging Face org token', re: /\bapi_org_[A-Za-z]{34}\b/ },
  { name: 'Atlassian API token', re: /\bATATT3[A-Za-z0-9_=-]{180,200}/ },
  { name: 'Fly.io token', re: /\bfo1_[\w-]{43}\b|\bfm[12][ar]?_[A-Za-z0-9+/]{100,}={0,3}/ },
  { name: 'PlanetScale token', re: /\bpscale_(?:tkn|pw|oauth)_[\w=.-]{32,64}\b/ },
  { name: 'RubyGems API key', re: /\brubygems_[a-f0-9]{48}\b/ },
  { name: 'Clojars token', re: /\bCLOJARS_[a-z0-9]{60}\b/i },
  { name: 'NuGet API key', re: /\boy2[a-z0-9]{43}\b/ },
  { name: 'Docker Hub token', re: /\bdckr_pat_[A-Za-z0-9_-]{27,}/ },
  { name: 'JFrog Artifactory token', re: /\bAKCp[A-Za-z0-9]{69}\b|\bcmVmd[A-Za-z0-9]{59}\b/ },
  { name: 'Dynatrace token', re: /\bdt0c01\.[A-Za-z0-9]{24}\.[A-Za-z0-9]{64}\b/ },
  { name: 'Prefect API key', re: /\bpnu_[A-Za-z0-9]{36}\b/ },
  { name: 'Brevo API key', re: /\bxkeysib-[a-f0-9]{64}-[A-Za-z0-9]{16}\b/ },
  { name: 'Supabase access token', re: /\bsbp_[a-f0-9]{40}\b/ },
  { name: 'Alibaba Cloud access key', re: /\bLTAI[A-Za-z0-9]{20}\b/ },
  { name: 'Tencent Cloud secret id', re: /\bAKID[A-Za-z0-9]{32}\b/ },
  { name: 'Harness token', re: /\b(?:pat|sat)\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9]{24}\.[A-Za-z0-9]{20}\b/ },
  { name: 'Sourcegraph token', re: /\bsgp_(?:[a-fA-F0-9]{16}|local)_[a-fA-F0-9]{40}\b/ },
  { name: 'Microsoft Teams webhook', re: /\bhttps:\/\/[a-z0-9-]{1,63}\.webhook\.office\.com\/webhookb2\/[a-f0-9-]{36}@[a-f0-9-]{36}\/IncomingWebhook\/[a-f0-9]{32}\/[a-f0-9-]{36}/i },
  { name: 'dotenvx private key', re: /\bDOTENV_PRIVATE_KEY(?:_[A-Z0-9_]{1,40})?[ \t]{0,4}=[ \t]{0,4}["']?[a-f0-9]{64}\b/ },
  { name: 'Credential in URL', re: /\b(?:https?|git|ssh|ftps?|smb|ldaps?):\/\/(?![^\s:@/]{1,64}:(?:\$|\{\{|<|\[|x{3}|\*{3}|password\b|passwd\b|pass\b|secret\b|token\b|changeme\b)[^\s@/]{0,64}@)[^\s:@/{}<>]{1,64}:[^\s:@/{}<>]{8,128}@(?!(?:example\.(?:com|org|net)|localhost|127\.0\.0\.1)(?:[:/\s]|$))[A-Za-z0-9.-]{3,}/i },
  { name: 'JWT', re: /\beyJ(?<!\beyJ[A-Za-z0-9_-]*?eyJ)[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { name: 'Generic bearer', re: /\bbearer\s+(?=[A-Za-z._~+/-]{0,200}\d)[A-Za-z0-9._~+/-]{20,}=*/i },
];

export const GENERIC_SECRET_LABELS = new Set(['Generic bearer', 'JWT', 'JSON web token', 'Credential in URL']);

export const ALL_SECRET_PATTERNS                                 = [
  ...[...SECRET_PATTERNS, ...ENTERPRISE_SECRET_PATTERNS].filter((p) => !GENERIC_SECRET_LABELS.has(p.name)),
  ...[...SECRET_PATTERNS, ...ENTERPRISE_SECRET_PATTERNS].filter((p) => GENERIC_SECRET_LABELS.has(p.name)),
];

const KEYED_SECRET_HINT_RE = /(?:secret|token|passw(?:or)?d|passwd|api[_-]?key|apikey|access[_-]?key|private[_-]?key|credential|session[_-]?key|encryption[_-]?key|signing[_-]?key)\w{0,40}["']?[ \t]{0,32}[:=]/i;

export function textCarriesSecret(text                           )          {
  if (!text) return false;
  if (ALL_SECRET_PATTERNS.some((p) => p.re.test(text))) return true;
  return KEYED_SECRET_HINT_RE.test(text) && scanSecrets(text).some((h) => h.kind === 'entropy' && SECRET_LEAF_KEY_RE.test(/"([^"]*)"$/.exec(h.name)?.[1] ?? ''));
}

export function shannonEntropy(s        )         {
  if (!s) return 0;
  const freq = new Map                ();
  for (const ch of s) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let bits = 0;
  for (const c of freq.values()) {
    const p = c / s.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}

export const SECRET_KEY_RE =
  /\b(\w*(?:secret|token(?!i[sz])|passw(?:or)?d|api[_-]?key|apikey|access[_-]?key|client[_-]?secret|auth[_-]?token|private[_-]?key|credential|session[_-]?key|encryption[_-]?key|signing[_-]?key)\w*)\b/i;

const ASSIGNMENT_RE =
  /([A-Za-z_$][\w.$-]{0,127})["']?[ \t]{0,32}[:=][ \t]{0,32}(?:(["'`])([^"'`\r\n]{12,512})\2|([A-Za-z0-9_./+=~!@#$%^&*?:,-]{12,512}))/g;

const REGEX_PATTERN_VALUE_RE = /\[\^?(?:\\.|[^\]\\]){0,40}?[A-Za-z0-9]-[A-Za-z0-9](?:\\.|[^\]\\]){0,40}\](?:[+*?]|\{\d{1,4}(?:,\d{0,4})?\})/;

const CODE_REFERENCE_RE = /^(?:[a-z]+(?:[A-Z][a-z]*)+|[A-Za-z_$][A-Za-z_$]*(?:\.[A-Za-z_$][\w$]*)+)[,;)]?$/;
const CODE_EXPRESSION_RE = /\?\.|!\.|::|[\w$)\]](?:===|!==)[\w$(!'"-]|^[A-Za-z_$][\w$]*(?:[?!]?\.[A-Za-z_$][\w$]*)+(?:@[0-9a-f]{4,16})?[,;)]?$/;

const SUBSTITUTION_TAG_RE = /<(?:replace|replacefilter|filter)\s[^<>]{0,600}$/i;

const CANARY_HINT_RE = /\bgrep\s|\.not\.to|NotIn\(|NotContain\(|\bassert/;
const CANARY_ASSERT_RE =
  /\bif\s+grep\s+(?:-{1,2}[\w-]+\s+){0,4}(["'])([^"'\s]{12,300})\1[^\n]{0,200}(?:\\\r?\n[^\n]{0,200}){0,3};\s*then\b[\s\S]{0,200}?\bexit\s+[1-9]|\bgrep\s+(?:-{1,2}[\w-]+\s+){0,4}(["'])([^"'\s]{12,300})\3[^\n]{0,200}&&\s*(?:\{[^}\n]{0,200})?exit\s+[1-9]|(?:\.not\.to(?:Contain|Include|Match)|\bassertNotIn|\bDoesNotContain|\.NotContain|\bassert(?:\.ok)?\(\s{0,4}!\s{0,2}[\w$.]{1,80}\.includes)\(\s*(["'`])([^"'`\s]{12,300})\5|\bassert\s+(["'])([^"'\s]{12,300})\7\s+not\s+in\s/g;

const BUILD_KEYFILE_OPTION_RE = /--with-[a-z-]{1,60}-api-keyfile=(\S{1,300})/g;
const REDIRECT_TARGET_RE = /(?:^|[^>&\d])>\s{0,4}(\S{1,300})/;
const HOLDER_HEAD_RE = /([A-Za-z_$][\w$.-]{1,80})["']?\s{0,4}(?::\s{0,4}&?[\w<>[\]'. ]{1,40}?\s{0,4})?[:=]\s{0,4}["'`]?$/;
const holderAt = (s        , at        )                     => HOLDER_HEAD_RE.exec(s.slice(Math.max(s.lastIndexOf('\n', at - 1) + 1, at - 200), at))?.[1];
const baseName = (path        )         => path.replace(/["']/g, '').split('/').pop() ?? '';

function buildKeyfiles(s        )              {
  return s.includes('-api-keyfile=') ? new Set(Array.from(s.matchAll(BUILD_KEYFILE_OPTION_RE), (m) => baseName(m[1])).filter(Boolean)) : new Set();
}

function compiledIntoBuild(s        , holder                    , keyfiles             )          {
  if (!holder || !keyfiles.size) return false;
  let seen = 0;
  for (let i = s.indexOf(holder); i >= 0 && seen++ < 48; i = s.indexOf(holder, i + holder.length)) {
    const before = s.charAt(i - 1);
    if ((before !== '$' && before !== '{') || /\w/.test(s.charAt(i + holder.length))) continue;
    const end = s.indexOf('\n', i);
    const target = REDIRECT_TARGET_RE.exec(s.slice(i + holder.length, end < 0 ? s.length : end));
    if (target && keyfiles.has(baseName(target[1]))) return true;
  }
  return false;
}

const HASH_NAMED_KEY_RE = /sha|commit|rev|digest|hash|checksum|etag|fingerprint|version|build/i;

const DIGEST_KEY_RE = /(?:sha-?(?:1|224|256|384|512)|md5|digest|checksum|hash)["'`]?$/i;

const LONG_DIGEST_RE = /^(?:[0-9a-f]{64}|[0-9a-f]{96}|[0-9a-f]{128})$/i;

const DIGEST_HEX_RE = /^(?:[0-9a-f]{32}|[0-9a-f]{40}|[0-9a-f]{56}|[0-9a-f]{64}|[0-9a-f]{96}|[0-9a-f]{128})$/i;

const FILE_NAME_KEY_RE =
  /[\w-]\.(?:json|jsonl|ya?ml|toml|txt|bin|model|safetensors|pt|pth|onnx|gguf|ckpt|h5|msgpack|tar|gz|tgz|zip|whl|jar|so|dll|exe|dylib|wasm|pkl|npy|npz|csv|parquet|py|[cm]?js|ts|md|xml|html?|css|png|jpe?g|svg|pdf|deb|rpm|apk|dmg|msi|iso|img|tflite|mlmodel|spm|vocab)["'`]?$/i;

const DOTTED_NAME_RE = /^[a-z][a-z0-9_-]*(?:\.[A-Za-z0-9][A-Za-z0-9_-]*){2,}$/;

const SHELL_VAR_REF_RE = /\$\{?[A-Za-z_]\w{0,63}\}?/g;

function variablePath(v        )          {
  return v.includes('$') && /^(?:~|\.{1,2}|x)?\/(?:[\w.-]+\/)+[\w.-]+$/.test(v.replace(SHELL_VAR_REF_RE, 'x'));
}

function dottedNamePath(v        )          {
  if (!DOTTED_NAME_RE.test(v)) return false;
  const segs = v.split('.');
  if (segs.some((seg) => /[A-Z]/.test(seg) && seg.length > 8)) return false;
  const words = segs.filter((seg) => /^[a-z]{3,}$/.test(seg) && /[aeiouy]/.test(seg)).length;
  return words >= 2 && (!/[A-Z]/.test(v) || words * 2 >= segs.length);
}

const MARKUP_WRAP_RE = /^[*_`~]{1,3}|[*_`~]{1,3}$/g;

const ENV_VAR_KEY_RE = /^[A-Z][A-Z0-9_]{2,}$/;

const SECRET_LEAF_KEY_RE = /(?:^|\.)(?:token|secret|password|passwd|api[-_]?key|apikey|private[-_]?key|client[-_]?secret|auth[-_]?token|access[-_]?token|secret[-_]?key)$/i;

const NON_SECRET_SHAPE = [
  /^[0-9a-f]{7,40}$/i,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^\d[\d.]+\d$/,
  /^(?:[A-Za-z]+[-_/.:])+[A-Za-z]+(?:\/\d{1,3})?$/,
  /^[a-z][a-z0-9+.-]{1,20}:(?:[\w.-]+\/)*[\w.-]+\.[a-z0-9]{1,6}$/i,
  /^(?:~|\.{1,2}|\$\{?\w+\}?:?)?\/(?:[\w.-]+\/)*[\w.-]+$/,
  /^(?:~|\.{1,2}|\$\{?\w+\}?)?\/(?:[\w.-]+\/)*[\w.-]+(?::(?:ro|rw|z|Z|cached|delegated|consistent|shared|slave|private|rshared|rslave|rprivate|nocopy)(?:,[A-Za-z]+)*)+$/,
  /^[a-z][a-z0-9+.-]{1,30}:\/\/[^\s@]*$/i,
  /^[\w.-]+(?:[\\/][\w.-]+)+\.[a-z0-9]{1,6}$/i,
  /^(?:\{(?:bcrypt|argon2|scrypt|pbkdf2|sha256|SHA-256)\})?\$(?:2[abxy]|1|5|6|apr1|argon2(?:i|d|id)|scrypt|pbkdf2(?:-sha\d+)?)\$/,
  /^(?:pk\.eyJ|pk_(?:live|test)_)/,
  /^6LeIxAcTAAAAA(?:JcZVRqyHh71UMIEGNQ_MXjiZKhI|GG-vFI1TnRWxMZNFuojJ4WifJWe)$/,
  /^0x[0-9a-f]{40}$/i,
  /^[A-Za-z0-9._%+-]{1,64}@(?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,24}(?:,[A-Za-z0-9._%+-]{1,64}@(?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,24}){0,19}$/,
];

const PUBLIC_IDENTIFIER_LEAF = new Set([
  'address', 'addr', 'mint', 'contract', 'symbol', 'decimals', 'id', 'ids', 'name', 'type', 'count', 'limit', 'length', 'url', 'uri', 'endpoint',
  'title', 'subtitle', 'label', 'placeholder', 'hint', 'tooltip', 'caption', 'heading', 'description', 'desc', 'help',
]);
const keyLeaf = (key        )         => key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean).pop()?.toLowerCase() ?? '';

export const isNonSecretShape = (v        )          => NON_SECRET_SHAPE.some((r) => r.test(v.trim()));
export const NAMES_ITS_ROLE_RE = /passw(?:or)?d|passwd|secret|token|api[_-]?key|credential|passwort|kennwort|wachtwoord|contrase(?:n|ñ)a|senha|salasana|l[öo]senord|passord|adgangskode|jelsz[oó]|has[lł]o|heslo|lozinka/i;

const PASSWORD_MANAGER_KEY_RE = /^(?:1|one)-?password$/i;

const ENTROPY_MIN_MIXED = 3.5;
const ENTROPY_MIN_HEX = 3.0;

function hasCountingRun(v        , min = 10)          {
  let up = 1;
  let down = 1;
  for (let i = 1; i < v.length; i++) {
    const a = v.charCodeAt(i - 1);
    const b = v.charCodeAt(i);
    const alnum = /[0-9A-Za-z]/.test(v[i - 1]) && /[0-9A-Za-z]/.test(v[i]);
    up = alnum && (b === a + 1 || (a === 57 && b === 48)) ? up + 1 : 1;
    down = alnum && (b === a - 1 || (a === 48 && b === 57)) ? down + 1 : 1;
    if (up >= min || down >= min) return true;
  }
  return false;
}

const PLACEHOLDER_MARKER_RE = /synthetic|fixture|placeholder|dummy|example|sample|redacted|change[-_]?me|replace[-_]?me|notreal|not[-_]a[-_]real|fake[-_]?(?:key|token|secret|credential)|test[-_]?(?:key|token|secret|credential)/i;

const DOCUMENTED_EXAMPLE_SECRET_RE = /ghp_16C7e42F292c6912E7710c838347Ae178B4a|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ\.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c/;

const DEFAULT_PASSWORD_RE = /^(?:password|passw0rd|p@ssw0rd|pass|secret|admin|root|changeme|letmein|welcome|qwerty|default|neo4j|postgres|mysql|redis|mongo|guest|demo|user|test|hunter2)[\d!@#$%._-]{0,4}$/i;

function countingRunsOnly(seg        )          {
  if (seg.length < 6 || !/^[0-9A-Za-z]+$/.test(seg)) return false;
  let run = 1;
  for (let i = 1; i <= seg.length; i++) {
    if (i < seg.length && (seg.charCodeAt(i) === seg.charCodeAt(i - 1) + 1 || (seg[i - 1] === '9' && seg[i] === '0'))) {
      run++;
      continue;
    }
    if (run < 3 && !(run === 2 && (seg[i - 1] === 'z' || seg[i - 1] === 'Z'))) return false;
    run = 1;
  }
  return true;
}

function interleavedCountingRun(v        )          {
  if (v.length < 12) return false;
  let even = '';
  let odd = '';
  for (let i = 0; i < v.length; i++) if (i % 2) odd += v[i]; else even += v[i];
  return hasCountingRun(even, 8) || hasCountingRun(odd, 8);
}

const HEX_BYTES_RE = /^(?:[0-9a-f]{2}){8,}$/i;
const B64_BYTES_RE = /^[A-Za-z0-9+/_-]{11,}={0,2}$/;

function countingBytes(v        )          {
  const b = HEX_BYTES_RE.test(v) ? Buffer.from(v, 'hex') : B64_BYTES_RE.test(v) ? Buffer.from(v.replace(/-/g, '+').replace(/_/g, '/'), 'base64') : null;
  if (!b || b.length < 8) return false;
  for (let i = 1; i < b.length; i++) if (b[i] !== ((b[i - 1] + 1) & 255)) return false;
  return true;
}

const ANGLE_SLOT_RE = /<[A-Za-z][\w .:/-]{0,60}>/;
const ROLE_LABEL_RE = /^(?:[A-Za-z]{2,16}[-_.]){1,3}(?:password|passwd|passphrase|pwd|pass)\d{0,4}$/i;

export function isPlaceholderValue(v        )          {
  if (hasCountingRun(v) || interleavedCountingRun(v) || countingBytes(v)) return true;
  if (ANGLE_SLOT_RE.test(v) || ROLE_LABEL_RE.test(v)) return true;
  if (/\.{3}|…/.test(v)) return true;
  if (countingRunsOnly(v.split(/[^0-9A-Za-z]+/).filter(Boolean).pop() ?? '')) return true;
  if (DOCUMENTED_EXAMPLE_SECRET_RE.test(v) || DEFAULT_PASSWORD_RE.test(v)) return true;
  if (/([A-Za-z0-9]{2,8})\1{3,}/.test(v)) return true;
  if (PLACEHOLDER_MARKER_RE.test(v.replace(/@[A-Za-z0-9.-]+/g, '@'))) return true;
  const low = v.toLowerCase();
  if (/(your|my|the|some|placeholder|example|sample|dummy|test|fake|changeme|redacted|x{3,64}|\.\.\.|todo|replace|insert|here|value|token|secret|key)$/i.test(low)) return true;
  if (/^[x*.\-_0]+$/i.test(v)) return true;
  if (/(.)\1{7,}/.test(v)) return true;
  if (/^(?:abc|123|test|foo|bar|qwerty)/i.test(low)) return true;
  return false;
}

export const SECRET_REFERENCE_RE =
  /^(?:\$\{[^}]{1,120}\}|\$\([^)]{1,200}\)|\$[A-Za-z_][A-Za-z0-9_]{1,80}$|\{\{[^}]{1,160}\}\}|%\{[\w.]{1,80}\}|op:\/\/|vault:|sm:\/\/|awssm:\/\/|gcpsm:\/\/|azkv:\/\/|doppler:\/\/|infisical:\/\/|arn:aws[\w-]{0,20}:(?:secretsmanager|ssm):|projects\/[^/\s]{1,80}\/secrets\/|@Microsoft\.KeyVault\(|!vault\b)/i;
export const ENCRYPTED_VALUE_RE = /^(?:ENC\[[A-Z0-9_]{3,20},|encrypted:|\$ANSIBLE_VAULT;|-----BEGIN (?:AGE ENCRYPTED FILE|PGP MESSAGE)-----|AgA[A-Za-z0-9+/]{100,}|ENCRYPTED_VALUE:[A-Za-z0-9+/]{40,}={0,2}:[A-Za-z0-9+/]{8,})/;
export const isSecretReference = (v        )          => SECRET_REFERENCE_RE.test(v.trim());
export const isEncryptedValue = (v        )          => ENCRYPTED_VALUE_RE.test(v.trim());
const ASSEMBLED_VALUE_RE = /\$\{[^}\s]{1,120}\}|\$\([^)]{1,200}\)|\\\([^)\s]{1,120}\)|#\{[^}\s]{1,120}\}/;
const BASE64_VALUE_RE = /^[A-Za-z0-9+/_-]{8,}$/;

function encodesANumber(v        )          {
  if (!BASE64_VALUE_RE.test(v)) return false;
  const b64 = v.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Buffer.from(b64, 'base64');
  return bytes.toString('base64').replace(/={1,2}$/, '') === b64 && /^\d{6,}$/.test(bytes.toString('latin1'));
}
const PART_SEGMENT_RE = /^(?:[A-Z]+|\d+|[A-Z]{1,3}\d{1,4}|\d{1,4}[A-Z]{1,3})$/;
const partWord = (p        ) => /^[A-Z]+$/.test(p) && /[AEIOUY]/.test(p);

function readablePartNumber(v        )          {
  const parts = v.split('-');
  if (parts.length < 3 || !parts.every((p) => PART_SEGMENT_RE.test(p))) return false;
  if (new Set(parts.map((p) => p.length)).size === 1) return false;
  return parts.some((p) => /\d/.test(p)) && parts.filter((p) => p.length >= 3 && partWord(p)).length >= 2;
}
export const IDENTIFIER_SECRET_LABELS = new Set(['Twilio account SID', 'OpenAI project/org']);

function jwtClaims(token        )                                 {
  const payload = token.split('.')[1];
  if (!payload || payload.length > 4096) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return claims && typeof claims === 'object' ? claims : null;
  } catch {
    return null;
  }
}

const JWT_SIGNATURE_CHARS                         = { HS256: 43, HS384: 64, HS512: 86, ES256: 86, ES256K: 86, EdDSA: 86, ES384: 128, ES512: 176 };

function inertJwt(token        )          {
  const parts = token.split('.');
  if (parts.length < 3) return /^eyJ/.test(token);
  let header                                 = null;
  try {
    header = JSON.parse(Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    return true;
  }
  const alg = header && typeof header.alg === 'string' ? header.alg : '';
  const signature = parts[2].replace(/(?<!=)=+$/, '');
  if (JWT_SIGNATURE_CHARS[alg]) return signature.length !== JWT_SIGNATURE_CHARS[alg];
  if (/^(?:RS|PS)\d{3}$/.test(alg)) return signature.length < 342;
  return false;
}

const ASYMMETRIC_ALG_RE = /^(?:EdDSA|Ed25519|ES(?:256K?|384|512)|RS(?:256|384|512)|PS(?:256|384|512))$/;
const AUTH_CLAIM_RE = /^(?:sub|aud|azp|scopes?|scp|roles?|groups|permissions|entitlements|client_?id|cid|sid|session_?id|jti|nonce|token_?(?:type|use)|typ|email|preferred_username|upn|oid|uid|user_?id|act|may_act|amr|acr|auth_time|at_hash|tid|tenant_?id|org_?id|account_?id|api_?key|key|secret|password|access|refresh)$/i;
const OFFER_PAYEE_CLAIM_RE = /^(?:payTo|pay_to|payee|recipient|merchant)$/i;
const OFFER_AMOUNT_CLAIM_RE = /^(?:amount|maxAmountRequired|max_amount_required|price|value)$/i;
const EXPIRY_CLAIM_RE = /^(?:exp|validUntil|valid_until|validBefore|valid_before|expiresAt|expires_at|expiry)$/i;

function expiredSignedOffer(token        )          {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0].length > 2048) return false;
  let header                                 = null;
  try {
    header = JSON.parse(Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    return false;
  }
  if (!header || typeof header.alg !== 'string' || !ASYMMETRIC_ALG_RE.test(header.alg)) return false;
  const claims = jwtClaims(token);
  if (!claims || Array.isArray(claims)) return false;
  const keys = Object.keys(claims);
  if (keys.some((k) => AUTH_CLAIM_RE.test(k)) || !keys.some((k) => OFFER_PAYEE_CLAIM_RE.test(k)) || !keys.some((k) => OFFER_AMOUNT_CLAIM_RE.test(k))) return false;
  const expiry = keys.filter((k) => EXPIRY_CLAIM_RE.test(k)).map((k) => Number(claims[k]));
  return expiry.length > 0 && expiry.every((t) => Number.isFinite(t) && t > 0 && (t < 1e11 ? t * 1000 : t) < Date.now());
}

const EXAMPLE_DOMAIN_RE = /\bexample\.(?:com|org|net)\b|[\w-]\.example\b|[\w-]\.(?:test|invalid)\b/i;

function exampleDomainJwt(token        )          {
  const [h, p] = token.split('.');
  if (!h || !p || h.length + p.length > 8192) return false;
  const decode = (x        ) => Buffer.from(x.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  return EXAMPLE_DOMAIN_RE.test(`${decode(h)} ${decode(p)}`);
}

function typeNameShape(raw        )          {
  const v = raw.endsWith(',') ? raw.slice(0, -1) : raw;
  const segs = v.split(/__|:/);
  if (segs.length > 1) return segs.length <= 6 && segs.every((seg) => /^[A-Z][a-z]{2,}$/.test(seg) || typeNameShape(seg));
  if (!/^[A-Z][A-Za-z0-9]{2,80}$/.test(v)) return false;
  const parts = v.match(/[A-Z][a-z]+|[A-Z]+(?![a-z])|\d+/g) ?? [];
  return parts.join('') === v && parts.filter((x) => /^[A-Z][a-z]{2,}$/.test(x)).length >= 2;
}

const DECLARATION_HEAD_RE = /(?:^|[\s(){};])(?:var|let|val|const|readonly|private|public|protected|internal|fileprivate|static|lazy|weak|unowned|lateinit|override|final|open|nonisolated(?:\(unsafe\))?)\s+$/;
const PARAMETER_HEAD_RE = /[(,]\s*$/;

function typeAnnotation(s        , keyAt        , sep        , raw        )          {
  if (!sep.includes(':') || sep.includes('=')) return false;
  const head = s.slice(Math.max(0, keyAt - 80), keyAt);
  return (DECLARATION_HEAD_RE.test(head) || PARAMETER_HEAD_RE.test(head)) && typeNameShape(raw.split(/[,=]/)[0].replace(/(?<![?!])[?!]+$/, ''));
}

const REGEX_SYNTAX_RE = /\(\?(?:[:=!]|<[=!]?)|(?:\\{1,2}[/.dDwWsSbB][^\\]{0,24}){2}/;
const UNARY_PREFIX_RE = /^(?:\+\+|--|!!?|~)(?=[A-Za-z_$])/;
const MEMBER_ASSIGNMENT_RE = /(?<![\w$])\d*[A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*=(?!=)[A-Za-z_$]/;

function identifierList(v        )          {
  const items = v.split(/(?:(?<!\s)\s+)?[,;|]\s*/);
  return items.length >= 2 && items.every((x) => {
    if (!/^[A-Za-z][\w.-]{2,63}$/.test(x)) return false;
    const words = x.split(/[_.-]|(?<=[a-z0-9])(?=[A-Z])/).filter((p) => /^[A-Za-z][a-z]{2,}$/.test(p) && /[aeiouy]/i.test(p));
    return words.length >= 1 && words.join('').length * 2 >= x.length;
  });
}

export function isPublicByDesign(name        , match        )          {
  if (IDENTIFIER_SECRET_LABELS.has(name) || DOCUMENTED_EXAMPLE_SECRET_RE.test(match)) return true;
  if (name === 'Generic bearer') {
    const value = match.replace(/^bearer\s+/i, '');
    return /^eyJ/.test(value) && inertJwt(value);
  }
  if (name !== 'JWT' && name !== 'JSON web token') return false;
  if (inertJwt(match) || exampleDomainJwt(match) || expiredSignedOffer(match)) return true;
  const claims = jwtClaims(match);
  return !!claims && claims.role === 'anon' && ((typeof claims.iss === 'string' && /supabase/i.test(claims.iss)) || typeof claims.ref === 'string');
}
export const MAX_SECRET_HITS = 500;

const URL_PLACEHOLDER_PASSWORD_RE =
  /^(?:[$<[{%]|hunter2$|.*(?:passw|secret|change|replace|your|example|placeholder|insecure|dummy|sample|xxx|\*\*\*|todo|fill|tr0ub4dor)|(?:.*[_.-])?(?:pwd?|pass)[_.-]?\d{0,4}$)/i;
const TRIVIAL_PASSWORD_RE = /^(?:(?:test(?:ing)?|postgres|mysql|maria(?:db)?|mongo|redis|root|admin|dev|local|guest|demo|user|welcome|letmein|changeit|default|docker|qwerty|[a-z]{0,12}pass(?:word|wd)?)\d{0,4}|1234|12345|123456)$/i;

const LOCAL_SERVICE_HOST_RE = /^(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[?::1\]?|[a-z][\w-]{0,30}|[a-z0-9][\w-]{0,62}(?:\.[a-z0-9][\w-]{0,62}){0,6}\.(?:internal|local|localhost|localdomain|lan|home\.arpa))$/i;

const CI_JOB_RE = /^[ \t]*(?:runs-on|(?:before_)?script)[ \t]*:/m;
const CONTAINER_PASSWORD_RE = /\b(?:POSTGRES|PG|MYSQL(?:_ROOT)?|MARIADB(?:_ROOT)?|MONGO(?:_INITDB_ROOT)?|MSSQL_SA|SA|REDIS|RABBITMQ_DEFAULT|CLICKHOUSE|MINIO_ROOT)_?PASS(?:WORD)?["']?[ \t]{0,4}[:=][ \t]{0,4}["']?([^\s"'#,}]{1,128})/g;

const VARIABLE_HOST_RE = /^\$\{?[A-Za-z_]\w{0,63}\}?$/;
const LOOPBACK_URL_RE = /\bhttps?:\/\/(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\])(?![\w.-])/i;

function loopbackCommand(s        , at        )          {
  let start = s.lastIndexOf('\n', at - 1) + 1;
  for (let i = 0; i < 12 && start > 1; i++) {
    const prev = s.lastIndexOf('\n', start - 2) + 1;
    if (!/\\\r?$/.test(s.slice(prev, start - 1))) break;
    start = prev;
  }
  const end = s.indexOf('\n', at);
  return LOOPBACK_URL_RE.test(s.slice(start, end < 0 ? s.length : end));
}

function provisionedPassword(url        , ci               , provisioned                   )          {
  const m = /:\/\/[^\s:@/]*:([^\s@/]+)@([^\s/:?#]*)/.exec(url);
  if (!m || !(LOCAL_SERVICE_HOST_RE.test(m[2]) || VARIABLE_HOST_RE.test(m[2]))) return false;
  if (m[1].length >= 12 && shannonEntropy(m[1]) >= 3.2 && !ci()) return false;
  return provisioned().has(m[1]);
}

const RESERVED_EXAMPLE_HOST_RE = /(?:^|\.)example\.(?:com|org|net)$|\.(?:test|example|invalid)$|(?:^|\.)(?:acme(?:corp)?|contoso|fabrikam|initech|globex)\.(?:com|org|net)$/i;

const URL_NOTATION_RE = /[[\]<>{}]/;

const KEYBOARD_WALK_RE = /^(?:qwerty(?:uiop)?|asdf(?:gh(?:jkl)?)?|zxcvbnm?|1q2w3e(?:4r)?|abc)\d{0,4}$/i;

function fixturePassword(pass        , user        , db        )          {
  const names = new Set([user, ...user.split(/[_.-]/), db].filter((x) => x.length >= 2).map((x) => x.toLowerCase()));
  const segs = pass.toLowerCase().split(/[_.-]/).filter(Boolean);
  return segs.length > 0 && segs.length <= 3 && segs.every((seg) => names.has(seg) || TRIVIAL_PASSWORD_RE.test(seg) || KEYBOARD_WALK_RE.test(seg));
}

export function urlCredentialIsPlaceholder(match        , after = '', store = false)          {
  const m = /:\/\/([^\s:@/]*):([^\s@/]*)@([^\s/:?#]*)(?::\d{1,5})?(?:\/([\w.-]{1,64}))?/.exec(match + after);
  if (!m) return false;
  if (URL_NOTATION_RE.test(m[1]) || URL_NOTATION_RE.test(m[3].charAt(0)) || (m[1].length <= 1 && m[3].replace(/[^\w.-][\s\S]*$/, '').length === 1)) return true;
  if (URL_PLACEHOLDER_PASSWORD_RE.test(m[2]) || m[2] === m[1] || (!store && RESERVED_EXAMPLE_HOST_RE.test(m[3]))) return true;
  return LOCAL_SERVICE_HOST_RE.test(m[3]) && (TRIVIAL_PASSWORD_RE.test(m[2]) || fixturePassword(m[2], m[1], m[4] ?? ''));
}

const PUBLIC_INSTALLED_APP_CLIENT = /\b(?:32555940559|764086051850-6qr4p6gpi6hn506pt8ejuq83di341hur)\.apps\.googleusercontent\.com\b/;
const INSTALLED_APP_FLOW_RE = /developers\.google\.com\/identity\/protocols\/oauth2(?:\/native-app\b|#installed\b)|urn:ietf:wg:oauth:2\.0:oob/;

const GOOGLE_KEY_LABELS = new Set(['Google API key', 'Google AI / API key', 'GCP API key']);
const GAPI_CLIENT_RE = /\bgapi\.client\b/;
const GAPI_KEY_SET_RE = /\.setApiKey\s{0,4}\(|\bgapi\.client\.init\s{0,4}\(/;
const gapiBrowserKey = (s        )          => GAPI_CLIENT_RE.test(s) && GAPI_KEY_SET_RE.test(s);
const AWS_KEY_ID_NAME_RE = /^AWS (?:access|temporary) key id/;
const FIREBASE_APP_ID_RE = /\b1:\d{6,15}:(?:android|ios|web):[0-9a-f]{6,40}\b/;
const FIREBASE_KEY_SLOT_RE = /(?:["']?(?:apiKey|api_key|current_key|API_KEY)["']?\s{0,4}[:=]\s{0,4}["']?|<key>API_KEY<\/key>\s{0,20}<string>)$/;
const FIREBASE_CONFIG_SIBLING_RE = /[\s{,]["']?(?:authDomain|messagingSenderId)["']?\s{0,4}:/;
const INITIALIZE_APP_HEAD_RE = /\binitializeApp\s{0,4}\(\s{0,4}$/;

function objectAround(s        , at        , span = 1500)                          {
  let depth = 0;
  let open = -1;
  for (let i = at - 1; i >= Math.max(0, at - span); i--) {
    const c = s.charCodeAt(i);
    if (c === 125) depth++;
    else if (c === 123) {
      if (depth === 0) {
        open = i;
        break;
      }
      depth--;
    }
  }
  if (open < 0) return null;
  depth = 0;
  for (let i = at; i < Math.min(s.length, at + span); i++) {
    const c = s.charCodeAt(i);
    if (c === 123) depth++;
    else if (c === 125) {
      if (depth === 0) return [open, i + 1];
      depth--;
    }
  }
  return null;
}

function firebaseClientKey(s        , at        )          {
  if (!FIREBASE_KEY_SLOT_RE.test(s.slice(Math.max(0, at - 60), at))) return false;
  if (FIREBASE_APP_ID_RE.test(s.slice(Math.max(0, at - 2000), at + 2000))) return true;
  const obj = objectAround(s, at);
  return !!obj && (FIREBASE_CONFIG_SIBLING_RE.test(s.slice(obj[0], obj[1])) || INITIALIZE_APP_HEAD_RE.test(s.slice(Math.max(0, obj[0] - 40), obj[0])));
}

const WEB_CLIENT_KEY_URL_RE =
  /\b(?:maps\.googleapis\.com\/maps\/api\/js|(?:youtube\.com|youtubei\.googleapis\.com)\/youtubei\/v1\/[\w/]{1,60}|(?:identitytoolkit|securetoken)\.googleapis\.com\/[\w/.:]{1,80})\?(?:[^\s"'<>]{0,300}&(?:amp;)?)?key=$/;
const MAPS_LOADER_SLOT_RE = /\bgoogleMapsApiKey["']?\s{0,4}[:=]\s{0,4}\{?\s{0,4}["'`]$/;
const WEB_CLIENT_KEY_HOLDER_RE = /firebase|innertube/i;
const webClientKey = (s        , at        )          =>
  WEB_CLIENT_KEY_URL_RE.test(s.slice(Math.max(0, at - 440), at)) || MAPS_LOADER_SLOT_RE.test(s.slice(Math.max(0, at - 60), at)) || WEB_CLIENT_KEY_HOLDER_RE.test(holderAt(s, at) ?? '');

const PROPERTY_VALUE_HEAD_RE = /["']?[\w-]{1,80}["']?\s{0,4}:\s{0,4}$/;
const HEADERS_OPEN_RE = /\bheaders["']?\s{0,4}:\s{0,4}$/;
const COOKIE_SESSION_RE = /\bcredentials["']?\s{0,4}:\s{0,4}["'](?:include|same-origin)["']|\bwithCredentials["']?\s{0,4}:\s{0,4}(?:true|!0)\b|\bauth\w{0,20}["']?\s{0,4}:\s{0,4}["'][\w-]{0,40}cookie[\w-]{0,40}["']/i;

const IDENTIFIER_EDGE_RE = /[\w$'"`]/;

function cookieSessionHeaderKey(key        , s        , scope             )          {
  if (!/^[A-Za-z_$][\w$]{2,63}$/.test(key)) return false;
  scope.carries ??= s.includes('headers') && COOKIE_SESSION_RE.test(s);
  if (!scope.carries || ++scope.lookups > 32) return false;
  let uses = 0;
  for (let i = s.indexOf(key); i >= 0; i = s.indexOf(key, i + key.length)) {
    const before = i > 0 ? s.charAt(i - 1) : '';
    if (before === '.' || IDENTIFIER_EDGE_RE.test(before) || IDENTIFIER_EDGE_RE.test(s.charAt(i + key.length))) continue;
    if (/^\s{0,4}(?::\s{0,4}[\w$.<>[\]| ]{1,60})?=(?!=)/.test(s.slice(i + key.length, i + key.length + 80))) continue;
    if (++uses > 12) return false;
    const from = Math.max(0, i - 1200);
    const head = s.slice(from, i);
    const open = head.lastIndexOf('{');
    if (!PROPERTY_VALUE_HEAD_RE.test(head) || open < 0 || head.indexOf('}', open) >= 0 || !HEADERS_OPEN_RE.test(head.slice(0, open))) return false;
    const request = objectAround(s, from + open);
    if (!request || !COOKIE_SESSION_RE.test(s.slice(request[0], request[1]))) return false;
  }
  return uses > 0;
}

const ALGOLIA_SEARCH_KEY_NAME_RE = /^(?=[\w.-]{0,80}algolia)(?=[\w.-]{0,80}search)(?![\w.-]{0,80}(?:admin|write))/i;

function inExampleComment(s        , at        )          {
  const open = s.lastIndexOf('/*', at);
  if (open < 0) return false;
  const close = s.indexOf('*/', open);
  return close > at && /@example\b|\bexamples?\b/i.test(s.slice(open, close));
}

const GOOGLE_KEY_VALUE_RE = /^AIza[0-9A-Za-z_-]{35}$/;
const JWT_VALUE_RE = /^eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const INGESTION_EVENTS_RE = /\bevents(?:\\?["'])?\s{0,4}[:=]\s{0,4}(?:@\(|\[)\s{0,4}@?\{[^\n]{0,80}?\bevent_type\b/;
const CF_BEACON_ATTR_RE = /\bdata-cf-beacon\s{0,4}=[^<>\n]{0,120}$/;

function analyticsIngestionKey(key        , v        , text        , at        )          {
  if (!/^api[_-]?key$/i.test(key) || !/^[0-9a-f]{32}$/.test(v)) return false;
  return at >= 0 && INGESTION_EVENTS_RE.test(text.slice(at + v.length, at + v.length + 300));
}

export function publicByDesignValue(key        , value        , text        , where         , cookie              = { carries: null, lookups: 0 })          {
  const v = value.trim();
  if (/client[_-]?secret/i.test(key) && (PUBLIC_INSTALLED_APP_CLIENT.test(text) || INSTALLED_APP_FLOW_RE.test(text))) return true;
  if (JWT_VALUE_RE.test(v) && isPublicByDesign('JWT', v)) return true;
  const at = where ?? text.indexOf(v);
  if (analyticsIngestionKey(key, v, text, at)) return true;
  if (at >= 0 && /^token$/i.test(key) && /^[0-9a-f]{32}$/.test(v) && CF_BEACON_ATTR_RE.test(text.slice(Math.max(0, at - 160), at))) return true;
  if (ALGOLIA_SEARCH_KEY_NAME_RE.test(key) || cookieSessionHeaderKey(key, text, cookie)) return true;
  if (!GOOGLE_KEY_VALUE_RE.test(v)) return false;
  return at >= 0 && (firebaseClientKey(text, at) || webClientKey(text, at));
}

const REVIEWED_MARKER_RE =
  /gitleaks:allow|pragma:\s*allowlist[ -]secret|trufflehog:ignore|\bggignore\b|\bnosec\b|\bnoqa:\s*S10[5-7]\b|\bnosemgrep\b|secretlint-disable|\bnot\s+(?:a\s+)?secret\b|\bisn['’]?t\s+a\s+secret\b/i;
const COMMENT_LINE_RE = /^\s*(?:\/\/|#|\/?\*|--|;|<!--|%|rem\s)/i;

export function reviewedSecretAt(s        , at        , len        )          {
  const start = s.lastIndexOf('\n', at - 1) + 1;
  const endAt = s.indexOf('\n', at + len);
  const end = endAt < 0 ? s.length : endAt;
  if (REVIEWED_MARKER_RE.test(s.slice(Math.max(start, at - 200), Math.min(end, at + len + 300)))) return true;
  if (start < 2) return false;
  const prev = s.slice(s.lastIndexOf('\n', start - 2) + 1, start - 1);
  return prev.length <= 400 && COMMENT_LINE_RE.test(prev) && REVIEWED_MARKER_RE.test(prev);
}

const TYPE_BLOCK_HEAD_RE =
  /\b(?:(?:interface|class)\s+[\w$]+(?:\s*<[^{}]{0,200}>)?(?:\s+(?:extends|implements)\s(?:\s*[^\s{};](?:[^{};]{0,298}[^\s{};])?|\s))?|type\s+[\w$]+(?:\s*<[^{}]{0,200}>)?\s*=|declare\s+(?:module|namespace|global)\b[^{};]{0,200})\s*$/;
const NESTED_TYPE_HEAD_RE = /(?:[:|&<,(]|=>)\s*$/;

function insideTypeDeclaration(s        , at        )          {
  let depth = 0;
  for (let i = at - 1, seen = 0; i >= 0 && seen < 20_000; i--, seen++) {
    const c = s.charCodeAt(i);
    if (c === 125) depth++;
    else if (c === 123) {
      if (depth > 0) {
        depth--;
        continue;
      }
      const head = s.slice(Math.max(0, i - 400), i);
      if (TYPE_BLOCK_HEAD_RE.test(head)) return true;
      if (!NESTED_TYPE_HEAD_RE.test(head)) return false;
    }
  }
  return false;
}

const BASE64_LITERAL_RE = /(?<![A-Za-z0-9+/_-])([A-Za-z0-9+/_-]{24,4096}={0,2})(?![A-Za-z0-9+/=_-])/g;
const MAX_DECODED_LITERALS = 64;
let SINGLE_PATTERNS                                        = null;

function singleSecretPatterns()                                 {
  if (!SINGLE_PATTERNS) SINGLE_PATTERNS = ALL_SECRET_PATTERNS.map(({ name, re }) => ({ name, re: new RegExp(re.source, re.flags.replace(/[gy]/g, '')) }));
  return SINGLE_PATTERNS;
}

function printableBase64(lit        )                {
  const body = lit.replace(/(?<!=)=+$/, '');
  if (body.length % 4 === 1) return null;
  const plain = Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('latin1');
  if (plain.length < 16) return null;
  let printable = 0;
  for (let i = 0; i < plain.length; i++) {
    const c = plain.charCodeAt(i);
    if ((c >= 0x20 && c < 0x7f) || c === 0x0a || c === 0x0d || c === 0x09) printable++;
  }
  return printable / plain.length >= 0.97 ? plain : null;
}

const URL_LITERAL_RE = /https?:\/\/([^/?#@\s"'`<>]+)([/?#][^\s"'`<>@]*)/gi;
const LOCAL_URL_HOST_RE = /^(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\])(?::\d+)?$/i;
const SECRET_QUERY_SLOT_RE = /^(?:api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|client[_-]?secret|secret|password|passwd|pwd|private[_-]?key|signature|sig)$/i;
const INSIDE_URL_RE = /https?:\/\/[^\s"'`<>]*$/i;

function urlPublishedValues(s        )              {
  const out = new Set        ();
  for (const m of s.matchAll(URL_LITERAL_RE)) {
    if (out.size >= 2000) break;
    if (LOCAL_URL_HOST_RE.test(m[1])) continue;
    const rest = m[2].split('#')[0];
    const q = rest.indexOf('?');
    for (const seg of (q < 0 ? rest : rest.slice(0, q)).split('/')) if (seg.length >= 16) out.add(seg);
    if (q < 0) continue;
    for (const pair of rest.slice(q + 1).split('&')) {
      const eq = pair.indexOf('=');
      if (eq > 0 && pair.length - eq > 16 && !SECRET_QUERY_SLOT_RE.test(pair.slice(0, eq))) out.add(pair.slice(eq + 1));
    }
  }
  return out;
}

const RESOURCE_NAME_SEGMENT_RE = /(?:^|[\s"'`(\[,=])(?:arn|urn):[^\s"'`]*:$/i;
const IDENTIFIER_REFERENCE_RE = /^_{0,2}(?:[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+|[a-z][a-z0-9]*(?:_[a-z0-9]+)+)_{0,2},?$/;

const ALLOWLIST_TABLE_HEAD_RE = /^[ \t]*\[{1,2}[ \t]*(?:rules\.)?allowlists?[ \t]*\]{1,2}/m;
const TOML_TABLE_HEAD_RE = /^[ \t]*\[{1,2}[ \t]*([\w.-]{1,80})[ \t]*\]{1,2}[ \t]*(?:#[^\n]*)?\r?$/gm;
const TOML_KEY_RE = /^[ \t]*([A-Za-z_][\w-]{0,40})[ \t]*=/gm;

function allowlistedEntry(s        , at        )          {
  let table = '';
  let body = 0;
  for (const m of s.slice(0, at).matchAll(TOML_TABLE_HEAD_RE)) {
    table = m[1];
    body = (m.index ?? 0) + m[0].length;
  }
  if (!/^(?:rules\.)?allowlists?$/.test(table)) return false;
  let key = '';
  for (const m of s.slice(body, at).matchAll(TOML_KEY_RE)) key = m[1];
  return key === 'regexes' || key === 'stopwords';
}

const STORAGE_KEY_ARG_RE = /\.(?:get|set|remove)Item\(\s{0,4}(?:[A-Za-z_$][\w$]*\.)*([A-Za-z_$][\w$]*)\s{0,4}[,)]/g;
const LABEL_SEGMENT_RE = /^(?:[A-Za-z]{2,16}|[A-Za-z]?\d{1,3})$/;

function selfLabel(key        , v               )          {
  if (!v) return false;
  const segs = v.replace(/[^A-Za-z0-9]{1,8}$/, '').split(/[-_.:/ ]+/);
  if (segs.length < 3 || !segs.every((x) => LABEL_SEGMENT_RE.test(x))) return false;
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const names = new Set(words.filter((w) => w.length >= 3));
  for (let i = 1; i < words.length; i++) names.add(words[i - 1] + words[i]);
  return new Set(segs.map((x) => x.toLowerCase()).filter((x) => names.has(x))).size >= 2;
}

const SHORT_LIST_ITEM_RE = /^[^,\s]{1,15},\s{0,4}[A-Za-z_][\w.-]{0,63}\s{0,4}=/;

export function scanSecrets(text                           , opts                      = {})              {
  const s = text ?? '';
  if (!s) return [];
  const out              = [];
  const claimed                          = [];
  let published                     = null;
  let ci                 = null;
  let gapi                 = null;
  let installedFlow                 = null;
  let provisioned                     = null;
  let allowlist                 = null;
  let storageKeys                     = null;
  const cookie              = { carries: null, lookups: 0 };
  let canaries                  = null;
  const canary = (v        )          =>
    (canaries ??= CANARY_HINT_RE.test(s) ? Array.from(s.matchAll(CANARY_ASSERT_RE), (d) => d[2] ?? d[4] ?? d[6] ?? d[8]) : []).some((c) => c === v || c.includes(v) || v.includes(c));
  let keyfiles                     = null;
  const builtIn = (at        , holder         )          =>
    (keyfiles ??= buildKeyfiles(s)).size > 0 && compiledIntoBuild(s, holder ?? holderAt(s, at), keyfiles);
  const inCi = () => (ci ??= CI_JOB_RE.test(s));
  const provisionedSet = () => (provisioned ??= new Set(Array.from(s.matchAll(CONTAINER_PASSWORD_RE), (d) => d[1])));
  const storageKeySet = () => (storageKeys ??= new Set(Array.from(s.matchAll(STORAGE_KEY_ARG_RE), (d) => d[1])));

  const overlaps = (a        , b        ) => claimed.some(([x, y]) => a < y && x < b);

  for (const { name, re } of ALL_SECRET_PATTERNS) {
    if (out.length >= MAX_SECRET_HITS) break;
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    for (const m of s.matchAll(g)) {
      if (out.length >= MAX_SECRET_HITS) break;
      const at = m.index ?? 0;
      if (overlaps(at, at + m[0].length)) continue;

      if (m[0].length < 200 && !/private key(?! id)/i.test(name) && isPlaceholderValue(m[0])) continue;
      if (isPublicByDesign(name, m[0])) continue;
      if (canary(m[0]) || builtIn(at) || (GOOGLE_KEY_LABELS.has(name) && (firebaseClientKey(s, at) || webClientKey(s, at) || (gapi ??= gapiBrowserKey(s)))) || (name === 'Google OAuth client secret' && (installedFlow ??= INSTALLED_APP_FLOW_RE.test(s)))) {
        claimed.push([at, at + m[0].length]);
        continue;
      }
      if (AWS_KEY_ID_NAME_RE.test(name) && !/\d/.test(m[0].slice(4)) && COMMENT_LINE_RE.test(s.slice(s.lastIndexOf('\n', at - 1) + 1, at))) continue;
      if ((name === 'Database URL with password' || name === 'Credential in URL') && urlCredentialIsPlaceholder(m[0], s.slice(at + m[0].length, at + m[0].length + 80), opts.store === true)) continue;
      if (name === 'Database URL with password' && provisionedPassword(s.slice(at, at + m[0].length + 80), inCi, provisionedSet)) continue;
      claimed.push([at, at + m[0].length]);
      if ((allowlist ??= ALLOWLIST_TABLE_HEAD_RE.test(s)) && allowlistedEntry(s, at)) continue;
      out.push({ name, match: m[0], index: at, kind: 'named', tier: 'structure', ...(reviewedSecretAt(s, at, m[0].length) ? { reviewed: true } : {}) });
    }
  }

  let decoded = 0;
  for (const m of s.matchAll(BASE64_LITERAL_RE)) {
    if (out.length >= MAX_SECRET_HITS || decoded >= MAX_DECODED_LITERALS) break;
    const lit = m[1];
    const at = m.index ?? 0;
    if (overlaps(at, at + lit.length) || !/[A-Z]/.test(lit) || !/[a-z]/.test(lit) || (/[+/]/.test(lit) && /[-_]/.test(lit))) continue;
    decoded++;
    const plain = printableBase64(lit);
    if (!plain) continue;
    for (const { name, re } of singleSecretPatterns()) {
      const hit = re.exec(plain);
      if (!hit || isPlaceholderValue(hit[0]) || isPublicByDesign(name, hit[0])) continue;
      claimed.push([at, at + lit.length]);
      out.push({ name: `${name} (base64-encoded)`, match: lit, index: at, kind: 'named', tier: 'structure', ...(reviewedSecretAt(s, at, lit.length) ? { reviewed: true } : {}) });
      break;
    }
  }

  for (const m of s.matchAll(ASSIGNMENT_RE)) {
    if (out.length >= MAX_SECRET_HITS) break;
    const key = m[1];
    const quoted = m[2] !== undefined;
    const raw = (quoted ? m[3] : m[4]) ?? '';
    const value = (quoted ? raw : raw.replace(/(?<![.,;:])[.,;:]+$/, '')).replace(/[=]{1,64}$/, '');
    const at = (m.index ?? 0) + m[0].lastIndexOf(raw);
    if (overlaps(at, at + value.length)) continue;
    if (!SECRET_KEY_RE.test(key)) continue;
    if (PUBLIC_IDENTIFIER_LEAF.has(keyLeaf(key))) continue;
    if (quoted && /^token$/i.test(key) && SUBSTITUTION_TAG_RE.test(s.slice(Math.max(0, (m.index ?? 0) - 600), m.index ?? 0))) continue;
    if (PASSWORD_MANAGER_KEY_RE.test((/(?<!\d)\d+$/.exec(s.slice(Math.max(0, (m.index ?? 0) - 6), m.index ?? 0))?.[0] ?? '') + key)) continue;

    if (!quoted && !ENV_VAR_KEY_RE.test(key) && !SECRET_LEAF_KEY_RE.test(key)) continue;
    const bare = quoted ? raw : raw.replace(UNARY_PREFIX_RE, '').replace(/!(?=[,;)]?$)/, '');
    if (!quoted && (CODE_REFERENCE_RE.test(bare) || CODE_EXPRESSION_RE.test(bare) || /^[([{<]/.test(s.charAt(at + raw.length)))) continue;
    if (!quoted && (typeAnnotation(s, m.index ?? 0, m[0].slice(key.length, m[0].lastIndexOf(raw)), raw) || (!raw.startsWith('-') && MEMBER_ASSIGNMENT_RE.test(raw)))) continue;
    if (!quoted && (typeNameShape(raw) || IDENTIFIER_REFERENCE_RE.test(raw)) && (raw.endsWith(',') || /^\s{0,4}[);=|\]]|^[ \t]+[A-Za-z]{2,}/.test(s.slice(at + raw.length, at + raw.length + 12)))) continue;
    if (/[/:]/.test(s.charAt((m.index ?? 0) - 1)) && (s.charAt((m.index ?? 0) - 1) === '/' || RESOURCE_NAME_SEGMENT_RE.test(s.slice(Math.max(0, (m.index ?? 0) - 300), m.index ?? 0)))) continue;
    if (value.length < 16 || /\s/.test(value) || /[^\x00-\x7f]/.test(value)) continue;
    if (!quoted && SHORT_LIST_ITEM_RE.test(raw)) continue;
    if (storageKeySet().has(key.slice(key.lastIndexOf('.') + 1))) continue;
    if (quoted && s.charAt((m.index ?? 0) - 1) === m[2] && /^[^"'`]*$/.test(m[0].slice(key.length, m[0].lastIndexOf(raw) - 1))) continue;
    if (REGEX_PATTERN_VALUE_RE.test(value) || REGEX_SYNTAX_RE.test(value)) continue;
    if (isPlaceholderValue(value) || isSecretReference(value) || isSecretReference(value.replace(MARKUP_WRAP_RE, '')) || isEncryptedValue(value) || NAMES_ITS_ROLE_RE.test(value) || ASSEMBLED_VALUE_RE.test(value) || encodesANumber(value)) continue;
    const isHex = /^[0-9a-f]+$/i.test(value);
    if (NON_SECRET_SHAPE.some((r, i) => r.test(value) && (i > 0 || HASH_NAMED_KEY_RE.test(key))) || dottedNamePath(value) || variablePath(value)) continue;
    if (selfLabel(key, value) || (BASE64_VALUE_RE.test(value) && selfLabel(key, printableBase64(value)))) continue;
    if ((LONG_DIGEST_RE.test(value) && DIGEST_KEY_RE.test(key)) || (DIGEST_HEX_RE.test(value) && FILE_NAME_KEY_RE.test(key))) continue;
    if (readablePartNumber(value)) continue;
    const ent = shannonEntropy(value);
    if (ent < (isHex ? ENTROPY_MIN_HEX : ENTROPY_MIN_MIXED)) continue;
    if (inExampleComment(s, at)) continue;
    if (/^[A-Z][A-Z0-9_]{2,}(?:(?:\s*[,;|]|[^\S ]*[ ])\s*[A-Z][A-Z0-9_]{2,})+$/.test(value) || identifierList(value)) continue;
    if (publicByDesignValue(key, value, s, at, cookie) || canary(value) || builtIn(at, key) || (loopbackCommand(s, at) && inCi())) continue;
    if (!INSIDE_URL_RE.test(s.slice(Math.max(0, at - 400), at)) && (published ??= urlPublishedValues(s)).has(value)) continue;
    if (!quoted && insideTypeDeclaration(s, m.index ?? 0)) continue;
    claimed.push([at, at + value.length]);
    out.push({ name: `High-entropy secret in "${key}"`, match: value, index: at, kind: 'entropy', tier: 'heuristic', ...(reviewedSecretAt(s, at, value.length) ? { reviewed: true } : {}) });
  }

  return out.sort((a, b) => a.index - b.index);
}

