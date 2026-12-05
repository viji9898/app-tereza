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

## D35 survey email

`POST /api/d35` sends submissions via SendGrid to `hello@terezadossantos.com`
with the subject `d35 Submission`. Configure these on the Cloudflare Worker
before taking submissions:

```sh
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
`node --test worker/d35.test.js` to verify the API without sending email.

## Page Notes

- `KURULU_BAY_PAGE.md` - implementation notes and editing guidance for the Kurulu Bay page
