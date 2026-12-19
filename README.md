# ChargeWise

A community-powered EV charging price map. Drivers can pan and zoom across the US, find existing charging stations, compare reported per-kWh prices by price range and station-local time of day, and anonymously add a price they observed. Price history shows both when the price was observed and when the report was submitted.

The app is a static React/TypeScript site published with GitHub Pages. Neon provides the Postgres/PostGIS database, anonymous auth, and Data API. GitHub Pages does not host a database or server code.

## Local development

Requirements: Node.js 20.19 or later and npm.

1. Install dependencies:

   ```sh
   npm ci
   ```

2. Copy `.env.example` to `.env`.
3. Set `VITE_NEON_DATABASE_URL` to the public HTTPS database URL from Neon. It is the URL for the Data API client, not a Postgres connection string. The public website uses it in the browser; it must not contain a database password.
4. Configure Neon as described below, then start the app:

   ```sh
   npm run dev
   ```

Without a configured Neon URL and database, the map shows an explicit setup message rather than sample data.

## Neon setup

1. Create a Neon project and enable PostGIS, Managed Better Auth, anonymous access, and the Data API for the same branch/database.
2. Add the local development origin and the eventual GitHub Pages origin to Neon's trusted domains. For this repository, the Pages site is expected at `https://vonwoodson.github.io/cheap_ev_charging/`.
3. Run [`db/migrations/001_initial_schema.sql`](./db/migrations/001_initial_schema.sql) in the Neon SQL Editor after Data API and Auth are enabled. The Data API's `anonymous` role must exist for the grants in the migration.
4. Copy the HTTPS Neon database URL into `VITE_NEON_DATABASE_URL`. Do not use a Postgres connection string in this variable.

The migration exposes only selected station and report columns to anonymous reads. Map viewport filtering runs through a bounded RPC; report insertion runs through a database function that validates values and limits each anonymous session to five reports per hour. Direct browser inserts, updates, and deletes are revoked. These database grants and row-level security policies are part of the security boundary and must not be loosened to “fix” an API error.

The report throttle is per anonymous session, not a strong identity or IP-based abuse defense. A visitor can create another anonymous session. Reports are public and immediately visible, so this is a basic MVP safeguard rather than moderation.

## Initial station data import

The NREL/AFDC import is a one-time bootstrap for the station directory; there is no scheduled refresh. Official pricing is sparse and imported as clearly attributed source text when present. It is shown separately from community reports and does not qualify as a community price in price filters. Station data can become stale; a maintainer can manually rerun the idempotent importer without deleting price reports.

1. Download the US Alternative Fuel Stations CSV from the [AFDC data-download page](https://afdc.energy.gov/data_download).
2. Set `DATABASE_URL` locally to a private Neon Postgres connection string. This is only used by the local import script and must never be prefixed with `VITE_`, committed, or added to GitHub Pages settings.
3. Run:

   ```sh
   DATABASE_URL='postgresql://…' npm run import:nrel -- path/to/alt-fuel-stations.csv
   ```

The importer requires a station ID, name, latitude, and longitude, maps common AFDC CSV header variants, derives a station time zone from coordinates when the source does not provide a valid IANA time zone, and reports skipped rows. It retains any available pricing text without guessing a numeric price or unit.

## GitHub Pages publishing

The included GitHub Actions workflow builds and publishes the static site from the `main` branch.

1. In GitHub repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.
2. Add repository variable `VITE_NEON_DATABASE_URL` with the Neon HTTPS database URL (not a private database credential).
3. Push to `main` or run the workflow manually.

The site uses the project path `/cheap_ev_charging/` when built in GitHub Actions. GitHub Actions does not receive or need `DATABASE_URL`.

## Price and time behavior

- Prices are USD per kWh. Reports are tied to an existing station and contain only price, observed time, and server-recorded submission time; there is no account or comment field.
- Time filters use the report's observation time in the station's local time zone. A selected range may cross midnight. For each station, the map uses the newest report observed during that recurring local-time range; if none exists, the station does not qualify for the filtered result.
- This is community evidence, not a guaranteed schedule of a station's rates. The full date and local time of each report are shown so visitors can assess freshness.
- Viewport results are capped at 2,500 markers; the map indicates when to zoom in to see more.

## Validation

```sh
npm test
npm run typecheck
npm run build
```
