# Portal local development and verification

This guide describes the supported local integration path for the portal. It uses the shared
`ptr-local` Docker Compose project from `ptr-backend`; it does not start Angular on the host and it
does not change deployment configuration.

## Prerequisites

- Docker Desktop with Compose v2.
- Node.js 20.19+, 22.12+, or 24+, and npm 10+ for local portal checks.
- Checkouts at sibling paths:
  - `/Users/miter/WebstormProjects/PTR/ptr-backend`
  - `/Users/miter/WebstormProjects/PTR/ptr-frontend`
  - `/Users/miter/WebstormProjects/PTR/ptr-admin` (the Compose stack builds the admin service).

The local stack exposes only these host ports:

| Service      | URL                     | Purpose                                  |
| ------------ | ----------------------- | ---------------------------------------- |
| Backend      | `http://localhost:3300` | API and OpenAPI                          |
| Mail capture | `http://localhost:3400` | Verification messages at `/api/messages` |
| Portal       | `http://localhost:4300` | SSR portal behind Nginx                  |
| Admin        | `http://localhost:4301` | Admin SPA                                |

## Start the real local stack

Create the backend environment file once. Keep it untracked; never copy secrets into the frontend
repository or commit `.env` files.

```bash
cd /Users/miter/WebstormProjects/PTR/ptr-backend
cp .env.example .env
```

Edit `ptr-backend/.env` with real local values. At minimum, Compose requires `DB_USER`,
`DB_PASSWORD`, `DB_NAME`, and `API_KEY`; the backend also reads `OPENAI_API_KEY` and
`OPENAI_MODEL` for article analysis and discovery. Use the real OpenAI credentials required by the
scenario being tested, plus valid administrator and mail settings when exercising those flows.
Do not put credentials in shell history, screenshots, issue comments, or test output.

The Compose file supplies the container-safe overrides, including `FRONT_APP_URL=http://localhost:4300`
and `CORS_ORIGINS=http://localhost:4300,http://localhost:4301`. Start it from the backend checkout:

```bash
docker compose -f docker-compose.local.yml up --build -d
docker compose -f docker-compose.local.yml ps
curl --fail http://localhost:3300/health
curl --fail http://localhost:4300/nginx-health
```

The `ptr-local` project runs migrations before the backend and waits for the backend health check
before starting the portal. To stop it without deleting data:

```bash
docker compose -f docker-compose.local.yml down
```

Use `docker compose ... down -v` only when intentionally resetting the local database and Redis.

## Portal checks

Install frontend dependencies and run the static checks from the portal checkout:

```bash
cd /Users/miter/WebstormProjects/PTR/ptr-frontend
npm ci
npm test
npm run lint
npm run format:check
npm run build
```

For the live Compose portal, these scripts use `http://localhost:4300` by default:

```bash
npm run smoke:registration
PTR_AUTH_EMAIL='verified-user@example.com' \
PTR_AUTH_PASSWORD='the-local-password' \
npm run smoke:interactive
```

`smoke:registration` creates a unique user, reads its verification email from
`http://localhost:3400`, follows the portal callback at
`/auth/verify-email?token=...`, completes Discover interests and Protect tech stack onboarding,
and checks profile persistence on desktop (`1440px`) and mobile (`390px`). It requires the backend
mail capture service and does not require a host Angular server.

`smoke:interactive` is a public desktop smoke only. It checks the public SSR response, the backend
health proxy, the public Interests preview, and registration validation at `1440px`; it does not
log in, visit the authenticated radar, or cover mobile layout. It also writes two screenshots under
`reports/visual/`.

For the authenticated desktop/mobile Playwright journey, run the actual script directly:

```bash
PTR_AUTH_EMAIL='verified-user@example.com' \
PTR_AUTH_PASSWORD='the-local-password' \
node scripts/portal-journeys.mjs
```

`portal-journeys.mjs` requires both auth variables even though it also checks public pages. It
visits the public home and every active footer Info Page at desktop (`1440x1000`) and mobile
(`390x844`), then logs in and checks the flat radar and signal detail at both viewports. The
authenticated journey toggles a saved article, verifies saved-state persistence through the feed
API after reload, restores the saved state when needed, and submits feedback. Use a verified,
onboarded local account with an article available in the feed; the script fails rather than
silently skipping authenticated coverage.

Override endpoints only for an intentionally different local setup:

```bash
PTR_FRONTEND_URL=http://localhost:4300 PTR_MAILBOX_URL=http://localhost:3400 \
npm run smoke:registration
```

The optional visual comparison additionally needs the separate reference server at
`http://127.0.0.1:4100`:

```bash
npm run visual:compare
```

## Product boundaries covered by the checks

- Email verification is a portal callback and then continues to `/onboarding`.
- Onboarding is Discover interests, Protect tech stack, then Review; custom taxonomy entries are
  allowed and timezone is browser-derived.
- `/` is a public flat preview. `/radar` is a personal flat feed with Technology, Interests, date,
  and Saved-only filtering; it does not render retired stream groups.
- Personal email issues are formed as Discover and Protect content. The portal currently has no
  digest-history route: immutable sent history belongs to the backend `GET /digest-archive` and
  `GET /digest-archive/:id` boundary. The feed's non-saved history is bounded by the backend
  `FEED_MAX_DAYS` setting (30 by default); Saved items are the explicit exception.

## Troubleshooting

Inspect service logs from the backend checkout:

```bash
docker compose -f docker-compose.local.yml logs --tail=200 backend portal mail
```

If the portal image is stale after source changes, rebuild the stack with `up --build -d`. If a
registration test cannot find a link, confirm that the mail service is healthy and that the backend
`.env` has the expected local mail configuration. If authenticated checks fail, use a fresh
verified/onboarded account and pass both auth variables explicitly.
