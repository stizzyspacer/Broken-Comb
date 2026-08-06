# The Broken Comb — Site + Booking/Payment Widget

Single-page site for The Broken Comb Barber Shop (Punxsutawney, PA) with an
embedded booking + payment widget. Static site + API run together as one
Cloudflare Pages project — the API is a set of Pages Functions (`/functions`),
which run on the Workers runtime, deployed alongside the HTML with no
separate service to manage and no CORS to configure.

```
index.html              the site, with the booking modal wired into the
                         existing "Book & Pay Online" buttons
assets/booking.css       widget styles (reuses the site's CSS variables)
assets/booking.js        widget logic + Square Web Payments SDK
functions/api/*.js       the backend routes (see below)
functions/_lib/*.js      Square/Resend/config helpers shared by the routes
```

| Route | Method | What it does |
|---|---|---|
| `/api/config` | GET | Public Square app id / location id / SDK URL for the frontend |
| `/api/barbers` | GET | List of barbers from `functions/_lib/config.js` |
| `/api/services` | GET | List of services, prices, deposits |
| `/api/availability` | GET | Proxies Square's `SearchAvailability` for a barber+service+date |
| `/api/booking` | POST | Creates the customer, charges the deposit, creates the Square booking, sends both emails |

## 1. Square Sandbox setup

You need a free Square account with **Developer** access (developer.squareup.com).

1. **Create an app.** Developer Dashboard → "+ Create App" → any name (e.g. "Broken Comb Booking"). Open it, go to the **Sandbox** tab.
2. **Grab your Sandbox credentials** (Sandbox tab of your app):
   - **Sandbox Access Token** → `SQUARE_ACCESS_TOKEN`
   - **Sandbox Application ID** → `SQUARE_APPLICATION_ID`
   - Under "Locations" (or the Sandbox Test Account) → the sandbox seller has a default **Location ID** → `SQUARE_LOCATION_ID`
3. **Create the 4 barbers as Team Members.** In the Sandbox seller dashboard (Developer Dashboard → your app → Sandbox → "Open" the sandbox test account, or squareupsandbox.com login) → Team → add 4 team members. Copy each **Team Member ID** into `functions/_lib/config.js` (`BARBERS[].squareTeamMemberId`), along with a real email you can check for `barberEmail`.
4. **Create the 9 services as Catalog items.** Items & Orders → Items → add each service (Buzz Cut, Classic Haircut, etc.) as an item with one variation (its price/duration). Copy each **item variation ID** into `functions/_lib/config.js` (`SERVICES[].squareServiceVariationId`). Durations in the catalog should match `durationMinutes` in config.js.
5. **Turn on Appointments / Bookings** for the location and set each barber's **working hours** (Appointments settings in the sandbox dashboard) — this is what `SearchAvailability` reads from, so without it every barber will show zero open slots.
6. **Assign services to barbers** if the dashboard has a "who can perform this service" step — otherwise availability search may return nothing for that combination.

## 2. Resend setup

1. Sign up at resend.com, create an **API key** → `RESEND_API_KEY`.
2. For local testing, the default `onboarding@resend.dev` sender works without any domain setup, but only sends to the email address on your Resend account. To email real client/barber addresses, verify a sending domain in Resend and set `EMAIL_FROM` to an address on it (e.g. `The Broken Comb <booking@thebrokencomb.com>`).

## 3. Local development

```bash
npm install
cp .dev.vars.example .dev.vars   # then fill in the values below
npm run dev                       # wrangler pages dev . — serves site + API together
```

Fill in `.dev.vars`:
```
SQUARE_ACCESS_TOKEN=<your sandbox access token>
RESEND_API_KEY=<your resend api key>
```

`wrangler.toml` already has `SQUARE_ENVIRONMENT=sandbox` plus placeholder `SQUARE_LOCATION_ID` / `SQUARE_APPLICATION_ID` — either edit those placeholders directly in `wrangler.toml`, or override them in `.dev.vars` (uncomment the relevant lines).

Then open the local URL wrangler prints, click **Book & Pay Online**, and walk the flow. Use Square's sandbox test cards to test payment:
- Success: `4111 1111 1111 1111`, any future expiry, any CVV, any ZIP
- Declined: `4000 0000 0000 0002`

