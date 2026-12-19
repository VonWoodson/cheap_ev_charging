import { useEffect, useState, type FormEvent } from "react";
import { neonClient } from "../lib/neon";
import { parsePrice, stationLocalDateTimeToIso, stationLocalDateTimeValue } from "../lib/reporting";
import type { Station } from "../types";

type Props = {
  station: Station;
  onSubmitted: () => void;
};

export default function ReportForm({ station, onSubmitted }: Props) {
  const [price, setPrice] = useState("");
  const [observedAt, setObservedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    setObservedAt(stationLocalDateTimeValue(station.time_zone));
    setPrice("");
    setError(null);
    setSuccess(null);
  }, [station.nrel_station_id, station.time_zone]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);

    try {
      if (!neonClient) {
        throw new Error("Reporting is unavailable until the Neon Data API is configured.");
      }

      const parsedPrice = parsePrice(price);
      if (parsedPrice === null) {
        throw new Error("Enter a price per kWh.");
      }
      if (!observedAt) {
        throw new Error("Enter when you observed this price.");
      }

      const result = await neonClient.rpc("submit_price_report", {
        p_station_id: station.nrel_station_id,
        p_price_per_kwh: parsedPrice,
        p_observed_at: stationLocalDateTimeToIso(observedAt, station.time_zone),
      });

      if (result.error) {
        throw new Error(result.error.message);
      }

      setPrice("");
      setSuccess("Thanks — your report is now part of this station’s price history.");
      onSubmitted();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Your report could not be submitted.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="report-form" onSubmit={submit}>
      <h3>Report the price you see</h3>
      <p className="subtle-copy">No account or comment needed. Reports appear right away.</p>
      <label>
        <span>Price per kWh (USD)</span>
        <div className="input-with-prefix report-price-input">
          <span aria-hidden="true">$</span>
          <input
            aria-label="Price per kilowatt-hour in US dollars"
            autoComplete="off"
            inputMode="decimal"
            max="100"
            min="0.0001"
            name="price"
            onChange={(event) => setPrice(event.target.value)}
            placeholder="0.00"
            required
            step="0.0001"
            type="number"
            value={price}
          />
        </div>
      </label>
      <label>
        <span>When did you observe it?</span>
        <input
          aria-label="Price observation date and time in station local time"
          name="observedAt"
          onChange={(event) => setObservedAt(event.target.value)}
          required
          type="datetime-local"
          value={observedAt}
        />
        <small>Station local time: {station.time_zone}</small>
      </label>
      {error && <p className="inline-error" role="alert">{error}</p>}
      {success && <p className="inline-success" role="status">{success}</p>}
      <button className="button button-primary button-full" disabled={busy} type="submit">
        {busy ? "Submitting…" : "Submit price"}
      </button>
    </form>
  );
}
