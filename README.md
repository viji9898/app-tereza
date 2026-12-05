# App Tereza

A React/Vite site for Travel Feather with a full-viewport hero video and a playlist page.

## Development

Install dependencies:

```sh
npm install
```

Run locally:

```sh
npm run dev
```

Build for production:

```sh
npm run build
```

Deploy to Cloudflare Workers:

```sh
npm run deploy
```

GitHub Actions deploys on push to `main` via `.github/workflows/cloudflare-deploy.yml`.
The repository must define this GitHub Actions secret:

- `CLOUDFLARE_API_TOKEN`

Routes:

- `/` - hero video landing page
- `/content/` - video playlist
- `/sri-lanka` - mobile-first editorial retreat page
- `/sri-lanka-october-7-days` - seven-day Sri Lanka RESET retreat page
- `/palms-image` - The Palms image library with asset dimensions and sizes
- `/retreats-directory` - read-only administrative retreat directory
- `/d35` - Performance & Recovery post-pilot survey
- `/admin` - private, read-only D35 submission dashboard

## D35 survey storage and email

`POST /api/d35` first saves validated responses to Neon, then attempts to send
the existing SendGrid notification to `hello@terezadossantos.com` with the
subject `d35 Submission`. A notification failure does not discard the response
or ask the respondent to submit again. Admins can see whether SendGrid accepted
the email, it failed, or its status is unconfirmed. Failed notifications are not
retried automatically. Previously emailed responses are not backfilled.

Run `npm run db:migrate` with the intended `NEON_DATABASE_URL` in the local
environment to create the table. Configure these secrets on the Cloudflare
Worker before taking submissions:

```sh
npx wrangler secret put NEON_DATABASE_URL
npx wrangler secret put SENDGRID_API_KEY
npx wrangler secret put SENDGRID_FROM_EMAIL
# Optional sender display name (defaults to D35 Survey):
npx wrangler secret put SENDGRID_FROM_NAME
```

The API key needs Mail Send permission, and the sender address must be verified
in SendGrid. Local `.env` values are not deployed.

To preview the page, use `npm run dev` and open `/d35`. To run the form and
its API together locally, run `npm run build` then `npx wrangler dev`. Wrangler
can load the server settings from `.env` (see [.env.example](./.env.example));
submitting with live SendGrid settings sends real email. Run
`node --test worker/*.test.js` to verify the APIs without connecting to Neon or
sending email.

### Admin sign-in by email

Set `ADMIN_EMAIL` to a comma-separated list of approved addresses and set
`ADMIN_AUTH_SECRET` to a randomly generated secret (at least 32 characters) in
the local `.env` and as Worker secrets in production. Use a different secret
per environment. Run `node scripts/init-admin-secret.mjs` to generate the
local secret without printing it. Run `npm run db:migrate` to create the admin tables in the
intended Neon database before deploying this change. The existing SendGrid
configuration is used for both survey notifications and admin sign-in.

The public `/admin` page shows the sign-in form; the submissions API requires
a signed session cookie. Codes expire in 10 minutes, can be used once, and
allow five guesses per issuance. An address can request at most one code per
minute. Sessions expire seven days after sign-in, or immediately on sign-out.
Use HTTPS in production; for local
browser testing use `http://localhost:8787/admin` with `npx wrangler dev`.

If Cloudflare Access is still in front of `/admin` or `/admin/*`, it will
intercept requests before the Worker. Keep the existing Access application in
place until the PIN-enabled Worker and its secrets are deployed. Then remove
those destinations from the Access application on the intended hostnames and
test signed-out, approved, and unapproved access.

The admin dashboard opens on **Insights**, with counts for session usefulness,
reported changes, attendance barriers, and possible future topics. The
**Responses** view keeps the paginated individual answers. Both views exclude
the `[DEMO D35-25]` batch by default; **Demo responses only** previews that
batch without mixing it with pilot data. Insights aggregate all matching
submissions in Neon, not just the current response page, and omit free text.

## Page Notes

- `KURULU_BAY_PAGE.md` - implementation notes and editing guidance for the Kurulu Bay page
