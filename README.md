# life

One private place for goals, journal, relationships, habits, learning, achievements and what you know about yourself. You talk, and it files. Built with Next.js and Turso.

## How it works

Say or type what you did, what you want or how you feel. An AI model on Groq splits it up and saves each part with the same tools the MCP server offers. Each change is listed under the reply with an **Undo** button. The **+** at the top right is for adding something by hand.

Add photos and documents with the paperclip, or paste or drop them in: up to 5 at a time, 4 MB each, as JPEG, PNG, WebP, GIF, PDF, Word (.docx), text, Markdown or CSV. The originals are kept in private storage and shown under **Gallery**, with what they were filed under. The text in a document is sent to Groq with your message, and photos go to `qwen/qwen3.8-27b` there, because the chat's model can't see images. Only about the first 12,000 characters are read. Scanned PDFs are kept but can't be read yet. Ray-I can't be asked for anything in a conversation with files, so words in a file can't send it a job.

**Knowledge** holds lasting facts as pages: one topic each, with an index of one-sentence descriptions. The model reads the index first and opens only the pages it needs. A page can only be replaced by someone who has read its latest version, so nothing is written over unseen.

The chat uses `openai/gpt-oss-120b`. Groq limits tokens per minute and requests per day, and one message takes a few requests. If you reach a limit, the chat says so and puts your message back in the box.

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

## Connect Ray-I

Ask for something that needs code, files or research, and the chat can pass it to Ray-I, a Serra assistant on your Mac. The job waits in life until the Mac collects it, so the Mac can be asleep when you ask. You have 30 seconds to undo it.

1. Generate a token with `openssl rand -hex 32`.
2. In life's environment, set `RAY_I_TOKEN` to it and `RAY_I_EMAIL` to your account's email, then redeploy. Only that account can send jobs.
3. On the Mac, put these in `.env.ray-i`, which git ignores:

   ```
   LIFE_URL=https://<your app>
   RAY_I_TOKEN=<the same token>
   SERRA_DIR=<path to serra>
   SERRA_PROFILE=<path to Ray-I's profile>
   ```

4. Keep this running: `node --env-file=.env.ray-i scripts/ray-i-bridge.mjs`

Whoever has the token can collect your jobs and start work on the Mac, so treat it like a password. For Ray-I to send results back, connect it to life's MCP server too.
