import { useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import AddressSearch from "./components/AddressSearch";
import CurrentLocation from "./components/CurrentLocation";
import MapViewport from "./components/MapViewport";
import PriceFilters from "./components/PriceFilters";
import StationDetails from "./components/StationDetails";
import { formatPricePerKwh } from "./lib/reporting";
import { neonClient } from "./lib/neon";
import type { PriceFilters as PriceFiltersType, Station, Viewport } from "./types";

const INITIAL_VIEW: [number, number] = [39.5, -98.35];
const INITIAL_ZOOM = 4;

const EMPTY_FILTERS: PriceFiltersType = {
  minPrice: null,
  maxPrice: null,
  timeStart: null,
  timeEnd: null,
};

function markerColor(price: number | null | undefined): string {
  if (price === null || price === undefined || Number.isNaN(Number(price))) return "#b0b0b0";
  if (price <= 0.3) return "#19745e";
  if (price <= 0.5) return "#c18427";
  return "#bd5942";
}

function stationAddress(station: Station): string {
  return [station.city, station.state].filter(Boolean).join(", ");
}

export default function App() {
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [zoom, setZoom] = useState(INITIAL_ZOOM);
  const [filters, setFilters] = useState<PriceFiltersType>(EMPTY_FILTERS);
  const [stations, setStations] = useState<Station[]>([]);
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [loading, setLoading] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const filtersActive = useMemo(
    () =>
      filters.minPrice !== null ||
      filters.maxPrice !== null ||
      filters.timeStart !== null ||
      filters.timeEnd !== null,
    [filters],
  );

  useEffect(() => {
    if (!viewport) return;
    const client = neonClient;
    if (!client) {
      setLoading(false);
      setQueryError("Add VITE_NEON_DATABASE_URL to connect this map to its Neon Data API.");
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setQueryError(null);
      try {
        const result = await client.rpc("get_stations_in_viewport", {
          p_west: viewport.west,
          p_south: viewport.south,
          p_east: viewport.east,
          p_north: viewport.north,
          p_min_price: filters.minPrice,
          p_max_price: filters.maxPrice,
          p_time_start: filters.timeStart,
          p_time_end: filters.timeEnd,
        });

        if (result.error) {
          throw new Error(result.error.message);
        }

        if (active) {
          const nextStations = result.data ?? [];
          setStations(nextStations);
          setTotalCount(Number(nextStations[0]?.total_count ?? 0));
        }
      } catch (reason) {
        if (active) {
          setStations([]);
          setTotalCount(0);
          setQueryError(reason instanceof Error ? reason.message : "Could not load stations.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [viewport, filters, refreshKey]);

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    if (filters.minPrice !== null || filters.maxPrice !== null) {
      const minimum = filters.minPrice === null ? "any" : formatPricePerKwh(filters.minPrice);
      const maximum = filters.maxPrice === null ? "any" : formatPricePerKwh(filters.maxPrice);
      parts.push(`${minimum}–${maximum}/kWh`);
    }
    if (filters.timeStart && filters.timeEnd) {
      parts.push(`${filters.timeStart}–${filters.timeEnd} local time`);
    }
    return parts.join(" · ");
  }, [filters]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="ChargeWise home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" role="img">
              <path d="M17.5 2 7 17h7l-1 13L25 14h-7.5L17.5 2Z" />
            </svg>
          </span>
          <span className="brand-name">chargewise<span>.</span></span>
        </a>
        <div className="topbar-note">
          <span className="live-dot" aria-hidden="true" />
          <span>Community-powered charging prices</span>
        </div>
        <a className="topbar-link" href="#about">How it works <span aria-hidden="true">↗</span></a>
      </header>

      <main className="workspace">
        <aside className="sidebar">
          <section className="intro-card">
            <p className="eyebrow">CHARGE SMARTER</p>
            <h1>Find a better<br />place to plug in.</h1>
            <p>Real prices, reported by drivers at the stations they visit.</p>
            <div className="intro-stat">
              <span className="stat-icon" aria-hidden="true">◎</span>
              <span>Prices change. Local reports keep them honest.</span>
            </div>
          </section>

          <PriceFilters value={filters} onApply={setFilters} />

          <section className="map-status" aria-live="polite">
            {loading ? (
              <p><span className="spinner" aria-hidden="true" /> Updating stations in this area…</p>
            ) : queryError ? (
              <div className="setup-notice">
                <strong>Map data isn’t connected yet</strong>
                <p>{queryError}</p>
                <p>Set up Neon and follow the project README to load station data.</p>
              </div>
            ) : (
              <>
                <p className="results-count">
                  <strong>{totalCount.toLocaleString()}</strong> {totalCount === 1 ? "station" : "stations"}
                  {viewport && <span> in this map area</span>}
                </p>
                {filtersActive && filterSummary && <p className="applied-filters">{filterSummary}</p>}
                {totalCount > stations.length && (
                  <p className="zoom-hint">
                    Showing {stations.length.toLocaleString()} of {totalCount.toLocaleString()} matches. Zoom in to see more.
                  </p>
                )}
                {!loading && totalCount === 0 && viewport && (
                  <p className="zoom-hint">
                    {filtersActive ? "No stations match these filters in this area." : "No stations in this area yet. Try zooming out or panning."}
                  </p>
                )}
              </>
            )}
          </section>

          {selectedStation && (
            <StationDetails
              station={selectedStation}
              onClose={() => setSelectedStation(null)}
              onReportSubmitted={() => setRefreshKey((current) => current + 1)}
            />
          )}

          <section className="about-card" id="about">
            <span className="about-icon" aria-hidden="true">↗</span>
            <div>
              <h3>A map built by drivers</h3>
              <p>Station details start with public data. Drivers keep prices current with quick, anonymous reports.</p>
            </div>
          </section>
          <footer className="sidebar-footer">
            <span>Map tiles © OpenStreetMap contributors</span>
            <span>Prices are community-reported or listed by NREL and may change.</span>
          </footer>
        </aside>

        <section className="map-panel" aria-label="Map of EV charging stations">
          <div className="map-legend" aria-label="Price marker legend">
            <span><i className="legend-dot affordable" />Lower</span>
            <span><i className="legend-dot typical" />Typical</span>
            <span><i className="legend-dot higher" />Higher</span>
            <span><i className="legend-dot no-price" />No price</span>
          </div>
          <MapContainer
            center={INITIAL_VIEW}
            className="charging-map"
            scrollWheelZoom
            zoom={INITIAL_ZOOM}
            zoomControl
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapViewport
              onChange={(nextViewport, nextZoom) => {
                setViewport(nextViewport);
                setZoom(nextZoom);
              }}
            />
            <AddressSearch />
            <CurrentLocation />
            {stations.map((station) => (
              <CircleMarker
                center={[station.latitude, station.longitude]}
                eventHandlers={{ click: () => setSelectedStation(station) }}
                key={station.nrel_station_id}
                pathOptions={{
                  color: "#ffffff",
                  fillColor: markerColor(station.price_per_kwh),
                  fillOpacity: 0.94,
                  weight: 2,
                }}
                radius={zoom < 6 ? 5 : 7}
              >
                <Popup>
                  <div className="popup-content">
                    <strong>{station.name}</strong>
                    <span>{stationAddress(station) || "Address not available"}</span>
                    {station.price_per_kwh !== null ? (
                      <b>
                        {formatPricePerKwh(Number(station.price_per_kwh))} / kWh
                        {station.observed_at === null && " (NREL listing)"}
                      </b>
                    ) : (
                      <span className="popup-no-price">No community price yet</span>
                    )}
                    {station.observed_at && (
                      <small>Observed {new Date(station.observed_at).toLocaleString("en-US", { timeZone: station.time_zone })}</small>
                    )}
                    <button type="button" onClick={() => setSelectedStation(station)}>View history & report</button>
                  </div>
                </Popup>
              </CircleMarker>
            ))}
          </MapContainer>
          <div className="map-instructions">
            <span aria-hidden="true">✥</span>
            Drag to explore · Scroll or use +/− to zoom
          </div>
        </section>
      </main>
    </div>
  );
}
