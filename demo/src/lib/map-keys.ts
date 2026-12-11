/** Keyboard use of the map: what a zoom or a move says, and where the keyboard's crosshair sits. */

/** "about 450 m" or "about 1.2 km"; rounded so a zoom step reads as a change. */
export function across(metres: number): string {
  const step = metres < 100 ? 10 : 50;
  const m = Math.max(10, Math.round(metres / step) * step);
  return m >= 1000 ? `about ${Math.round(metres / 100) / 10} km` : `about ${m} m`;
}

/** What a finished zoom says; null if nothing changed and no zoom was asked for. */
export function zoomText(before: number, after: number, metres: number, min: number, max: number, asked: "in" | "out" | null = null): string | null {
  if (Math.abs(after - before) < 0.01) return asked ? `Can't zoom ${asked} any further. The map shows ${across(metres)} across.` : null;
  const limit = after >= max - 0.01 ? ", as close as it goes" : after <= min + 0.01 ? ", as far out as it goes" : "";
  return `Zoomed ${after > before ? "in" : "out"}${limit}. The map shows ${across(metres)} across.`;
}

/** A route line under the crosshair; n counts from 1. */
export type RouteHit = { n: number; chosen: boolean };

/** What the crosshair is over and what Enter does; with a route shown, Enter only chooses routes. */
export function centreText(name: string | null, route: RouteHit | null, routeShown: boolean): string {
  if (route) return route.chosen ? `Crosshair on route ${route.n}, the chosen route.` : `Crosshair on route ${route.n}. Press Enter to choose it.`;
  if (routeShown) return name ? `Crosshair on ${name}.` : "Crosshair on no named place.";
  return name ? `Crosshair on ${name}. Press Enter to pick it.` : "Crosshair on no named place. Press Enter to drop a pin here.";
}

type Box = { left: number; top: number; right: number; bottom: number };

/** Middle of the larger free area, right of or below the panel, relative to the map. */
export function freeCentre(map: Box, panel: Box | null): { x: number; y: number } {
  const w = map.right - map.left;
  const h = map.bottom - map.top;
  const covers = panel && panel.right > map.left && panel.left < map.right && panel.bottom > map.top && panel.top < map.bottom;
  if (!covers) return { x: w / 2, y: h / 2 };
  const left = Math.min(Math.max(panel.right - map.left, 0), w);
  const top = Math.min(Math.max(panel.bottom - map.top, 0), h);
  if (left >= w && top >= h) return { x: w / 2, y: h / 2 };
  return (w - left) * h >= w * (h - top) ? { x: (left + w) / 2, y: h / 2 } : { x: w / 2, y: (top + h) / 2 };
}

type Shape = { type: string };
type Named = { geometry: Shape | null; properties: Record<string, unknown> | null };

const area = (ring: [number, number][]) => Math.abs(ring.reduce((sum, [x, y], i) => {
  const [nx, ny] = ring[(i + 1) % ring.length];
  return sum + x * ny - nx * y;
}, 0)) / 2;

const inRing = ([x, y]: [number, number], ring: [number, number][]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/** Smallest containing shape, so a court inside a ground is reachable; data shapes, since labels move. */
export function placeAt(at: [number, number], features: Named[]): string | null {
  let best: { name: string; size: number } | null = null;
  for (const f of features) {
    const g = f.geometry;
    const name = f.properties?.name;
    if (typeof name !== "string") continue;
    const coords = (g as { coordinates?: unknown } | null)?.coordinates;
    const polygons = g?.type === "Polygon" ? [coords as [number, number][][]] : g?.type === "MultiPolygon" ? (coords as [number, number][][][]) : [];
    const hit = polygons.find(([outer, ...holes]) => inRing(at, outer) && !holes.some((h) => inRing(at, h)));
    if (hit && (!best || area(hit[0]) < best.size)) best = { name, size: area(hit[0]) };
  }
  return best?.name ?? null;
}
