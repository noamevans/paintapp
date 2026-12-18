# צביעה בנועם — Website & Dashboard

Static Hebrew/RTL site for the painting business, plus an internal team dashboard.

## Structure

- `index.html` — public marketing landing page
- `dashboard.html` — internal dashboard (jobs, staff, schedule, finances). Data is stored in the browser via `localStorage`; no backend yet.
- `css/`, `js/`, `assets/` — styles, scripts, and the logo

## Local development

No build step. Serve the folder with any static server, e.g.:

```
python3 -m http.server 5173
```

Then open `http://localhost:5173`.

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
| [Health page](https://punynautilus2473.grafana.net/a/grafana-assistant-app/pages/1980c3f8-4cdb-47af-9c7b-1492cbe6d09b) | The same as Health, in plain language: one verdict plus a line per area | same as Health |
| [Performance page](https://punynautilus2473.grafana.net/a/grafana-assistant-app/pages/f4633c54-e1f4-4f0e-b96b-98d7119234ea) | The same as Performance, in plain language, with production / preview / development | same as Performance |

The pages suit sharing with non-technical people; the dashboards are for digging in.

Files:
- `monitoring/dashboards/*.json`: the dashboards. After editing, run `npm run push-dashboards`.
- `monitoring/synthetic/*.yaml`: uptime checks (every 2 min from Frankfurt and Paris). The health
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
- `monitoring/frontend/paintapp.yaml`: the Frontend Observability (Faro) app.
- `monitoring/grafana/access-policy-otlp.yaml`: the write-only access policy the API uses to send traces.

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

`GET /api/health` is the public health endpoint (a DB ping, 200 or 503). It's served from
`api/me.js` to stay within Vercel Hobby's 12-function limit.