Services with `depositCents: 0` in `functions/_lib/config.js` skip the payment step entirely ("pay in shop").

## 4. Secrets in production

```bash
npx wrangler pages secret put SQUARE_ACCESS_TOKEN
npx wrangler pages secret put RESEND_API_KEY
```

Non-secret vars (`SQUARE_ENVIRONMENT`, `SQUARE_LOCATION_ID`, `SQUARE_APPLICATION_ID`, `EMAIL_FROM`) can be set the same way, or edited directly under the Pages project's **Settings → Environment variables** in the Cloudflare dashboard (useful if you want different values for the Preview vs Production environment, e.g. keep Preview on sandbox while Production is live).

## 5. Deploy

```bash
npx wrangler pages deploy .
```

(Or connect the GitHub repo to a Cloudflare Pages project for automatic deploys on push — same secrets/vars setup applies either way.)

## 6. Going live with the real shop's Square account (OAuth)

Everything in `functions/_lib/square.js` talks to Square purely through
`SQUARE_ENVIRONMENT` / `SQUARE_ACCESS_TOKEN` / `SQUARE_LOCATION_ID` — there is
no sandbox-specific code path. Switching to the real shop's account is a
credentials swap, not a code change:

1. In your Square app's dashboard, switch to the **Production** tab and note your **Production Application ID**.
2. Add your production **OAuth redirect URL** under the app's OAuth settings (any URL you control — this is a one-time manual step, not something this app needs to host).
3. Send the shop owner through Square's OAuth authorize URL once, with the scopes you need (`APPOINTMENTS_WRITE`, `APPOINTMENTS_READ`, `PAYMENTS_WRITE`, `CUSTOMERS_WRITE`, `MERCHANT_PROFILE_READ` at minimum):
   ```
   https://connect.squareup.com/oauth2/authorize?client_id=<PRODUCTION_APP_ID>&scope=APPOINTMENTS_WRITE+APPOINTMENTS_READ+PAYMENTS_WRITE+CUSTOMERS_WRITE+MERCHANT_PROFILE_READ&session=false
   ```
4. Square redirects to your redirect URL with a `code` query param. Exchange it once for an access token (`curl` is fine, this doesn't need to live in the app):
   ```bash
   curl https://connect.squareup.com/oauth2/token \
     -H "Content-Type: application/json" \
     -d '{"client_id":"<PRODUCTION_APP_ID>","client_secret":"<PRODUCTION_APP_SECRET>","code":"<CODE_FROM_REDIRECT>","grant_type":"authorization_code"}'
   ```
   The response's `access_token` is the shop's production access token; `refresh_token` lets you mint new ones later (Square production access tokens expire — see note below).
5. Update the deployment:
   ```bash
   npx wrangler pages secret put SQUARE_ACCESS_TOKEN   # paste the token from step 4
   ```
   and set `SQUARE_ENVIRONMENT=production`, `SQUARE_LOCATION_ID`, `SQUARE_APPLICATION_ID` to the shop's production values (dashboard or `wrangler pages secret put`).
6. Update `functions/_lib/config.js` with the real shop's team member IDs and catalog item variation IDs (from their production Square account, same shape as the sandbox setup above).

**Known follow-up, not built into this MVP:** production OAuth access tokens
expire periodically and need refreshing via the stored `refresh_token`. For
a single-location shop this can be a manual re-run of step 4 every so often;
if that becomes annoying, a small Cron Trigger that calls Square's refresh
endpoint and rewrites the secret (which requires switching the token to KV
storage, since Worker secrets aren't writable at runtime) would automate it.

## Accessibility & responsiveness notes

The booking modal is a `role="dialog"` with `aria-modal="true"`, traps focus,
closes on `Escape`, and returns focus to whichever button opened it. All
form fields have explicit `<label>`s, barber/service/time choices are native
radio buttons in fieldsets (so they're fully keyboard- and screen-reader-
navigable), and focus states reuse the site's existing gold focus outline.
The dialog is a single scrolling column that works down to narrow mobile
widths without introducing horizontal scroll.
