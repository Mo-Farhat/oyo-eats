# Hosted demo (for showing the client)

A copy of the API runs on Render's free plan in **demo mode** (`DEMO_MODE=on`), against its own
database (`oyo_demo` in the same Neon project, with its own keys). The Android demo build
(`eas build -p android --profile demo`) talks to it at `https://oyo-eats-demo.onrender.com`.

What demo mode changes (`apps/api/src/config.ts`, `auth/auth.service.ts`):

- **No SMS.** The customer's sign-in code comes back to the app, which shows it as a notification
  (or on the code screen when notifications are off). Other texts are dropped.
- **One-tap staff sign-in.** The welcome screen lists the `demo.*` accounts (kitchen, rider,
  dispatch, restaurant owner, Oyo admin). No password, authenticator or device approval, and
  privileged actions don't ask for the password again.
- **Typed staff sign-in for demo accounts.** On **Staff Login**, a `demo.*` username and its
  password (from `apps/api/.demo/hosted/LOGINS.md`) is enough on any phone: no authenticator
  code and no device approval. Every other account keeps the normal rules.
- **Runs without R2 and Notify.lk.** Photos and slips go to the server's disk, which Render's free
  plan wipes on every deploy or restart.
- The app keeps the delivery pin in Nawalapitiya when the tester's GPS is more than 20 km away, so
  restaurants still show.

Never set `DEMO_MODE` on the real service.

## Create the Render service (once)

1. render.com → New → **Web Service** → connect GitHub → `Mo-Farhat/oyo-eats`.
2. Settings:
   - **Name:** `oyo-eats-demo` (the app is built for this exact address; if Render adds a suffix,
     tell Claude so the app can be rebuilt)
   - **Region:** Singapore · **Branch:** `main` · **Root directory:** blank
   - **Runtime:** Node
   - **Build command:**
     `npm ci --include=dev && npx turbo run build --filter=@oyo/api && npm run db:migrate -w @oyo/api`
   - **Start command:** `node apps/api/dist/main.js`
   - **Instance type:** Free
3. **Environment** → "Add from .env" → paste the contents of `apps/api/.demo/hosted/render.env`
   (git-ignored, on the laptop; it holds the database URL and keys, so don't share it).
4. Advanced → **Health check path:** `/health`. Auto-deploy: off is safer while the GitHub
   account is being watched; deploy by hand after each push.
5. Create. The first build takes 5–10 minutes. Then `https://oyo-eats-demo.onrender.com/health`
   shows `{"status":"ok"}`.

The free plan sleeps after 15 minutes without requests: the first screen after a pause takes up to
a minute. Timers (auto-reject, offer expiry) catch up when it wakes.

## Resetting the demo data

From `apps/api`, with the demo database's variables loaded from `.demo/hosted/keys.env`:
`npx nest build && DEMO_DIR=.demo/hosted node dist/demo/demo-setup.js` (reopens the restaurants,
resets the demo logins). `db:seed` re-adds missing restaurants and menus; it also re-creates its
own `demo.dispatcher`, `demo.hilltop` and `owner` logins, which should then be deactivated again
so the one-tap list shows only the demo-setup accounts.
