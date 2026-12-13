# Portal release runbook

This repository's checked-in release path is **manually dispatch the production deployment for the
feature ref → verify production → pull request → merge to `main` → manually dispatch the production
deployment for `main` → verify production**. There is no automatic deployment on push or merge.

## 1. Push the feature ref

Start from the approved feature branch and keep unrelated work out of the commit. Run the local
checks before pushing:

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
[portal-local-development.md](portal-local-development.md) for integration evidence. Record the
exact commands and results in the implementation report; do not commit `reports/`.

Push the feature branch to the configured remote:

```bash
git push --set-upstream origin dev/<feature-name>
```

## 2. Deploy the feature ref and verify it

In GitHub, open **Actions → Deploy to Production → Run workflow**, select
`dev/<feature-name>` in the **Use workflow from** branch selector, and confirm **Run workflow**.
`workflow_dispatch` runs against the selected ref: `actions/checkout@v4` checks out that ref in
each job, so this workflow can deploy a selected feature branch without a separate feature
workflow or manual input. The workflow builds the selected commit, tags the image as `prod` and
`${{ github.sha }}`, and calls the Dokploy webhook.

The exact workflow is `.github/workflows/deploy-prod.yml`. It runs these jobs in order:

1. **Run Tests** on Node.js 22 (`npm ci`, `npm test`).
2. **Build and Push Docker Image**, after tests pass, using `Dockerfile` and publishing
   `${DOCKERHUB_IMAGE}:prod` and `${DOCKERHUB_IMAGE}:${github.sha}`.
3. **Deploy to production**, after the image push, by POSTing `DOKPLOY_WEBHOOK_URL` and requiring
   a 2xx response.

After the workflow completes, verify the feature ref in the production environment using the
production health path and the appropriate public and authenticated checks below. Do not claim
production verification from the GitHub job alone.

Against the deployed production URL, the public desktop smoke is:

```bash
PTR_FRONTEND_URL='https://<production-host>' npm run smoke:interactive
```

Authenticated desktop/mobile coverage is:

```bash
PTR_FRONTEND_URL='https://<production-host>' \
PTR_AUTH_EMAIL='verified-user@example.com' \
PTR_AUTH_PASSWORD='the-local-password' \
node scripts/portal-journeys.mjs
```

Use a verified, onboarded test account and keep credentials out of logs and reports. Confirm the
feature ref, health response, and relevant journey results before opening the PR.

## 3. Open the pull request

Open a PR from `dev/<feature-name>` into `main`. The checked-in
`.github/workflows/pr-checks.yml` runs for `opened`, `synchronize`, and `reopened` pull requests.
It uses Node.js 22 and runs three independent jobs, each with `npm ci`:

- **Run Tests** — `npm test`
- **Lint Check** — `npm run lint`
- **Format Check** — `npm run format:check`

Wait for all three jobs to pass and review the PR diff. Runtime or Compose/Playwright evidence is
additional evidence; it is not silently substituted for a failed required PR job.

## 4. Merge the pull request

After the feature deployment verification, review approval, and green PR checks, merge the PR using
the repository's normal GitHub protection rules. Confirm the merge commit is on `main` before
deploying:

```bash
git switch main
git pull --ff-only origin main
git log -1 --oneline
```

The production workflow is not triggered by this merge, so do not expect a deployment automatically.

## 5. Dispatch production deployment from main and verify it

In GitHub, open **Actions → Deploy to Production → Run workflow**, select `main` in the **Use
workflow from** branch selector, and confirm **Run workflow**. The exact workflow is
`.github/workflows/deploy-prod.yml`; its only trigger is `workflow_dispatch`, and it has no manual
inputs beyond the selected ref. The workflow checks out the selected `main` ref in every job, so
this is the same deployment path used for the pre-merge feature-ref verification.

The workflow requires these GitHub Actions secrets:

- `DOCKERHUB_USERNAME`
- `DOCKERHUB_TOKEN`
- `DOCKERHUB_IMAGE`
- `DOKPLOY_WEBHOOK_URL`

Keep runtime values out of the image build. Dokploy must provide `PTR_BACKEND_URL`,
`PTR_BACKEND_API_KEY`, and `PORT=4000` to the container. After the workflow completes, verify the
deployment using the production health path and the same public and authenticated checks above. Do
not claim production verification from the GitHub job alone.

## Rollback and safety boundary

Do not force-push, amend shared history, or merge a PR without the required review. If a deployment
fails, preserve the failed run URL and logs, fix or roll back through the repository's normal
release process, and do not expose secrets from Actions or Dokploy output.
