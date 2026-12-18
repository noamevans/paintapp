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

Files:
- `monitoring/dashboards/*.json`: the dashboards. After editing, run `npm run push-dashboards`.
- `monitoring/synthetic/*.yaml`: uptime checks (every 2 min from Frankfurt and Paris). The health
  dashboard finds them by job name. To change one: `gcx sm checks update <id> -f <file>`.
- `monitoring/frontend/paintapp.yaml`: the Frontend Observability (Faro) app.
- `monitoring/grafana/access-policy-otlp.yaml`: the write-only access policy the API uses to send traces.

UI: `js/faro.js` (with the pinned Faro bundles in `js/vendor/`) runs on both pages. It reports
Web Vitals, JS errors and how long each `/api` call takes, and adds a `traceparent` header so
the backend trace joins the browser one. On localhost it reports as environment `dev`.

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
