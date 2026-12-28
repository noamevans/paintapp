# צביעה בנועם — Website & Dashboard

Static Hebrew/RTL site for the painting business, plus an internal team dashboard.

## Structure

- `index.html` — public marketing landing page
- `dashboard.html` — internal dashboard (jobs, staff, schedule, finances). Data is stored in the browser via `localStorage`; no backend yet.
- `css/`, `js/`, `assets/` — styles, scripts, and the logo
- `js/vendor/` — third-party browser libraries, self-hosted (no CDN). jsPDF and html2canvas
  (PDF export) and jsQR (ticket check-in scanning) come from npm: after changing their versions in `package.json`, run
  `npm run vendor`, update the `<script>` tags in `dashboard.html`, and commit. CI
  (`vendor-check` in `audit.yml`) fails until you do, so Dependabot bumps can't be merged
  half-done. The Faro bundles are pinned by hand (see Monitoring).

## Event pages

Event businesses create an event in two steps ("הוספת אירוע"): production name, logo, flyer and ticket rounds, then a
check of what was read from the flyer. Saving makes the event and its public page, `/e/<name>`, as a draft. The page is
published, shared and edited from the event's own page in the app; the design editor is `event-editor.html`
(`js/event-editor.js`): click anything on the page to change it there.

- `js/event-render.js` draws the page, for buyers (on the server) and in the editor (in the browser). `js/flyer.js`
  measures the flyer's colors. The design rules are in `DESIGN.md`.
- `api/_lib/event-pages.js` has the API, `css/event.css`, `css/event-looks.css` and `css/event-plans.css` (page structures) and `css/event-art.css` (whole art directions) the page's style, `js/event-page.js` its ordering form and `js/event-motion.js` its movement.
- **Reading flyers** uses the Claude API and is off until `ANTHROPIC_API_KEY` is set in Vercel. Without it, the page
  still gets a background and accent color measured from the flyer. `FLYER_MODEL` overrides the model. The editor's AI box uses the same key (`EDITOR_MODEL` overrides its model). Flyers and requests together are limited to 80 a day for each business.
- **Templates** (`admin.html` → תבניות לאתרים): the app makes page templates out of the art directions (DESIGN.md), and producers are offered those that got five stars. A button there replaces every template that wasn't rated yet with twelve new ones, a direction each. Instead of stars, two templates can be compared side by side.
  A GitHub workflow (`Look at new templates`, every three hours) takes pictures of new templates, and Claude passes, fixes or rejects each before it reaches the grading. It needs `ANTHROPIC_API_KEY` in Vercel
  and nothing in GitHub. To have it start as soon as templates are made, set `GITHUB_CAMERA_TOKEN` in Vercel: a fine-grained GitHub token for this repository alone, with the permission Actions: read and write. The admin rates them with notes, edits and deletes them. They appear
  in the editor. With the Claude key it asks Claude for some of them (`TEMPLATES_MODEL` overrides the model, at most 20 times a day), and without it
  it crosses the ones that did well. Run `node scripts/migrate.js` once for its tables.
- **Claude usage** (`admin.html` → Claude API): requests, cost by use, day and business, rate limits, and a monthly budget that stops requests when it's used up.
- **Orders** wait for approval in the app, and the QR ticket then appears at the buyer's private link. No payment company
  is connected: the place for it is `reserveOrder()` in `api/_lib/ticket-orders.js`.
- **ID numbers** are encrypted with a key made from `SESSION_SECRET` and deleted 30 days after the event by the nightly
  run. Replacing `SESSION_SECRET` makes the ones already stored unreadable; tickets keep working.
- Run `node scripts/migrate.js` before deploying: the tickets and artists screens read the new columns.

## Local development

No build step. Serve the folder with any static server, e.g.:

```
python3 -m http.server 5173
```

Then open `http://localhost:5173`.

## Tests

Tests use Vitest, Playwright, and k6 (all open-source). No hosted test service is required.
GitHub Actions runs unit tests, API integration tests against a disposable PostgreSQL 16
service, and desktop/mobile Chromium smoke tests on pull requests and pushes to `main`.

Run unit tests with `npm run test:unit`. For API integration tests, point
`POSTGRES_URL` at an isolated local database, apply the current schema, then run the suite:

```sh
POSTGRES_URL_NON_POOLING=postgres://paintapp:paintapp@localhost:5432/paintapp_test POSTGRES_URL=postgres://paintapp:paintapp@localhost:5432/paintapp_test POSTGRES_SSL=false node scripts/migrate.js
POSTGRES_URL=postgres://paintapp:paintapp@localhost:5432/paintapp_test POSTGRES_SSL=false npm run test:integration
```

Integration tests create and remove their own fixed test users and businesses; use a
disposable database only. The integration and E2E suites refuse to start unless `POSTGRES_URL`
points at `localhost`/`127.0.0.1`, so a shell with the production URL loaded (for example after
`vercel env pull`) can't touch real data. Set `ALLOW_REMOTE_TEST_DATABASE=1` only for a remote
database that really is disposable. Ticketing integration coverage includes competing capacity
reservations, coupon discounts and rejection, idempotent ticket issuance, concurrent
check-in attempts, and event deletion with dependent ticketing records. Membership tests
cover invite redemption and replay rejection, manager edit and finance role flags, and
cross-business isolation for jobs, staff, shifts, expenses, quotes, tasks, reminders, and
ticketing data, both for reads and for edits or deletes aimed at another business's records by
id. Browser E2E tests use a local test server that serves the site and invokes the real Vercel
handlers, with a seeded test user/business and signed test
session. Run them with:

```sh
POSTGRES_URL_NON_POOLING=postgres://paintapp:paintapp@localhost:5432/paintapp_test POSTGRES_URL=postgres://paintapp:paintapp@localhost:5432/paintapp_test POSTGRES_SSL=false node scripts/migrate.js
POSTGRES_URL=postgres://paintapp:paintapp@localhost:5432/paintapp_test POSTGRES_SSL=false npm run test:e2e
```

The E2E suite covers Hebrew/RTL public rendering, the anonymous sign-in gate, axe
accessibility checks of the public page, the sign-in gate and the signed-in dashboard, and an
authenticated owner creating a job through the dashboard and API on desktop and phone
viewports. It creates and removes its fixed test business and records; use only a
disposable database.

Performance scripts require the open-source k6 CLI, an isolated preview/staging URL, and
a seeded test account session token. The scripts require both `BASE_URL` and
`SESSION_TOKEN`, block the production hostname, and issue read-only health and authenticated
jobs API requests. Use `BASE_URL=https://your-preview.example SESSION_TOKEN=<test-session>
npm run test:perf` for a 1-user smoke profile or the same environment with
`npm run test:perf:baseline` for a 5-to-20-user baseline. Preview deployments may share
production's environment variables (check `vercel env ls`), in which case a preview run reads
the production database, and every request counts toward Vercel and Grafana usage. Review the existing Grafana
Performance and Health dashboards alongside the run.

## Deployment

Connected to Vercel — every push to `main` deploys automatically.

## Monitoring

