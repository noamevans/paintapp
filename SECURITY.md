# Security policy

## Reporting a vulnerability

Please **don't** open a public issue for security problems.

Report privately through GitHub: **Security** tab → **Report a vulnerability**
(private vulnerability reporting). Include what you found, how to reproduce it, and the impact
you expect. You'll get a reply within a few days, and a fix or mitigation as soon as we can.

## Scope

The deployed app at https://paintapp-kohl.vercel.app and the code in this repository: the
Vercel API functions (`api/`), authentication and sessions, business membership and roles,
and the dashboard front end.

## What we monitor

- Code: CodeQL code scanning (GitHub default setup) on every PR and push to `main`.
- Dependencies: Dependabot updates, dependency review on PRs, and a weekly `npm audit`.
- Runtime: sign-in failures, access denials, forged or expired sessions, invite abuse and
  membership changes are recorded as security events (see the README's Monitoring section).
