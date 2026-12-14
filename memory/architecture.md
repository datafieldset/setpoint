# Architecture (after the Dec 13 rebuild)

## Stack
Next.js 14 App Router on Vercel. Neon Postgres (`@neondatabase/serverless`). Auth.js (email/password, JWT session with `plan` and `isAdmin`). Stripe (live, for existing subscribers only). Coinbase Exchange public API for prices and candles. Fear & Greed from alternative.me.

## Pages
- `app/page.jsx` (`/`): thin shell. Signed out and no link flag: redirects to `/watch`. `/?signin=1` and `/?signup=watch` open `components/Auth.jsx`. Signed in: `components/Account.jsx`.
- `app/watch/page.jsx` (`/watch`): the public Market Meter page (`components/MarketMeterPage.jsx`), also embedded inside Account.
- `app/contact`, `app/privacy`, `app/terms`: unchanged.

## The Meter (do not change without Na)
- `components/MarketMeterPage.jsx` page, `MeterParts.jsx` the two cards, `meterCss.js` styles, `useMarketMeter.js` data hook.
- `lib/regime.js` trend vs range (ADX) and volatility: the market read. Moved out of the old `lib/signals.js` unchanged (checked identical on 732 BTC samples).
- `lib/meter.js` headline and numbers, `lib/lineFocus.js` which long term line to name, `lib/meterCard.js` + `app/api/meter-card` the share image.
- `lib/marketContext.js` Coinbase candles, the weekly/daily lines (cached in Neon), Fear & Greed.

## API routes
`market` (candles, fng, weekly200), `news` (Heavy volume), `meter-card`, `version`, `track-visit`, `register`, `auth`, `contact`, `admin/users`, `admin/analytics`, `cancel-subscription`, `stripe-webhook`.

## Other
- `app/appCss.js` styles for Account, Auth and Admin. `components/AdminPanel.jsx`, `VersionCheckBanner.jsx`.
- `scripts/review.mjs` (parse, imports, meter checks, version match) and `scripts/verify-live.mjs` (after a push).
