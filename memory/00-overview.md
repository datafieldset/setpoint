# Setpoint — Overview

Next.js 14 on Vercel. Domain: setpointalerts.com. Repo: github.com/datafieldset/setpoint. Owner: Na, NOKANET LLC, Honolulu.

## Where we are (Dec 13, 2026 reset)
We are rebuilding from the ground up. The old signal system (alerts, trade logging, backtests, promotion bars, readiness rows, push) is gone. Backtesting is reference only and decides nothing. Old notes live in `memory/archive-trading/`, as history, not rules.

The only product right now is the **Market Meter** on the public live page (`/watch`): the Market Meter card and the Price vs averages card, Bitcoin only. Signed out, Mood, Heavy volume and three of the four charts are blurred behind a free account. A signed in account sees the same page fully open, with a top bar (plan badge, Contact, Sign out, Cancel subscription for paid plans, Admin for Na).

## Ideas on the table (not built, discuss first)
- **The Lab:** many simple strategies paper trading live, private admin page, a strategy graduates only after 30 live paper trades with a positive average.
- **Setup Watcher:** pings only Na when his own checklist lines up, with Taking it / Skip taps recorded.
- Both would live on the same site as private admin pages, in a separate Neon project, run by a quiet cron loop so Neon compute stays low (past quota incidents Sep 28, Oct 16, Oct 24: see archive-trading/infrastructure-before-rebuild.md).

## Open decisions (Na has not answered)
- Pricing and Stripe: the paid plans promised signals. Checkout is removed; the webhook and cancel route stay for anyone already paying. Any paying subscribers? What do they get now?
- Public copy: the `/` landing page, the Guide, and the site description in `app/layout.jsx` still talk about alerts. Landing and Guide were removed; the layout description is untouched and needs Na's words.
- Terms and Privacy pages may mention alerts. Not reviewed.

## Where things live
- `writing-style.md`, `product-copy.md`, `design-system.md`: voice and look. Still apply.
- `architecture.md`, `infrastructure.md`: how the rebuilt site is put together.
- `version-history.md`: version log (the review script checks it against `lib/version.js`).
- `review/`: how to prove work before replying.
- `archive-trading/`: everything about the old signal system. Reference only.
- `social/`, `receipts/`, `watch-tracker.md`, `data/`: older working files, kept.

## Access
- Admin account: nokanetmail@gmail.com. GitHub token for the sandbox lives at `/home/claude/.creds/gh_token` (re-check each session).
