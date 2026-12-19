import { readFile } from "node:fs/promises";
import process from "node:process";
import { parse } from "csv-parse/sync";
import { Pool } from "pg";
import tzLookup from "tz-lookup";

const dryRun = process.argv[2] === "--dry-run";
const csvPath = dryRun ? process.argv[3] : process.argv[2];
const databaseUrl = process.env.DATABASE_URL;

if (!csvPath || (!dryRun && !databaseUrl)) {
  console.error(
    "Usage: npm run import:nrel -- path/to/stations.csv\n   or: npm run import:nrel:check -- path/to/stations.csv",
  );
  process.exitCode = 1;
} else {
  await importStations(csvPath, databaseUrl, dryRun);
}

async function importStations(path, connectionString, dryRun) {
  const contents = await readFile(path, "utf8");
  const records = parse(contents, {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });

  if (records.length === 0) {
    throw new Error("The station CSV contains no data rows.");
  }

  const normalizedHeaders = new Set(Object.keys(records[0]).map(normalizeHeader));
  for (const [label, aliases] of Object.entries({
    "station ID": ["id", "stationid", "nrelstationid"],
    "station name": ["stationname", "name"],
    "fuel type code": ["fueltypecode"],
    "station status": ["statuscode"],
    latitude: ["latitude", "lat"],
    longitude: ["longitude", "lon", "lng"],
  })) {
    if (!aliases.some((alias) => normalizedHeaders.has(alias))) {
      throw new Error(`The CSV is missing a required ${label} column.`);
    }
  }

  const pool = dryRun ? null : new Pool({ connectionString });
  let client = null;
  let imported = 0;
  let skipped = 0;
  let otherFuelTypes = 0;
  let inactiveStations = 0;
  const skippedExamples = [];

  try {
    if (pool) {
      client = await pool.connect();
      await client.query("BEGIN");
    }

    for (let offset = 0; offset < records.length; offset += 1000) {
        const batch = [];
        for (const [index, row] of records.slice(offset, offset + 1000).entries()) {
          if (valueFor(row, ["fueltypecode"])?.toUpperCase() !== "ELEC") {
            otherFuelTypes += 1;
            continue;
          }
          if (valueFor(row, ["statuscode"])?.toUpperCase() !== "E") {
            inactiveStations += 1;
            continue;
          }

          const station = mapStation(row);
          if (!station) {
            skipped += 1;
            if (skippedExamples.length < 5) skippedExamples.push(offset + index + 2);
            continue;
          }
          batch.push(station);
        }

        if (batch.length > 0) {
          if (client) await upsertBatch(client, batch);
          imported += batch.length;
        }
    }

    if (imported === 0) {
      throw new Error("No active electric stations were found; the database was not changed.");
    }

    if (client) {
      await client.query("COMMIT");
    }
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Preserve the original import error.
      }
    }
    throw error;
  } finally {
    client?.release();
    if (pool) await pool.end();
  }

  console.log(
    `${dryRun ? "Validated" : "Imported or updated"} ${imported} active electric station records.`,
  );
  console.log(`Ignored ${otherFuelTypes} rows for other fuel types and ${inactiveStations} non-active stations.`);
  if (skipped > 0) {
    console.warn(
      `Skipped ${skipped} rows without a valid ID, name, or coordinates (CSV rows ${skippedExamples.join(", ")}${skipped > skippedExamples.length ? ", …" : ""}).`,
    );
  }
  console.log("Community price reports were not modified.");
}

function normalizeHeader(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function valueFor(row, aliases) {
  const entries = Object.entries(row);
  const match = entries.find(([header]) => aliases.includes(normalizeHeader(header)));
  return match?.[1]?.trim() || null;
}

function numberFor(row, aliases) {
  const value = valueFor(row, aliases);
  if (!value) return null;
  const parsed = Number(value.replaceAll(",", ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function countFor(row, aliases) {
  const count = numberFor(row, aliases);
  return count !== null && Number.isInteger(count) && count >= 0 ? count : null;
}

function timezoneFor(row, latitude, longitude) {
  const sourceValue = valueFor(row, ["timezone", "timezoneid", "timezonename"]);
  if (sourceValue) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: sourceValue });
      return sourceValue;
    } catch {
      // Fall back to the station coordinates when source data is not an IANA zone.
    }
  }
  return tzLookup(latitude, longitude);
}

