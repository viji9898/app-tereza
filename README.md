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

### Protect the admin with Cloudflare Access

1. In Cloudflare Zero Trust, create a self-hosted application for the site's
   `/admin` path, including `/admin/*` (the dashboard API lives under that
   path). Put both paths in the **same application**. Include each hostname
   from which admins should sign in. Do not protect `/d35` or `/api/d35`.
2. Add an Allow policy for approved admin accounts only. Do not add a Bypass
   policy. Copy the application’s Audience (AUD) tag and your Access team URL
   (`https://<team>.cloudflareaccess.com`).
3. Configure `CF_ACCESS_AUD` and `CF_ACCESS_TEAM_URL` on the Worker, for
   example with `npx wrangler secret put` for each variable. The Worker
   verifies Access’s signed token on both the page and the API. Without the
   settings and a valid token, both routes deny access (including on localhost).
4. On the deployed hostname, test in a signed-out window, then sign in as an
   approved admin and confirm that `/admin` can display submissions.

## Page Notes

- `KURULU_BAY_PAGE.md` - implementation notes and editing guidance for the Kurulu Bay page
