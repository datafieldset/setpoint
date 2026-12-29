# Setpoint — Overview

Next.js 14 on Vercel. Domain: setpointalerts.com. Repo: github.com/datafieldset/setpoint. Owner: Na, NOKANET LLC, Honolulu.

## Where we are (Dec 13, 2026 reset)
We are rebuilding from the ground up. The old signal system (alerts, trade logging, backtests, promotion bars, readiness rows, push) is gone. Backtesting is reference only and decides nothing. Old notes live in `memory/archive-trading/`, as history, not rules.

The only product right now is the **Market Meter** on the public live page (`/watch`): the Market Meter card and the Price vs averages card, Bitcoin only. Signed out, Mood, Heavy volume and three of the four charts are blurred behind a free account. A signed in account sees the same page fully open, with a top bar (plan badge, Contact, Sign out, Cancel subscription for paid plans, Admin for Na).

## The Lab (live since Dec 24, v28.3, catch-up fix v28.4)
Sixteen Bitcoin strategies paper trade on live Coinbase prices (`lib/lab/strategies.js`): the first four (Breakout Up, Breakdown, Trend Touch, Trend Touch B) plus twelve added Dec 27 (v28.6): Big Bounce, Breakout 4h, Cross Up, Cross Down and Breakdown 4h (4h chart); Thrust Up, Thrust Down, Bounce, Breakdown Quick, Squeeze Up, Squeeze Down and Stretch Buy (1h chart). NOTHING is screened out by history (Na, Dec 27: "isn't that the same thing we did before?"): all twelve new ones run live, including seven that replay called losers, so the live results also show whether replay predicts anything. Five of them (Big Bounce, Breakout 4h, Thrust Up/Down, Cross Up) use a wider stop and 4R target picked from a small sweep, which flatters them; the other seven use their first, untuned settings. Combined roughly 100 trades a month at replay rates, Breakdown Quick the fastest (about 25 a month). Costs 0.10% per side. A strategy graduates after 30 finished paper trades with a positive average after costs; a graduate pauses when its newest 10 average under -0.1R.
- Runs from GitHub Actions (`.github/workflows/lab.yml`, `scripts/lab-run.mjs`). No database, no secrets, no site page. GitHub's scheduler is slow (about every 3 to 8 hours), so each pass replays every bar closed since the last pass (`lastBar` watermark PER STRATEGY, not per chart: a shared one starved all but the first strategy on each chart until v28.7; `liveFrom` holds the catch-up start for strategies that never ran; a file without either starts at `startedAt`, Dec 24 20:00 UTC). Lesson: when adding ideas, check each one actually evaluates bars (trades or a logged evaluation count), not just that it is listed.
- Results live on the `lab-data` branch: `trades.json` and a plain-English `scoreboard.md`. `vercel.json` stops Vercel building that branch (it must exist on both branches, or Vercel emails a failed deploy for every Lab commit).
- Na's standing rule (Dec 17): Bitcoin first, no ETH, a smaller coin only if there is a real reliable opportunity. Na does not set anything up for the Lab; Claude reads the scoreboard and reports. A Sunday scheduled task writes the weekly Lab note.
- Replays on old data were weak (Breakout Up +0.21R / +0.04R, Trend Touch +0.19R / +0.16R, Trend Touch B +0.09R / +0.12R, Breakdown -0.06R / +0.06R, train 2020-2023 / hold 2024+). Expect "none work" to be a possible answer.
- Crash coverage: Thrust Down (1h short) and Big Bounce (4h) were added for fast drops and the bounce after. Next idea on the menu, not built: a tougher graduation bar (still positive without its single best trade) and a faster 15 minute chart, Na said add those later.

## Ideas on the table (not built, discuss first)
- **Setup Watcher:** pings only Na when his own checklist lines up, with Taking it / Skip taps recorded.
- **Daily Meter email** to free-account members (Gmail already wired).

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
- `social/`: older working files, kept. Old receipts, the crash tracker and the BTC price file moved into `archive-trading/` (Dec 27).

## Access
- Admin account: nokanetmail@gmail.com. GitHub token for the sandbox lives at `/home/claude/.creds/gh_token` (re-check each session).
