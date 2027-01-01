# AGENTS.md

Notes for coding agents (and people) working on this repo. The README covers what the
project is; this file covers the rules that aren't obvious from the code.

## What this is
- `index.html`: the public Hebrew/RTL site. `dashboard.html` + `js/dashboard.js`: the
  team app (jobs, staff, shifts, quotes, expenses, event ticketing).
- Plain HTML/CSS/JS with **no build step and no framework**. Browser libraries live in
  `js/vendor/`, named by version, and are loaded with `<script>` tags.
- The backend is Vercel serverless functions in `api/` (CommonJS), on Supabase Postgres
  via `pg`. Shared code goes in `api/_lib/`.
- Every push to `main` deploys to production. Pushes to other branches get a Vercel preview.

## Hard constraints
- **Vercel Hobby allows at most 12 functions.** Today there are 12: 11 `api/*.js` files plus
  `api/cron/send-reminders.mjs`, so **don't add a new file under `api/`**. Add the feature to
  an existing function, behind a `resource` (or `action`) query value, and give it a public
  URL with a rewrite in `vercel.json`. See `/api/shifts` → `/api/staff?resource=shifts`, or the
  ticketing routes. Check the count with `ls api/*.js api/cron/* | wc -l`.
- **For every new rewrite, add the same mapping to `REWRITTEN_ROUTES` in
  `api/_lib/telemetry.js`.** Without it, traces and the Performance dashboard label the route
  as the host function (e.g. `/api/staff`).
- **Every handler is exported wrapped in tracing:**
  `module.exports = withTracing('<function name>', async (req, res) => { ... })`.
  Background jobs use `traceJob(name, fn)`.
- **Always use parameterized SQL** (`query('... where id = $1', [id])`). Use
  `withTransaction(fn)` from `api/_lib/db.js` for multi-statement writes. `healthQuery` is
  only for `/api/health`.
- **Check permissions on the server** with the helpers in `api/_lib/permissions.js`
  (`hasFullAccess`, `canEditBusiness`, `canManageShifts`, `isAdmin`). Scope every query to
  the caller's `business.id`. The UI hiding a button is not access control.
- **Schema changes** go in `scripts/migrate.js` as idempotent statements
  (`create ... if not exists`, `alter table ... add column if not exists`). Run it with
  `node scripts/migrate.js`.

## Customer messaging
- `api/_lib/messaging/` receives and sends customer messages. The engine and API never mention a
  platform by name: everything platform-specific belongs in one file in `adapters/`, whose
  interface is described in `adapters/index.js`. Don't add provider names to tables or `if`s.
- A message that may already have reached the customer (`unconfirmed`) is never resent
  automatically. An adapter answers `rejected` only when it knows nothing was sent, otherwise `unknown`.
- `business_id` comes from the stored `channel_accounts` row, never from a webhook.
- It's off for a business until `businesses.messaging_enabled` is true. Query that column only
  inside `api/_lib/messaging/`, so the rest of the app works before the migration has run.
- Never log message text, names or phone numbers.
- The inbox screen is `js/inbox.js`. Try it with the test channel ("הודעת בדיקה", owners and partners),
  which goes through the same signed-webhook path as a real platform.

## Event pages
- `js/event-render.js` runs on the server and in the browser: no DOM, no network. Everything a producer types goes through
  `esc()`, and every design value through `cleanDesign()`, because those end up in CSS.
- By default a page is built in the flyer's style from a kit (`KITS`), using only the flyer's own colors, unchanged (only `beside` has a deeper shade of one behind the page). When the flyer itself is
  shown, it's always whole: never cropped, masked, redrawn or used as a background. The look and movement rules are in `DESIGN.md`.
- The editor's AI (`api/_lib/page-assistant.js`) only proposes; `apply()` in `js/event-changes.js` decides what may be changed. A new design option that
  the AI should know about is added there. Phone numbers and anything about buyers are never sent to it.
- Every page ends with a footer (`footer()` in `event-render.js`). It takes the header's color through `footerOf()` until the producer picks another. The platform's own
  links, such as terms, go in `LEGAL` there and can't be turned off by producers.
