import { changedSinceBase, fetchCommit } from '../core/git-changes.mjs';
import { readRegularText } from '../core/safe-read.mjs';

export function readGithubEvent(env = process.env) {
  try { return JSON.parse(readRegularText(env.GITHUB_EVENT_PATH)); } catch { return {}; }
}

const branch = (ref) => (ref ? String(ref).replace(/^refs\/heads\//, '') : null);

// The branch a pull request goes into, in the words of the pipeline that runs it. Null outside one.
export function pullRequestBase(env = process.env) {
  if (env.GITHUB_BASE_REF) return { base: env.GITHUB_BASE_REF, baseSha: readGithubEvent(env).pull_request?.base?.sha ?? null };
  if (env.CI_MERGE_REQUEST_TARGET_BRANCH_NAME) return { base: env.CI_MERGE_REQUEST_TARGET_BRANCH_NAME, baseSha: env.CI_MERGE_REQUEST_DIFF_BASE_SHA || null };
  const base = branch(env.SYSTEM_PULLREQUEST_TARGETBRANCH) || env.BITBUCKET_PR_DESTINATION_BRANCH || env.CHANGE_TARGET || env.BUILDKITE_PULL_REQUEST_BASE_BRANCH
    || (env.TRAVIS_PULL_REQUEST && env.TRAVIS_PULL_REQUEST !== 'false' ? env.TRAVIS_BRANCH : null);
  return base ? { base, baseSha: null } : null;
}

export function pullRequestScope(root, { base, baseSha }) {
  const scope = changedSinceBase(root, { base, baseSha });
  if (scope || process.env.GITHUB_ACTIONS !== 'true' || !fetchCommit(root, baseSha)) return scope;
  return changedSinceBase(root, { base, baseSha });
}
