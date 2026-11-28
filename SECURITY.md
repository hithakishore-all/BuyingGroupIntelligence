# Security

Buying Group Intelligence is a portfolio prototype that runs on fictional data. Even so, please report anything that could expose credentials, let someone act as another user, or let a suppressed person be recommended.

**Report a problem:** open a private security advisory on this repository (Security → Advisories → Report a vulnerability). Please don't open a public issue for security problems.

## What the project does to stay safe

- **No real people:** every company, person and number is fictional; emails use `.example`.
- **Permission before scoring:** opted-out, bounced, departed, shared-inbox and incomplete records are suppressed before ranking and can't be selected through any interface.
- **No personal inference:** roles come from titles, AE assignments and what people said on calls about the purchase. Nothing personal is inferred.
- **Grounded reasons:** every sentence shown about a person cites an evidence ID; the validator removes the rest and logs it.
- **The seller decides:** nothing is sent to a buyer from this product. GTM Orbit drafts; the seller approves there.
- **Secrets stay local:** `app/.env` is git-ignored. Never commit connection strings or tokens.
- **Least privilege in Postgres:** the app logs in as `bgi_app`, which only reads runs and views and writes decisions, hand-offs and audit events. Its password is set by you with `\password`, never stored in the repo.
- **Network:** the server binds to 127.0.0.1 by default; the Slack bot uses Socket Mode, so no inbound URL is exposed.
- **Input checks:** decisions accept only fixed values and reasons; request bodies are capped at 20 KB; static files can't escape `public/`.

If a password or token is ever committed, rotate it first (Postgres: `\password bgi_app`, and reset the owner password with your provider; Slack: regenerate the token), then remove it from history.
