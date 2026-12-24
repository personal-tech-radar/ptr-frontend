# Personal Tech Radar frontend

Angular 21 standalone application for Personal Tech Radar. It uses server-side rendering and client hydration for public signals, authentication, onboarding, the personalized radar, and profile management. Administrative UI is intentionally out of scope.

## Requirements

- Node.js 20.19+, 22.12+, or 24+
- npm 10+

## Development

```bash
npm install
npm start
```

The development server is available at `http://localhost:4200`.

For the supported end-to-end setup, use the shared `ptr-local` Compose stack rather than a host
Angular server. See [local development and portal verification](docs/portal-local-development.md).

## Verification

Google Search Console ownership verification is persisted in the document head through
`src/index.html`.

```bash
npm test
npm run lint
npm run format:check
npm run build
```

Run the production SSR output after a successful build:

```bash
npm run serve:ssr:ptr-frontend
```

The SSR server listens on `PORT`, defaulting to `4000`.

The frontend API boundary is served by the Angular Express host. Configure it with:

```bash
PTR_BACKEND_URL=http://127.0.0.1:3300 \
PTR_BACKEND_API_KEY=your-public-api-key \
npm run serve:ssr:ptr-frontend
```

`PTR_BACKEND_API_KEY` is only read by the server and is never included in browser bundles. The proxy rejects `/admin/**`. Development requires the backend live OpenAPI contract at `http://localhost:3300/docs-json`.

## Architecture

```text
src/app/
├── core/       application-wide infrastructure and services
├── features/   lazy product features
│   └── <feature>/
│       ├── domain/  framework-independent models and rules, when needed
│       ├── data/    API access and DTO mapping, when needed
│       └── ui/      pages, components, and feature state
└── shared/     reusable presentation, directives, pipes, and styles
```

Do not create empty architecture layers. Start locally and introduce a boundary only when a feature has the corresponding responsibility.

The project intentionally has no UI component library or CSS framework. Components use semantic HTML, scoped SCSS, accessibility-first interactions, and shared CSS custom properties for design tokens.

## Server rendering

Angular SSR is configured through `src/main.server.ts`, `src/server.ts`, and `src/app/app.routes.server.ts`. Routes currently render on demand on the server. Browser-only APIs must remain behind platform-safe boundaries so server output and hydrated client output stay equivalent.

Public landing and signal data are server rendered through the protected API boundary. `/radar` server renders its stable shell and feed skeleton, then loads personalized data after browser hydration. Public HTTP responses use Angular's transfer cache to avoid an immediate duplicate hydration request.

## Authentication

Access tokens live in application memory. Rotating refresh tokens are held in browser `sessionStorage`, restored once per tab, and coordinated through a single shared refresh request. They are not placed in `localStorage` and cannot execute during SSR. This matches the current backend body-token contract; an HttpOnly same-site refresh cookie issued by the backend would be the preferred future hardening.

## Analytics

The portal has an SSR-safe Google Tag Manager integration in
`src/app/core/analytics/analytics.service.ts`. It loads only on the configured production hosts
(`personalradar.dev` and `www.personalradar.dev`) after consent. The configured container is
`GTM-TV7823FM`, with GA4 measurement ID `G-WTMTZPJYTQ`.

The bottom-left consent card offers equal Accept and Decline choices using the shared guest
Login/Subscribe action treatment. The versioned preference is stored as `ptr.analytics.consent`
for 180 days; expiry is handled by one bounded timer sequence (at most eight waits because browser
timers cap near 24.8 days), not polling or a background job. Cookie settings are available at the
bottom of Cookies Policy ID `ea7c439b-ae6d-4ed6-8c31-e932eb724e49`, not in the footer.

After acceptance, the loader emits only `sign_up`, `onboarding_start`, and
`onboarding_complete` after their successful server-confirmed actions. Events contain no user
identifiers and are deduplicated per tab using `sessionStorage`. Declining, expiry, malformed
consent, or a cross-tab refusal clears the controlled analytics runtime and schedules a safe reload
when runtime had loaded; non-production hosts are never cleaned up. PostHog is not installed.