- Templates: `js/event-templates.js` makes them and learns (pure code), `api/_lib/templates.js` stores them and asks Claude. A template has the shape of a kit; anything stored or
  proposed goes through `cleanTemplate()`. From published pages only design choices are learned (`choicesOf()`), never texts, and one business counts once. Templates are made only when the admin asks, and offered to producers only after five stars (or when the admin shows one). A deleted one keeps its row
  (`deleted_at`), so that it's learned from and not made again. They're put together from the art directions (`mix()`), and must differ in their bones (`bones()`: frame, opening, stages, line-up), and what was used lately is chosen less. Pages keep a copy of the design, so editing or deleting a template never changes them.
- New templates are looked at before they're graded: `.github/workflows/template-camera.yml` runs `scripts/template-camera.js`, which takes pictures and sends them to `/api/template-camera`
  (`api/_lib/template-camera.js`). There Claude passes, fixes (once) or rejects. The workflow has no secret: the token that GitHub signs for it is checked, down to the repository, branch and file, so renaming
  the workflow or the repository means changing it there too. What Claude thinks is never learned from as if it were the admin's opinion. A template is held back from grading only while the workflow keeps coming, and for a day at most.
- `page_templates.look` is Claude's verdict. It's sent to the browser as `seen`, because `look` in a kit is a finished page's styles.
- The editor saves a draft by itself (`saveSoon()`), never a page that's on the air, and never a new picture, because saving one clears the undo steps. Controls that are needed less
  often go in a `fold()`. Each thing is in one place only: colors, backgrounds, titles and fonts under "עיצוב", whole styles and the page's structure under "תבנית".
- Comparing two templates (`js/admin-duel.js`, `template_duels`) rates neither. `learn()` takes from it only what's different between the two.
- The admin's reference pictures (`template_references`) are other people's work: they're shown to the admin and to Claude and never go into a template or a page.
- Widths (`wide` of a section, spot, block or button) go through `wideLook()`, which leaves everything at least 340px or the whole screen. A title's width is its size. In `css/event-art.css` every size of a title or a name is multiplied by `var(--own, 1)`, or the editor's size buttons do nothing.
- The styles that producers are offered are art directions (`ART`, `css/event-art.css`, DESIGN.md → Art directions). Kits with `old: true` are only for pages that already wear them.
- A direction comes apart: the page's frame (`design.art`), the opening (`design.hero`, only through `openWith()`) and each section's design (`section.skin`, only through `dressSection()`).
  Each works with the others from any direction, so check a CSS change in `event-art.css` on a mixed page as well.
