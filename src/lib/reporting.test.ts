import { describe, expect, it } from "vitest";
import {
  formatStationTime,
  formatPricePerKwh,
  parseFilters,
  parsePrice,
  stationLocalDateTimeToIso,
} from "./reporting";

describe("price and time filters", () => {
  it("accepts an open-ended price range and a time window spanning midnight", () => {
    expect(parseFilters("", "0.5", "22:00", "02:00")).toEqual({
      minPrice: null,
      maxPrice: 0.5,
      timeStart: "22:00",
      timeEnd: "02:00",
    });
  });

  it("accepts a zero-dollar range for free station listings", () => {
    expect(parseFilters("0", "0", "", "")).toEqual({
      minPrice: 0,
      maxPrice: 0,
      timeStart: null,
      timeEnd: null,
    });
  });

  it("rejects incomplete or reversed filter values", () => {
    expect(() => parseFilters("0.6", "0.4", "", "")).toThrow(
      "Minimum price cannot be greater than maximum price.",
    );
    expect(() => parseFilters("", "", "17:00", "")).toThrow(
      "Choose both a start and end time, or leave both empty.",
    );
  });

  it("rejects out-of-range prices", () => {
    expect(() => parsePrice("-0.01")).toThrow("Enter a price of $0 or greater");
    expect(() => parsePrice("101")).toThrow("Enter a price of $0 or greater");
  });

  it("preserves up to four decimal places when displaying prices", () => {
    expect(formatPricePerKwh(0.2375)).toBe("$0.2375");
  });
});

describe("station-local observation times", () => {
  it("converts a local observation to UTC using the station's time zone", () => {
    expect(stationLocalDateTimeToIso("2026-12-18T17:30", "America/Los_Angeles")).toBe(
      "2026-12-19T01:30:00.000Z",
    );
  });

  it("formats report times in the station's time zone", () => {
    expect(formatStationTime("2026-12-19T01:30:00.000Z", "America/Los_Angeles")).toContain(
      "5:30",
    );
  });
});
