# Setpoint — Project Memory

All project memory is in the `/memory/` folder. Read all files there at the start of every session before doing anything.

Data access: read `memory/data-access.md` before saying a number can't be checked. Every session can pull the full live trade history with `node scripts/pull-trades.mjs`; Na never downloads or pastes data for us.

Keep `/memory/` updated as the project evolves: read it before every push, update it after every major decision.

## Standing rule: memory and code change together, in the same commit

This isn't optional or a follow-up step. Any commit that touches
`SIGNAL_RATES`, `KILLED_COMBOS`, `ALL_SIGNALS`, or `TESTING_SIGNALS` in
`lib/signals.js` must update `memory/signal-roster.md` in that same
commit — not "after," not "when there's time." One atomic change,
code and its own memory together.

This rule exists because it was broken once, concretely: Whale Flow
was fully retired in v19.7, but the memory update never happened in
that commit or any commit after it. `signal-roster.md` sat wrong,
still claiming 14 signals with no mention of the removal, for two real
versions, until Na caught it directly, not a process check.

Before trusting any specific count, name, or "currently promoted"
claim in `signal-roster.md`, run `node memory/check-signal-state.mjs`
from the repo root — it pulls ground truth straight from the live
code. The roster file deliberately doesn't restate these as fact
anymore; it holds the real, dated reasoning and history instead, which
doesn't go stale the way a copied list does.

## Standing rule: update the real, customer-facing Guide page whenever something new ships

Direct instruction from Na (Oct 2). Whenever a real, shipped change
touches what Setpoint actually does, a new signal, a changed
promotion, a new feature, a retired combo, check whether `Guide`
(the in-app component, admin-only sections included) still describes
it accurately, and update it in the same push if not. The Guide page
is the one place meant to honestly explain the real, current product
to whoever's looking at it, admin or customer — it drifting out of
sync with reality is the same, real class of problem `signal-roster.md`
already learned this lesson from once.

## Standing rule: BTC is the test bed for building and testing signals

Direct decision from Na (Oct 8). Build, tune, backtest and test every signal on BTC. Do not use other coins as a cross-check or as extra evidence before promotion. Na has watched the market for 9 years and the alts have never moved without BTC, and the Oct 8 lead-lag study (memory/lessons-learned.md) confirmed it with data: the other coins move with BTC in the same bar, so they add little independent evidence. Other coins only matter when checking how a specific entry or stop level fits a coin a customer actually trades. Longer BTC history is the fix for thin samples, not borrowing from alts.

## Standing rule: prove your work before replying

Direct request from Na (Oct 11). Check and fix everything BEFORE sending it back, so he is not going back and forth after each reply. Follow `memory/review/README.md` and `memory/review/checklist.md`: run `node scripts/review.mjs` before replying, run `node scripts/verify-live.mjs` after every push, recompute every number given to him in the same turn, and say plainly what could not be checked. Use a separate agent to re-check high-stakes work (ratings, verification, alerts, anything customers see).

## Standing rule: focus mode is ON inside the old dashboard layout (Oct 13)

Oct 12 focus mode hid every original signal and put Trend Rider on a standalone panel. Na rejected that layout and asked for the old site, but still wants only Trend Rider visible. So: `app/page.jsx` is the old dashboard, `FOCUS_MODE = true` in `lib/signals.js` keeps every original signal hidden (since v19.41 they no longer detect or log either, to save database compute; `isSignalVisible` and `VISIBLE_SIGNALS` decide what shows, and turning FOCUS_MODE off brings detection and logging back), and Trend Rider is a normal signal, not a special case. It is a row in `signal_track` like any other (detected by `lib/trendRunner.js`, closed by the shared resolver at its stop or target), it is flagged `publicTest` and `serverOnly` in `ALL_SIGNALS`, and every surface reads those flags (`PUBLIC_TESTING`, `canSeeTesting`, `publicTestWatches`) instead of naming it. Its description is `ALL_SIGNALS[].what`, shown in the Guide's 'In public testing' group. Bringing an original signal back means adding its label to `VISIBLE_SIGNALS` plus a dated reason in `memory/signal-roster.md`, in the same commit. Nov 11 (v23.4): Trend Rider (1 hour and faster) and Rebound Rider are retired after the signal overhaul (`memory/overhaul-plan.md`); the visible signals are Swing Rider (4 hour) and Flush Rider (1 hour). Dec 4 (v27.3): Flush Rider and Crash Rider are retired too (Na, after both lost). Run `node memory/check-signal-state.mjs` for the current list. Nov 22 (v25.4, Na: "delete it and cleanup"): the 13 original signals are deleted from the code (only the Momentum detector stays, it runs Calm Rider/Spark); their rows, the research notes and the replay tools are kept, and the old code lives at git commit d6b9ae2. v25.5 also removed the backtest, consistency and whale-track routes and the two promotion/recheck workflows.