function mapStation(row) {
  const stationId = valueFor(row, ["id", "stationid", "nrelstationid"]);
  const name = valueFor(row, ["stationname", "name"]);
  const latitude = numberFor(row, ["latitude", "lat"]);
  const longitude = numberFor(row, ["longitude", "lon", "lng"]);

  if (
    !stationId ||
    !name ||
    latitude === null ||
    longitude === null ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  const connectors = valueFor(row, [
    "evconnectortypes",
    "connectortypes",
    "connector",
  ]);
  const connectorTypes = connectors
    ? [...new Set(connectors.split(/[;,|]/).map((value) => value.trim()).filter(Boolean))]
    : [];

  return {
    id: stationId,
    name,
    streetAddress: valueFor(row, ["streetaddress", "address"]),
    city: valueFor(row, ["city"]),
    state: valueFor(row, ["state", "statecode"]),
    postalCode: valueFor(row, ["zip", "zipcode", "postalcode"]),
    operator: valueFor(row, ["stationowner", "operator", "owner"]),
    network: valueFor(row, ["evnetwork", "network"]),
    connectorTypes,
    level1EvseCount: countFor(row, ["evlevel1evsenum"]),
    level2EvseCount: countFor(row, ["evlevel2evsenum"]),
    dcFastEvseCount: countFor(row, ["evdcfastcount"]),
    accessCode: valueFor(row, ["accesscode", "access"]),
    latitude,
    longitude,
    timeZone: timezoneFor(row, latitude, longitude),
    pricingText: valueFor(row, ["evpricing", "pricing", "pricingdescription"]),
    sourceUpdatedAt: valueFor(row, ["updatedat", "lastupdated", "updated"]),
  };
}

async function upsertBatch(client, stations) {
  const values = [];
  const placeholders = stations.map((station, index) => {
    const start = index * 18;
    values.push(
      station.id,
      station.name,
      station.streetAddress,
      station.city,
      station.state,
      station.postalCode,
      station.operator,
      station.network,
      station.connectorTypes,
      station.level1EvseCount,
      station.level2EvseCount,
      station.dcFastEvseCount,
      station.accessCode,
      station.latitude,
      station.longitude,
      station.timeZone,
      station.pricingText,
      station.sourceUpdatedAt,
    );
    return `(
      $${start + 1}, $${start + 2}, $${start + 3}, $${start + 4}, $${start + 5},
      $${start + 6}, $${start + 7}, $${start + 8}, $${start + 9}, $${start + 10},
      $${start + 11}, $${start + 12}, $${start + 13}, $${start + 14},
      extensions.ST_SetSRID(extensions.ST_MakePoint($${start + 15}, $${start + 14}), 4326)::extensions.geography,
      $${start + 16}, $${start + 17}, $${start + 18}, now()
    )`;
  });

  await client.query(
    `INSERT INTO public.stations (
      nrel_station_id, name, street_address, city, state, postal_code, operator, network,
      connector_types, level1_evse_count, level2_evse_count, dc_fast_evse_count,
      access_code, latitude, longitude, location, time_zone,
      nrel_pricing_text, nrel_source_updated_at, imported_at
    ) VALUES ${placeholders.join(", ")}
    ON CONFLICT (nrel_station_id) DO UPDATE SET
      name = EXCLUDED.name,
      street_address = EXCLUDED.street_address,
      city = EXCLUDED.city,
      state = EXCLUDED.state,
      postal_code = EXCLUDED.postal_code,
      operator = EXCLUDED.operator,
      network = EXCLUDED.network,
      connector_types = EXCLUDED.connector_types,
      level1_evse_count = EXCLUDED.level1_evse_count,
      level2_evse_count = EXCLUDED.level2_evse_count,
      dc_fast_evse_count = EXCLUDED.dc_fast_evse_count,
      access_code = EXCLUDED.access_code,
      latitude = EXCLUDED.latitude,
      longitude = EXCLUDED.longitude,
      location = EXCLUDED.location,
      time_zone = EXCLUDED.time_zone,
      nrel_pricing_text = EXCLUDED.nrel_pricing_text,
      nrel_source_updated_at = EXCLUDED.nrel_source_updated_at,
      imported_at = now()`,
    values,
  );
}
