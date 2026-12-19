import { useState, type FormEvent } from "react";
import { useMap } from "react-leaflet";

type PhotonResponse = {
  features?: Array<{
    geometry?: {
      coordinates?: [number, number];
    };
  }>;
};

export default function AddressSearch() {
  const map = useMap();
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function searchAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = query.trim();
    if (!address || searching) return;

    setSearching(true);
    setError(null);
    try {
      const response = await fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(address)}&limit=1`,
      );
      if (!response.ok) {
        throw new Error("Address search is temporarily unavailable. Please try again.");
      }

      const result = (await response.json()) as PhotonResponse;
      const coordinates = result.features?.[0]?.geometry?.coordinates;
      if (!coordinates || !Number.isFinite(coordinates[0]) || !Number.isFinite(coordinates[1])) {
        setError("No matching address found. Try a nearby street, city, or ZIP code.");
        return;
      }

      map.flyTo([coordinates[1], coordinates[0]], 13);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not search this address.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <form className="map-search" onSubmit={searchAddress} role="search">
      <label className="visually-hidden" htmlFor="map-address-search">Search for an address</label>
      <span className="map-search-icon" aria-hidden="true">⌕</span>
      <input
        autoComplete="street-address"
        id="map-address-search"
        onChange={(event) => {
          setQuery(event.target.value);
          if (error) setError(null);
        }}
        placeholder="Search an address or place"
        type="search"
        value={query}
      />
      <button aria-label="Search address" disabled={searching || !query.trim()} type="submit">
        {searching ? "…" : "Go"}
      </button>
      {error && <span className="map-search-error" role="alert">{error}</span>}
    </form>
  );
}
