import { DateTime } from "luxon";
import type { PriceFilters } from "../types";

export function parsePrice(value: string): number | null {
  if (value.trim() === "") return null;

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) {
    throw new Error("Enter a price greater than $0 and no more than $100 per kWh.");
  }

  return parsed;
}

export function parseFilters(
  minValue: string,
  maxValue: string,
  timeStart: string,
  timeEnd: string,
): PriceFilters {
  const minPrice = parsePrice(minValue);
  const maxPrice = parsePrice(maxValue);

  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    throw new Error("Minimum price cannot be greater than maximum price.");
  }

  if ((timeStart === "") !== (timeEnd === "")) {
    throw new Error("Choose both a start and end time, or leave both empty.");
  }

  if (timeStart !== "" && timeStart === timeEnd) {
    throw new Error("Start and end times must be different.");
  }

  return {
    minPrice,
    maxPrice,
    timeStart: timeStart || null,
    timeEnd: timeEnd || null,
  };
}

export function stationLocalDateTimeValue(
  timeZone: string,
  instant: Date = new Date(),
): string {
  const value = DateTime.fromJSDate(instant).setZone(timeZone);
  if (!value.isValid) {
    throw new Error(`Unknown station time zone: ${timeZone}`);
  }
  return value.toFormat("yyyy-MM-dd'T'HH:mm");
}

export function stationLocalDateTimeToIso(value: string, timeZone: string): string {
  const parsed = DateTime.fromFormat(value, "yyyy-MM-dd'T'HH:mm", {
    zone: timeZone,
    setZone: true,
  });
  if (!parsed.isValid) {
    throw new Error("Enter a valid observation date and time in the station's local time zone.");
  }
  return parsed.toUTC().toISO() ?? "";
}

export function formatStationTime(value: string, timeZone: string): string {
  const parsed = DateTime.fromISO(value, { setZone: true }).setZone(timeZone);
  if (!parsed.isValid) {
    throw new Error(`Could not format time in station time zone ${timeZone}.`);
  }
  return parsed.toLocaleString(DateTime.DATETIME_MED_WITH_WEEKDAY);
}

export function formatPricePerKwh(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value);
}
