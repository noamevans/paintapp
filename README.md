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