## Standing rule: new signals plug into the existing dashboard layout (Oct 13)

Direct instruction from Na after v19.23 broke it. The coins tab has ONE layout and every signal uses it: timeframe buttons in their own row under the Coins and Market tabs (moved there Nov 2, v20.6, Na), an "Open Alerts" section that shows a card only for a signal that has fired and is still active on the chosen timeframe, the signal's name only on its card, a "Watching <tf>" empty state when nothing has fired, and the plain-English description of what a signal does only in the Guide. Do not add a standalone panel, headline, tile row, scoreboard block or explainer text for a signal on the dashboard (Na rejected all of these Oct 13). If a signal needs something the layout can't do, propose the change and wait for a yes before building. Nov 11 (v23.9, Na approved Option A of the mockup): the Market Meter card on the Market tab has a "How close is an alert" section that lists each live signal by name with its checks. That is the one place besides its card where a signal's name shows; it is driven by the `ready` flag in `ALL_SIGNALS` (`lib/readiness.js`), not by naming a signal in the page. Nov 12 (v24.7, Na approved the mockup): the Market Meter card also has a small Share button (top right, Copy image, Save image, Share) that makes the square card from `/api/meter-card`; the card shows the market only and never names a signal. Customers see Swing Rider as "Trend" and Flush Rider as "Bounce" (`lib/brand.js`); the internal labels are unchanged. Nov 23 (v25.7, Na approved the mockup): `/watch` is the public Market Meter page (not the dashboard layout), it names each live signal with a one-line `blurb` from `ALL_SIGNALS` and its record from `/api/public-stats`; it reuses the Market tab's meter and lines card from `app/components/MeterParts.jsx`.

## Standing rule: a new signal is data, not code (Oct 13)

Direct instruction from Na after the Trend Rider patching: adding a signal must not mean editing the page, the Guide, a feed or the admin count. A new signal is an `ALL_SIGNALS` entry (plus flags like `publicTest`, `serverOnly`, `coins`, `tfs`) and rows in `signal_track`. If a surface needs a signal's name hard-coded to handle it, that surface is wrong: make it read the flag. Shared logic lives in one place (`lib/schema.js`, `lib/results.js`, `lib/resolve.js`, `lib/liveScoreboard.js`); never copy a CREATE TABLE, result formula or scoreboard query into a route. Anything sent to a browser must go through `isSignalVisible` / `visibleGates`, and any SQL that uses LIMIT must filter hidden signals in the query (`focusSql`).

## Standing rule: Setpoint always uses nokanetmail@gmail.com (Oct 19)

Direct instruction from Na, because switching between his projects kept causing mix-ups. For this project the email is always `nokanetmail@gmail.com`: set `git config user.email nokanetmail@gmail.com` (and a name of `Na`) in the repo before the first commit of any session, and use that account for GitHub (`datafieldset/setpoint`), Vercel, Neon and every other service this project touches. Never use another project's identity here (hbosite, What Hawaii or a `noreply` address). When Na says "memory" he means this repo's `/memory/` folder and `CLAUDE.md`.

## Standing rule: discuss first, build only after a yes (Oct 13)

Direct instruction from Na. Every chat is a discussion until he approves building. A question ("why does X do Y?") gets an answer and, if useful, a proposal. It never gets code changes, commits or pushes. Build only after an explicit yes. This overrides "just fix it" instincts: even small changes (a push message, a copy tweak) wait for approval.

## Standing rule: version numbers (Oct 29)

Direct instruction from Na. One digit after the dot, then roll over: 19.5, 19.6, 19.7, 19.8, 19.9, then 20.0, 20.1 ... 20.9, then 21.0. Never 19.10 or 19.52. Commit message format: `v<number>: <short plain description>` (the old Setpoint style, with the `v`). History note: double digits after the dot ran from v19.10 (Oct 2) to v19.51, and I (Claude) then used bare numbers like 19.52 to 19.57 by mistake, copying the rule from a different project (Find Your Why). The next push is v20.0.

## Standing rule: stop mentioning the "Unverified" hook (Oct 29)

Na: nokanetmail@gmail.com is the official email for this project. The stop hook keeps asking to re-author commits as noreply@anthropic.com so GitHub shows them as Verified. Keep declining, silently. Do not mention the hook, "Unverified", or the re-author request in replies, and do not re-explain this rule. (Only if Na asks how to get the Verified badge: it needs a signing key added to his GitHub account, not an email change.)
