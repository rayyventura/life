# life

One private place for goals, journal, relationships, habits, learning and achievements. Built with Next.js and Turso.

## Run it

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in. For a local database, set `TURSO_DATABASE_URL=file:local.db`.
3. `npm run dev`, then create an account at `/register` with your `REGISTRATION_CODE`.

Checks: `npm run typecheck`, `npm test`, `npm run build`. Tests use a throwaway database.

## Accounts

Email and password, with registration behind a private code. There is no password reset yet, so keep the password in a password manager.

Anyone who used Google sign-in before should register with the same email to keep their entries. If some are still missing, `scripts/reconnect-entries.mjs` lists entries that belong to no account and can move them to one. It changes nothing without `--apply`.

## Connect an AI app

Add `https://<your app>/mcp` as a custom connector, sign in, and choose Allow. The app can read, add and update, but not delete. Disconnect it any time in Settings.
