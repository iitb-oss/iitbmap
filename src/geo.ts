import type { LngLatBoundsLike } from "maplibre-gl";

// MapLibre bounds are ordered southwest, northeast.
export const CAMPUS_BOUNDS: LngLatBoundsLike = [
  [72.903, 19.115],
  [72.928, 19.157],
];
// How far the map pans: the master plan sheet's extent around the campus.
export const CAMPUS_MAX_BOUNDS: LngLatBoundsLike = [
  [72.898, 19.12],
  [72.924, 19.145],
];
export const CAMPUS_CENTER: [number, number] = [72.9155, 19.136];
export const CAMPUS_BBOX = { latMin: 19.115, latMax: 19.157, lngMin: 72.903, lngMax: 72.928 };
export const MIN_ZOOM = 13;
export const MAX_ZOOM = 19;
// z18 tiles hold the z19 features to ~4 cm, so MapLibre overzooms them instead
export const TILE_MAX_ZOOM = 18;
/** One storey, in metres. */
export const STOREY_M = 3.2;

export const MAP_BG = "#e4e9dc";
export const MAP_BG_DARK = "#1e2620";

export function inCampusBbox(lat: number, lng: number): boolean {
  return (
    lat >= CAMPUS_BBOX.latMin &&
    lat <= CAMPUS_BBOX.latMax &&
    lng >= CAMPUS_BBOX.lngMin &&
    lng <= CAMPUS_BBOX.lngMax
  );
}

export function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Compass bearing from a to b, degrees clockwise from north. */
export function bearing(a: [number, number], b: [number, number]): number {
  const [lng1, lat1, lng2, lat2] = [a[0], a[1], b[0], b[1]].map((d) => (d * Math.PI) / 180);
  const y = Math.sin(lng2 - lng1) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lng2 - lng1);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
