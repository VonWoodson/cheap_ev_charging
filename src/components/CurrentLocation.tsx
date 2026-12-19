import { useEffect, useRef, useState } from "react";
import { CircleMarker, Popup, useMap } from "react-leaflet";

type LocationStatus = "checking" | "ready" | "loading" | "located" | "error";
type Coordinates = [number, number];

function locationErrorMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return "Location permission was denied. Allow location access in your browser settings.";
  }
  if (error.code === error.POSITION_UNAVAILABLE) {
    return "Your location is currently unavailable. Try again in a moment.";
  }
  return "Finding your location timed out. Please try again.";
}

export default function CurrentLocation() {
  const map = useMap();
  const [status, setStatus] = useState<LocationStatus>("checking");
  const [position, setPosition] = useState<Coordinates | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoLocateRequested = useRef(false);

  function locate() {
    if (!navigator.geolocation) {
      setError("Location is not available in this browser.");
      setStatus("error");
      return;
    }

    setStatus("loading");
    setError(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const nextPosition: Coordinates = [coords.latitude, coords.longitude];
        setPosition(nextPosition);
        setStatus("located");
        map.flyTo(nextPosition, Math.max(map.getZoom(), 12));
      },
      (reason) => {
        setError(locationErrorMessage(reason));
        setStatus("error");
      },
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 10_000 },
    );
  }

  useEffect(() => {
    if (!navigator.geolocation) {
      setStatus("error");
      setError("Location is not available in this browser.");
      return;
    }

    if (!navigator.permissions?.query) {
      setStatus("ready");
      return;
    }

    let active = true;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((permission) => {
        if (!active) return;
        if (permission.state === "granted" && !autoLocateRequested.current) {
          autoLocateRequested.current = true;
          locate();
        } else {
          setStatus("ready");
        }
      })
      .catch(() => {
        if (active) setStatus("ready");
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <div className="location-control">
        <button
          aria-label="Find my location"
          disabled={status === "checking" || status === "loading" || !navigator.geolocation}
          onClick={locate}
          type="button"
        >
          <span aria-hidden="true">◎</span>
          {status === "loading" ? "Locating…" : "Locate me"}
        </button>
        {error && <span className="location-error" role="alert">{error}</span>}
      </div>
      {position && (
        <CircleMarker
          center={position}
          pathOptions={{
            color: "#ffffff",
            fillColor: "#2679c9",
            fillOpacity: 1,
            weight: 3,
          }}
          radius={8}
        >
          <Popup>Your location</Popup>
        </CircleMarker>
      )}
    </>
  );
}
