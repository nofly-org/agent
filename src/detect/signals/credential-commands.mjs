// GENERATED MIRROR of Dragox.Backend discovery/bundle/domain/credential-commands.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform grade a shell command identically.
export const CREDENTIAL_COMMANDS                                 = [
  { re: /^gh\s+auth\s+token\b/, what: 'a GitHub access token' },
  { re: /^(?:gh|glab)\s+auth\s+status\b[^\n|]{0,200}?(?:\s-t\b|\s--show-token\b)/, what: 'a GitHub access token' },
  { re: /^aws\s+configure\s+export-credentials\b/, what: 'AWS credentials' },
  { re: /^aws\s+configure\s+get\s+(?:\S+\.)?aws_(?:secret_access_key|session_token)\b/, what: 'an AWS secret key' },
  { re: /^aws\s+sts\s+(?:get-session-token|get-federation-token|assume-role(?:-with-[\w-]+)?)\b/, what: 'temporary AWS credentials' },
  { re: /^aws\s+ecr(?:-public)?\s+get-login-password\b/, what: 'a container registry password' },
  { re: /^aws\s+codeartifact\s+get-authorization-token\b/, what: 'a package registry token' },
  { re: /^aws\s+secretsmanager\s+get-secret-value\b/, what: 'a stored secret' },
  { re: /^aws\s+ssm\s+get-parameters?(?:-by-path)?\b[^\n|]{0,200}--with-decryption\b/, what: 'a decrypted parameter' },
  { re: /^gcloud\s+auth\s+(?:application-default\s+)?print-(?:access|identity)-token\b/, what: 'a Google Cloud access token' },
  { re: /^gcloud\s+secrets\s+versions\s+access\b/, what: 'a stored secret' },
  { re: /^az\s+account\s+get-access-token\b/, what: 'an Azure access token' },
  { re: /^az\s+keyvault\s+secret\s+show\b/, what: 'a stored secret' },
  { re: /^kubectl\s+config\s+view\b[^\n|]{0,200}--(?:raw|flatten)\b/, what: 'Kubernetes credentials' },
  { re: /^kubectl\s+get\s+secrets?\b[^\n|]{0,200}(?:-o|--output)[\s=]*(?:yaml|json|jsonpath|go-template)/, what: 'Kubernetes secrets' },
  { re: /^kubectl\s+create\s+token\b/, what: 'a Kubernetes service account token' },
  { re: /^vault\s+(?:read|kv\s+get|print\s+token|token\s+create)\b/, what: 'a Vault secret' },
  { re: /^op\s+(?:read|item\s+get|inject)\b/, what: 'a 1Password secret' },
  { re: /^bw\s+get\s+(?:password|item|notes|totp)\b/, what: 'a Bitwarden secret' },
  { re: /^lpass\s+show\b/, what: 'a LastPass secret' },
  { re: /^security\s+find-(?:generic|internet)-password\b[^\n|]{0,200}\s-[wg]\b/, what: 'a keychain password' },
  { re: /^git\s+credential(?:-[\w-]+)?\s+(?:fill|get)\b/, what: 'a git credential' },
  { re: /^docker-credential-[\w-]+\s+get\b/, what: 'a container registry credential' },
  { re: /^heroku\s+(?:auth:token|config(?::get)?)\b/, what: 'Heroku credentials' },
  { re: /^doppler\s+secrets\b(?![^\n|]{0,200}--only-names)/, what: 'stored secrets' },
  { re: /^infisical\s+(?:secrets|export)\b/, what: 'stored secrets' },
  { re: /^railway\s+variables\b/, what: 'deployment secrets' },
  { re: /^npm\s+config\s+get\s+\S*_authToken\b/, what: 'a package registry token' },
];

export const CREDENTIAL_COMMAND_SRC = CREDENTIAL_COMMANDS.map((c) => c.re.source.replace(/^\^/, '\\b')).join('|');