- Drawings in openings (`js/event-drawing.js`) are numbers and names that `clean()` checks, never SVG that somebody or the AI wrote.
- Rooms and stands with `sample: true` are examples and never reach buyers. Producers' keywords go to the flyer reader as data, never as instructions.
- Colors on the page come from `colorsFor()`, which keeps text readable (by choosing among the flyer's colors when there are any) on the chosen background. The one exception is a color the
  producer picked for a single piece of text (`design.styles`).
- `bodyHtml(data, { edit: true })` adds the marks the editor needs (`data-section`, `data-style`, `data-text`). Buyers' pages never have them.
- Every request to Claude goes through `askClaude()` in `api/_lib/claude.js` with a `use`, which counts it and its price in `ai_calls` and stops at the admin's monthly budget.
  Never store prompts or answers there. A new model needs its price in `PRICES` (`api/_lib/ai-usage.js`).
- Buyers' routes (`PUBLIC_RESOURCES` in `api/_lib/event-pages.js`) have no session. A draft answers 404 to everyone outside the business.
- Tracking links (`event_links`, `api/_lib/event-links.js`, `js/event-links.js`) are the page's address with `?via=<code>`. The code is random: a staff member's name never goes
  into an address. An unknown or deleted link never stops an order. A staff member's link also fills `sold_by_staff_id`. Visits are only a number, with nothing about who visited.
- The ticket is drawn in one place, `js/event-ticket.js` with `css/ticket.css`, for the buyer's page and for the team (`openTicketQrModal()`). Its colors and lettering come from `ticketLook()`.
  When tickets are sent by email, they should follow the same design.
- At the door (`js/ticket-scan.js`) a scan only reads (`action=scan`). The ticket is used by `action=checkin`, after the person approves. ID number and birth date are sent only for a valid ticket that wasn't used.
  The birth date (`buyer_birth_date`) is forgotten together with the ID number.
- The buyer's ticket key travels only in the link's `#fragment` and the `X-Ticket-Key` header, never in a path or query.
- `ticket_orders.gross_amount_cents` is the producer's income. `platform_fee_cents` is the online fee, which the buyer pays on top of it
  (`onlineFee()` in `api/_lib/billing.js`). What a buyer owes is the two together. Orders entered by the team have no fee.
- ID numbers are stored only through `hideBuyerId()`, never listed, logged or put in a span; reading one is a logged event.

## Privacy and secrets
- **Never commit secrets** (`.env*`, tokens). Configuration lives in Vercel env vars.
- **URLs are sent to Grafana**, so don't put secrets or personal data (tokens, email, phone)
  in URL paths. Faro strips query strings and fragments (`js/faro.js`), but not paths.
- **Server traces redact error messages** before export (`redacting()` in
  `api/_lib/telemetry.js`). Don't put user input into span names or attributes. A failed
  query's Postgres SQLSTATE survives as `db.response.status_code` (e.g. `22P02`), so search
  Tempo for that first when a route returns 500.
- **Ids are uuids.** Check every id from the request with `isUuid()` (`api/_lib/validate.js`)
  before it reaches SQL, and answer 404 if it isn't one. Check by presence (`id !== undefined`),
  not truthiness: an empty `id=` is still sent to SQL if it slips through. `npm run check` enforces this for `req.query.id`.

## Monitoring (Grafana Cloud)
- Everything is set up with the `gcx` CLI. Dashboards are JSON in `monitoring/dashboards/`
  and are installed with `npm run push-dashboards`, into the Grafana folder `paintapp`.
- The Grafana Pages (`monitoring/pages/<name>/`) keep only their own files in git. **Never
  push a page from a fresh checkout**, because it deletes the SDK from the draft. Follow the
  pull-then-push steps in the README.
- The usage dashboard, the usage page's bindings and `src/usage.ts`, and the usage alert rules
  are **generated** by `scripts/gen-usage.js` from `monitoring/limits.json`. Edit those two, never
  the outputs, then run `npm run gen-usage`.
- Alert rules are JSON in `monitoring/alerts/*-rules.json`, applied with `npm run push-alerts`. A new
  rule group needs an entry in `GROUP_INTERVALS` in `scripts/push-alerts.js`. Grafana only alerts
  on single numbers: a query that returns a time series (Tempo, Prometheus range) needs a
  `reduce` step before its threshold or math, and Tempo data items need `queryType: "traceql"`.
- Grafana reads the database only through aggregate views in the `metrics` schema (`scripts/migrate.js`),
  as the `grafana_metrics` role. Add new business metrics as views there (counts and sums, no personal
  columns) and never grant that role anything in `public`.
- Background jobs report what they did by returning numbers from the `traceJob` callback: they become
  `job.<key>` span attributes (one nested level: `job.<key>.<sub>`). Never return personal data there.
- Data about Vercel itself (log drain records, billed usage) is logged as service `paintapp-vercel` with
  `vercelLog()` from `api/_lib/telemetry.js`, never as `paintapp-api`. The drain receiver
  (`api/_lib/vercel-drain.js`) scrubs every record; keep any new field it forwards free of personal data.
- Backend tracing only turns on when `OTEL_EXPORTER_OTLP_ENDPOINT` is set. Locally it's off,
  and the wrappers just call the handler.

## Checking your work
- Run `npm run check` before pushing: it checks syntax, the 12-function limit, tracing wrappers,
  rewrites, and unsafe request data in template strings. CI also checks generated usage files.
- Tests live in `tests/` (see README → Tests): `npm run test:unit`, `npm run test:integration`
  and `npm run test:e2e`, the latter two use a disposable local Postgres database and refuse
  non-local `POSTGRES_URL` values unless explicitly overridden. New API endpoints should get an
  integration test, including a check that another business's ids return 404 and leave rows untouched.
- **Images are data URLs.** Validate every image a handler accepts with `checkImage()` from
  `api/_lib/validate.js`, and wrap every value interpolated into HTML (text and attributes such as
  `src`, `href`, `value`) in `escapeHtml()` in the browser.
- To run the app locally, use `npx vercel dev` (port 5173, see `.claude/launch.json`).
  Anything that touches `/api` needs the Vercel env vars (`vercel env pull`).
- Movement lives in `js/motion.js`, swipes and the phone's back gesture in `js/gestures.js`. Anything new that opens
  over a page dispatches `layer:open` and gets a way to close in `topLayer()` or `openScreen()` there.
- For UI changes, open the page and check it in RTL and at phone width. The team uses it on
  their phones.
