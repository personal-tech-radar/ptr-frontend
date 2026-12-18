const repository = process.env.GITHUB_REPOSITORY;
const mergeSha = process.env.GITHUB_SHA;
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const requiredChecks = (process.env.REQUIRED_CHECKS || '')
  .split(/\r?\n/)
  .map((name) => name.trim())
  .filter(Boolean);

function runTimestamp(run) {
  return new Date(run.run_started_at || run.created_at || 0).getTime();
}

export function evaluateGate({ mergeSha: sha, pullRequests, workflowRuns, jobs, required }) {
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
  const matchingRuns = workflowRuns
    .filter((run) => run.head_sha === pullRequest.head.sha && run.event === 'pull_request')
    .sort((left, right) => runTimestamp(right) - runTimestamp(left) || right.id - left.id);

  if (!matchingRuns.length) {
    return { ok: false, reason: `no pr-checks.yml run found for PR head ${pullRequest.head.sha}` };
  }

  const latestRun = matchingRuns[0];
  if (latestRun.status !== 'completed' || latestRun.conclusion !== 'success') {
    return {
      ok: false,
      reason: `latest pr-checks.yml run ${latestRun.id} is ${latestRun.status}/${latestRun.conclusion}`,
    };
  }

  if (jobs.truncated) {
    return { ok: false, reason: 'latest pr-checks.yml jobs response was truncated' };
  }

  const latestByName = new Map();
  for (const job of jobs.items.filter((item) => item.run_id === latestRun.id)) {
    const previous = latestByName.get(job.name);
    const timestamp = new Date(job.started_at || job.created_at || 0).getTime();
    const previousTimestamp = previous
      ? new Date(previous.started_at || previous.created_at || 0).getTime()
      : -1;
    if (!previous || timestamp >= previousTimestamp) latestByName.set(job.name, job);
  }

  const missingOrFailed = required.filter((name) => {
    const job = latestByName.get(name);
    return !job || job.status !== 'completed' || job.conclusion !== 'success';
  });
  if (missingOrFailed.length) {
    return { ok: false, reason: `required jobs are not successful: ${missingOrFailed.join(', ')}` };
  }

  return {
    ok: true,
    pullRequest: pullRequest.number,
    headSha: pullRequest.head.sha,
    runId: latestRun.id,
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

  const workflowResponse = await github(
    `/repos/${repository}/actions/workflows/pr-checks.yml/runs?head_sha=${pullRequest.head.sha}&event=pull_request&per_page=100`,
  );
  if (workflowResponse.total_count > workflowResponse.workflow_runs.length) {
    throw new Error('pr-checks.yml workflow-runs response was truncated');
  }
  const run = workflowResponse.workflow_runs
    .filter(
      (candidate) =>
        candidate.head_sha === pullRequest.head.sha && candidate.event === 'pull_request',
    )
    .sort((left, right) => runTimestamp(right) - runTimestamp(left) || right.id - left.id)[0];
  if (!run) throw new Error(`No pr-checks.yml run found for PR head ${pullRequest.head.sha}`);

  const jobsResponse = await github(
    `/repos/${repository}/actions/runs/${run.id}/jobs?per_page=100`,
  );
  const result = evaluateGate({
    mergeSha,
    pullRequests,
    workflowRuns: workflowResponse.workflow_runs,
    jobs: {
      items: jobsResponse.jobs,
      truncated: jobsResponse.total_count > jobsResponse.jobs.length,
    },
    required: requiredChecks,
  });
  if (!result.ok) throw new Error(result.reason);
  console.log(
    `Verified PR #${result.pullRequest} head ${result.headSha}, run ${result.runId}, merged as ${mergeSha}.`,
  );
}
