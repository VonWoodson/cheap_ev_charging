# ChargeWise

A community-powered EV charging price map. Drivers can pan and zoom across the US, find existing charging stations, compare reported per-kWh prices by price range and station-local time of day, and anonymously add a price they observed. Price history shows both when the price was observed and when the report was submitted.

The app is a static React/TypeScript site published with GitHub Pages. Neon provides the Postgres/PostGIS database, anonymous auth, and Data API. GitHub Pages does not host a database or server code.

## Local development

Requirements: Node.js 20.19 or later and npm. This project pins Node.js 24 in `.nvmrc`; with nvm, run `nvm install` once and `nvm use` in each new terminal.

1. Select Node.js 24 (or another supported Node.js version), then install dependencies:

   ```sh
   npm ci
   ```

2. Link this repository to the Neon project with the Neon CLI. It writes the private connection string and public service URLs to the ignored `.env.local` file.
3. Configure Neon as described below, then start the app:

   ```sh
   npm run dev
   ```

For local development, Vite maps only Neon’s public Auth and Data API URLs into the browser bundle; it does not expose the private Postgres connection string. Without configured Neon URLs and database tables, the map shows an explicit setup message rather than sample data.

## Neon setup

1. Link the app to a Neon project with `neon init`. The app's [`neon.ts`](./neon.ts) enables Managed Better Auth and the Data API. PostGIS is installed by the migration. The Data API's `anonymous` role must exist for the grants in the migration.
2. Neon pre-approves localhost origins. Add the GitHub Pages origin `https://vonwoodson.github.io` to **Auth > Configuration > Domains** if it is not already present. Do not include the repository path or trailing slash.
3. `neon env pull` stores `NEON_AUTH_BASE_URL`, `NEON_DATA_API_URL`, and the private `DATABASE_URL` in `.env.local`. Do not copy `DATABASE_URL` into a `VITE_` variable.
4. Apply the schema migration:

   ```sh
   npm run db:migrate
   ```

If this migration was already applied, rerun it to add the charging-level fields and update viewport price filtering; it is idempotent and preserves existing reports. Rerun the station importer after the migration to populate those fields.

The migration exposes only selected station and report columns to anonymous reads. Map viewport filtering runs through a bounded RPC; report insertion runs through a database function that validates values and limits each anonymous session to five reports per hour. Direct browser inserts, updates, and deletes are revoked. These database grants and row-level security policies are part of the security boundary and must not be loosened to “fix” an API error.

The report throttle is per anonymous session, not a strong identity or IP-based abuse defense. A visitor can create another anonymous session. Reports are public and immediately visible, so this is a basic MVP safeguard rather than moderation.

## Initial station data import

The NREL/AFDC import is a one-time bootstrap for the station directory; there is no scheduled refresh. Official pricing is sparse and imported as clearly attributed source text when present. Standalone per-kWh prices and a plain `Free` listing are parsed for price filtering and sorting; other descriptions remain display-only rather than being guessed at. A community report takes precedence when available. Station data can become stale; a maintainer can manually rerun the idempotent importer without deleting price reports.

1. Download the US Alternative Fuel Stations CSV from the [AFDC data-download page](https://afdc.energy.gov/data_download).
2. Confirm `.env.local` contains the private `DATABASE_URL` pulled by the Neon CLI. Do not print it, commit it, prefix it with `VITE_`, or add it to GitHub Pages settings.
3. Run:

   ```sh
   npm run import:nrel -- path/to/alt-fuel-stations.csv
   ```

The importer requires a station ID, name, fuel type, active status, latitude, and longitude; it imports only active electric stations from the full AFDC dataset. It maps common CSV header variants, derives a station time zone from coordinates when the source does not provide a valid IANA time zone, and reports skipped rows. It retains available pricing text as-is; the database only interprets standalone per-kWh prices and plain `Free` listings. To validate a download without connecting to Neon, run `npm run import:nrel:check -- path/to/alt-fuel-stations.csv`.

When available in the source data, the map's station details show counts of Level 1, Level 2, and DC fast charging ports. These are charger categories, not exact kW ratings.

## GitHub Pages publishing

The included GitHub Actions workflow builds and publishes the static site from the `main` branch.

1. In GitHub repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.
2. Add repository variables `VITE_NEON_AUTH_URL` and `VITE_NEON_DATA_API_URL`. These are public service URLs, not a private database credential; get their values from the `NEON_AUTH_BASE_URL` and `NEON_DATA_API_URL` entries in `.env.local`.
3. Push to `main` or run the workflow manually.

The site uses the project path `/cheap_ev_charging/` when built in GitHub Actions. GitHub Actions does not receive or need `DATABASE_URL`.

## Price and time behavior

- Prices are USD per kWh. Reports are tied to an existing station and contain only price, observed time, and server-recorded submission time; there is no account or comment field.
- Price filters and sorting use the latest community report when present, otherwise an unambiguous NREL per-kWh listing. Time filters use only reports' observation times in the station's local time zone; a selected range may cross midnight. For each station, the map uses the newest report observed during that recurring local-time range; if none exists, the station does not qualify for the time-filtered result.
- This is community evidence, not a guaranteed schedule of a station's rates. The full date and local time of each report are shown so visitors can assess freshness.
- Viewport results are capped at 2,500 markers; the map indicates when to zoom in to see more.

## Validation

```sh
npm test
npm run typecheck
npm run build
```
