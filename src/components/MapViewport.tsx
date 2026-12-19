import { useEffect } from "react";
import { useMap, useMapEvents } from "react-leaflet";
import type { Viewport } from "../types";

type Props = {
  onChange: (viewport: Viewport, zoom: number) => void;
};

export default function MapViewport({ onChange }: Props) {
  const map = useMap();

  useMapEvents({
    moveend: publishViewport,
    zoomend: publishViewport,
  });

  function publishViewport() {
    const bounds = map.getBounds();
    onChange(
      {
        west: bounds.getWest(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        north: bounds.getNorth(),
      },
      map.getZoom(),
    );
  }

  useEffect(() => {
    publishViewport();
  }, [map]);

  return null;
}
