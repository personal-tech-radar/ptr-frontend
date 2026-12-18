const repository = process.env.GITHUB_REPOSITORY;
const mergeSha = process.env.GITHUB_SHA;
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const requiredChecks = (process.env.REQUIRED_CHECKS || '')
  .split(',')
  .map((name) => name.trim())
  .filter(Boolean);

export function evaluateGate({ mergeSha: sha, pullRequests, checkRuns, required }) {
  const mergedPullRequests = pullRequests.filter(
    (pullRequest) =>
      pullRequest.merged_at &&
      pullRequest.base?.ref === 'main' &&
      pullRequest.merge_commit_sha === sha,
  );

  if (mergedPullRequests.length !== 1) {
    return {
      ok: false,
      reason: `expected exactly one merged PR for ${sha}, found ${mergedPullRequests.length}`,
    };
  }

  const pullRequest = mergedPullRequests[0];
  const latestByName = new Map();
  for (const checkRun of checkRuns.filter((run) => run.head_sha === pullRequest.head.sha)) {
    const previous = latestByName.get(checkRun.name);
    const timestamp = new Date(checkRun.completed_at || checkRun.started_at || 0).getTime();
    const previousTimestamp = previous
      ? new Date(previous.completed_at || previous.started_at || 0).getTime()
      : -1;
    if (!previous || timestamp >= previousTimestamp) latestByName.set(checkRun.name, checkRun);
  }

  const missingOrFailed = required.filter((name) => {
    const checkRun = latestByName.get(name);
    return !checkRun || checkRun.status !== 'completed' || checkRun.conclusion !== 'success';
  });

  if (missingOrFailed.length) {
    return {
      ok: false,
      reason: `latest checks are not successful: ${missingOrFailed.join(', ')}`,
    };
  }

  return {
    ok: true,
    pullRequest: pullRequest.number,
    headSha: pullRequest.head.sha,
  };
}

async function github(path) {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status} for ${path}`);
  return response.json();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!repository || !mergeSha || !token || !requiredChecks.length) {
    throw new Error('GITHUB_REPOSITORY, GITHUB_SHA, GH_TOKEN, and REQUIRED_CHECKS are required');
  }

  const pullRequests = await github(`/repos/${repository}/commits/${mergeSha}/pulls`);
  if (!pullRequests.length)
    throw new Error(`No pull request is associated with merge commit ${mergeSha}`);

  const pullRequest = pullRequests.find(
    (candidate) =>
      candidate.merged_at &&
      candidate.base?.ref === 'main' &&
      candidate.merge_commit_sha === mergeSha,
  );
  if (!pullRequest) throw new Error(`Commit ${mergeSha} was not merged by a PR into main`);

  const checkRuns = (
    await github(`/repos/${repository}/commits/${pullRequest.head.sha}/check-runs?per_page=100`)
  ).check_runs;
  const result = evaluateGate({ mergeSha, pullRequests, checkRuns, required: requiredChecks });
  if (!result.ok) throw new Error(result.reason);
  console.log(
    `Verified PR #${result.pullRequest} merged ${result.headSha} as ${mergeSha}; latest required checks succeeded.`,
  );
}