## Routes

- `/` public radar preview for guests; authenticated users continue to `/radar`
- `/register`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password`
- `/onboarding`, `/radar`, `/profile` (authenticated)

The authenticated profile page keeps the Daily and Weekly email digest subscription in the first
profile tab. It is enabled by default for users whose API response does not yet include the
preference, and the existing **Save changes** action persists changes through `PATCH /users/me`.
Public preview mode can anchor to the latest available day returned by the API, including a date
older than the visible 30-day window. Once a user chooses a day, the portal preserves that exact
day and requests a bounded single-day preview; broader historical ranges remain restricted by the
API.

- `/signals/:id` public SSR signal page
- `/info/:id` public SSR information page linked from the footer
- `/robots.txt` and `/sitemap.xml` public crawler metadata. The sitemap index performs two bounded
  `limit=1` API probes, then links to 100-URL article/info children; each child performs one
  server-only API request. `/sitemap-static.xml` contains the home URL without an API request.
  Article children intentionally omit `lastmod`: backend article `updatedAt` can change when
  public or personal click counters are incremented, so it is not a trustworthy content timestamp.
  Sitemap failures return `503` rather than being presented as an empty sitemap, and robots is
  explicitly `no-store` so it is not covered by the generic static one-year cache.

The guest home (`/`) is a flat public preview. Successful empty Protect results are omitted without
adding forced blank feed space; errors remain visible. The authenticated `/radar` view is also a
flat, date-navigable feed: its filters are **Technology**, **Interests**, and **Saved only**. Saved
only shows all returned saved articles in one flat list without direction headings, date controls,
or pagination UI. There is no stream-group UI. User setup has three steps after email verification:
Discover interests, Protect tech stack, and Review. Profile edits use the same two taxonomy concepts.

The product's personal email digests use the same two directions: Discover and Protect. The portal
does not currently expose a digest-history route. Sent issues are immutable backend archive records
read through `GET /digest-archive` and `GET /digest-archive/:id`; the live portal feed and the sent
archive are separate boundaries. Do not document the archive as a browser page until a portal route
is added.

Email action links return to `/radar` with a URL marker that is removed on arrival. After authentication
and any required onboarding, the radar consumes the marker once, removes it with a replace-url navigation,
and shows one dismissible centered notice. Save notices include a `View saved` button; unsupported
query values are ignored, while server failures send `emailAction=error`. The notice is not shown on
login or other routes, and it does not change cookie consent. Its optional viewport dimming is
non-blocking and does not affect the card itself.

Public info-page details use Editor.js 2.x OutputData objects. The portal renders `header` blocks
as H2–H6 and `paragraph` blocks as paragraphs; inline HTML is sanitized, and links are limited to
HTTP, HTTPS, and mailto URLs.

SSR host validation allows `localhost`, `127.0.0.1`, and the production apex `personalradar.dev`. Do not use a wildcard in production.

## Email verification links

Verification emails must link to the frontend callback, not directly to the backend. For the local Compose stack, that callback is:

`http://localhost:4300/auth/verify-email?token=<verification-token>`

Set the backend `FRONT_APP_URL` to the public frontend origin. The local Compose stack sets it to `http://localhost:4300`; a standalone production SSR server still defaults to port `4000`. The generated `/auth/verify-email?token=...` link lands on this SSR-safe frontend callback, which consumes the token through `GET /auth/verify-email`, refreshes the registered user's session state, and continues to `/onboarding`. `/verify-email?token=...` remains available as a compatibility alias.

With the single `ptr-local` Compose stack running from the backend repository, run `npm run smoke:registration` and `npm run smoke:interactive` here. They default to the Compose portal at `http://localhost:4300`, and registration reads the local mailbox at `http://localhost:3400`; they do not start a host Angular server. Override `PTR_FRONTEND_URL` or `PTR_MAILBOX_URL` for another local setup. The interactive smoke checks public SSR, the backend health proxy, public preview, and registration validation. `npm run visual:compare` also targets the Compose portal by default but still requires the separate design reference server at `http://127.0.0.1:4100` (override with `PTR_DESIGN_URL`).

