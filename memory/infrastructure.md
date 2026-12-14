# Infrastructure (after the Dec 13 rebuild)

- **Vercel**: project deploys from `main` of datafieldset/setpoint. Branches get preview deploys.
- **Neon** (`neon-cobalt-ball`): tables still used are `users`, the cache table used by `lib/marketContext.js` for the weekly and daily lines, and visit tracking. The old `signal_track` data is still in the database untouched (not dropped; export before ever removing).
- **GitHub Actions**: none. `signals-cron.yml` and `collect-market.yml` were removed. The `data` branch (order book collector output) still exists on GitHub and can be deleted by Na when he wants.
- **Stripe**: live. Checkout is removed; `stripe-webhook` and `cancel-subscription` stay for existing subscribers.
- **Push**: removed (no alerts). `public/sw.js` deleted.
- **Env**: DATABASE_URL, AUTH_SECRET, Stripe keys, email settings. VAPID keys are no longer used.
- Old setup, cron design and the Neon compute incidents: `archive-trading/infrastructure-before-rebuild.md`.