Everything lives in Grafana Cloud in the **paintapp** folder
(https://punynautilus2473.grafana.net/dashboards/f/paintapp) and is managed with
[gcx](https://github.com/grafana/gcx). Each dashboard has a "paintapp" menu linking to the others.

| Dashboard | What it answers | Data |
|---|---|---|
| [Health](https://punynautilus2473.grafana.net/d/paintapp-health) | Is the site, API and database up? | Supabase metrics, uptime checks |
| [Performance](https://punynautilus2473.grafana.net/d/paintapp-performance) | Is it fast for users, and where is it slow? | Faro (browser), OpenTelemetry traces (API) |
| [Security](https://punynautilus2473.grafana.net/d/paintapp-security) | Who is failing to sign in, getting denied, forging cookies or guessing invites? Who joined, and with what rights? | Security events in Loki (OpenTelemetry logs) |
| [Usage & limits](https://punynautilus2473.grafana.net/d/paintapp-usage) | How much of each free plan (Vercel, Supabase, Grafana Cloud) is used this month, and what does it cost? | Grafana billing data, Supabase metrics, traces and Faro (Vercel estimates) |
| [Business trends](https://punynautilus2473.grafana.net/d/paintapp-business) | Are businesses and users signing up, and are jobs, quotes and ticket sales growing? How many website enquiries are being lost? | Aggregate views in the app's database (`metrics` schema), Faro |
| [Health page](https://punynautilus2473.grafana.net/a/grafana-assistant-app/pages/1980c3f8-4cdb-47af-9c7b-1492cbe6d09b) | The same as Health, in plain language: one verdict plus a line per area | same as Health |
| [Performance page](https://punynautilus2473.grafana.net/a/grafana-assistant-app/pages/f4633c54-e1f4-4f0e-b96b-98d7119234ea) | The same as Performance, in plain language, with production / preview / development | same as Performance |
| [Usage page](https://punynautilus2473.grafana.net/a/grafana-assistant-app/pages/82e1142c-efac-40ea-b56d-2a442a455769) | The same as Usage & limits, in plain language, with a month-end projection per allowance | same as Usage & limits |

The pages suit sharing with non-technical people; the dashboards are for digging in.

Code and dependency risk (CodeQL, Dependabot, secret scanning) lives in GitHub's **Security** tab;
see `.github/` and `SECURITY.md`.

Files:
- `monitoring/dashboards/*.json`: the dashboards. After editing, run `npm run push-dashboards`.
- `monitoring/synthetic/*.yaml`: uptime checks (every 3 min from Frankfurt and Paris: about 60k runs a month of the free 100k; every 2 min would be ~89k, past the 80% usage alert). The health
  dashboard finds them by job name. To change one: `gcx sm checks update <id> -f <file>`.
- `monitoring/pages/<name>/`: Grafana Page projects (React). Only the page's own files (`src/`,
  `pages.bindings.json`, `page.json`) are in git. The SDK and tooling are not, so **never push from a fresh
  checkout of this folder**, because that would delete them from the draft. To change a page instead:
  ```
  gcx pages drafts pull <page-url> --dir /tmp/<name>   # into an empty directory: a complete copy
  cp -r monitoring/pages/<name>/src monitoring/pages/<name>/pages.bindings.json /tmp/<name>/
  # edit in /tmp/<name>, then:
  gcx pages drafts push --dir /tmp/<name> && gcx pages drafts publish --dir /tmp/<name>
  cp -r /tmp/<name>/src /tmp/<name>/pages.bindings.json monitoring/pages/<name>/   # back into git
  ```
- `monitoring/limits.json`: plan allowances for the usage dashboard, page and alerts (see below).
- `monitoring/alerts/*-rules.json`: alert rules (see Alerts below). Apply with `npm run push-alerts`.
- `monitoring/frontend/paintapp.yaml`: the Frontend Observability (Faro) app.
- `monitoring/grafana/access-policy-otlp.yaml`: the write-only access policy the API uses to send traces and logs.

UI: `js/faro.js` (with the pinned Faro bundles in `js/vendor/`) runs on both pages. It reports
Web Vitals, JS errors and how long each `/api` call takes, and adds a `traceparent` header so
the backend trace joins the browser one. On localhost it reports as environment `development`.

Backend: `api/_lib/telemetry.js` sets up OpenTelemetry. Every function is wrapped with
`withTracing(name, handler)`, Postgres queries are traced automatically, and the cron is wrapped
with `traceJob`. Spans are sent after the response, using `waitUntil`. Tracing is off unless these
Vercel env vars are set:

```
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-prod-eu-west-4.grafana.net/otlp
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic <base64 of "1970770:<token>">
```

The token comes from grafana.com → Access Policies → `paintapp-otlp-write` → Add token.

### Vercel drains (Pro)

Vercel's own view of production requests reaches Grafana through two Team-level drains
(Vercel → Team Settings → Drains):

- **Logs** → `https://<production domain>/api/vercel-drain` (JSON, sources Functions, Edge and Firewall,
  production only, with a 0%-sampling rule for the path prefix `/api/vercel-drain` and a custom header
  `x-paintapp-drain-secret: <VERCEL_DRAIN_SECRET>`). Vercel can't send
  logs as OTLP, so `api/_lib/vercel-drain.js` (resource `vercel-drain` on `api/me.js`) checks the secret,
  keeps production records, drops query strings, replaces ids in paths with `:id`, drops client IP, user
  agent and referer, redacts emails, phone numbers and tokens in messages, tags crashes, timeouts and
  out-of-memory kills (`vercel_problem`) and re-sends each record to Loki as service `paintapp-vercel`.
  Without `VERCEL_DRAIN_SECRET` the endpoint returns 404. It never drains its own requests.
  Vercel's creation-time test is a POST that must get a 200. If the test carries no custom header the
  endpoint still answers 200 (and reads nothing); a wrong secret gets 401. If Vercel ever asks for a
  verification code in an `x-vercel-verify` response header (the current docs don't), set it as the env var
  `VERCEL_DRAIN_VERIFY` and the endpoint will echo it. After creating the drain, confirm records arrive in Loki
  (`{service_name="paintapp-vercel"}`); a drain with the wrong secret fails silently.
- **Traces** → `https://otlp-gateway-prod-eu-west-4.grafana.net/otlp/v1/traces` (OTLP/HTTP, production,
  header `Authorization: Basic …`, the same value as in `OTEL_EXPORTER_OTLP_HEADERS`). These are
  Vercel's platform spans; our own `paintapp-api` spans keep going straight from the SDK, so nothing
  is sent twice. If Vercel passes `traceparent` to the function, `withTracing` continues it and
  both sets of spans share a trace id; check one trace in Explore after setting the drain up, and add a
  sampling rule on the drain if its volume is high.

Drains cost $0.50/GB. Panels: Health → Vercel functions, Performance → Vercel functions. Alert:
`vercel` group below.

### Usage & limits

Vercel is on **Pro** (since 2026-12-19): it doesn't stop at a limit, usage beyond the $20 monthly
credit is billed, so the risk is the bill. On Supabase Free and Grafana's free tier the risk is being
paused or cut off. The usage dashboard and page show each limit as a % used this month (with a
month-end projection on the page), and the usage alert rules fire at 80%.

- **Grafana Cloud**: exact, from its own billing data; its allowances are read live.
- **Supabase**: database size is exact. Egress is an upper bound (all traffic leaving the database
  server, including Supabase's backups and monitoring), so it has no alert; Supabase's usage page has
  the billed figure.
- **Vercel**: exact, from Vercel's billing API (`GET /v1/billing/charges`, FOCUS format). Once an
  hour the reminder cron (`api/_lib/vercel-usage.js`) reads month-to-date charges and logs them as
  `vercel.usage` records (service `paintapp-vercel`): on-demand spend against the budget
  (`vercel.budgetUsd`, alert at 80%), use of the monthly credit, and each resource's billed quantity.
  Pro has no fixed per-resource allowances, so those rows are for information. It needs the Vercel env
  vars `VERCEL_BILLING_TOKEN` (a token for the team) and `VERCEL_TEAM_ID`. Until they're set, the
  resource rows fall back to estimates: invocations and run time from our traces, edge requests and
  transfer from Faro page views × the weight of a page view (`pageView` in `limits.json`). The Grafana
  Vercel plugin has no usage or billing queries.
- **Vercel credit used** is read from the billing response's `Credit` lines, or else `EffectiveCost` minus
  `BilledCost` on usage lines (Vercel's charge schema has no `ListCost`); the log record says which
  (`vercel.usage.credit_source`). **Not verified against a live response yet.** Once `VERCEL_BILLING_TOKEN`
  is set, compare the Usage page's credit figure with Vercel → Settings → Billing, and look at one raw
  line with `curl -H "Authorization: Bearer $TOKEN" "https://api.vercel.com/v1/billing/charges?teamId=$TEAM&from=<1st>&to=<tomorrow>"`
  to confirm the credit semantics and adjust `summarize()` in `api/_lib/vercel-usage.js` if needed.
- **Vercel budget**: keep `vercel.budgetUsd.value` equal to the budget in Vercel → Settings → Billing
  → Spend Management (`placeholder: true` means it hasn't been set yet).

When a plan or a vendor's allowance changes, edit `monitoring/limits.json`, then:

```
npm run gen-usage        # regenerates the dashboard, page bindings, page table and alert rules
npm run push-dashboards && npm run push-alerts
# and push/publish the usage page (pull-then-push steps above)
```

### Alerts

Grafana-managed rules in the **paintapp** folder, one group per file in `monitoring/alerts/`.
`npm run push-alerts` creates or updates every rule by uid (re-running is safe) and sets each
group's evaluation interval (`GROUP_INTERVALS` in `scripts/push-alerts.js`).

| Group | File | Checked | Rules |
|---|---|---|---|
| `health` | `health-rules.json` (hand-written) | every minute | Website down, API or database down (uptime checks under 50% for 5 min) · Postgres down (Supabase `pg_up`, or its metrics missing) · API error rate over 5% or p95 over 3 s in 15 min (production, at least 10 requests) · any one route returning a 5xx 3+ times in an hour (production, one alert per route) · more than 10 browser errors in 15 min · reminder cron with no run in an hour, or 3+ failed runs in an hour · over half of push notifications failing in 24 h (at least 3) · daily privacy audit findings |
| `security` | `security-rules.json` (hand-written) | every minute | Forged session cookie (any) · 5+ already-used tickets at check-in in 10 min · 10+ invalid invite codes in 15 min · 20+ failed sign-ins in 15 min (production; notifications carry counts only, details are on the Security dashboard) |
| `vercel` | `vercel-rules.json` (hand-written) | every minute | any function crash, timeout or out-of-memory kill in 10 min (production, from the Vercel log drain: failures our traces can't record because the function died) |
| `usage` | `usage-rules.json` (generated from `limits.json`) | hourly | any free allowance, or the Vercel on-demand budget, above 80% this month |

Each rule links to its dashboard panel. Notifications go through the default notification policy
to the contact point `paintapp-contractpoint` (email and Grafana OnCall), grouped by rule, repeated
daily while firing, plus a message when it clears. Change recipients in Grafana → Alerting →
Contact points; rules don't need to change.

Grafana reads the app's database only through the `metrics` schema (see `scripts/migrate.js`):
views with daily counts and sums, read by the `grafana_metrics` role, which has no access to the tables or
to personal data. Its password lives only in Supabase and in the Grafana datasource `paintapp-db-metrics`
(Connections → Data sources). To change it: `alter role grafana_metrics password '…'` in the Supabase SQL
editor, then paste the same password into the datasource.

The Health and Performance dashboards also mark each production deploy (from the Vercel datasource),
so a change after a deploy is easy to spot.

### Security events

`securityEvent(req, name, attrs)` in `api/_lib/telemetry.js` sends a structured log record to Loki
(and marks the request's trace with the event name; the log carries the trace id). Every 401/403 from a wrapped function is recorded
automatically as `authz.denied`; handlers call `setRequestIdentity(req, { userId, business })` so
events carry the user, business and role. Events never include emails, cookies, tokens, buyer
details, ticket codes or coupon codes.

| Event | When | Notable attributes |
|---|---|---|
| `auth.login.success` / `auth.login.failure` / `auth.logout` | Google sign-in, sign-out | `app.new_user`, `app.reason` |
| `session.invalid` | A session cookie failed to verify | `app.reason`: `expired`, `bad_signature` (forged), `malformed` |
| `authz.denied` | Any 401/403 response | `http.route`, `http.response.status_code` |
| `invite.created` / `invite.accepted` | Invite made / redeemed | `app.invite.role`, `app.invite.can_view_money`, `app.invite.can_edit`, `app.invite.joined` (false = was already a member) |
| `invite.rejected` | Redeem refused | `app.reason`: `not_found`, `already_used` |
| `business.created` / `business.settings_updated` | Business created / edited | `app.business.type`, `app.logo_changed` |
| `business.switched` | User switched their active business | `app.business.from_id` (refused switches are `authz.denied`) |
| `staff.deleted` / `shift.deleted` / `guest.deleted` | Admin deletes | `app.target.id` |
| `ticket.checked_in` / `ticket.checkin_rejected` | Door check-in | `app.ticket.id`, `app.reason`: `invalid_code`, `already_checked_in` (a copied QR) |
| `guest.checked_in` / `guest.checkin_rejected` | Guest-list check-in | `app.target.id` |
| `order.status_changed` | Ticket order confirmed / denied / cancelled / refunded (real transitions only; retries are not logged) | `app.order.status`, `app.order.previous_status`, `app.order.tickets_issued`, `app.order.tickets_voided` |
| `order.id_viewed` | Someone opened an order that shows the buyer's ID number | `app.order.id` |
| `event_page.created` / `event_page.published` / `event_page.unpublished` | An event's public page | `app.event.id` |
| `coupon.created` / `coupon.deleted` / `coupon.rejected` | Coupon made / removed / invalid code on an order | `app.coupon.discount_type`, `app.coupon.discount_value` (100% is WARN) |

Every event also has `app.user.id`, `app.business.id`, `app.role`, `client.address`, `url.path` and
`user_agent.original`. In Loki the dots become underscores:
`{service_name="paintapp-api"} | app_security="true" | event_name="authz.denied"`.

`GET /api/health` is the public health endpoint (a DB ping, 200 or 503). It's served from
`api/me.js` to stay within Vercel Hobby's 12-function limit.
