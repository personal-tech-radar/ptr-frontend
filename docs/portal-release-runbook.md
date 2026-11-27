# Portal release runbook

This repository's supported release path is **feature branch → pull request → required checks →
merge to `main` → manually dispatch production deployment**. There is no automatic deployment on
push or merge.

## 1. Prepare the feature branch

Start from the approved feature branch and keep unrelated work out of the commit:

```bash
git switch dev/<feature-name>
git status --short --branch
npm ci
npm test
npm run lint
npm run format:check
npm run build
```

Use the real local Compose and Playwright procedure in
[portal-local-development.md](portal-local-development.md) for integration verification. Record
the exact commands and results in the implementation report; do not commit `reports/`.

Push the feature branch to the configured remote:

```bash
git push --set-upstream origin dev/<feature-name>
```

## 2. Open and verify the pull request

Open a PR from `dev/<feature-name>` into `main`. The checked-in
`.github/workflows/pr-checks.yml` runs for `opened`, `synchronize`, and `reopened` pull requests.
It uses Node.js 22 and runs three independent jobs, each with `npm ci`:

- **Run Tests** — `npm test`
- **Lint Check** — `npm run lint`
- **Format Check** — `npm run format:check`

Wait for all three jobs to pass and review the PR diff. Runtime or Compose/Playwright evidence is
additional local evidence; it is not silently substituted for a failed required PR job.

## 3. Merge to main

After review and green PR checks, merge the PR using the repository's normal GitHub protection
rules. Confirm the merge commit is on `main` before deploying:

```bash
git switch main
git pull --ff-only origin main
git log -1 --oneline
```

The production workflow is not triggered by this merge, so do not expect a deployment automatically.

## 4. Dispatch production deployment from main

In GitHub, open **Actions → Deploy to Production → Run workflow**, select the `main` branch, and
confirm **Run workflow**. The exact workflow is `.github/workflows/deploy-prod.yml`; its only
trigger is `workflow_dispatch` and it has no inputs.

The workflow runs these jobs in order:

1. **Run Tests** on Node.js 22 (`npm ci`, `npm test`).
2. **Build and Push Docker Image**, after tests pass, using `Dockerfile` and publishing
   `${DOCKERHUB_IMAGE}:prod` and `${DOCKERHUB_IMAGE}:${github.sha}`.
3. **Deploy to production**, after the image push, by POSTing `DOKPLOY_WEBHOOK_URL` and requiring a
   2xx response.

The workflow requires these GitHub Actions secrets:

- `DOCKERHUB_USERNAME`
- `DOCKERHUB_TOKEN`
- `DOCKERHUB_IMAGE`
- `DOKPLOY_WEBHOOK_URL`

Keep runtime values out of the image build. Dokploy must provide `PTR_BACKEND_URL`,
`PTR_BACKEND_API_KEY`, and `PORT=4000` to the container. After the workflow completes, verify the
deployment using the production health path and an appropriate authenticated/public smoke check;
do not claim production verification from the GitHub job alone.

## Rollback and safety boundary

Do not force-push, amend shared history, merge a PR without the required review, or run the
deployment workflow from a feature branch. If a deployment fails, preserve the failed run URL and
logs, fix or roll back through the repository's normal release process, and do not expose secrets
from Actions or Dokploy output.
