import { useEffect, useState } from "react";
import { neonClient } from "../lib/neon";
import { formatPricePerKwh, formatStationTime } from "../lib/reporting";
import type { PriceReport, Station } from "../types";
import ReportForm from "./ReportForm";

type Props = {
  station: Station;
  onClose: () => void;
  onReportSubmitted: () => void;
};

function locationLine(station: Station): string {
  return [station.street_address, station.city, station.state, station.postal_code]
    .filter(Boolean)
    .join(", ");
}

export default function StationDetails({ station, onClose, onReportSubmitted }: Props) {
  const [reports, setReports] = useState<PriceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadHistory() {
      setLoading(true);
      setError(null);

      try {
        if (!neonClient) {
          throw new Error("Configure the Neon Data API to load station price history.");
        }

        const result = await neonClient
          .from("price_reports")
          .select("id, station_id, price_per_kwh, observed_at, submitted_at")
          .eq("station_id", station.nrel_station_id)
          .order("observed_at", { ascending: false })
          .limit(50);

        if (result.error) {
          throw new Error(result.error.message);
        }

        if (active) setReports(result.data ?? []);
      } catch (reason) {
        if (active) {
          setReports([]);
          setError(reason instanceof Error ? reason.message : "Could not load price history.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadHistory();
    return () => {
      active = false;
    };
  }, [station.nrel_station_id]);

  async function refreshHistory() {
    if (!neonClient) return;
    try {
      const result = await neonClient
        .from("price_reports")
        .select("id, station_id, price_per_kwh, observed_at, submitted_at")
        .eq("station_id", station.nrel_station_id)
        .order("observed_at", { ascending: false })
        .limit(50);

      if (result.error) {
        setError(result.error.message);
        return;
      }

      setReports(result.data ?? []);
      onReportSubmitted();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not refresh price history.");
    }
  }

  return (
    <section className="station-details" aria-label="Station details">
      <div className="station-heading">
        <div>
          <p className="eyebrow">CHARGING LOCATION</p>
          <h2>{station.name}</h2>
        </div>
        <button className="icon-button" aria-label="Close station details" onClick={onClose} type="button">
          ×
        </button>
      </div>
      <p className="station-address">{locationLine(station) || "Address not available"}</p>
      <div className="station-tags">
        {station.network && <span>{station.network}</span>}
        {station.operator && <span>{station.operator}</span>}
        {station.connector_types.slice(0, 3).map((connector) => <span key={connector}>{connector}</span>)}
      </div>
      {(station.level1_evse_count !== null ||
        station.level2_evse_count !== null ||
        station.dc_fast_evse_count !== null) && (
        <div className="station-tags" aria-label="Charging speeds and port counts">
          {station.level1_evse_count !== null && (
            <span>Level 1 · {station.level1_evse_count} {station.level1_evse_count === 1 ? "port" : "ports"}</span>
          )}
          {station.level2_evse_count !== null && (
            <span>Level 2 · {station.level2_evse_count} {station.level2_evse_count === 1 ? "port" : "ports"}</span>
          )}
          {station.dc_fast_evse_count !== null && (
            <span>DC fast · {station.dc_fast_evse_count} {station.dc_fast_evse_count === 1 ? "port" : "ports"}</span>
          )}
        </div>
      )}

      {station.nrel_pricing_text && (
        <div className="official-price">
          <span>NREL listing</span>
          <strong>{station.nrel_pricing_text}</strong>
          <small>Official source data; not a community report.</small>
        </div>
      )}

      <div className="history-heading">
        <div>
          <p className="eyebrow">COMMUNITY</p>
          <h3>Price history</h3>
        </div>
        <span className="history-count">{reports.length}{reports.length === 50 ? "+" : ""}</span>
      </div>

      {loading && <p className="subtle-copy">Loading price history…</p>}
      {error && <p className="inline-error" role="alert">{error}</p>}
      {!loading && !error && reports.length === 0 && (
        <p className="empty-history">No community prices reported yet. Be the first to add one.</p>
      )}
      {!loading && reports.length > 0 && (
        <ol className="report-history">
          {reports.map((report) => (
            <li key={report.id}>
              <strong>{formatPricePerKwh(Number(report.price_per_kwh))}<small>/kWh</small></strong>
              <div>
                <time dateTime={report.observed_at}>
                  Observed {formatStationTime(report.observed_at, station.time_zone)}
                </time>
                <small>Added {formatStationTime(report.submitted_at, station.time_zone)}</small>
              </div>
            </li>
          ))}
        </ol>
      )}

      <ReportForm station={station} onSubmitted={() => void refreshHistory()} />
    </section>
  );
}
