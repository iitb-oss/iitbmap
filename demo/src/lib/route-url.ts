import type { RoutingProfile } from "../../../src/index";
import { buildingPath, placeLink } from "./building-url";
import { findPlace, MY_LOCATION_LABEL, placeFromPathname } from "./places";

export interface SharedRoute {
  from: string;
  to: string;
  profile: RoutingProfile;
  routeIndex: number;
  /** a picked room or office in the destination ("A906", "IRCC") */
  room?: string;
}

export function readSharedRoute(url: URL): SharedRoute | null {
  let from = url.searchParams.get("from")?.trim();
  let to = url.searchParams.get("to")?.trim();
  // b/<slug>/?directions, the QR codes' short form: from my location to that place
  if (!from && !to && url.searchParams.has("directions")) {
    to = placeFromPathname(url.pathname);
    from = MY_LOCATION_LABEL;
  }
  if (!from || !to) return null;

  const profile = url.searchParams.get("profile") === "drive" ? "drive" : "walk";
  const requestedIndex = Number(url.searchParams.get("route") ?? 0);
  const routeIndex = Number.isInteger(requestedIndex) && requestedIndex >= 0 ? requestedIndex : 0;

  const room = url.searchParams.get("room")?.trim();
  return { from, to, profile, routeIndex, room: room || undefined };
}

/** App link for a route, under the destination's /b/<slug>/ page when it's a building. */
export function routeLink(appBase: string | URL, route: SharedRoute): URL {
  const url = new URL(appBase);
  url.search = "";
  if (findPlace(route.to)) url.pathname = new URL(buildingPath(route.to.trim()), url).pathname;
  return writeSharedRoute(url, route);
}

/** Short link to directions from the scanner's location to a place, for QR codes. */
export function directionsLink(appBase: string | URL, place: string): URL {
  const url = placeLink(appBase, place);
  url.search = "directions";
  return url;
}

/** Updates a URL in place, preserving unrelated query parameters and its hash. */
export function writeSharedRoute(url: URL, route: SharedRoute): URL {
  url.searchParams.set("from", route.from);
  url.searchParams.set("to", route.to);
  url.searchParams.set("profile", route.profile);
  if (route.routeIndex > 0) url.searchParams.set("route", String(route.routeIndex));
  else url.searchParams.delete("route");
  if (route.room) url.searchParams.set("room", route.room);
  else url.searchParams.delete("room");
  return url;
}