The focused live portal journey checks (`node scripts/portal-journeys.mjs`) exercise the public home and active Info Pages at desktop and narrow viewports. Set `PTR_AUTH_EMAIL` and `PTR_AUTH_PASSWORD` to exercise the authenticated radar/article detail navigation and saved/feedback persistence against the local backend; both variables are required and the script fails rather than silently skipping this journey.

For the full Compose prerequisites, real backend environment values, stable local ports, and the
desktop/mobile Playwright coverage, use [local development and portal verification](docs/portal-local-development.md).

## Continuous integration and deployment

Pull requests run unit tests, ESLint, Prettier, and production-build checks on Node.js 22. After a reviewed pull request is merged to `main`, the production workflow runs automatically. It repeats the tests, publishes `prod` and commit-SHA Docker image tags to Docker Hub, and triggers the Dokploy deployment webhook. Deployments use a non-canceling production concurrency group so later merges wait for an in-progress deployment.

Add these GitHub Actions repository secrets:

- `DOCKERHUB_USERNAME` — Docker Hub account used to publish the image.
- `DOCKERHUB_TOKEN` — Docker Hub access token with permission to push the image.
- `DOCKERHUB_IMAGE` — full Docker Hub image name, for example `personaltechradar/ptr-frontend`.
- `DOKPLOY_WEBHOOK_URL` — private Dokploy deployment webhook invoked after the image is published.

Configure these runtime environment variables in Dokploy, not as Docker build arguments:

- `PTR_BACKEND_URL` — backend origin reachable from the deployed frontend container.
- `PTR_BACKEND_API_KEY` — API key used only by the SSR server for protected public API requests.
- `PORT` — internal Angular SSR port; keep the default `4000` because Nginx proxies to it inside the container.

The exact feature-branch, PR, verification, merge, and automatic production-deployment procedure is
documented in [the release runbook](docs/portal-release-runbook.md). The production workflow listens
only for pushes to `main`; it is not manually dispatchable.

## Production edge and traffic filtering

The production container runs Angular SSR on its internal port `4000` and Nginx on the exposed port `80`. Supervisor keeps Angular SSR, Nginx, and the daily logrotate scheduler running. Configuration is kept under `deploy/`:

- `deploy/nginx` — separate main, upstream, virtual-host, and proxy-header configuration plus static-asset caching, rate limits, and common scanner-path rejection.
- `deploy/logrotate` — daily Nginx log rotation with a 14-file retention limit and early rotation at 25 MB.
- `deploy/fail2ban` — host-side filter, jail, and Docker firewall action for repeated scanner requests and API rate-limit violations.
- `deploy/supervisor` — process supervision inside the container.

In Dokploy, route both `personalradar.dev` and `www.personalradar.dev` through Traefik to container port `80`. Traefik exposes public ports `80` and `443` and terminates Let's Encrypt TLS. Nginx permanently redirects `www.personalradar.dev` to `https://personalradar.dev` and forwards the original scheme and client address to Angular SSR.

Persist Nginx logs with a host bind mount:

```text
/var/log/personalradar/nginx:/var/log/nginx
```

Install Fail2ban on the Dokploy host, copy the supplied filter and jail into the host configuration, then reload Fail2ban:

```bash
sudo cp deploy/fail2ban/filter.d/ptr-nginx-abuse.conf /etc/fail2ban/filter.d/
sudo cp deploy/fail2ban/jail.d/ptr-nginx.conf /etc/fail2ban/jail.d/
sudo cp deploy/fail2ban/action.d/ptr-docker.conf /etc/fail2ban/action.d/
sudo fail2ban-client reload
sudo fail2ban-client status ptr-nginx-abuse
```

Fail2ban intentionally runs on the host rather than inside the application container. Host operation gives it access to the firewall without granting the frontend container `NET_ADMIN`. Its supplied action inserts bans into Docker's `DOCKER-USER` chain, which sees traffic before it reaches Traefik. The Nginx real-IP configuration trusts only loopback and private Docker networks, allowing Fail2ban to identify Traefik's forwarded client address in the access log.
