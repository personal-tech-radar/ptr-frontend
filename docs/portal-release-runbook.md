# Portal release runbook

This repository's checked-in release path is **feature ref → pull request → feature deployment and
production verification → merge to `main` → manually dispatch the production deployment for
`main`**. There is no automatic deployment on push or merge.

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

## 2. Open the pull request

Open a PR from `dev/<feature-name>` into `main`. The checked-in
`.github/workflows/pr-checks.yml` runs for `opened`, `synchronize`, and `reopened` pull requests.
It uses Node.js 22 and runs three independent jobs, each with `npm ci`:

- **Run Tests** — `npm test`
- **Lint Check** — `npm run lint`
- **Format Check** — `npm run format:check`

Wait for all three jobs to pass and review the PR diff. Runtime or Compose/Playwright evidence is
additional evidence; it is not silently substituted for a failed required PR job.

## 3. Deploy the feature ref and verify it

The requested pre-merge production verification requires a deployment of the feature ref. This
repository does **not** provide that mechanism: there is no feature-branch workflow, no preview
workflow, and no `workflow_dispatch` input for selecting a ref. The only checked-in deployment
workflow is `.github/workflows/deploy-prod.yml`, which is manual, has no inputs, and builds the ref
selected in the Actions UI while tagging the image as `prod` and `${{ github.sha }}` before calling
the Dokploy webhook.

Therefore use the organization's separately managed feature/preview deployment mechanism (for
example, a Dokploy project or external CI configuration) if one exists. Its URL, ref-selection
procedure, credentials, and teardown are external to this repository and must be obtained from the
deployment owner; do not invent a command or claim that the checked-in workflow performs a feature
deployment. If no such mechanism is available, record that the requested pre-merge production
verification is blocked and do not substitute a main deployment.

Against the externally supplied feature URL, run the checks that the environment supports. The
public desktop smoke is:

```bash
PTR_FRONTEND_URL='https://<feature-deployment-host>' npm run smoke:interactive
```

Authenticated desktop/mobile coverage is:

```bash
PTR_FRONTEND_URL='https://<feature-deployment-host>' \
PTR_AUTH_EMAIL='verified-user@example.com' \
PTR_AUTH_PASSWORD='the-local-password' \
node scripts/portal-journeys.mjs
```

Use a verified, onboarded test account and keep credentials out of logs and reports. Confirm the
feature URL, health response, and relevant journey results before proceeding. These scripts do not
deploy anything; they only verify an already deployed ref.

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

## 5. Dispatch production deployment from main

In GitHub, open **Actions → Deploy to Production → Run workflow**, select `main` in the **Use
workflow from** branch selector, and confirm **Run workflow**. The exact workflow is
`.github/workflows/deploy-prod.yml`; its only trigger is `workflow_dispatch` and it has no manual
inputs beyond the selected ref.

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
deployment using the production health path and appropriate public and authenticated checks (the
same scripts can be pointed at the production URL). Do not claim production verification from the
GitHub job alone. If the feature deployment was external, its verification does not replace this
post-merge `main` verification.

## Rollback and safety boundary

Do not force-push, amend shared history, merge a PR without the required review, or run the
production deployment workflow from a feature branch. If a deployment fails, preserve the failed
run URL and logs, fix or roll back through the repository's normal release process, and do not
expose secrets from Actions or Dokploy output.
