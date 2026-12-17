# Portal release runbook

This repository's checked-in release path is **feature branch → pull request checks → merge to `main` →
automatic production deployment → verify production**. Production deployment runs only after a push
to `main`; feature branches are not deployed by this workflow.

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

## 2. Validate the feature branch locally

Feature branches are validated by the pull-request workflow and are not deployable through the
production workflow. Use the local checks above and the Compose/Playwright procedure in
[portal-local-development.md](portal-local-development.md) for integration evidence.

## 3. Open the pull request

Open a PR from `dev/<feature-name>` into `main`. The checked-in
`.github/workflows/pr-checks.yml` runs for `opened`, `synchronize`, and `reopened` pull requests.
It uses Node.js 22 and runs four independent jobs, each with `npm ci`:

- **Run Tests** — `npm test`
- **Lint Check** — `npm run lint`
- **Format Check** — `npm run format:check`
- **Build Production Application** — `npm run build`

Wait for all four jobs to pass and review the PR diff. Runtime or Compose/Playwright evidence is
additional evidence; it is not silently substituted for a failed required PR job.

## 4. Merge the pull request

After the feature verification, review approval, and green required PR checks, merge the PR into
`main` using the repository's protection rules. A merge commit on `main` automatically starts
`.github/workflows/deploy-prod.yml`; do not manually dispatch the workflow. The workflow's production
concurrency group does not cancel an in-progress deployment, so a later merge waits for it.

## 5. Verify the automatic production deployment

After the `main` push workflow completes, verify the deployment health path, then run the public and
authenticated checks in [Portal checks](portal-local-development.md#portal-checks). Do not claim
production verification from the GitHub job alone.

The production workflow requires these GitHub Actions secrets:

- `DOCKERHUB_USERNAME`
- `DOCKERHUB_TOKEN`
- `DOCKERHUB_IMAGE`
- `DOKPLOY_WEBHOOK_URL`

Keep runtime values out of the image build. Dokploy must provide `PTR_BACKEND_URL`,
`PTR_BACKEND_API_KEY`, and `PORT=4000` to the container.

## Rollback and safety boundary

Do not force-push, amend shared history, or merge a PR without the required review. If a deployment
fails, preserve the failed run URL and logs, fix or roll back through the repository's normal
release process, and do not expose secrets from Actions or Dokploy output.
