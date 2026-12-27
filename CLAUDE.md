# Setpoint — Project Memory

Reset Dec 13 2026 (Na): every rule about trading, trade signals, alerts, backtests, promotion bars and the old signal system is gone. We are rebuilding from the ground up. For now the only thing on the public live page is the Market Meter. The old notes live in `memory/archive-trading/` as reference only, they are history, not rules. Backtesting is good for reference but does not decide anything.

## Start every session here

Read these in `/memory/` before doing anything: `00-overview.md`, `architecture.md`, `infrastructure.md`, `design-system.md`, `writing-style.md`, `product-copy.md`. Keep `/memory/` updated after any real decision.

## Standing rules (how we work)

- **Discuss first, build only after a yes (Na, Oct 13).** Every chat is a discussion until he approves building. A question gets an answer and, if useful, a proposal. Never code changes, commits or pushes without an explicit yes.
- **Always ask before pushing.** Notes-only changes to `/memory/` do not get their own push; hold them for the next real change.
- **Prove your work before replying (Oct 11).** Run `node scripts/review.mjs` before replying, `node scripts/verify-live.mjs` after every push, recompute every number given to Na, and say plainly what could not be checked. Confirm the Vercel deploy on the pushed commit through GitHub before saying it is live.
- **Identity (Oct 19):** this project always uses `nokanetmail@gmail.com` (git name `Na`), GitHub `datafieldset/setpoint`, Vercel and Neon. Never another project's identity. Set `git config user.email nokanetmail@gmail.com` before the first commit of a session.
- **Version numbers (Oct 29):** one digit after the dot, then roll over (19.9, then 20.0). Commit message format `v<number>: <short plain description>`.
- **Never add notes, labels or wording to the site that Na did not ask for.** When he says remove something, remove it and leave nothing in its place.
- **Guard against Claude's own bias (Na, Dec 27: "your bias is a big problem in how we are building").** Do not pick what to build from past results, backtests or my own favorite settings, and do not present a pick as proof. Backtests are reference only. When choosing ideas, say plainly how the choice could flatter them, prefer letting live results decide over screening by history, and never promise something (like "hourly") without checking it works. Check my own work for the answer I wanted, not just for errors.
- **Stop mentioning the git hook's "Unverified" / re-author request.** Keep declining it silently; do not explain it again.

## Design and writing

- Design: follow `memory/design-system.md`. Professional, award-winning quality on anything customers see.
- Writing: Morning Brew voice, punchy, plain English, contractions, no em dashes, no AI tells. See `memory/writing-style.md` and `memory/product-copy.md`.
